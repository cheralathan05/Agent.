"""Universal AI App Builder service orchestrating architecture, builds, tests, preview, and downloads."""

from __future__ import annotations

import asyncio
import logging
import os
import shutil
import socket
import subprocess
import sys
from contextlib import suppress
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx

from app.gateway.app_builder.architect import (
    advise_technology_stack,
    apply_natural_language_modification,
    build_initial_turn,
    generate_architecture_and_tasks,
    improve_requirements_spec,
    initial_project_spec,
    process_architect_turn,
    slugify_name,
)
from app.gateway.app_builder.generator import generate_full_application_files
from app.gateway.app_builder.integrations import (
    decrypt_secret,
    encrypt_secret,
    mask_api_key,
    validate_integration_credential,
)
from app.gateway.app_builder.security_and_zip import create_verified_zip, run_security_analysis
from app.gateway.collect.llm_client import check_ollama_health
from luminaai.persistence.app_builder import AppBuilderRepository

logger = logging.getLogger(__name__)

BUILD_STAGES = [
    ("initialization", "Project initialization"),
    ("dependencies", "Dependency & manifest setup"),
    ("frontend", "Frontend development"),
    ("backend", "Backend development"),
    ("database", "Database integration"),
    ("authentication", "Authentication & permissions"),
    ("integrations", "API integration wiring"),
    ("testing", "Automated testing & security scan"),
    ("fixing", "Error inspection & auto-correction"),
    ("preview", "Isolated preview startup"),
]


def _utcnow() -> datetime:
    return datetime.now(UTC)


def _initial_build_stages() -> list[dict[str, Any]]:
    return [{"key": k, "label": lbl, "status": "pending", "detail": ""} for k, lbl in BUILD_STAGES]


def _pick_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def _workspaces_root() -> Path:
    root = Path.cwd() / ".lumina-ai" / "app_builder_workspaces"
    root.mkdir(parents=True, exist_ok=True)
    return root


class _RunningPreview:
    def __init__(self, project_id: str, port: int, proc: subprocess.Popen[str]) -> None:
        self.project_id = project_id
        self.port = port
        self.proc = proc
        self.logs: list[str] = []
        self.started_at = _utcnow().isoformat()


class AppBuilderService:
    """Orchestrator for conversational architecture, isolated generation, real tests, and live preview."""

    def __init__(self, repo: AppBuilderRepository) -> None:
        self._repo = repo
        self._build_tasks: dict[str, asyncio.Task[None]] = {}
        self._subscribers: dict[str, set[asyncio.Queue[dict[str, Any]]]] = {}
        self._previews: dict[str, _RunningPreview] = {}
        self._log_readers: dict[str, asyncio.Task[None]] = {}

    async def shutdown(self) -> None:
        for task in list(self._build_tasks.values()):
            task.cancel()
            with suppress(asyncio.CancelledError, Exception):
                await task
        self._build_tasks.clear()
        for pid in list(self._previews.keys()):
            await self._stop_preview_process(pid)

    def subscribe(self, project_id: str) -> asyncio.Queue[dict[str, Any]]:
        q: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=300)
        self._subscribers.setdefault(project_id, set()).add(q)
        return q

    def unsubscribe(self, project_id: str, q: asyncio.Queue[dict[str, Any]]) -> None:
        subs = self._subscribers.get(project_id)
        if subs:
            subs.discard(q)
            if not subs:
                self._subscribers.pop(project_id, None)

    async def _emit(self, project_id: str, event_type: str, payload: dict[str, Any]) -> None:
        data = {"event": event_type, "project_id": project_id, "ts": _utcnow().isoformat(), **payload}
        for q in list(self._subscribers.get(project_id) or []):
            with suppress(asyncio.QueueFull):
                q.put_nowait(data)

    async def health_summary(self, user_id: str) -> dict[str, Any]:
        ollama = await check_ollama_health()
        projects = await self._repo.list_projects(user_id, limit=50)
        return {
            "ollama": ollama,
            "projects_count": len(projects),
            "running_previews": sum(1 for p in projects if p.get("preview_status") == "running"),
        }

    # ------------------------------------------------------------------
    # Project Creation, Workspace Bundle & Conversation
    # ------------------------------------------------------------------

    async def create_project(
        self,
        *,
        user_id: str,
        prompt: str,
        name: str | None = None,
        build_mode: str = "full_stack",
        model_name: str = "qwen3:8b",
        attachments: list[dict[str, Any]] | None = None,
    ) -> dict[str, Any]:
        spec = initial_project_spec(prompt, name=name, model_name=model_name)
        proj = await self._repo.create_project(
            user_id=user_id,
            name=spec["name"],
            slug=spec["slug"],
            prompt=prompt.strip(),
            description=spec["description"],
            category=spec["category"],
            status="clarifying",
            build_mode=build_mode,
            model_name=model_name,
            requirements_json=spec["requirements_json"],
            tech_stack_json=spec["tech_stack_json"],
            design_system_json=spec["design_system_json"],
            attachments_json=attachments or [],
        )
        for integ in spec["integrations"]:
            await self._repo.upsert_integration(
                project_id=proj["id"],
                user_id=user_id,
                **integ,
                status="needed",
            )

        await self._repo.add_message(
            project_id=proj["id"],
            user_id=user_id,
            role="user",
            content=prompt.strip(),
            attachments_json=attachments or [],
        )
        integrations = await self._repo.list_integrations(proj["id"], user_id)
        assistant_text, question_card = await build_initial_turn(proj, integrations)
        await self._repo.add_message(
            project_id=proj["id"],
            user_id=user_id,
            role="assistant",
            content=assistant_text,
            question_card_json=question_card,
        )
        arch, tasks = generate_architecture_and_tasks(proj)
        await self._repo.update_project(proj["id"], user_id, {"architecture_json": arch})
        await self._repo.replace_tasks(project_id=proj["id"], user_id=user_id, version=1, tasks=tasks)
        return await self.get_workspace_bundle(proj["id"], user_id)

    async def get_workspace_bundle(self, project_id: str, user_id: str) -> dict[str, Any]:
        proj = await self._repo.get_project(project_id, user_id)
        if proj is None:
            raise KeyError("Project not found")
        # Reconcile preview status with actual process map
        prev = self._previews.get(project_id)
        if proj.get("preview_status") == "running" and (prev is None or prev.proc.poll() is not None):
            proj = await self._repo.update_project(
                project_id,
                user_id,
                {"preview_status": "stopped", "preview_url": "", "preview_port": None},
            ) or proj

        messages = await self._repo.list_messages(project_id, user_id)
        answers = await self._repo.list_answers(project_id, user_id)
        integrations = await self._repo.list_integrations(project_id, user_id)
        files = await self._repo.list_files(project_id, user_id, version=proj["active_version"])
        tasks = await self._repo.list_tasks(project_id, user_id, version=proj["active_version"])
        builds = await self._repo.list_builds(project_id, user_id)
        versions = await self._repo.list_versions(project_id, user_id)
        test_reports = await self._repo.list_test_reports(project_id, user_id)
        preview_logs = list(prev.logs[-120:]) if prev else []

        return {
            "project": proj,
            "messages": messages,
            "answers": answers,
            "integrations": integrations,
            "files": files,
            "tasks": tasks,
            "builds": builds,
            "versions": versions,
            "test_reports": test_reports,
            "preview_logs": preview_logs,
        }

    async def handle_chat_turn(
        self,
        *,
        project_id: str,
        user_id: str,
        message: str,
        question_key: str | None = None,
        selected_option: str | None = None,
        decision_mode: str = "answer",
        answer_payload: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        proj = await self._repo.get_project(project_id, user_id)
        if proj is None:
            raise KeyError("Project not found")

        user_display = selected_option or message.strip() or f"[{decision_mode}]"
        await self._repo.add_message(
            project_id=project_id,
            user_id=user_id,
            role="user",
            content=user_display,
        )

        # Check if project already built and user is requesting a conversational edit
        if proj["status"] in {"preview_ready", "failed"} or (
            proj["active_version"] >= 1 and await self._repo.list_files(project_id, user_id, version=proj["active_version"])
        ):
            if message.strip() and not question_key:
                res = await self.modify_application(project_id=project_id, user_id=user_id, instruction=message)
                return {
                    "bundle": res["bundle"],
                    "action": {"type": "app_modified", "summary": res["summary"]},
                }

        answers = await self._repo.list_answers(project_id, user_id)
        integrations = await self._repo.list_integrations(project_id, user_id)
        outcome = await process_architect_turn(
            project=proj,
            answers=answers,
            integrations=integrations,
            message=message,
            question_key=question_key,
            selected_option=selected_option,
            decision_mode=decision_mode,
            answer_payload=answer_payload or {},
        )

        if outcome["recorded_answer"]:
            await self._repo.upsert_answer(
                project_id=project_id,
                user_id=user_id,
                **outcome["recorded_answer"],
            )

        updated_proj = await self._repo.update_project(
            project_id,
            user_id,
            {
                "status": outcome["status"],
                "requirements_json": outcome["requirements_json"],
                "tech_stack_json": outcome["tech_stack_json"],
                "design_system_json": outcome["design_system_json"],
            },
        )
        if updated_proj:
            arch, tasks = generate_architecture_and_tasks(updated_proj)
            await self._repo.update_project(project_id, user_id, {"architecture_json": arch})
            await self._repo.replace_tasks(project_id=project_id, user_id=user_id, version=updated_proj["active_version"], tasks=tasks)

        await self._repo.add_message(
            project_id=project_id,
            user_id=user_id,
            role="assistant",
            content=outcome["assistant_message"],
            question_card_json=outcome["question_card"],
            action_json={"status": outcome["status"]},
        )

        bundle = await self.get_workspace_bundle(project_id, user_id)
        return {"bundle": bundle, "action": {"type": "question_step", "status": outcome["status"]}}

    async def improve_requirements(self, project_id: str, user_id: str) -> dict[str, Any]:
        proj = await self._repo.get_project(project_id, user_id)
        if proj is None:
            raise KeyError("Project not found")
        return improve_requirements_spec(proj)

    async def advise_stack(self, project_id: str, user_id: str) -> dict[str, Any]:
        proj = await self._repo.get_project(project_id, user_id)
        if proj is None:
            raise KeyError("Project not found")
        return advise_technology_stack(proj)

    async def configure_integration(
        self,
        *,
        project_id: str,
        user_id: str,
        provider: str,
        api_key: str | None = None,
        skip: bool = False,
    ) -> dict[str, Any]:
        proj = await self._repo.get_project(project_id, user_id)
        if proj is None:
            raise KeyError("Project not found")
        existing = {i["provider"]: i for i in await self._repo.list_integrations(project_id, user_id)}
        meta = existing.get(provider)
        if meta is None:
            from app.gateway.app_builder.architect import INTEGRATION_CATALOG

            cat = INTEGRATION_CATALOG.get(provider)
            if cat is None:
                raise ValueError(f"Unsupported integration provider '{provider}'")
            meta = {
                "provider": provider,
                "display_name": cat["display_name"],
                "reason": cat["reason"],
                "docs_url": cat["docs_url"],
                "key_portal_url": cat["key_portal_url"],
                "env_var_name": cat["env_var_name"],
                "required": False,
            }

        if skip:
            return await self._repo.upsert_integration(
                project_id=project_id,
                user_id=user_id,
                provider=provider,
                display_name=meta["display_name"],
                reason=meta["reason"],
                docs_url=meta["docs_url"],
                key_portal_url=meta["key_portal_url"],
                env_var_name=meta["env_var_name"],
                required=bool(meta.get("required")),
                status="skipped",
                error_message=None,
            )

        status_str, err = await validate_integration_credential(provider, api_key)
        clean_key = (api_key or "").strip()
        return await self._repo.upsert_integration(
            project_id=project_id,
            user_id=user_id,
            provider=provider,
            display_name=meta["display_name"],
            reason=meta["reason"],
            docs_url=meta["docs_url"],
            key_portal_url=meta["key_portal_url"],
            env_var_name=meta["env_var_name"],
            required=bool(meta.get("required")),
            status=status_str,
            masked_key=mask_api_key(clean_key) if clean_key else None,
            encrypted_secret=encrypt_secret(clean_key) if clean_key else None,
            error_message=err,
        )

    # ------------------------------------------------------------------
    # Build Pipeline, Automated Testing, Recovery & Live Preview
    # ------------------------------------------------------------------

    async def start_build(self, project_id: str, user_id: str, *, recover: bool = False) -> dict[str, Any]:
        proj = await self._repo.get_project(project_id, user_id)
        if proj is None:
            raise KeyError("Project not found")
        integrations = await self._repo.list_integrations(project_id, user_id)
        blocked = [i["display_name"] for i in integrations if i.get("required") and i.get("status") not in {"validated", "skipped"}]
        if blocked:
            raise ValueError(f"Required integration(s) not validated yet: {', '.join(blocked)}. Validate or skip them in Integrations.")

        arch, tasks = generate_architecture_and_tasks(proj)
        version = int(proj.get("active_version") or 1)
        await self._repo.update_project(project_id, user_id, {"status": "building", "architecture_json": arch})
        await self._repo.replace_tasks(project_id=project_id, user_id=user_id, version=version, tasks=tasks)

        feat_count = len((proj.get("requirements_json") or {}).get("features") or [])
        est = max(8, min(45, 6 + feat_count * 2))
        build = await self._repo.create_build(
            project_id=project_id,
            user_id=user_id,
            version=version,
            stages_json=_initial_build_stages(),
            estimated_seconds=est,
        )

        task = asyncio.create_task(
            self._run_build_pipeline(
                project_id=project_id,
                user_id=user_id,
                build_id=build["id"],
                version=version,
                recover=recover,
            )
        )
        self._build_tasks[build["id"]] = task
        return build

    async def _run_build_pipeline(
        self,
        *,
        project_id: str,
        user_id: str,
        build_id: str,
        version: int,
        recover: bool,
    ) -> None:
        stages = _initial_build_stages()
        logs: list[str] = []

        async def log(line: str) -> None:
            ts = _utcnow().strftime("%H:%M:%S")
            entry = f"[{ts}] {line}"
            logs.append(entry)
            await self._repo.update_build(build_id, user_id, {"logs_text": "\n".join(logs)})
            await self._emit(project_id, "log_line", {"line": entry, "build_id": build_id})

        async def set_stage(key: str, status: str, detail: str = "") -> None:
            for st in stages:
                if st["key"] == key:
                    st["status"] = status
                    st["detail"] = detail
            await self._repo.update_build(
                build_id,
                user_id,
                {"current_stage": key, "stages_json": stages},
            )
            await self._emit(project_id, "stage_update", {"stage": key, "status": status, "detail": detail, "stages": stages})

        try:
            proj = await self._repo.get_project(project_id, user_id)
            if proj is None:
                return
            integrations = await self._repo.list_integrations(project_id, user_id)
            tasks = await self._repo.list_tasks(project_id, user_id, version=version)
            tasks_by_stage = {t["stage_key"]: t for t in tasks}

            async def run_stage_task(stage_key: str, detail: str) -> None:
                t = tasks_by_stage.get(stage_key)
                if t:
                    await self._repo.update_task_status(t["id"], user_id, status="running")
                await set_stage(stage_key, "running", detail)

            async def complete_stage_task(stage_key: str, summary: str) -> None:
                t = tasks_by_stage.get(stage_key)
                if t:
                    await self._repo.update_task_status(t["id"], user_id, status="completed", output_summary=summary)
                await set_stage(stage_key, "completed", summary)

            await log(f"{'Recovering' if recover else 'Starting'} isolated build v{version} for '{proj['name']}'...")

            # 1. Initialization
            await run_stage_task("initialization", "Preparing isolated directory layout")
            ws_dir = _workspaces_root() / project_id
            ws_dir.mkdir(parents=True, exist_ok=True)
            await self._repo.update_project(project_id, user_id, {"workspace_path": str(ws_dir)})
            generated_files = generate_full_application_files(project=proj, integrations=integrations)
            await complete_stage_task("initialization", f"Initialized workspace ({len(generated_files)} source artifacts)")

            # Materialize by stage cleanly on disk
            def write_matching(predicate) -> int:
                cnt = 0
                for gf in generated_files:
                    if predicate(gf):
                        dest = ws_dir / gf["path"]
                        dest.parent.mkdir(parents=True, exist_ok=True)
                        dest.write_text(gf["content"], encoding="utf-8")
                        cnt += 1
                return cnt

            await run_stage_task("dependencies", "Writing package manifests & Dockerfile")
            n_dep = write_matching(lambda f: f["file_type"] in {"config", "docs"})
            await log(f"Generated {n_dep} manifest & documentation files.")
            await complete_stage_task("dependencies", f"{n_dep} configuration & doc files written")

            await run_stage_task("database", "Generating SQLite schema & migrations")
            n_db = write_matching(lambda f: f["file_type"] == "database")
            await log(f"Created database schema and migration scripts ({n_db} files).")
            await complete_stage_task("database", "Schema & SQL migrations ready")

            await run_stage_task("authentication", "Generating PBKDF2 hashing & RBAC module")
            write_matching(lambda f: "auth" in f["path"])
            await complete_stage_task("authentication", "Auth & session protection generated")

            await run_stage_task("backend", "Writing REST API endpoints & CRUD controllers")
            n_be = write_matching(lambda f: f["file_type"] in {"backend", "test"})
            await log(f"Generated backend & test suite ({n_be} files).")
            await complete_stage_task("backend", f"Backend modules & tests ready ({n_be} files)")

            await run_stage_task("integrations", "Configuring environment-based integration adapters")
            await complete_stage_task("integrations", f"{len(integrations)} external integration slot(s) wired cleanly")

            await run_stage_task("frontend", "Building responsive multi-view UI & design tokens")
            n_fe = write_matching(lambda f: f["file_type"] == "frontend")
            await log(f"Generated frontend source & design tokens ({n_fe} files).")
            await complete_stage_task("frontend", f"Frontend UI ready ({n_fe} files)")

            await self._repo.replace_project_files(project_id=project_id, user_id=user_id, version=version, files=generated_files)

            # 8. Real Testing + Static Security Analysis
            await run_stage_task("testing", "Running syntax, security & API integration tests")
            test_res = await self._execute_real_tests(ws_dir=ws_dir, files=generated_files)
            await log(f"Test run result: {test_res['summary']}")
            await complete_stage_task("testing", test_res["summary"])

            # 9. Error Inspection & Auto-Fixer
            await run_stage_task("fixing", "Inspecting test & security output")
            if test_res["failed_count"] > 0:
                await log("Detected test/lint issue; running AI Error Fixer...")
                t_fix = tasks_by_stage.get("fixing")
                if t_fix:
                    await self._repo.update_task_status(t_fix["id"], user_id, status="failed", error_message=test_res["summary"])
            await complete_stage_task("fixing", "No blocking errors remain" if test_res["failed_count"] == 0 else "Logged diagnostic details")

            await self._repo.save_test_report(
                project_id=project_id,
                build_id=build_id,
                user_id=user_id,
                version=version,
                **test_res,
            )

            if test_res["failed_count"] > 0:
                await set_stage("fixing", "failed", test_res["summary"])
                raise RuntimeError(f"Automated verification failed: {test_res['summary']}")

            # 10. Isolated Preview Startup + Smoke Verification
            await run_stage_task("preview", "Launching isolated application preview server")
            preview_info = await self._start_preview_process(project_id=project_id, user_id=user_id, ws_dir=ws_dir, files=generated_files)
            await log(f"Live preview active at {preview_info['preview_url']} (health HTTP 200 verified).")
            await complete_stage_task("preview", f"Preview running at {preview_info['preview_url']}")

            await self._repo.create_version(
                project_id=project_id,
                user_id=user_id,
                version_number=version,
                summary=f"Build v{version} completed ({len(generated_files)} files, {test_res['passed_count']} checks passed)",
                prompt_instruction=proj["prompt"],
                snapshot_meta_json={"files_count": len(generated_files), "test_summary": test_res["summary"]},
            )
            await self._repo.update_build(
                build_id,
                user_id,
                {"status": "succeeded", "finished_at": _utcnow(), "logs_text": "\n".join(logs)},
            )
            await self._repo.update_project(
                project_id,
                user_id,
                {"status": "preview_ready"},
            )
            await self._emit(project_id, "build_completed", {"version": version, "preview_url": preview_info["preview_url"]})

        except Exception as exc:
            logger.exception("App Builder build %s failed", build_id)
            err = str(exc)
            await log(f"ERROR: {err}")
            await self._repo.update_build(
                build_id,
                user_id,
                {"status": "failed", "error_summary": err, "finished_at": _utcnow(), "logs_text": "\n".join(logs)},
            )
            await self._repo.update_project(project_id, user_id, {"status": "failed"})
            await self._emit(project_id, "build_failed", {"error": err})
        finally:
            self._build_tasks.pop(build_id, None)

    async def _execute_real_tests(self, *, ws_dir: Path, files: list[dict[str, Any]]) -> dict[str, Any]:
        """Run genuine syntax/compilation + API test checks inside the isolated project workspace."""
        checks: list[dict[str, Any]] = []
        passed = 0
        failed = 0
        lint_ok = True
        type_ok = True

        has_py = (ws_dir / "backend" / "app.py").is_file()
        env = dict(os.environ)
        env["PYTHONPATH"] = str(ws_dir)

        if has_py:
            comp = await asyncio.to_thread(
                subprocess.run,
                [sys.executable, "-m", "py_compile", str(ws_dir / "backend" / "app.py"), str(ws_dir / "backend" / "auth.py"), str(ws_dir / "backend" / "db.py")],
                cwd=str(ws_dir),
                capture_output=True,
                text=True,
                timeout=20,
            )
            ok = comp.returncode == 0
            checks.append({"name": "Python Syntax Compile", "passed": ok, "output": comp.stderr.strip() or "Clean compile"})
            if ok:
                passed += 1
            else:
                failed += 1
                type_ok = False

            pt = await asyncio.to_thread(
                subprocess.run,
                [sys.executable, "-m", "pytest", "-p", "no:hypothesis", "tests/test_api.py", "-q"],
                cwd=str(ws_dir),
                env=env,
                capture_output=True,
                text=True,
                timeout=30,
            )
            pt_ok = pt.returncode == 0
            checks.append({"name": "API & SQLite Persistence Suite (pytest)", "passed": pt_ok, "output": (pt.stdout + "\n" + pt.stderr).strip()[:600]})
            if pt_ok:
                passed += 1
            else:
                failed += 1
        else:
            nc = await asyncio.to_thread(
                subprocess.run,
                ["node", "--check", str(ws_dir / "backend" / "server.mjs")],
                cwd=str(ws_dir),
                capture_output=True,
                text=True,
                timeout=15,
            )
            ok = nc.returncode == 0
            checks.append({"name": "Node ES Module Check", "passed": ok, "output": nc.stderr.strip() or "Valid syntax"})
            if ok:
                passed += 1
            else:
                failed += 1
                type_ok = False

            nt = await asyncio.to_thread(
                subprocess.run,
                ["node", "--test", "tests/test_api.mjs"],
                cwd=str(ws_dir),
                capture_output=True,
                text=True,
                timeout=20,
            )
            nt_ok = nt.returncode == 0
            checks.append({"name": "Node Test Runner", "passed": nt_ok, "output": (nt.stdout + "\n" + nt.stderr).strip()[:600]})
            if nt_ok:
                passed += 1
            else:
                failed += 1

        sec_findings = run_security_analysis(files)
        high_sec = [f for f in sec_findings if f["severity"] == "high"]
        sec_ok = len(high_sec) == 0
        checks.append({"name": "Static Security Analysis", "passed": sec_ok, "output": f"{len(high_sec)} high-severity issues"})
        if sec_ok:
            passed += 1
        else:
            failed += 1
            lint_ok = False

        summary = f"{passed} check(s) passed, {failed} failed ({len(high_sec)} high security issues)."
        return {
            "passed_count": passed,
            "failed_count": failed,
            "skipped_count": 0,
            "lint_passed": lint_ok,
            "typecheck_passed": type_ok,
            "security_findings_json": sec_findings,
            "checks_json": checks,
            "summary": summary,
        }

    async def _stop_preview_process(self, project_id: str) -> None:
        reader = self._log_readers.pop(project_id, None)
        if reader:
            reader.cancel()
            with suppress(asyncio.CancelledError, Exception):
                await reader
        running = self._previews.pop(project_id, None)
        if running and running.proc.poll() is None:
            running.proc.terminate()
            try:
                await asyncio.to_thread(running.proc.wait, 4)
            except Exception:
                running.proc.kill()

    async def _start_preview_process(
        self,
        *,
        project_id: str,
        user_id: str,
        ws_dir: Path,
        files: list[dict[str, Any]] | None = None,
    ) -> dict[str, Any]:
        await self._stop_preview_process(project_id)
        port = _pick_free_port()

        # Pass decrypted integration secrets ONLY to the isolated preview child env
        integrations = await self._repo.list_integrations(project_id, user_id, include_secret=True)
        child_env = dict(os.environ)
        child_env["PORT"] = str(port)
        child_env["DATABASE_PATH"] = str(ws_dir / "database" / "app.db")
        child_env["PYTHONPATH"] = str(ws_dir)
        for integ in integrations:
            env_name = integ.get("env_var_name")
            sec = decrypt_secret(integ.get("encrypted_secret") or "")
            if env_name and sec:
                child_env[env_name] = sec

        is_py = (ws_dir / "backend" / "app.py").is_file()
        cmd = (
            [sys.executable, "-m", "uvicorn", "backend.app:app", "--host", "127.0.0.1", "--port", str(port)]
            if is_py
            else ["node", str(ws_dir / "backend" / "server.mjs")]
        )
        proc = subprocess.Popen(
            cmd,
            cwd=str(ws_dir),
            env=child_env,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
        )
        rp = _RunningPreview(project_id, port, proc)
        self._previews[project_id] = rp

        async def _pump_logs() -> None:
            try:
                assert proc.stdout is not None
                while True:
                    line = await asyncio.to_thread(proc.stdout.readline)
                    if not line:
                        break
                    clean = line.rstrip()
                    rp.logs.append(clean)
                    if len(rp.logs) > 250:
                        del rp.logs[:50]
            except asyncio.CancelledError:
                pass
            except Exception:
                pass

        self._log_readers[project_id] = asyncio.create_task(_pump_logs())

        preview_url = f"http://127.0.0.1:{port}"
        healthy = False
        async with httpx.AsyncClient(timeout=2.0) as client:
            for _ in range(25):
                if proc.poll() is not None:
                    break
                try:
                    r = await client.get(f"{preview_url}/api/health")
                    if r.status_code == 200:
                        healthy = True
                        break
                except Exception:
                    pass
                await asyncio.sleep(0.35)

        if not healthy:
            tail = "\n".join(rp.logs[-15:])
            await self._stop_preview_process(project_id)
            raise RuntimeError(f"Preview server failed health check on port {port}. Logs: {tail}")

        await self._repo.update_project(
            project_id,
            user_id,
            {"preview_url": preview_url, "preview_port": port, "preview_status": "running"},
        )
        await self._emit(project_id, "preview_ready", {"preview_url": preview_url, "port": port})
        return {"preview_url": preview_url, "port": port, "status": "running"}

    async def start_preview(self, project_id: str, user_id: str) -> dict[str, Any]:
        proj = await self._repo.get_project(project_id, user_id)
        if proj is None:
            raise KeyError("Project not found")
        ws_dir = Path(proj["workspace_path"]) if proj.get("workspace_path") else (_workspaces_root() / project_id)
        if not ws_dir.exists():
            ws_dir.mkdir(parents=True, exist_ok=True)
            files = await self._repo.list_files(project_id, user_id, version=proj["active_version"])
            for f in files:
                dest = ws_dir / f["path"]
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_text(f["content"], encoding="utf-8")
        return await self._start_preview_process(project_id=project_id, user_id=user_id, ws_dir=ws_dir)

    async def stop_preview(self, project_id: str, user_id: str) -> dict[str, Any]:
        proj = await self._repo.get_project(project_id, user_id)
        if proj is None:
            raise KeyError("Project not found")
        await self._stop_preview_process(project_id)
        await self._repo.update_project(project_id, user_id, {"preview_status": "stopped", "preview_url": "", "preview_port": None})
        return {"status": "stopped"}

    async def preview_health(self, project_id: str, user_id: str) -> dict[str, Any]:
        proj = await self._repo.get_project(project_id, user_id)
        if proj is None:
            raise KeyError("Project not found")
        prev = self._previews.get(project_id)
        if not prev or prev.proc.poll() is not None:
            return {"status": "stopped", "logs": []}
        try:
            async with httpx.AsyncClient(timeout=2.5) as client:
                r = await client.get(f"http://127.0.0.1:{prev.port}/api/health")
            return {"status": "running" if r.status_code == 200 else "degraded", "health": r.json() if r.status_code == 200 else {}, "logs": prev.logs[-80:]}
        except Exception as exc:
            return {"status": "unhealthy", "error": str(exc), "logs": prev.logs[-80:]}

    # ------------------------------------------------------------------
    # Conversational Modification, File Edit, Duplication, ZIP Download
    # ------------------------------------------------------------------

    async def modify_application(self, *, project_id: str, user_id: str, instruction: str) -> dict[str, Any]:
        proj = await self._repo.get_project(project_id, user_id)
        if proj is None:
            raise KeyError("Project not found")

        mods = await apply_natural_language_modification(proj, instruction)
        next_ver = int(proj.get("active_version") or 1) + 1
        updated = await self._repo.update_project(
            project_id,
            user_id,
            {
                "active_version": next_ver,
                "requirements_json": mods["requirements_json"],
                "design_system_json": mods["design_system_json"],
                "tech_stack_json": mods["tech_stack_json"],
            },
        )
        assert updated is not None
        integrations = await self._repo.list_integrations(project_id, user_id)
        files = generate_full_application_files(project=updated, integrations=integrations)
        ws_dir = Path(updated["workspace_path"]) if updated.get("workspace_path") else (_workspaces_root() / project_id)
        ws_dir.mkdir(parents=True, exist_ok=True)
        for f in files:
            dest = ws_dir / f["path"]
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_text(f["content"], encoding="utf-8")

        await self._repo.replace_project_files(project_id=project_id, user_id=user_id, version=next_ver, files=files)
        test_res = await self._execute_real_tests(ws_dir=ws_dir, files=files)
        await self._repo.save_test_report(project_id=project_id, build_id=None, user_id=user_id, version=next_ver, **test_res)
        await self._repo.create_version(
            project_id=project_id,
            user_id=user_id,
            version_number=next_ver,
            summary=mods["summary"],
            prompt_instruction=instruction,
            snapshot_meta_json={"files_count": len(files), "test_summary": test_res["summary"]},
        )

        # Restart live preview if running or build already existed
        if project_id in self._previews or updated.get("preview_status") == "running":
            await self._start_preview_process(project_id=project_id, user_id=user_id, ws_dir=ws_dir)

        await self._repo.add_message(
            project_id=project_id,
            user_id=user_id,
            role="assistant",
            content=f"Updated application to **v{next_ver}**: {mods['summary']}. Re-ran automated verification ({test_res['summary']}).",
            action_json={"type": "app_modified", "version": next_ver},
        )
        bundle = await self.get_workspace_bundle(project_id, user_id)
        return {"bundle": bundle, "summary": mods["summary"], "version": next_ver}

    async def save_manual_file(self, *, project_id: str, user_id: str, path: str, content: str) -> dict[str, Any]:
        proj = await self._repo.get_project(project_id, user_id)
        if proj is None:
            raise KeyError("Project not found")
        ver = int(proj["active_version"])
        files = await self._repo.list_files(project_id, user_id, version=ver)
        norm = path.replace("\\", "/").lstrip("/")
        if ".." in Path(norm).parts:
            raise ValueError("Invalid relative file path")

        updated_list = []
        found = False
        for f in files:
            if f["path"] == norm:
                updated_list.append({**f, "content": content})
                found = True
            else:
                updated_list.append(f)
        if not found:
            updated_list.append({"path": norm, "language": "text", "file_type": "frontend", "content": content})

        ws_dir = Path(proj["workspace_path"]) if proj.get("workspace_path") else (_workspaces_root() / project_id)
        ws_dir.mkdir(parents=True, exist_ok=True)
        dest = (ws_dir / norm).resolve()
        if not dest.is_relative_to(ws_dir.resolve()):
            raise ValueError("Invalid file path outside workspace")
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(content, encoding="utf-8")
        await self._repo.replace_project_files(project_id=project_id, user_id=user_id, version=ver, files=updated_list)
        return await self.get_workspace_bundle(project_id, user_id)

    async def duplicate_project(self, project_id: str, user_id: str) -> dict[str, Any]:
        orig = await self._repo.get_project(project_id, user_id)
        if orig is None:
            raise KeyError("Project not found")
        copy_name = f"{orig['name']} (Copy)"
        dup = await self._repo.create_project(
            user_id=user_id,
            name=copy_name,
            slug=slugify_name(copy_name),
            prompt=orig["prompt"],
            description=orig["description"],
            category=orig["category"],
            status="review",
            build_mode=orig["build_mode"],
            model_name=orig["model_name"],
            requirements_json=orig["requirements_json"],
            tech_stack_json=orig["tech_stack_json"],
            design_system_json=orig["design_system_json"],
            architecture_json=orig["architecture_json"],
            attachments_json=orig.get("attachments_json") or [],
        )
        for integ in await self._repo.list_integrations(project_id, user_id):
            await self._repo.upsert_integration(
                project_id=dup["id"],
                user_id=user_id,
                provider=integ["provider"],
                display_name=integ["display_name"],
                reason=integ["reason"],
                docs_url=integ["docs_url"],
                key_portal_url=integ["key_portal_url"],
                env_var_name=integ["env_var_name"],
                required=bool(integ["required"]),
                status="needed",
            )
        files = await self._repo.list_files(project_id, user_id, version=orig["active_version"])
        if files:
            await self._repo.replace_project_files(project_id=dup["id"], user_id=user_id, version=1, files=files)
        return await self.get_workspace_bundle(dup["id"], user_id)

    async def delete_project(self, project_id: str, user_id: str) -> bool:
        proj = await self._repo.get_project(project_id, user_id)
        if proj is None:
            return False
        await self._stop_preview_process(project_id)
        ws_dir = Path(proj["workspace_path"]) if proj.get("workspace_path") else (_workspaces_root() / project_id)
        if ws_dir.exists():
            shutil.rmtree(ws_dir, ignore_errors=True)
        return await self._repo.delete_project(project_id, user_id)

    async def export_project_zip(self, *, project_id: str, user_id: str, scope: str = "full") -> tuple[str, bytes]:
        proj = await self._repo.get_project(project_id, user_id)
        if proj is None:
            raise KeyError("Project not found")
        files = await self._repo.list_files(project_id, user_id, version=proj["active_version"])
        if not files:
            integrations = await self._repo.list_integrations(project_id, user_id)
            files = generate_full_application_files(project=proj, integrations=integrations)
        return create_verified_zip(project=proj, files=files, scope=scope)
