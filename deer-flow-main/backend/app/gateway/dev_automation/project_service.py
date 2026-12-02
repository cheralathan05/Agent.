"""Project registration, real Local Agent directory inspection, and VS Code integration."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from app.gateway.dev_automation.agent_hub import AgentConnectionHub
from app.gateway.dev_automation.device_service import DeviceService
from app.gateway.dev_automation.security import normalize_and_validate_project_path
from deerflow.persistence.dev_automation import DevAutomationRepository


class ProjectService:
    """Manages local software projects inspected through the user's Windows Local Agent."""

    def __init__(
        self,
        repo: DevAutomationRepository,
        hub: AgentConnectionHub,
        device_service: DeviceService,
    ) -> None:
        self._repo = repo
        self._hub = hub
        self._devices = device_service

    async def register_project(
        self,
        *,
        user_id: str,
        local_path: str,
        device_id: str | None = None,
        display_name: str | None = None,
    ) -> dict[str, Any]:
        validated_path = normalize_and_validate_project_path(local_path)
        device = await self._devices.resolve_online_device(user_id, device_id)
        inspection = await self._hub.send_rpc(
            device_id=device["id"],
            user_id=user_id,
            method="inspect_directory",
            params={"path": validated_path},
            timeout=30.0,
        )
        project = await self._repo.upsert_project(
            user_id=user_id,
            device_id=device["id"],
            name=str(inspection.get("name") or "project"),
            display_name=(display_name or inspection.get("name") or "project"),
            local_path=str(inspection.get("path") or validated_path),
            is_git_repo=bool(inspection.get("is_git_repo", False)),
            default_branch=inspection.get("default_branch"),
            current_branch=inspection.get("current_branch"),
            git_remote_url=inspection.get("git_remote_url"),
            languages=list(inspection.get("languages") or []),
            frameworks=list(inspection.get("frameworks") or []),
            package_managers=list(inspection.get("package_managers") or []),
            scripts=dict(inspection.get("scripts") or {}),
            dependencies=list(inspection.get("dependencies") or []),
            git_summary=dict(inspection.get("git_summary") or {}),
        )
        await self._repo.record_audit(
            user_id=user_id,
            device_id=device["id"],
            action="project_registered",
            resource_type="project",
            resource_id=project["id"],
            details={"path": project["local_path"], "is_git_repo": project["is_git_repo"]},
        )
        return project

    async def refresh_project(self, *, project_id: str, user_id: str) -> dict[str, Any]:
        project = await self._repo.get_project(project_id, user_id)
        if project is None:
            raise KeyError("Project not found")
        device = await self._devices.resolve_online_device(user_id, project.get("device_id"))
        inspection = await self._hub.send_rpc(
            device_id=device["id"],
            user_id=user_id,
            method="inspect_directory",
            params={"path": project["local_path"]},
            timeout=30.0,
        )
        updated = await self._repo.update_project(
            project_id,
            user_id,
            device_id=device["id"],
            is_git_repo=bool(inspection.get("is_git_repo", False)),
            default_branch=inspection.get("default_branch"),
            current_branch=inspection.get("current_branch"),
            git_remote_url=inspection.get("git_remote_url"),
            languages=list(inspection.get("languages") or []),
            frameworks=list(inspection.get("frameworks") or []),
            package_managers=list(inspection.get("package_managers") or []),
            scripts=dict(inspection.get("scripts") or {}),
            dependencies=list(inspection.get("dependencies") or []),
            git_summary=dict(inspection.get("git_summary") or {}),
            last_inspected_at=datetime.now(UTC),
        )
        assert updated is not None
        return updated

    async def open_in_tool(self, *, project_id: str, user_id: str, target: str) -> dict[str, Any]:
        if target not in {"vscode", "folder", "terminal"}:
            raise ValueError("Invalid launch target; must be 'vscode', 'folder', or 'terminal'.")
        project = await self._repo.get_project(project_id, user_id)
        if project is None:
            raise KeyError("Project not found")
        device = await self._devices.resolve_online_device(user_id, project.get("device_id"))
        result = await self._hub.send_rpc(
            device_id=device["id"],
            user_id=user_id,
            method="open_local_target",
            params={"path": project["local_path"], "target": target},
            timeout=15.0,
        )
        await self._repo.record_audit(
            user_id=user_id,
            device_id=device["id"],
            action=f"project_open_{target}",
            resource_type="project",
            resource_id=project_id,
        )
        return result
