"""Project-aware AI Developer Assistant grounded in real Local Agent & DB data."""

from __future__ import annotations

import asyncio
import logging
from typing import Any

from app.gateway.dev_automation.execution_service import ExecutionService
from app.gateway.dev_automation.git_service import GitService
from app.gateway.dev_automation.security import classify_command, redact_secrets
from luminaai.persistence.dev_automation import DevAutomationRepository

logger = logging.getLogger(__name__)


class AIDevAssistantService:
    """Answers developer questions and proposes verified actions using real project context."""

    def __init__(
        self,
        repo: DevAutomationRepository,
        git_service: GitService,
        execution_service: ExecutionService,
    ) -> None:
        self._repo = repo
        self._git = git_service
        self._exec = execution_service

    async def analyze_project_request(
        self,
        *,
        user_id: str,
        prompt: str,
        project_id: str | None = None,
        model_name: str | None = None,
        execute_if_safe: bool = False,
    ) -> dict[str, Any]:
        projects = await self._repo.list_projects(user_id, status="active")
        target_project: dict[str, Any] | None = None
        if project_id:
            target_project = await self._repo.get_project(project_id, user_id)
        elif projects:
            # Match mentioned project name in prompt if user didn't pick one explicitly
            lower = prompt.lower()
            target_project = next(
                (p for p in projects if p["display_name"].lower() in lower or p["name"].lower() in lower),
                projects[0],
            )

        context_bundle: dict[str, Any] = {
            "projects_count": len(projects),
            "selected_project": None,
            "git_status": None,
            "git_diff": None,
            "recent_commits": [],
            "recent_executions": [],
        }

        if target_project is not None:
            context_bundle["selected_project"] = {
                "id": target_project["id"],
                "name": target_project["display_name"],
                "path": target_project["local_path"],
                "languages": target_project.get("languages_json") or [],
                "frameworks": target_project.get("frameworks_json") or [],
                "scripts": target_project.get("scripts_json") or {},
                "current_branch": target_project.get("current_branch"),
            }
            execs, _ = await self._repo.list_executions(user_id, project_id=target_project["id"], limit=8)
            context_bundle["recent_executions"] = [
                {
                    "id": e["id"],
                    "kind": e["kind"],
                    "title": e["title"],
                    "status": e["status"],
                    "exit_code": e["exit_code"],
                    "error": e["error"],
                }
                for e in execs
            ]
            if target_project.get("is_git_repo"):
                try:
                    context_bundle["git_status"] = await self._git.read_git(
                        project_id=target_project["id"],
                        user_id=user_id,
                        op="status",
                    )
                    diff_res = await self._git.read_git(
                        project_id=target_project["id"],
                        user_id=user_id,
                        op="diff",
                    )
                    context_bundle["git_diff"] = str(diff_res.get("diff") or "")[:6000]
                    log_res = await self._git.read_git(
                        project_id=target_project["id"],
                        user_id=user_id,
                        op="log",
                        params={"limit": 8},
                    )
                    context_bundle["recent_commits"] = log_res.get("commits") or []
                except Exception as exc:
                    context_bundle["git_error"] = str(exc)

        # Deterministic intent check for safe optional execution (e.g. "run tests")
        proposed_command: str | None = None
        execution_result: dict[str, Any] | None = None
        lower_prompt = prompt.lower()
        if target_project is not None:
            scripts = target_project.get("scripts_json") or {}
            if "run test" in lower_prompt or "run the test" in lower_prompt:
                proposed_command = scripts.get("test") and f"{(target_project.get('package_managers_json') or ['npm'])[0]} run test" or (
                    "pytest" if "Python" in (target_project.get("languages_json") or []) else None
                )
            elif "run build" in lower_prompt or "build the project" in lower_prompt:
                if "build" in scripts:
                    pm = (target_project.get("package_managers_json") or ["npm"])[0]
                    proposed_command = f"{pm} run build"

        if execute_if_safe and proposed_command and target_project is not None:
            ok, requires_approval, _ = classify_command(proposed_command, scripts=target_project.get("scripts_json") or {})
            if ok and not requires_approval:
                execution_result = await self._exec.run_command(
                    user_id=user_id,
                    project_id=target_project["id"],
                    command=proposed_command,
                    kind="test" if "test" in proposed_command else "build",
                    trigger="ai",
                )

        # Call configured LLM (e.g., local Ollama qwen2.5:0.5b / qwen3:8b) with real context
        llm_reply, used_model, llm_error = await self._generate_with_model(
            prompt=prompt,
            context_bundle=context_bundle,
            execution_result=execution_result,
            model_name=model_name,
        )

        return {
            "reply": redact_secrets(llm_reply),
            "project_id": target_project["id"] if target_project else None,
            "model": used_model,
            "llm_error": llm_error,
            "proposed_command": proposed_command,
            "execution": execution_result.get("execution") if execution_result else None,
            "context_summary": context_bundle,
        }

    async def _generate_with_model(
        self,
        *,
        prompt: str,
        context_bundle: dict[str, Any],
        execution_result: dict[str, Any] | None,
        model_name: str | None,
    ) -> tuple[str, str | None, str | None]:
        try:
            from luminaai.config.app_config import get_app_config
            from luminaai.models import create_chat_model

            cfg = get_app_config()
            chosen = model_name or (cfg.models[0].name if cfg.models else None)
            if not chosen:
                return _build_deterministic_summary(prompt, context_bundle, execution_result), None, "No LLM model configured in config.yaml."

            def _invoke() -> str:
                chat = create_chat_model(name=chosen, thinking_enabled=False)
                system_msg = (
                    "You are MONOLITH AI Developer Assistant. Answer strictly using the verified project, Git, and "
                    "execution context JSON provided below. Never invent files, commits, branches, or test results. "
                    "If the Local Agent is offline or data is missing, state that clearly."
                )
                user_msg = f"USER REQUEST:\n{prompt}\n\nREAL PROJECT CONTEXT:\n{context_bundle}\n\nEXECUTION RESULT:\n{execution_result}"
                resp = chat.invoke([("system", system_msg), ("human", user_msg)])
                return str(getattr(resp, "content", resp))

            reply = await asyncio.to_thread(_invoke)
            return reply, chosen, None
        except Exception as exc:
            logger.warning("AI Developer Assistant model call failed, returning factual context summary: %s", exc)
            return (
                _build_deterministic_summary(prompt, context_bundle, execution_result),
                model_name,
                f"Model backend unavailable ({exc}); returned grounded factual inspection summary.",
            )


def _build_deterministic_summary(
    prompt: str,
    ctx: dict[str, Any],
    execution_result: dict[str, Any] | None,
) -> str:
    proj = ctx.get("selected_project")
    if not proj:
        return "No registered local projects found yet. Register a project via your paired Windows Local Agent to analyze code, Git status, and runs."

    lines = [
        f"Project: {proj['name']} ({proj['path']})",
        f"Branch: {proj.get('current_branch') or 'unknown'} | Languages: {', '.join(proj.get('languages') or []) or 'none detected'}",
    ]
    git_status = ctx.get("git_status")
    if isinstance(git_status, dict):
        files = git_status.get("files") or []
        lines.append(f"Working tree: {len(files)} uncommitted change(s).")
        if "commit message" in prompt.lower() and files:
            changed = ", ".join(str(f.get("path")) for f in files[:5])
            lines.append(f"Suggested commit message: chore({proj['name'].lower()}): update {changed}")
    elif ctx.get("git_error"):
        lines.append(f"Git inspection unavailable: {ctx['git_error']}")

    recent_execs = ctx.get("recent_executions") or []
    failed = [e for e in recent_execs if e.get("status") == "failed"]
    if failed:
        lines.append(f"Recent failures ({len(failed)}): " + "; ".join(f"{f['title']} ({f.get('error') or 'failed'})" for f in failed[:3]))

    if execution_result and execution_result.get("execution"):
        ex = execution_result["execution"]
        lines.append(f"Executed `{ex.get('command')}` -> {ex.get('status')} (exit={ex.get('exit_code')}).")

    return "\n".join(lines)
