"""Real Git management routed through the user's paired Local Agent."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from app.gateway.dev_automation.agent_hub import AgentConnectionHub
from app.gateway.dev_automation.device_service import DeviceService
from app.gateway.dev_automation.security import is_sensitive_file_path, redact_secrets
from deerflow.persistence.dev_automation import DevAutomationRepository


class GitService:
    """Executes real Git operations on local projects and persists execution/audit logs."""

    def __init__(
        self,
        repo: DevAutomationRepository,
        hub: AgentConnectionHub,
        device_service: DeviceService,
    ) -> None:
        self._repo = repo
        self._hub = hub
        self._devices = device_service

    async def _project_and_device(self, project_id: str, user_id: str) -> tuple[dict[str, Any], dict[str, Any]]:
        project = await self._repo.get_project(project_id, user_id)
        if project is None:
            raise KeyError("Project not found")
        device = await self._devices.resolve_online_device(user_id, project.get("device_id"))
        return project, device

    async def read_git(
        self,
        *,
        project_id: str,
        user_id: str,
        op: str,
        params: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        project, device = await self._project_and_device(project_id, user_id)
        if not project.get("is_git_repo"):
            raise ValueError(f"'{project['display_name']}' is not a Git repository.")
        res = await self._hub.send_rpc(
            device_id=device["id"],
            user_id=user_id,
            method="git_op",
            params={"path": project["local_path"], "op": op, **(params or {})},
            timeout=30.0,
        )
        if op == "status":
            await self._repo.update_project(
                project_id,
                user_id,
                current_branch=res.get("branch") or project.get("current_branch"),
                git_summary={
                    "branch": res.get("branch"),
                    "ahead": res.get("ahead", 0),
                    "behind": res.get("behind", 0),
                    "dirty_count": len(res.get("files") or []),
                    "has_conflicts": bool(res.get("conflicts")),
                },
                last_inspected_at=datetime.now(UTC),
            )
            if res.get("conflicts"):
                await self._repo.create_notification(
                    user_id=user_id,
                    project_id=project_id,
                    category="merge_conflict",
                    severity="warning",
                    title=f"Merge conflicts detected in {project['display_name']}",
                    message=f"{len(res['conflicts'])} file(s) have unresolved conflicts.",
                )
        return res

    async def mutate_git(
        self,
        *,
        project_id: str,
        user_id: str,
        op: str,
        params: dict[str, Any] | None = None,
        trigger: str = "manual",
        bypass_push_approval: bool = False,
    ) -> dict[str, Any]:
        project, device = await self._project_and_device(project_id, user_id)
        if not project.get("is_git_repo"):
            raise ValueError(f"'{project['display_name']}' is not a Git repository.")
        started = datetime.now(UTC)

        # Enforce Git push approval policy if configured
        if op == "push" and not bypass_push_approval:
            cfg = await self._repo.get_git_config(project_id, user_id)
            branch = str((params or {}).get("branch") or project.get("current_branch") or "")
            protected = set((cfg or {}).get("protected_branches_json") or [])
            if (cfg and cfg.get("require_approval_for_push")) or branch in protected:
                execution = await self._repo.create_execution(
                    user_id=user_id,
                    data={
                        "project_id": project_id,
                        "device_id": device["id"],
                        "kind": "git",
                        "trigger": trigger,
                        "title": f"Git push ({project['display_name']})",
                        "command": f"git push {(params or {}).get('remote', 'origin')} {branch}".strip(),
                        "status": "awaiting_approval",
                        "metadata_json": {"op": "push", "params": params or {}},
                    },
                )
                approval = await self._repo.create_approval(
                    user_id=user_id,
                    data={
                        "execution_id": execution["id"],
                        "project_id": project_id,
                        "action_type": "git_push",
                        "summary": f"Approve git push on {project['display_name']} ({branch or 'current branch'})",
                        "command_preview": execution["command"],
                    },
                )
                await self._repo.create_notification(
                    user_id=user_id,
                    project_id=project_id,
                    execution_id=execution["id"],
                    category="approval_required",
                    severity="warning",
                    title=f"Approval needed: git push on {project['display_name']}",
                    message=execution["command"],
                )
                return {"execution": execution, "approval": approval, "requires_approval": True}

        execution = await self._repo.create_execution(
            user_id=user_id,
            data={
                "project_id": project_id,
                "device_id": device["id"],
                "kind": "git",
                "trigger": trigger,
                "title": f"Git {op} ({project['display_name']})",
                "command": f"git {op}",
                "status": "running",
                "started_at": started,
                "metadata_json": {"op": op, "params": params or {}},
            },
        )

        try:
            res = await self._hub.send_rpc(
                device_id=device["id"],
                user_id=user_id,
                method="git_op",
                params={"path": project["local_path"], "op": op, **(params or {})},
                timeout=60.0,
            )
            finished = datetime.now(UTC)
            duration_ms = int((finished - started).total_seconds() * 1000)
            output = redact_secrets(str(res.get("output") or ""))
            commit_hash = res.get("commit_hash")
            ok = bool(res.get("ok", True))

            updated_exec = await self._repo.update_execution(
                execution["id"],
                user_id,
                {
                    "status": "succeeded" if ok else "failed",
                    "exit_code": 0 if ok else int(res.get("exit_code", 1)),
                    "commit_hash": commit_hash,
                    "output": output,
                    "error": None if ok else redact_secrets(str(res.get("error") or output.strip() or "Git command failed")),
                    "finished_at": finished,
                    "duration_ms": duration_ms,
                },
            )
            if op in {"checkout", "create_branch", "pull", "commit"}:
                await self.read_git(project_id=project_id, user_id=user_id, op="status")

            await self._repo.record_audit(
                user_id=user_id,
                device_id=device["id"],
                action=f"git_{op}",
                resource_type="project",
                resource_id=project_id,
                details={"ok": ok, "commit_hash": commit_hash},
            )

            if op in {"commit", "push", "pull"}:
                await self._repo.create_notification(
                    user_id=user_id,
                    project_id=project_id,
                    execution_id=execution["id"],
                    category=f"git_{op}_{'success' if ok else 'failure'}",
                    severity="success" if ok else "error",
                    title=f"Git {op} {'succeeded' if ok else 'failed'} on {project['display_name']}",
                    message=f"Commit {commit_hash}" if commit_hash else (output[:240] or (updated_exec or {}).get("error") or ""),
                )

            return {"execution": updated_exec, "result": res, "requires_approval": False}
        except Exception as exc:
            finished = datetime.now(UTC)
            duration_ms = int((finished - started).total_seconds() * 1000)
            err_text = redact_secrets(str(exc))
            updated_exec = await self._repo.update_execution(
                execution["id"],
                user_id,
                {
                    "status": "failed",
                    "exit_code": 1,
                    "error": err_text,
                    "finished_at": finished,
                    "duration_ms": duration_ms,
                },
            )
            await self._repo.create_notification(
                user_id=user_id,
                project_id=project_id,
                execution_id=execution["id"],
                category=f"git_{op}_failure",
                severity="error",
                title=f"Git {op} failed on {project['display_name']}",
                message=err_text,
            )
            return {"execution": updated_exec, "error": err_text, "requires_approval": False}

    async def safe_commit_changes(
        self,
        *,
        project_id: str,
        user_id: str,
        message: str | None = None,
        trigger: str = "workflow",
        auto_stage: bool = True,
        stage_all_safe: bool = False,
        default_template: str = "chore(workflow): automated commit",
    ) -> dict[str, Any]:
        """Inspect status, safely exclude sensitive files, optionally stage, and commit only when changes exist."""
        project = await self._repo.get_project(project_id, user_id)
        if project is None:
            raise KeyError("Project not found")
        if not project.get("is_git_repo"):
            raise ValueError(f"'{project['display_name']}' is not a Git repository.")

        status_res = await self.read_git(project_id=project_id, user_id=user_id, op="status")
        git_cfg = await self._repo.get_git_config(project_id, user_id)
        excluded = (git_cfg or {}).get("excluded_paths_json") or []
        all_files = status_res.get("files") or []
        staged_files = [f for f in all_files if f.get("staged")]
        safe_dirty_files = [
            f for f in all_files if not is_sensitive_file_path(str(f.get("path", "")), excluded)
        ]

        if not staged_files and (not auto_stage or not safe_dirty_files):
            note = (
                "No code changes to commit (working tree clean)."
                if auto_stage
                else "No staged changes ready to commit."
            )
            await self._repo.create_notification(
                user_id=user_id,
                project_id=project_id,
                category="git_commit_skipped",
                severity="warning",
                title=f"No changes to commit on {project['display_name']}",
                message=note,
            )
            return {
                "ok": True,
                "skipped_clean": True,
                "commit_hash": None,
                "execution": None,
                "output": note,
                "error": None,
            }

        if safe_dirty_files and (stage_all_safe or (auto_stage and not staged_files)):
            safe_paths = [str(f["path"]) for f in safe_dirty_files]
            stage_res = await self.mutate_git(
                project_id=project_id,
                user_id=user_id,
                op="stage",
                params={"files": safe_paths},
                trigger=trigger,
            )
            stage_exec = stage_res.get("execution") or {}
            if stage_exec.get("status") != "succeeded":
                return {
                    "ok": False,
                    "skipped_clean": False,
                    "commit_hash": None,
                    "execution": stage_exec,
                    "output": stage_exec.get("output") or "",
                    "error": stage_exec.get("error") or "Failed to stage safe files before commit.",
                }

        template = (
            str(message).strip()
            if message and str(message).strip()
            else ((git_cfg or {}).get("commit_template") or default_template)
        )
        resolved_msg = (
            template.replace("{project}", project["display_name"]).replace("{date}", datetime.now(UTC).strftime("%Y-%m-%d"))
        )
        commit_res = await self.mutate_git(
            project_id=project_id,
            user_id=user_id,
            op="commit",
            params={"message": resolved_msg},
            trigger=trigger,
        )
        commit_exec = commit_res.get("execution") or {}
        ok = commit_exec.get("status") == "succeeded"
        return {
            "ok": ok,
            "skipped_clean": False,
            "commit_hash": commit_exec.get("commit_hash"),
            "execution": commit_exec,
            "output": commit_exec.get("output") or "",
            "error": commit_exec.get("error"),
        }
