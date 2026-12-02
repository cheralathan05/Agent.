"""Command, Test, Build, Approval, and Multi-Project Batch Execution Service."""

from __future__ import annotations

import asyncio
import uuid
from datetime import UTC, datetime
from typing import Any

from app.gateway.dev_automation.agent_hub import AgentConnectionHub
from app.gateway.dev_automation.device_service import DeviceService
from app.gateway.dev_automation.git_service import GitService
from app.gateway.dev_automation.security import classify_command, redact_secrets
from deerflow.persistence.dev_automation import DevAutomationRepository


class ExecutionService:
    """Executes allowlisted/approved commands, tests, builds, and multi-project batches."""

    def __init__(
        self,
        repo: DevAutomationRepository,
        hub: AgentConnectionHub,
        device_service: DeviceService,
        git_service: GitService,
    ) -> None:
        self._repo = repo
        self._hub = hub
        self._devices = device_service
        self._git = git_service
        self._active_tasks: dict[str, asyncio.Task[Any]] = {}

    async def run_command(
        self,
        *,
        user_id: str,
        project_id: str,
        command: str,
        kind: str = "command",
        trigger: str = "manual",
        title: str | None = None,
        timeout_seconds: int = 300,
        batch_id: str | None = None,
        automation_id: str | None = None,
        idempotency_key: str | None = None,
        bypass_approval: bool = False,
    ) -> dict[str, Any]:
        if idempotency_key:
            existing = await self._repo.find_execution_by_idempotency(user_id, idempotency_key)
            if existing is not None:
                return {"execution": existing, "requires_approval": existing["status"] == "awaiting_approval"}

        project = await self._repo.get_project(project_id, user_id)
        if project is None:
            raise KeyError("Project not found")

        is_valid, requires_approval, reason = classify_command(
            command,
            scripts=project.get("scripts_json") or {},
        )
        if not is_valid:
            raise ValueError(reason)

        device = await self._devices.resolve_online_device(user_id, project.get("device_id"))

        if requires_approval and not bypass_approval:
            execution = await self._repo.create_execution(
                user_id=user_id,
                data={
                    "project_id": project_id,
                    "device_id": device["id"],
                    "automation_id": automation_id,
                    "batch_id": batch_id,
                    "kind": kind,
                    "trigger": trigger,
                    "title": title or f"{kind.title()}: {command[:60]}",
                    "command": command,
                    "status": "awaiting_approval",
                    "idempotency_key": idempotency_key,
                    "metadata_json": {"reason": reason, "timeout_seconds": timeout_seconds},
                },
            )
            approval = await self._repo.create_approval(
                user_id=user_id,
                data={
                    "execution_id": execution["id"],
                    "project_id": project_id,
                    "action_type": kind,
                    "summary": f"Approve command on {project['display_name']}: {command[:120]}",
                    "command_preview": command,
                },
            )
            await self._repo.create_notification(
                user_id=user_id,
                project_id=project_id,
                execution_id=execution["id"],
                category="approval_required",
                severity="warning",
                title=f"Approval required on {project['display_name']}",
                message=reason,
            )
            return {"execution": execution, "approval": approval, "requires_approval": True}

        started = datetime.now(UTC)
        execution = await self._repo.create_execution(
            user_id=user_id,
            data={
                "project_id": project_id,
                "device_id": device["id"],
                "automation_id": automation_id,
                "batch_id": batch_id,
                "kind": kind,
                "trigger": trigger,
                "title": title or f"{kind.title()}: {command[:60]}",
                "command": command,
                "status": "running",
                "idempotency_key": idempotency_key,
                "started_at": started,
            },
        )
        await self._hub.publish_ui_event(
            user_id,
            "execution_update",
            {"execution": execution},
        )
        completed = await self._dispatch_command(
            execution=execution,
            project=project,
            device_id=device["id"],
            user_id=user_id,
            command=command,
            timeout_seconds=timeout_seconds,
            kind=kind,
        )
        return {"execution": completed, "requires_approval": False}

    async def _dispatch_command(
        self,
        *,
        execution: dict[str, Any],
        project: dict[str, Any],
        device_id: str,
        user_id: str,
        command: str,
        timeout_seconds: int,
        kind: str,
        approved: bool = False,
    ) -> dict[str, Any]:
        started = datetime.now(UTC)
        try:
            res = await self._hub.send_rpc(
                device_id=device_id,
                user_id=user_id,
                method="run_command",
                params={
                    "execution_id": execution["id"],
                    "path": project["local_path"],
                    "command": command,
                    "timeout_seconds": timeout_seconds,
                    "approved": approved,
                },
                timeout=float(timeout_seconds + 15),
            )
            finished = datetime.now(UTC)
            duration_ms = int((finished - started).total_seconds() * 1000)
            exit_code = int(res.get("exit_code", 1))
            output = redact_secrets(str(res.get("output") or ""))
            cancelled = bool(res.get("cancelled", False))
            status = "cancelled" if cancelled else ("succeeded" if exit_code == 0 else "failed")
            error_text = None if status == "succeeded" else redact_secrets(str(res.get("error") or ""))
            if status == "failed" and not error_text:
                error_text = f"Process exited with code {exit_code}."

            updated = await self._repo.update_execution(
                execution["id"],
                user_id,
                {
                    "status": status,
                    "exit_code": exit_code,
                    "output": output,
                    "error": error_text,
                    "finished_at": finished,
                    "duration_ms": duration_ms,
                },
            )
            await self._repo.record_audit(
                user_id=user_id,
                device_id=device_id,
                action=f"execution_{kind}_{status}",
                resource_type="execution",
                resource_id=execution["id"],
                details={"project_id": project["id"], "command": command, "exit_code": exit_code},
            )
            if status == "failed" and kind in {"test", "build", "lint", "typecheck"}:
                await self._repo.create_notification(
                    user_id=user_id,
                    project_id=project["id"],
                    execution_id=execution["id"],
                    category=f"{kind}_failure",
                    severity="error",
                    title=f"{kind.title()} failed on {project['display_name']}",
                    message=error_text or f"Exited with status {exit_code}",
                )
            await self._hub.publish_ui_event(
                user_id,
                "execution_update",
                {"execution": updated},
            )
            assert updated is not None
            return updated
        except Exception as exc:
            finished = datetime.now(UTC)
            duration_ms = int((finished - started).total_seconds() * 1000)
            err = redact_secrets(str(exc))
            updated = await self._repo.update_execution(
                execution["id"],
                user_id,
                {
                    "status": "failed",
                    "exit_code": 1,
                    "error": err,
                    "finished_at": finished,
                    "duration_ms": duration_ms,
                },
            )
            await self._hub.publish_ui_event(user_id, "execution_update", {"execution": updated})
            assert updated is not None
            return updated

    async def cancel_execution(self, *, execution_id: str, user_id: str) -> dict[str, Any]:
        execution = await self._repo.get_execution(execution_id, user_id)
        if execution is None:
            raise KeyError("Execution not found")
        if execution["status"] in {"succeeded", "failed", "cancelled"}:
            return execution
        device_id = execution.get("device_id")
        if device_id and self._hub.is_device_online(device_id):
            try:
                await self._hub.send_rpc(
                    device_id=device_id,
                    user_id=user_id,
                    method="cancel_execution",
                    params={"execution_id": execution_id},
                    timeout=10.0,
                )
            except Exception:
                pass
        updated = await self._repo.update_execution(
            execution_id,
            user_id,
            {
                "status": "cancelled",
                "finished_at": datetime.now(UTC),
                "error": "Cancelled by user",
            },
        )
        assert updated is not None
        await self._hub.publish_ui_event(user_id, "execution_update", {"execution": updated})
        return updated

    async def resolve_approval(
        self,
        *,
        approval_id: str,
        user_id: str,
        decision: str,
    ) -> dict[str, Any]:
        if decision not in {"approved", "rejected"}:
            raise ValueError("Decision must be 'approved' or 'rejected'")
        approval = await self._repo.decide_approval(approval_id, user_id, decision=decision)
        if approval is None:
            raise KeyError("Pending approval not found")
        execution = await self._repo.get_execution(approval["execution_id"], user_id)
        if execution is None:
            raise KeyError("Associated execution not found")

        if decision == "rejected":
            updated = await self._repo.update_execution(
                execution["id"],
                user_id,
                {
                    "status": "cancelled",
                    "finished_at": datetime.now(UTC),
                    "error": "Rejected by user",
                },
            )
            return {"approval": approval, "execution": updated}

        # Approved: execute the pending action with bypass_approval=True
        if approval["action_type"] == "git_push":
            project_id = execution["project_id"]
            params = (execution.get("metadata_json") or {}).get("params") or {}
            res = await self._git.mutate_git(
                project_id=project_id,
                user_id=user_id,
                op="push",
                params=params,
                trigger=execution.get("trigger", "manual"),
                bypass_push_approval=True,
            )
            await self._repo.update_execution(
                execution["id"],
                user_id,
                {
                    "status": (res.get("execution") or {}).get("status", "succeeded"),
                    "output": (res.get("execution") or {}).get("output", ""),
                    "error": (res.get("execution") or {}).get("error"),
                    "finished_at": datetime.now(UTC),
                },
            )
            return {"approval": approval, "execution": res.get("execution")}

        project = await self._repo.get_project(execution["project_id"], user_id)
        if project is None:
            raise KeyError("Project not found")
        device = await self._devices.resolve_online_device(user_id, execution.get("device_id") or project.get("device_id"))
        await self._repo.update_execution(
            execution["id"],
            user_id,
            {"status": "running", "started_at": datetime.now(UTC)},
        )
        timeout_seconds = int((execution.get("metadata_json") or {}).get("timeout_seconds", 300))
        completed = await self._dispatch_command(
            execution=execution,
            project=project,
            device_id=device["id"],
            user_id=user_id,
            command=execution["command"],
            timeout_seconds=timeout_seconds,
            kind=execution["kind"],
            approved=True,
        )
        return {"approval": approval, "execution": completed}

    async def run_multi_project_batch(
        self,
        *,
        user_id: str,
        project_ids: list[str],
        operation: str,
        command: str | None = None,
        mode: str = "sequential",
        concurrency: int = 3,
    ) -> dict[str, Any]:
        if not project_ids:
            raise ValueError("Select at least one project.")
        batch_id = uuid.uuid4().hex
        bounded_concurrency = max(1, min(concurrency, 8))

        async def _execute_one(pid: str) -> dict[str, Any]:
            proj = await self._repo.get_project(pid, user_id)
            if proj is None:
                return {"project_id": pid, "status": "failed", "error": "Project not found"}
            try:
                if operation == "git_status":
                    res = await self._git.read_git(project_id=pid, user_id=user_id, op="status")
                    return {"project_id": pid, "project_name": proj["display_name"], "status": "succeeded", "result": res}
                if operation == "git_fetch":
                    res = await self._git.mutate_git(project_id=pid, user_id=user_id, op="fetch", trigger="multi_project")
                    return {
                        "project_id": pid,
                        "project_name": proj["display_name"],
                        "status": (res.get("execution") or {}).get("status", "failed"),
                        "execution": res.get("execution"),
                    }
                if operation in {"test", "build", "lint", "typecheck"}:
                    scripts = proj.get("scripts_json") or {}
                    cmd = command or _infer_project_command(proj, operation, scripts)
                    if not cmd:
                        return {
                            "project_id": pid,
                            "project_name": proj["display_name"],
                            "status": "failed",
                            "error": f"No {operation} script or command detected for {proj['display_name']}.",
                        }
                    res = await self.run_command(
                        user_id=user_id,
                        project_id=pid,
                        command=cmd,
                        kind=operation,
                        trigger="multi_project",
                        batch_id=batch_id,
                    )
                    return {
                        "project_id": pid,
                        "project_name": proj["display_name"],
                        "status": res["execution"]["status"],
                        "execution": res["execution"],
                    }
                if operation == "health_check":
                    res = await self._git.read_git(project_id=pid, user_id=user_id, op="status")
                    return {
                        "project_id": pid,
                        "project_name": proj["display_name"],
                        "status": "succeeded",
                        "result": {
                            "branch": res.get("branch"),
                            "dirty_files": len(res.get("files") or []),
                            "conflicts": len(res.get("conflicts") or []),
                            "languages": proj.get("languages_json") or [],
                        },
                    }
                if operation == "command":
                    if not command:
                        raise ValueError("Command text is required for multi-project command execution.")
                    res = await self.run_command(
                        user_id=user_id,
                        project_id=pid,
                        command=command,
                        kind="command",
                        trigger="multi_project",
                        batch_id=batch_id,
                    )
                    return {
                        "project_id": pid,
                        "project_name": proj["display_name"],
                        "status": res["execution"]["status"],
                        "execution": res["execution"],
                    }
                raise ValueError(f"Unsupported batch operation '{operation}'.")
            except Exception as exc:
                return {
                    "project_id": pid,
                    "project_name": proj["display_name"],
                    "status": "failed",
                    "error": redact_secrets(str(exc)),
                }

        results: list[dict[str, Any]]
        if mode == "parallel":
            sem = asyncio.Semaphore(bounded_concurrency)

            async def _guarded(pid: str) -> dict[str, Any]:
                async with sem:
                    return await _execute_one(pid)

            results = list(await asyncio.gather(*(_guarded(pid) for pid in project_ids)))
        else:
            results = []
            for pid in project_ids:
                results.append(await _execute_one(pid))

        succeeded = sum(1 for r in results if r["status"] == "succeeded")
        failed = sum(1 for r in results if r["status"] == "failed")
        awaiting_approval = sum(1 for r in results if r["status"] == "awaiting_approval")
        return {
            "batch_id": batch_id,
            "operation": operation,
            "mode": mode,
            "summary": {
                "total": len(results),
                "succeeded": succeeded,
                "failed": failed,
                "awaiting_approval": awaiting_approval,
            },
            "results": results,
        }


def _infer_project_command(project: dict[str, Any], kind: str, scripts: dict[str, Any]) -> str | None:
    """Resolve an actual detected script command for test/build/lint/typecheck without inventing scripts."""
    pm_list = project.get("package_managers_json") or []
    pm = pm_list[0] if pm_list else "npm"
    if kind in scripts and pm in {"npm", "pnpm", "yarn"}:
        return f"{pm} run {kind}"
    if kind == "test":
        if "test:unit" in scripts and pm in {"npm", "pnpm", "yarn"}:
            return f"{pm} run test:unit"
        if "pytest" in scripts:
            return str(scripts["pytest"])
        if "Python" in (project.get("languages_json") or []):
            return "pytest"
    if kind in {"lint", "typecheck", "build"} and kind in scripts:
        return str(scripts[kind]) if str(scripts[kind]).startswith(("pytest", "ruff", "mypy", "mvn", "gradle", "cargo", "go ")) else f"{pm} run {kind}"
    return None
