"""Async SQLAlchemy repository for the Universal AI App Builder platform."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import asc, delete, desc, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from deerflow.persistence.app_builder.model import (
    AuthPasswordResetRow,
    BuilderAnswerRow,
    BuilderBuildRow,
    BuilderFileRow,
    BuilderIntegrationRow,
    BuilderMessageRow,
    BuilderProjectRow,
    BuilderTaskRow,
    BuilderTestReportRow,
    BuilderVersionRow,
)


def _uuid() -> str:
    return uuid.uuid4().hex


def _utcnow() -> datetime:
    return datetime.now(UTC)


def _iso(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.isoformat()


def _row_to_dict(row: Any, *, exclude: set[str] | None = None) -> dict[str, Any]:
    out: dict[str, Any] = {}
    skip = exclude or set()
    for col in row.__table__.columns:
        if col.name in skip:
            continue
        val = getattr(row, col.name)
        out[col.name] = _iso(val) if isinstance(val, datetime) else val
    return out


class AppBuilderRepository:
    """User-isolated repository backing all Universal AI App Builder workflows."""

    def __init__(self, session_factory: async_sessionmaker[AsyncSession]) -> None:
        self._sf = session_factory

    # ------------------------------------------------------------------
    # Password Reset Tokens
    # ------------------------------------------------------------------

    async def create_password_reset(
        self,
        *,
        user_id: str,
        email: str,
        token_hash: str,
        ttl_minutes: int = 30,
    ) -> dict[str, Any]:
        now = _utcnow()
        expires = now + timedelta(minutes=ttl_minutes)
        async with self._sf() as session:
            # Invalidate prior unused tokens for this user
            await session.execute(
                delete(AuthPasswordResetRow).where(
                    AuthPasswordResetRow.user_id == user_id,
                    AuthPasswordResetRow.used_at.is_(None),
                )
            )
            row = AuthPasswordResetRow(
                id=_uuid(),
                user_id=user_id,
                email=email.lower(),
                token_hash=token_hash,
                expires_at=expires,
                created_at=now,
            )
            session.add(row)
            await session.commit()
            return _row_to_dict(row, exclude={"token_hash"})

    async def consume_password_reset(self, token_hash: str) -> dict[str, Any] | None:
        now = _utcnow()
        async with self._sf() as session:
            row = await session.scalar(
                select(AuthPasswordResetRow).where(AuthPasswordResetRow.token_hash == token_hash)
            )
            if row is None or row.used_at is not None:
                return None
            exp = row.expires_at if row.expires_at.tzinfo else row.expires_at.replace(tzinfo=UTC)
            if exp < now:
                return None
            row.used_at = now
            await session.commit()
            return _row_to_dict(row, exclude={"token_hash"})

    # ------------------------------------------------------------------
    # Projects
    # ------------------------------------------------------------------

    async def create_project(
        self,
        *,
        user_id: str,
        name: str,
        slug: str,
        prompt: str,
        description: str,
        category: str,
        status: str = "clarifying",
        build_mode: str = "full_stack",
        model_name: str = "qwen3:8b",
        requirements_json: dict[str, Any] | None = None,
        tech_stack_json: dict[str, Any] | None = None,
        design_system_json: dict[str, Any] | None = None,
        architecture_json: dict[str, Any] | None = None,
        attachments_json: list[dict[str, Any]] | None = None,
    ) -> dict[str, Any]:
        now = _utcnow()
        async with self._sf() as session:
            row = BuilderProjectRow(
                id=_uuid(),
                user_id=user_id,
                name=name[:200],
                slug=slug[:120],
                prompt=prompt,
                description=description,
                category=category[:64],
                status=status,
                build_mode=build_mode,
                model_name=model_name[:128],
                active_version=1,
                requirements_json=dict(requirements_json or {}),
                tech_stack_json=dict(tech_stack_json or {}),
                design_system_json=dict(design_system_json or {}),
                architecture_json=dict(architecture_json or {}),
                attachments_json=list(attachments_json or []),
                created_at=now,
                updated_at=now,
            )
            session.add(row)
            await session.commit()
            await session.refresh(row)
            return _row_to_dict(row)

    async def get_project(self, project_id: str, user_id: str) -> dict[str, Any] | None:
        async with self._sf() as session:
            row = await session.scalar(
                select(BuilderProjectRow).where(
                    BuilderProjectRow.id == project_id,
                    BuilderProjectRow.user_id == user_id,
                )
            )
            return _row_to_dict(row) if row is not None else None

    async def list_projects(self, user_id: str, limit: int = 50) -> list[dict[str, Any]]:
        async with self._sf() as session:
            rows = (
                await session.scalars(
                    select(BuilderProjectRow)
                    .where(BuilderProjectRow.user_id == user_id)
                    .order_by(desc(BuilderProjectRow.updated_at))
                    .limit(limit)
                )
            ).all()
            if not rows:
                return []
            ids = [r.id for r in rows]
            file_counts = dict(
                (
                    await session.execute(
                        select(BuilderFileRow.project_id, func.count())
                        .where(BuilderFileRow.user_id == user_id, BuilderFileRow.project_id.in_(ids))
                        .group_by(BuilderFileRow.project_id)
                    )
                ).all()
            )
            out = []
            for r in rows:
                d = _row_to_dict(r)
                d["files_count"] = int(file_counts.get(r.id, 0))
                out.append(d)
            return out

    async def update_project(self, project_id: str, user_id: str, values: dict[str, Any]) -> dict[str, Any] | None:
        allowed = {
            "name",
            "slug",
            "prompt",
            "description",
            "category",
            "status",
            "build_mode",
            "model_name",
            "active_version",
            "requirements_json",
            "tech_stack_json",
            "design_system_json",
            "architecture_json",
            "attachments_json",
            "preview_url",
            "preview_port",
            "preview_status",
            "workspace_path",
        }
        vals = {k: v for k, v in values.items() if k in allowed}
        vals["updated_at"] = _utcnow()
        async with self._sf() as session:
            await session.execute(
                update(BuilderProjectRow)
                .where(BuilderProjectRow.id == project_id, BuilderProjectRow.user_id == user_id)
                .values(**vals)
            )
            await session.commit()
            row = await session.scalar(
                select(BuilderProjectRow).where(
                    BuilderProjectRow.id == project_id,
                    BuilderProjectRow.user_id == user_id,
                )
            )
            return _row_to_dict(row) if row is not None else None

    async def delete_project(self, project_id: str, user_id: str) -> bool:
        async with self._sf() as session:
            res = await session.execute(
                delete(BuilderProjectRow).where(
                    BuilderProjectRow.id == project_id,
                    BuilderProjectRow.user_id == user_id,
                )
            )
            await session.commit()
            return bool(res.rowcount)

    # ------------------------------------------------------------------
    # Conversation Messages & Answers
    # ------------------------------------------------------------------

    async def add_message(
        self,
        *,
        project_id: str,
        user_id: str,
        role: str,
        content: str,
        attachments_json: list[dict[str, Any]] | None = None,
        question_card_json: dict[str, Any] | None = None,
        action_json: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        async with self._sf() as session:
            row = BuilderMessageRow(
                id=_uuid(),
                project_id=project_id,
                user_id=user_id,
                role=role,
                content=content,
                attachments_json=list(attachments_json or []),
                question_card_json=question_card_json,
                action_json=dict(action_json or {}),
                created_at=_utcnow(),
            )
            session.add(row)
            await session.commit()
            await session.refresh(row)
            return _row_to_dict(row)

    async def list_messages(self, project_id: str, user_id: str) -> list[dict[str, Any]]:
        async with self._sf() as session:
            rows = (
                await session.scalars(
                    select(BuilderMessageRow)
                    .where(
                        BuilderMessageRow.project_id == project_id,
                        BuilderMessageRow.user_id == user_id,
                    )
                    .order_by(asc(BuilderMessageRow.created_at))
                )
            ).all()
            return [_row_to_dict(r) for r in rows]

    async def upsert_answer(
        self,
        *,
        project_id: str,
        user_id: str,
        question_key: str,
        question_text: str,
        category: str,
        answer_json: dict[str, Any],
        is_skipped: bool = False,
        is_ai_recommended: bool = False,
    ) -> dict[str, Any]:
        now = _utcnow()
        async with self._sf() as session:
            existing = await session.scalar(
                select(BuilderAnswerRow).where(
                    BuilderAnswerRow.project_id == project_id,
                    BuilderAnswerRow.user_id == user_id,
                    BuilderAnswerRow.question_key == question_key,
                )
            )
            if existing is None:
                row = BuilderAnswerRow(
                    id=_uuid(),
                    project_id=project_id,
                    user_id=user_id,
                    question_key=question_key,
                    question_text=question_text[:500],
                    category=category,
                    answer_json=answer_json,
                    is_skipped=is_skipped,
                    is_ai_recommended=is_ai_recommended,
                    created_at=now,
                    updated_at=now,
                )
                session.add(row)
            else:
                existing.question_text = question_text[:500] or existing.question_text
                existing.category = category or existing.category
                existing.answer_json = answer_json
                existing.is_skipped = is_skipped
                existing.is_ai_recommended = is_ai_recommended
                existing.updated_at = now
                row = existing
            await session.commit()
            await session.refresh(row)
            return _row_to_dict(row)

    async def list_answers(self, project_id: str, user_id: str) -> list[dict[str, Any]]:
        async with self._sf() as session:
            rows = (
                await session.scalars(
                    select(BuilderAnswerRow)
                    .where(
                        BuilderAnswerRow.project_id == project_id,
                        BuilderAnswerRow.user_id == user_id,
                    )
                    .order_by(asc(BuilderAnswerRow.created_at))
                )
            ).all()
            return [_row_to_dict(r) for r in rows]

    # ------------------------------------------------------------------
    # External Integrations (Secrets never exposed in public dicts)
    # ------------------------------------------------------------------

    async def upsert_integration(
        self,
        *,
        project_id: str,
        user_id: str,
        provider: str,
        display_name: str,
        reason: str,
        docs_url: str,
        key_portal_url: str,
        env_var_name: str,
        required: bool,
        status: str | None = None,
        masked_key: str | None = None,
        encrypted_secret: str | None = None,
        error_message: str | None = None,
    ) -> dict[str, Any]:
        now = _utcnow()
        async with self._sf() as session:
            existing = await session.scalar(
                select(BuilderIntegrationRow).where(
                    BuilderIntegrationRow.project_id == project_id,
                    BuilderIntegrationRow.user_id == user_id,
                    BuilderIntegrationRow.provider == provider,
                )
            )
            if existing is None:
                row = BuilderIntegrationRow(
                    id=_uuid(),
                    project_id=project_id,
                    user_id=user_id,
                    provider=provider,
                    display_name=display_name,
                    reason=reason,
                    docs_url=docs_url,
                    key_portal_url=key_portal_url,
                    env_var_name=env_var_name,
                    required=required,
                    status=status or "needed",
                    masked_key=masked_key or "",
                    encrypted_secret=encrypted_secret or "",
                    error_message=error_message,
                    last_checked_at=now if status in {"validated", "invalid", "blocked"} else None,
                    created_at=now,
                    updated_at=now,
                )
                session.add(row)
            else:
                existing.display_name = display_name or existing.display_name
                existing.reason = reason or existing.reason
                existing.docs_url = docs_url or existing.docs_url
                existing.key_portal_url = key_portal_url or existing.key_portal_url
                existing.env_var_name = env_var_name or existing.env_var_name
                existing.required = required
                if status is not None:
                    existing.status = status
                    if status in {"validated", "invalid", "blocked"}:
                        existing.last_checked_at = now
                if masked_key is not None:
                    existing.masked_key = masked_key
                if encrypted_secret is not None:
                    existing.encrypted_secret = encrypted_secret
                existing.error_message = error_message
                existing.updated_at = now
                row = existing
            await session.commit()
            await session.refresh(row)
            return _row_to_dict(row, exclude={"encrypted_secret"})

    async def list_integrations(self, project_id: str, user_id: str, *, include_secret: bool = False) -> list[dict[str, Any]]:
        async with self._sf() as session:
            rows = (
                await session.scalars(
                    select(BuilderIntegrationRow)
                    .where(
                        BuilderIntegrationRow.project_id == project_id,
                        BuilderIntegrationRow.user_id == user_id,
                    )
                    .order_by(desc(BuilderIntegrationRow.required), asc(BuilderIntegrationRow.provider))
                )
            ).all()
            excl = set() if include_secret else {"encrypted_secret"}
            return [_row_to_dict(r, exclude=excl) for r in rows]

    # ------------------------------------------------------------------
    # Generated Files
    # ------------------------------------------------------------------

    async def replace_project_files(
        self,
        *,
        project_id: str,
        user_id: str,
        version: int,
        files: list[dict[str, Any]],
    ) -> list[dict[str, Any]]:
        now = _utcnow()
        async with self._sf() as session:
            await session.execute(
                delete(BuilderFileRow).where(
                    BuilderFileRow.project_id == project_id,
                    BuilderFileRow.user_id == user_id,
                    BuilderFileRow.version == version,
                )
            )
            created: list[BuilderFileRow] = []
            for f in files:
                content = str(f.get("content") or "")
                row = BuilderFileRow(
                    id=_uuid(),
                    project_id=project_id,
                    user_id=user_id,
                    version=version,
                    path=str(f["path"])[:512],
                    language=str(f.get("language") or "text")[:32],
                    file_type=str(f.get("file_type") or "frontend")[:32],
                    content=content,
                    size_bytes=len(content.encode("utf-8")),
                    updated_at=now,
                )
                session.add(row)
                created.append(row)
            await session.commit()
            return [_row_to_dict(r) for r in created]

    async def list_files(self, project_id: str, user_id: str, version: int | None = None) -> list[dict[str, Any]]:
        async with self._sf() as session:
            stmt = select(BuilderFileRow).where(
                BuilderFileRow.project_id == project_id,
                BuilderFileRow.user_id == user_id,
            )
            if version is not None:
                stmt = stmt.where(BuilderFileRow.version == version)
            stmt = stmt.order_by(asc(BuilderFileRow.path))
            rows = (await session.scalars(stmt)).all()
            return [_row_to_dict(r) for r in rows]

    # ------------------------------------------------------------------
    # Tasks, Builds, Versions, Test Reports
    # ------------------------------------------------------------------

    async def replace_tasks(
        self,
        *,
        project_id: str,
        user_id: str,
        version: int,
        tasks: list[dict[str, Any]],
    ) -> list[dict[str, Any]]:
        async with self._sf() as session:
            await session.execute(
                delete(BuilderTaskRow).where(
                    BuilderTaskRow.project_id == project_id,
                    BuilderTaskRow.user_id == user_id,
                    BuilderTaskRow.version == version,
                )
            )
            id_map = {
                str(t["id"]): f"{project_id[:12]}_v{version}_{t['id']}"
                for t in tasks
                if t.get("id")
            }
            created: list[BuilderTaskRow] = []
            for idx, t in enumerate(tasks):
                raw_id = str(t.get("id") or "")
                scoped_id = id_map.get(raw_id) or _uuid()
                deps = [id_map.get(str(d), str(d)) for d in (t.get("depends_on") or [])]
                row = BuilderTaskRow(
                    id=scoped_id,
                    project_id=project_id,
                    user_id=user_id,
                    version=version,
                    stage_key=str(t.get("stage_key") or "initialization"),
                    title=str(t["title"])[:200],
                    description=str(t.get("description") or ""),
                    depends_on_json=deps,
                    status=str(t.get("status") or "pending"),
                    order_index=idx,
                )
                session.add(row)
                created.append(row)
            await session.commit()
            return [_row_to_dict(r) for r in created]

    async def update_task_status(
        self,
        task_id: str,
        user_id: str,
        *,
        status: str,
        output_summary: str | None = None,
        error_message: str | None = None,
    ) -> None:
        now = _utcnow()
        vals: dict[str, Any] = {"status": status}
        if status == "running":
            vals["started_at"] = now
        if status in {"completed", "failed", "fixed"}:
            vals["finished_at"] = now
        if output_summary is not None:
            vals["output_summary"] = output_summary
        if error_message is not None:
            vals["error_message"] = error_message
        async with self._sf() as session:
            await session.execute(
                update(BuilderTaskRow)
                .where(BuilderTaskRow.id == task_id, BuilderTaskRow.user_id == user_id)
                .values(**vals)
            )
            await session.commit()

    async def list_tasks(self, project_id: str, user_id: str, version: int | None = None) -> list[dict[str, Any]]:
        async with self._sf() as session:
            stmt = select(BuilderTaskRow).where(
                BuilderTaskRow.project_id == project_id,
                BuilderTaskRow.user_id == user_id,
            )
            if version is not None:
                stmt = stmt.where(BuilderTaskRow.version == version)
            stmt = stmt.order_by(asc(BuilderTaskRow.order_index))
            rows = (await session.scalars(stmt)).all()
            return [_row_to_dict(r) for r in rows]

    async def create_build(
        self,
        *,
        project_id: str,
        user_id: str,
        version: int,
        stages_json: list[dict[str, Any]],
        estimated_seconds: int = 18,
    ) -> dict[str, Any]:
        now = _utcnow()
        async with self._sf() as session:
            row = BuilderBuildRow(
                id=_uuid(),
                project_id=project_id,
                user_id=user_id,
                version=version,
                status="running",
                current_stage="initialization",
                stages_json=stages_json,
                estimated_seconds=estimated_seconds,
                logs_text="",
                started_at=now,
            )
            session.add(row)
            await session.commit()
            await session.refresh(row)
            return _row_to_dict(row)

    async def update_build(self, build_id: str, user_id: str, values: dict[str, Any]) -> dict[str, Any] | None:
        allowed = {"status", "current_stage", "stages_json", "logs_text", "error_summary", "finished_at"}
        vals = {k: v for k, v in values.items() if k in allowed}
        async with self._sf() as session:
            await session.execute(
                update(BuilderBuildRow)
                .where(BuilderBuildRow.id == build_id, BuilderBuildRow.user_id == user_id)
                .values(**vals)
            )
            await session.commit()
            row = await session.scalar(
                select(BuilderBuildRow).where(
                    BuilderBuildRow.id == build_id,
                    BuilderBuildRow.user_id == user_id,
                )
            )
            return _row_to_dict(row) if row is not None else None

    async def list_builds(self, project_id: str, user_id: str) -> list[dict[str, Any]]:
        async with self._sf() as session:
            rows = (
                await session.scalars(
                    select(BuilderBuildRow)
                    .where(
                        BuilderBuildRow.project_id == project_id,
                        BuilderBuildRow.user_id == user_id,
                    )
                    .order_by(desc(BuilderBuildRow.started_at))
                )
            ).all()
            return [_row_to_dict(r) for r in rows]

    async def create_version(
        self,
        *,
        project_id: str,
        user_id: str,
        version_number: int,
        summary: str,
        prompt_instruction: str = "",
        snapshot_meta_json: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        async with self._sf() as session:
            row = BuilderVersionRow(
                id=_uuid(),
                project_id=project_id,
                user_id=user_id,
                version_number=version_number,
                summary=summary[:300],
                prompt_instruction=prompt_instruction,
                snapshot_meta_json=dict(snapshot_meta_json or {}),
                created_at=_utcnow(),
            )
            session.add(row)
            await session.commit()
            await session.refresh(row)
            return _row_to_dict(row)

    async def list_versions(self, project_id: str, user_id: str) -> list[dict[str, Any]]:
        async with self._sf() as session:
            rows = (
                await session.scalars(
                    select(BuilderVersionRow)
                    .where(
                        BuilderVersionRow.project_id == project_id,
                        BuilderVersionRow.user_id == user_id,
                    )
                    .order_by(desc(BuilderVersionRow.version_number))
                )
            ).all()
            return [_row_to_dict(r) for r in rows]

    async def save_test_report(
        self,
        *,
        project_id: str,
        build_id: str | None,
        user_id: str,
        version: int,
        passed_count: int,
        failed_count: int,
        skipped_count: int,
        lint_passed: bool,
        typecheck_passed: bool,
        security_findings_json: list[dict[str, Any]],
        checks_json: list[dict[str, Any]],
        summary: str,
    ) -> dict[str, Any]:
        async with self._sf() as session:
            row = BuilderTestReportRow(
                id=_uuid(),
                project_id=project_id,
                build_id=build_id,
                user_id=user_id,
                version=version,
                passed_count=passed_count,
                failed_count=failed_count,
                skipped_count=skipped_count,
                lint_passed=lint_passed,
                typecheck_passed=typecheck_passed,
                security_findings_json=security_findings_json,
                checks_json=checks_json,
                summary=summary,
                created_at=_utcnow(),
            )
            session.add(row)
            await session.commit()
            await session.refresh(row)
            return _row_to_dict(row)

    async def list_test_reports(self, project_id: str, user_id: str) -> list[dict[str, Any]]:
        async with self._sf() as session:
            rows = (
                await session.scalars(
                    select(BuilderTestReportRow)
                    .where(
                        BuilderTestReportRow.project_id == project_id,
                        BuilderTestReportRow.user_id == user_id,
                    )
                    .order_by(desc(BuilderTestReportRow.created_at))
                )
            ).all()
            return [_row_to_dict(r) for r in rows]
