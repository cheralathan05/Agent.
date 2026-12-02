"""Async SQLAlchemy repository for MONOLITH Developer Automation."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import and_, delete, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from deerflow.persistence.dev_automation.model import (
    DevApprovalRequestRow,
    DevAuditLogRow,
    DevAutomationRow,
    DevDevicePairingRow,
    DevDeviceRow,
    DevExecutionRow,
    DevGitConfigRow,
    DevGitHubConnectionRow,
    DevGitHubRepositoryRow,
    DevNotificationRow,
    DevProjectRow,
    DevWorkflowRow,
    DevWorkflowStepRow,
)
from deerflow.utils.time import coerce_iso


def _new_id() -> str:
    return uuid.uuid4().hex


def _utcnow() -> datetime:
    return datetime.now(UTC)


def _serialize_row(row: Any, *, exclude: set[str] | None = None) -> dict[str, Any]:
    raw = row.to_dict(exclude=exclude)
    for key, val in list(raw.items()):
        if isinstance(val, datetime):
            raw[key] = coerce_iso(val)
    return raw


class DevAutomationRepository:
    """User-scoped persistence repository for all MONOLITH developer automation entities."""

    def __init__(self, session_factory: async_sessionmaker[AsyncSession]) -> None:
        self._sf = session_factory

    # ------------------------------------------------------------------
    # Audit Log
    # ------------------------------------------------------------------
    async def record_audit(
        self,
        *,
        user_id: str,
        action: str,
        resource_type: str,
        resource_id: str = "",
        device_id: str | None = None,
        details: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        async with self._sf() as session:
            row = DevAuditLogRow(
                id=_new_id(),
                user_id=user_id,
                device_id=device_id,
                action=action,
                resource_type=resource_type,
                resource_id=resource_id,
                details_json=details or {},
            )
            session.add(row)
            await session.commit()
            await session.refresh(row)
            return _serialize_row(row)

    async def list_audit_logs(self, user_id: str, *, limit: int = 50, offset: int = 0) -> list[dict[str, Any]]:
        async with self._sf() as session:
            stmt = (
                select(DevAuditLogRow)
                .where(DevAuditLogRow.user_id == user_id)
                .order_by(DevAuditLogRow.created_at.desc())
                .offset(offset)
                .limit(limit)
            )
            rows = (await session.execute(stmt)).scalars().all()
            return [_serialize_row(r) for r in rows]

    # ------------------------------------------------------------------
    # Devices & Pairing
    # ------------------------------------------------------------------
    async def create_pairing(
        self,
        *,
        user_id: str,
        pairing_code_hash: str,
        device_name: str,
        expires_at: datetime,
    ) -> dict[str, Any]:
        async with self._sf() as session:
            row = DevDevicePairingRow(
                id=_new_id(),
                user_id=user_id,
                pairing_code_hash=pairing_code_hash,
                device_name=device_name,
                expires_at=expires_at,
            )
            session.add(row)
            await session.commit()
            await session.refresh(row)
            return _serialize_row(row, exclude={"pairing_code_hash"})

    async def complete_pairing(
        self,
        *,
        pairing_code_hash: str,
        device_token_hash: str,
        token_expires_at: datetime,
        hostname: str,
        os_version: str,
        agent_version: str,
        capabilities: dict[str, Any],
        device_name_override: str | None = None,
    ) -> dict[str, Any] | None:
        now = _utcnow()
        async with self._sf() as session:
            pairing = (
                await session.execute(
                    select(DevDevicePairingRow).where(
                        DevDevicePairingRow.pairing_code_hash == pairing_code_hash,
                        DevDevicePairingRow.consumed_at.is_(None),
                    )
                )
            ).scalar_one_or_none()
            if pairing is None:
                return None
            exp = pairing.expires_at
            if exp.tzinfo is None:
                exp = exp.replace(tzinfo=UTC)
            if exp <= now:
                return None

            device_id = _new_id()
            device = DevDeviceRow(
                id=device_id,
                user_id=pairing.user_id,
                name=(device_name_override or pairing.device_name or hostname or "Windows Workstation")[:128],
                hostname=hostname[:255],
                os_version=os_version[:128],
                agent_version=agent_version[:32],
                token_hash=device_token_hash,
                token_expires_at=token_expires_at,
                status="online",
                capabilities_json=capabilities or {},
                last_heartbeat_at=now,
            )
            session.add(device)
            await session.flush()
            pairing.consumed_at = now
            pairing.device_id = device_id
            await session.commit()
            await session.refresh(device)
            return _serialize_row(device, exclude={"token_hash", "previous_token_hash"})

    async def authenticate_device_by_token_hash(self, token_hash: str) -> dict[str, Any] | None:
        now = _utcnow()
        async with self._sf() as session:
            row = (
                await session.execute(
                    select(DevDeviceRow).where(
                        DevDeviceRow.token_hash == token_hash,
                        DevDeviceRow.status != "revoked",
                    )
                )
            ).scalar_one_or_none()
            if row is None:
                return None
            if row.token_expires_at is not None:
                exp = row.token_expires_at
                if exp.tzinfo is None:
                    exp = exp.replace(tzinfo=UTC)
                if exp <= now and row.token_hash == token_hash:
                    return None
            return _serialize_row(row, exclude={"token_hash", "previous_token_hash"})

    async def rotate_device_token(
        self,
        *,
        device_id: str,
        user_id: str,
        new_token_hash: str,
        new_expires_at: datetime,
    ) -> dict[str, Any] | None:
        async with self._sf() as session:
            row = (
                await session.execute(
                    select(DevDeviceRow).where(
                        DevDeviceRow.id == device_id,
                        DevDeviceRow.user_id == user_id,
                        DevDeviceRow.status != "revoked",
                    )
                )
            ).scalar_one_or_none()
            if row is None:
                return None
            row.previous_token_hash = None
            row.token_hash = new_token_hash
            row.token_expires_at = new_expires_at
            await session.commit()
            await session.refresh(row)
            return _serialize_row(row, exclude={"token_hash", "previous_token_hash"})

    async def list_devices(self, user_id: str) -> list[dict[str, Any]]:
        async with self._sf() as session:
            rows = (
                await session.execute(
                    select(DevDeviceRow)
                    .where(DevDeviceRow.user_id == user_id)
                    .order_by(DevDeviceRow.created_at.desc())
                )
            ).scalars().all()
            return [_serialize_row(r, exclude={"token_hash", "previous_token_hash"}) for r in rows]

    async def upsert_local_host_device(
        self,
        *,
        user_id: str,
        hostname: str,
        os_version: str,
        agent_version: str,
        capabilities: dict[str, Any],
        token_hash: str,
    ) -> dict[str, Any]:
        now = _utcnow()
        async with self._sf() as session:
            rows = (
                await session.execute(
                    select(DevDeviceRow).where(
                        DevDeviceRow.user_id == user_id,
                        DevDeviceRow.hostname == hostname[:255],
                        DevDeviceRow.status != "revoked",
                    )
                )
            ).scalars().all()
            row = next(
                (r for r in rows if (r.capabilities_json or {}).get("mode") == "local_host_bridge"),
                None,
            )
            if row is None:
                row = DevDeviceRow(
                    id=_new_id(),
                    user_id=user_id,
                    name=f"{hostname} (Auto Local Host)"[:128],
                    hostname=hostname[:255],
                    os_version=os_version[:128],
                    agent_version=agent_version[:32],
                    token_hash=token_hash,
                    token_expires_at=None,
                    status="online",
                    capabilities_json=capabilities,
                    last_heartbeat_at=now,
                )
                session.add(row)
            else:
                row.os_version = os_version[:128]
                row.agent_version = agent_version[:32]
                row.capabilities_json = capabilities
                row.status = "online"
                row.last_heartbeat_at = now
            await session.commit()
            await session.refresh(row)
            return _serialize_row(row, exclude={"token_hash", "previous_token_hash"})

    async def get_device(self, device_id: str, user_id: str) -> dict[str, Any] | None:
        async with self._sf() as session:
            row = (
                await session.execute(
                    select(DevDeviceRow).where(
                        DevDeviceRow.id == device_id,
                        DevDeviceRow.user_id == user_id,
                    )
                )
            ).scalar_one_or_none()
            return _serialize_row(row, exclude={"token_hash", "previous_token_hash"}) if row else None

    async def update_device_status(
        self,
        *,
        device_id: str,
        user_id: str,
        status: str,
        capabilities: dict[str, Any] | None = None,
        hostname: str | None = None,
        os_version: str | None = None,
        agent_version: str | None = None,
    ) -> dict[str, Any] | None:
        async with self._sf() as session:
            row = (
                await session.execute(
                    select(DevDeviceRow).where(
                        DevDeviceRow.id == device_id,
                        DevDeviceRow.user_id == user_id,
                    )
                )
            ).scalar_one_or_none()
            if row is None:
                return None
            if row.status == "revoked" and status != "revoked":
                return None
            row.status = status
            if status == "online":
                row.last_heartbeat_at = _utcnow()
            if capabilities is not None:
                row.capabilities_json = capabilities
            if hostname:
                row.hostname = hostname[:255]
            if os_version:
                row.os_version = os_version[:128]
            if agent_version:
                row.agent_version = agent_version[:32]
            await session.commit()
            await session.refresh(row)
            return _serialize_row(row, exclude={"token_hash", "previous_token_hash"})

    async def mark_all_devices_offline(self) -> None:
        async with self._sf() as session:
            await session.execute(
                update(DevDeviceRow)
                .where(DevDeviceRow.status == "online")
                .values(status="offline")
            )
            await session.commit()

    async def delete_or_revoke_device(self, device_id: str, user_id: str) -> bool:
        async with self._sf() as session:
            row = (
                await session.execute(
                    select(DevDeviceRow).where(
                        DevDeviceRow.id == device_id,
                        DevDeviceRow.user_id == user_id,
                    )
                )
            ).scalar_one_or_none()
            if row is None:
                return False
            await session.delete(row)
            await session.commit()
            return True

    # ------------------------------------------------------------------
    # Projects & Git Config
    # ------------------------------------------------------------------
    async def upsert_project(
        self,
        *,
        user_id: str,
        device_id: str | None,
        name: str,
        display_name: str,
        local_path: str,
        is_git_repo: bool,
        default_branch: str | None,
        current_branch: str | None,
        git_remote_url: str | None,
        languages: list[str],
        frameworks: list[str],
        package_managers: list[str],
        scripts: dict[str, Any],
        dependencies: list[dict[str, Any] | str],
        git_summary: dict[str, Any],
    ) -> dict[str, Any]:
        now = _utcnow()
        async with self._sf() as session:
            existing = (
                await session.execute(
                    select(DevProjectRow).where(
                        DevProjectRow.user_id == user_id,
                        DevProjectRow.device_id == device_id,
                        DevProjectRow.local_path == local_path,
                    )
                )
            ).scalar_one_or_none()

            if existing is None:
                row = DevProjectRow(
                    id=_new_id(),
                    user_id=user_id,
                    device_id=device_id,
                    name=name[:128],
                    display_name=(display_name or name)[:128],
                    local_path=local_path[:1024],
                    status="active",
                    is_git_repo=is_git_repo,
                    default_branch=default_branch,
                    current_branch=current_branch,
                    git_remote_url=git_remote_url,
                    languages_json=languages,
                    frameworks_json=frameworks,
                    package_managers_json=package_managers,
                    scripts_json=scripts,
                    dependencies_json=dependencies,
                    git_summary_json=git_summary,
                    last_inspected_at=now,
                )
                session.add(row)
                await session.flush()
                session.add(DevGitConfigRow(project_id=row.id, user_id=user_id))
            else:
                row = existing
                row.name = name[:128]
                if display_name:
                    row.display_name = display_name[:128]
                row.is_git_repo = is_git_repo
                row.default_branch = default_branch
                row.current_branch = current_branch
                row.git_remote_url = git_remote_url
                row.languages_json = languages
                row.frameworks_json = frameworks
                row.package_managers_json = package_managers
                row.scripts_json = scripts
                row.dependencies_json = dependencies
                row.git_summary_json = git_summary
                row.last_inspected_at = now
                row.status = "active"
            await session.commit()
            await session.refresh(row)
            return _serialize_row(row)

    async def list_projects(
        self,
        user_id: str,
        *,
        status: str | None = None,
        search: str | None = None,
        language: str | None = None,
        sort: str = "updated_desc",
    ) -> list[dict[str, Any]]:
        async with self._sf() as session:
            stmt = select(DevProjectRow).where(DevProjectRow.user_id == user_id)
            if status and status != "all":
                stmt = stmt.where(DevProjectRow.status == status)
            if sort == "name_asc":
                stmt = stmt.order_by(DevProjectRow.display_name.asc())
            elif sort == "created_desc":
                stmt = stmt.order_by(DevProjectRow.created_at.desc())
            else:
                stmt = stmt.order_by(DevProjectRow.updated_at.desc())

            rows = (await session.execute(stmt)).scalars().all()
            results = [_serialize_row(r) for r in rows]
            if search:
                needle = search.strip().lower()
                results = [
                    p
                    for p in results
                    if needle in p["display_name"].lower()
                    or needle in p["name"].lower()
                    or needle in p["local_path"].lower()
                ]
            if language:
                lang = language.strip().lower()
                results = [
                    p
                    for p in results
                    if any(str(item).lower() == lang for item in (p.get("languages_json") or []))
                ]
            return results

    async def get_project(self, project_id: str, user_id: str) -> dict[str, Any] | None:
        async with self._sf() as session:
            row = (
                await session.execute(
                    select(DevProjectRow).where(
                        DevProjectRow.id == project_id,
                        DevProjectRow.user_id == user_id,
                    )
                )
            ).scalar_one_or_none()
            return _serialize_row(row) if row else None

    async def update_project(
        self,
        project_id: str,
        user_id: str,
        *,
        display_name: str | None = None,
        status: str | None = None,
        device_id: str | None = None,
        is_git_repo: bool | None = None,
        default_branch: str | None = None,
        current_branch: str | None = None,
        git_remote_url: str | None = None,
        languages: list[str] | None = None,
        frameworks: list[str] | None = None,
        package_managers: list[str] | None = None,
        scripts: dict[str, Any] | None = None,
        dependencies: list[Any] | None = None,
        git_summary: dict[str, Any] | None = None,
        last_inspected_at: datetime | None = None,
    ) -> dict[str, Any] | None:
        async with self._sf() as session:
            row = (
                await session.execute(
                    select(DevProjectRow).where(
                        DevProjectRow.id == project_id,
                        DevProjectRow.user_id == user_id,
                    )
                )
            ).scalar_one_or_none()
            if row is None:
                return None
            if display_name is not None:
                row.display_name = display_name[:128]
            if status is not None:
                row.status = status
            if device_id is not None:
                row.device_id = device_id
            if is_git_repo is not None:
                row.is_git_repo = is_git_repo
            if default_branch is not None:
                row.default_branch = default_branch
            if current_branch is not None:
                row.current_branch = current_branch
            if git_remote_url is not None:
                row.git_remote_url = git_remote_url
            if languages is not None:
                row.languages_json = languages
            if frameworks is not None:
                row.frameworks_json = frameworks
            if package_managers is not None:
                row.package_managers_json = package_managers
            if scripts is not None:
                row.scripts_json = scripts
            if dependencies is not None:
                row.dependencies_json = dependencies
            if git_summary is not None:
                row.git_summary_json = git_summary
            if last_inspected_at is not None:
                row.last_inspected_at = last_inspected_at
            await session.commit()
            await session.refresh(row)
            return _serialize_row(row)

    async def delete_project(self, project_id: str, user_id: str) -> bool:
        async with self._sf() as session:
            row = (
                await session.execute(
                    select(DevProjectRow).where(
                        DevProjectRow.id == project_id,
                        DevProjectRow.user_id == user_id,
                    )
                )
            ).scalar_one_or_none()
            if row is None:
                return False
            await session.delete(row)
            await session.commit()
            return True

    async def get_git_config(self, project_id: str, user_id: str) -> dict[str, Any] | None:
        async with self._sf() as session:
            proj = (
                await session.execute(
                    select(DevProjectRow.id).where(
                        DevProjectRow.id == project_id,
                        DevProjectRow.user_id == user_id,
                    )
                )
            ).scalar_one_or_none()
            if proj is None:
                return None
            row = (
                await session.execute(
                    select(DevGitConfigRow).where(
                        DevGitConfigRow.project_id == project_id,
                        DevGitConfigRow.user_id == user_id,
                    )
                )
            ).scalar_one_or_none()
            if row is None:
                row = DevGitConfigRow(project_id=project_id, user_id=user_id)
                session.add(row)
                await session.commit()
                await session.refresh(row)
            return _serialize_row(row)

    async def update_git_config(
        self,
        project_id: str,
        user_id: str,
        updates: dict[str, Any],
    ) -> dict[str, Any] | None:
        async with self._sf() as session:
            proj = (
                await session.execute(
                    select(DevProjectRow.id).where(
                        DevProjectRow.id == project_id,
                        DevProjectRow.user_id == user_id,
                    )
                )
            ).scalar_one_or_none()
            if proj is None:
                return None
            row = (
                await session.execute(
                    select(DevGitConfigRow).where(
                        DevGitConfigRow.project_id == project_id,
                        DevGitConfigRow.user_id == user_id,
                    )
                )
            ).scalar_one_or_none()
            if row is None:
                row = DevGitConfigRow(project_id=project_id, user_id=user_id)
                session.add(row)
            allowed = {
                "auto_commit_enabled",
                "auto_push_enabled",
                "require_approval_for_push",
                "protected_branches_json",
                "excluded_paths_json",
                "commit_template",
            }
            for key, val in updates.items():
                if key in allowed and val is not None:
                    setattr(row, key, val)
            await session.commit()
            await session.refresh(row)
            return _serialize_row(row)

    # ------------------------------------------------------------------
    # GitHub Connection & Repositories
    # ------------------------------------------------------------------
    async def upsert_github_connection(
        self,
        *,
        user_id: str,
        github_user_id: str,
        username: str,
        avatar_url: str | None,
        scopes: list[str],
        encrypted_access_token: str,
        token_type: str = "bearer",
    ) -> dict[str, Any]:
        now = _utcnow()
        async with self._sf() as session:
            row = (
                await session.execute(
                    select(DevGitHubConnectionRow).where(DevGitHubConnectionRow.user_id == user_id)
                )
            ).scalar_one_or_none()
            if row is None:
                row = DevGitHubConnectionRow(
                    id=_new_id(),
                    user_id=user_id,
                    github_user_id=github_user_id,
                    username=username,
                    avatar_url=avatar_url,
                    scopes_json=scopes,
                    encrypted_access_token=encrypted_access_token,
                    token_type=token_type,
                    status="connected",
                    last_error=None,
                    last_verified_at=now,
                )
                session.add(row)
            else:
                row.github_user_id = github_user_id
                row.username = username
                row.avatar_url = avatar_url
                row.scopes_json = scopes
                row.encrypted_access_token = encrypted_access_token
                row.token_type = token_type
                row.status = "connected"
                row.last_error = None
                row.last_verified_at = now
            await session.commit()
            await session.refresh(row)
            return _serialize_row(row, exclude={"encrypted_access_token"})

    async def get_github_connection(self, user_id: str, *, include_token: bool = False) -> dict[str, Any] | None:
        async with self._sf() as session:
            row = (
                await session.execute(
                    select(DevGitHubConnectionRow).where(DevGitHubConnectionRow.user_id == user_id)
                )
            ).scalar_one_or_none()
            if row is None:
                return None
            return _serialize_row(row, exclude=set() if include_token else {"encrypted_access_token"})

    async def mark_github_connection_status(self, user_id: str, *, status: str, last_error: str | None) -> None:
        async with self._sf() as session:
            await session.execute(
                update(DevGitHubConnectionRow)
                .where(DevGitHubConnectionRow.user_id == user_id)
                .values(status=status, last_error=last_error)
            )
            await session.commit()

    async def delete_github_connection(self, user_id: str) -> bool:
        async with self._sf() as session:
            row = (
                await session.execute(
                    select(DevGitHubConnectionRow).where(DevGitHubConnectionRow.user_id == user_id)
                )
            ).scalar_one_or_none()
            if row is None:
                return False
            await session.delete(row)
            await session.commit()
            return True

    async def sync_github_repositories(
        self,
        *,
        user_id: str,
        connection_id: str,
        repos: list[dict[str, Any]],
    ) -> list[dict[str, Any]]:
        now = _utcnow()
        async with self._sf() as session:
            existing_rows = (
                await session.execute(
                    select(DevGitHubRepositoryRow).where(DevGitHubRepositoryRow.user_id == user_id)
                )
            ).scalars().all()
            by_name = {r.full_name: r for r in existing_rows}

            for item in repos:
                full_name = str(item["full_name"])
                row = by_name.get(full_name)
                if row is None:
                    row = DevGitHubRepositoryRow(
                        id=_new_id(),
                        user_id=user_id,
                        connection_id=connection_id,
                        github_repo_id=str(item.get("id", "")),
                        full_name=full_name,
                        html_url=str(item.get("html_url", "")),
                        default_branch=str(item.get("default_branch") or "main"),
                        private=bool(item.get("private", False)),
                        open_prs_count=int(item.get("open_prs_count", 0)),
                        open_issues_count=int(item.get("open_issues_count", 0)),
                        last_synced_at=now,
                    )
                    session.add(row)
                else:
                    row.connection_id = connection_id
                    row.html_url = str(item.get("html_url", row.html_url))
                    row.default_branch = str(item.get("default_branch") or row.default_branch)
                    row.private = bool(item.get("private", row.private))
                    row.open_issues_count = int(item.get("open_issues_count", row.open_issues_count))
                    row.last_synced_at = now
            await session.commit()

            all_rows = (
                await session.execute(
                    select(DevGitHubRepositoryRow)
                    .where(DevGitHubRepositoryRow.user_id == user_id)
                    .order_by(DevGitHubRepositoryRow.full_name.asc())
                )
            ).scalars().all()
            return [_serialize_row(r) for r in all_rows]

    async def list_github_repositories(self, user_id: str) -> list[dict[str, Any]]:
        async with self._sf() as session:
            rows = (
                await session.execute(
                    select(DevGitHubRepositoryRow)
                    .where(DevGitHubRepositoryRow.user_id == user_id)
                    .order_by(DevGitHubRepositoryRow.full_name.asc())
                )
            ).scalars().all()
            return [_serialize_row(r) for r in rows]

    async def link_github_repository(self, repo_id: str, user_id: str, project_id: str | None) -> dict[str, Any] | None:
        async with self._sf() as session:
            if project_id is not None:
                proj = (
                    await session.execute(
                        select(DevProjectRow.id).where(
                            DevProjectRow.id == project_id,
                            DevProjectRow.user_id == user_id,
                        )
                    )
                ).scalar_one_or_none()
                if proj is None:
                    return None
            row = (
                await session.execute(
                    select(DevGitHubRepositoryRow).where(
                        DevGitHubRepositoryRow.id == repo_id,
                        DevGitHubRepositoryRow.user_id == user_id,
                    )
                )
            ).scalar_one_or_none()
            if row is None:
                return None
            row.project_id = project_id
            await session.commit()
            await session.refresh(row)
            return _serialize_row(row)

    # ------------------------------------------------------------------
    # Automations
    # ------------------------------------------------------------------
    async def create_automation(self, *, user_id: str, data: dict[str, Any]) -> dict[str, Any] | None:
        async with self._sf() as session:
            proj = (
                await session.execute(
                    select(DevProjectRow.id).where(
                        DevProjectRow.id == data["project_id"],
                        DevProjectRow.user_id == user_id,
                    )
                )
            ).scalar_one_or_none()
            if proj is None:
                return None
            row = DevAutomationRow(
                id=_new_id(),
                user_id=user_id,
                project_id=data["project_id"],
                name=data["name"],
                description=data.get("description", ""),
                schedule_type=data.get("schedule_type", "daily"),
                schedule_spec=data.get("schedule_spec", "20:00"),
                timezone=data.get("timezone", "UTC"),
                commands_json=data.get("commands_json", []),
                git_policy_json=data.get("git_policy_json", {}),
                enabled=bool(data.get("enabled", True)),
                paused=bool(data.get("paused", False)),
                retry_max=int(data.get("retry_max", 1)),
                missed_policy=data.get("missed_policy", "run_once"),
                next_run_at=data.get("next_run_at"),
            )
            session.add(row)
            await session.commit()
            await session.refresh(row)
            return _serialize_row(row)

    async def list_automations(self, user_id: str, *, project_id: str | None = None) -> list[dict[str, Any]]:
        async with self._sf() as session:
            stmt = select(DevAutomationRow).where(DevAutomationRow.user_id == user_id)
            if project_id:
                stmt = stmt.where(DevAutomationRow.project_id == project_id)
            stmt = stmt.order_by(DevAutomationRow.created_at.desc())
            rows = (await session.execute(stmt)).scalars().all()
            return [_serialize_row(r) for r in rows]

    async def get_automation(self, automation_id: str, user_id: str) -> dict[str, Any] | None:
        async with self._sf() as session:
            row = (
                await session.execute(
                    select(DevAutomationRow).where(
                        DevAutomationRow.id == automation_id,
                        DevAutomationRow.user_id == user_id,
                    )
                )
            ).scalar_one_or_none()
            return _serialize_row(row) if row else None

    async def update_automation(self, automation_id: str, user_id: str, updates: dict[str, Any]) -> dict[str, Any] | None:
        async with self._sf() as session:
            row = (
                await session.execute(
                    select(DevAutomationRow).where(
                        DevAutomationRow.id == automation_id,
                        DevAutomationRow.user_id == user_id,
                    )
                )
            ).scalar_one_or_none()
            if row is None:
                return None
            allowed = {
                "name",
                "description",
                "schedule_type",
                "schedule_spec",
                "timezone",
                "commands_json",
                "git_policy_json",
                "enabled",
                "paused",
                "retry_max",
                "missed_policy",
                "next_run_at",
                "last_run_at",
                "last_status",
            }
            for k, v in updates.items():
                if k in allowed:
                    setattr(row, k, v)
            await session.commit()
            await session.refresh(row)
            return _serialize_row(row)

    async def delete_automation(self, automation_id: str, user_id: str) -> bool:
        async with self._sf() as session:
            row = (
                await session.execute(
                    select(DevAutomationRow).where(
                        DevAutomationRow.id == automation_id,
                        DevAutomationRow.user_id == user_id,
                    )
                )
            ).scalar_one_or_none()
            if row is None:
                return False
            await session.delete(row)
            await session.commit()
            return True

    async def list_due_automations(self, now: datetime) -> list[dict[str, Any]]:
        async with self._sf() as session:
            rows = (
                await session.execute(
                    select(DevAutomationRow).where(
                        DevAutomationRow.enabled.is_(True),
                        DevAutomationRow.paused.is_(False),
                        DevAutomationRow.next_run_at.is_not(None),
                        DevAutomationRow.next_run_at <= now,
                    )
                )
            ).scalars().all()
            return [_serialize_row(r) for r in rows]

    # ------------------------------------------------------------------
    # Workflows
    # ------------------------------------------------------------------
    async def create_workflow(self, *, user_id: str, data: dict[str, Any]) -> dict[str, Any]:
        async with self._sf() as session:
            row = DevWorkflowRow(
                id=_new_id(),
                user_id=user_id,
                project_id=data.get("project_id"),
                name=data["name"],
                description=data.get("description", ""),
                nodes_json=data.get("nodes_json", []),
                edges_json=data.get("edges_json", []),
                is_valid=bool(data.get("is_valid", True)),
                validation_errors_json=data.get("validation_errors_json", []),
                schedule_spec=data.get("schedule_spec"),
                enabled=bool(data.get("enabled", True)),
            )
            session.add(row)
            await session.commit()
            await session.refresh(row)
            return _serialize_row(row)

    async def list_workflows(self, user_id: str, *, project_id: str | None = None) -> list[dict[str, Any]]:
        async with self._sf() as session:
            stmt = select(DevWorkflowRow).where(DevWorkflowRow.user_id == user_id)
            if project_id:
                stmt = stmt.where(DevWorkflowRow.project_id == project_id)
            stmt = stmt.order_by(DevWorkflowRow.updated_at.desc())
            rows = (await session.execute(stmt)).scalars().all()
            return [_serialize_row(r) for r in rows]

    async def get_workflow(self, workflow_id: str, user_id: str) -> dict[str, Any] | None:
        async with self._sf() as session:
            row = (
                await session.execute(
                    select(DevWorkflowRow).where(
                        DevWorkflowRow.id == workflow_id,
                        DevWorkflowRow.user_id == user_id,
                    )
                )
            ).scalar_one_or_none()
            return _serialize_row(row) if row else None

    async def update_workflow(self, workflow_id: str, user_id: str, updates: dict[str, Any]) -> dict[str, Any] | None:
        async with self._sf() as session:
            row = (
                await session.execute(
                    select(DevWorkflowRow).where(
                        DevWorkflowRow.id == workflow_id,
                        DevWorkflowRow.user_id == user_id,
                    )
                )
            ).scalar_one_or_none()
            if row is None:
                return None
            allowed = {
                "project_id",
                "name",
                "description",
                "nodes_json",
                "edges_json",
                "is_valid",
                "validation_errors_json",
                "schedule_spec",
                "enabled",
            }
            for k, v in updates.items():
                if k in allowed:
                    setattr(row, k, v)
            await session.commit()
            await session.refresh(row)
            return _serialize_row(row)

    async def delete_workflow(self, workflow_id: str, user_id: str) -> bool:
        async with self._sf() as session:
            row = (
                await session.execute(
                    select(DevWorkflowRow).where(
                        DevWorkflowRow.id == workflow_id,
                        DevWorkflowRow.user_id == user_id,
                    )
                )
            ).scalar_one_or_none()
            if row is None:
                return False
            await session.delete(row)
            await session.commit()
            return True

    # ------------------------------------------------------------------
    # Executions & Workflow Steps
    # ------------------------------------------------------------------
    async def find_execution_by_idempotency(self, user_id: str, key: str) -> dict[str, Any] | None:
        async with self._sf() as session:
            row = (
                await session.execute(
                    select(DevExecutionRow).where(
                        DevExecutionRow.user_id == user_id,
                        DevExecutionRow.idempotency_key == key,
                    )
                )
            ).scalar_one_or_none()
            return _serialize_row(row) if row else None

    async def create_execution(self, *, user_id: str, data: dict[str, Any]) -> dict[str, Any]:
        async with self._sf() as session:
            row = DevExecutionRow(
                id=data.get("id") or _new_id(),
                user_id=user_id,
                project_id=data.get("project_id"),
                device_id=data.get("device_id"),
                automation_id=data.get("automation_id"),
                workflow_id=data.get("workflow_id"),
                batch_id=data.get("batch_id"),
                kind=data["kind"],
                trigger=data.get("trigger", "manual"),
                title=data["title"][:255],
                command=data.get("command", ""),
                status=data.get("status", "pending"),
                exit_code=data.get("exit_code"),
                commit_hash=data.get("commit_hash"),
                output=data.get("output", ""),
                error=data.get("error"),
                metadata_json=data.get("metadata_json", {}),
                idempotency_key=data.get("idempotency_key"),
                started_at=data.get("started_at"),
                finished_at=data.get("finished_at"),
                duration_ms=data.get("duration_ms"),
            )
            session.add(row)
            await session.commit()
            await session.refresh(row)
            return _serialize_row(row)

    async def update_execution(self, execution_id: str, user_id: str, updates: dict[str, Any]) -> dict[str, Any] | None:
        async with self._sf() as session:
            row = (
                await session.execute(
                    select(DevExecutionRow).where(
                        DevExecutionRow.id == execution_id,
                        DevExecutionRow.user_id == user_id,
                    )
                )
            ).scalar_one_or_none()
            if row is None:
                return None
            allowed = {
                "status",
                "exit_code",
                "commit_hash",
                "output",
                "error",
                "metadata_json",
                "started_at",
                "finished_at",
                "duration_ms",
            }
            for k, v in updates.items():
                if k in allowed:
                    setattr(row, k, v)
            await session.commit()
            await session.refresh(row)
            return _serialize_row(row)

    async def append_execution_output(self, execution_id: str, user_id: str, chunk: str) -> None:
        if not chunk:
            return
        async with self._sf() as session:
            row = (
                await session.execute(
                    select(DevExecutionRow).where(
                        DevExecutionRow.id == execution_id,
                        DevExecutionRow.user_id == user_id,
                    )
                )
            ).scalar_one_or_none()
            if row is None:
                return
            combined = (row.output or "") + chunk
            # Cap stored output at 512KB per execution to keep DB rows bounded
            if len(combined) > 512_000:
                combined = combined[-512_000:]
            row.output = combined
            await session.commit()

    async def get_execution(self, execution_id: str, user_id: str) -> dict[str, Any] | None:
        async with self._sf() as session:
            row = (
                await session.execute(
                    select(DevExecutionRow).where(
                        DevExecutionRow.id == execution_id,
                        DevExecutionRow.user_id == user_id,
                    )
                )
            ).scalar_one_or_none()
            return _serialize_row(row) if row else None

    async def list_executions(
        self,
        user_id: str,
        *,
        project_id: str | None = None,
        kind: str | None = None,
        status: str | None = None,
        batch_id: str | None = None,
        search: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[dict[str, Any]], int]:
        async with self._sf() as session:
            filters = [DevExecutionRow.user_id == user_id]
            if project_id:
                filters.append(DevExecutionRow.project_id == project_id)
            if kind and kind != "all":
                filters.append(DevExecutionRow.kind == kind)
            if status and status != "all":
                filters.append(DevExecutionRow.status == status)
            if batch_id:
                filters.append(DevExecutionRow.batch_id == batch_id)
            if search:
                pattern = f"%{search.strip()}%"
                filters.append(
                    or_(
                        DevExecutionRow.title.ilike(pattern),
                        DevExecutionRow.command.ilike(pattern),
                    )
                )
            total = (
                await session.execute(select(func.count()).select_from(DevExecutionRow).where(*filters))
            ).scalar_one()
            rows = (
                await session.execute(
                    select(DevExecutionRow)
                    .where(*filters)
                    .order_by(DevExecutionRow.created_at.desc())
                    .offset(offset)
                    .limit(limit)
                )
            ).scalars().all()
            return [_serialize_row(r) for r in rows], int(total)

    async def upsert_workflow_step(self, *, user_id: str, execution_id: str, data: dict[str, Any]) -> dict[str, Any]:
        async with self._sf() as session:
            row = (
                await session.execute(
                    select(DevWorkflowStepRow).where(
                        DevWorkflowStepRow.execution_id == execution_id,
                        DevWorkflowStepRow.user_id == user_id,
                        DevWorkflowStepRow.node_id == data["node_id"],
                    )
                )
            ).scalar_one_or_none()
            if row is None:
                row = DevWorkflowStepRow(
                    id=_new_id(),
                    execution_id=execution_id,
                    user_id=user_id,
                    node_id=data["node_id"],
                    node_type=data["node_type"],
                    label=data.get("label", ""),
                    status=data.get("status", "pending"),
                    output=data.get("output", ""),
                    error=data.get("error"),
                    started_at=data.get("started_at"),
                    finished_at=data.get("finished_at"),
                    duration_ms=data.get("duration_ms"),
                )
                session.add(row)
            else:
                for k in ("status", "output", "error", "started_at", "finished_at", "duration_ms"):
                    if k in data:
                        setattr(row, k, data[k])
            await session.commit()
            await session.refresh(row)
            return _serialize_row(row)

    async def list_workflow_steps(self, execution_id: str, user_id: str) -> list[dict[str, Any]]:
        async with self._sf() as session:
            rows = (
                await session.execute(
                    select(DevWorkflowStepRow)
                    .where(
                        DevWorkflowStepRow.execution_id == execution_id,
                        DevWorkflowStepRow.user_id == user_id,
                    )
                    .order_by(DevWorkflowStepRow.started_at.asc().nullslast())
                )
            ).scalars().all()
            return [_serialize_row(r) for r in rows]

    # ------------------------------------------------------------------
    # Approvals
    # ------------------------------------------------------------------
    async def create_approval(self, *, user_id: str, data: dict[str, Any]) -> dict[str, Any]:
        async with self._sf() as session:
            row = DevApprovalRequestRow(
                id=_new_id(),
                user_id=user_id,
                execution_id=data["execution_id"],
                project_id=data.get("project_id"),
                action_type=data["action_type"],
                summary=data["summary"][:255],
                command_preview=data.get("command_preview", ""),
                status="pending",
            )
            session.add(row)
            await session.commit()
            await session.refresh(row)
            return _serialize_row(row)

    async def list_approvals(self, user_id: str, *, status: str | None = "pending") -> list[dict[str, Any]]:
        async with self._sf() as session:
            stmt = select(DevApprovalRequestRow).where(DevApprovalRequestRow.user_id == user_id)
            if status and status != "all":
                stmt = stmt.where(DevApprovalRequestRow.status == status)
            stmt = stmt.order_by(DevApprovalRequestRow.created_at.desc())
            rows = (await session.execute(stmt)).scalars().all()
            return [_serialize_row(r) for r in rows]

    async def decide_approval(self, approval_id: str, user_id: str, *, decision: str) -> dict[str, Any] | None:
        async with self._sf() as session:
            row = (
                await session.execute(
                    select(DevApprovalRequestRow).where(
                        DevApprovalRequestRow.id == approval_id,
                        DevApprovalRequestRow.user_id == user_id,
                        DevApprovalRequestRow.status == "pending",
                    )
                )
            ).scalar_one_or_none()
            if row is None:
                return None
            row.status = decision
            row.decided_at = _utcnow()
            await session.commit()
            await session.refresh(row)
            return _serialize_row(row)

    # ------------------------------------------------------------------
    # Notifications
    # ------------------------------------------------------------------
    async def create_notification(
        self,
        *,
        user_id: str,
        data: dict[str, Any] | None = None,
        project_id: str | None = None,
        execution_id: str | None = None,
        category: str | None = None,
        severity: str = "info",
        title: str | None = None,
        message: str | None = None,
    ) -> dict[str, Any]:
        payload = dict(data or {})
        cat = str(category if category is not None else payload.get("category") or "general")
        ttl = str(title if title is not None else payload.get("title") or "Notification")
        msg = str(message if message is not None else payload.get("message") or "")
        sev = str(payload.get("severity") or severity or "info")
        proj = project_id if project_id is not None else payload.get("project_id")
        exec_id = execution_id if execution_id is not None else payload.get("execution_id")
        async with self._sf() as session:
            row = DevNotificationRow(
                id=_new_id(),
                user_id=user_id,
                project_id=proj,
                execution_id=exec_id,
                category=cat,
                severity=sev,
                title=ttl[:200],
                message=msg,
            )
            session.add(row)
            await session.commit()
            await session.refresh(row)
            return _serialize_row(row)

    async def list_notifications(
        self,
        user_id: str,
        *,
        unread_only: bool = False,
        limit: int = 50,
    ) -> tuple[list[dict[str, Any]], int]:
        async with self._sf() as session:
            unread_count = (
                await session.execute(
                    select(func.count())
                    .select_from(DevNotificationRow)
                    .where(
                        DevNotificationRow.user_id == user_id,
                        DevNotificationRow.read_at.is_(None),
                    )
                )
            ).scalar_one()
            stmt = select(DevNotificationRow).where(DevNotificationRow.user_id == user_id)
            if unread_only:
                stmt = stmt.where(DevNotificationRow.read_at.is_(None))
            stmt = stmt.order_by(DevNotificationRow.created_at.desc()).limit(limit)
            rows = (await session.execute(stmt)).scalars().all()
            return [_serialize_row(r) for r in rows], int(unread_count)

    async def mark_notifications_read(self, user_id: str, notification_ids: list[str] | None = None) -> int:
        now = _utcnow()
        async with self._sf() as session:
            filters = [
                DevNotificationRow.user_id == user_id,
                DevNotificationRow.read_at.is_(None),
            ]
            if notification_ids:
                filters.append(DevNotificationRow.id.in_(notification_ids))
            res = await session.execute(
                update(DevNotificationRow).where(and_(*filters)).values(read_at=now)
            )
            await session.commit()
            return int(res.rowcount or 0)

    async def clear_notifications(self, user_id: str) -> int:
        async with self._sf() as session:
            res = await session.execute(
                delete(DevNotificationRow).where(DevNotificationRow.user_id == user_id)
            )
            await session.commit()
            return int(res.rowcount or 0)
