"""Async SQLAlchemy repository for the COLLECT AI Research Platform."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import asc, delete, desc, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from luminaai.persistence.collect.model import (
    CollectAgentTaskRow,
    CollectCollectionRow,
    CollectConversationRow,
    CollectEventRow,
    CollectExportRow,
    CollectJobRow,
    CollectMessageRow,
    CollectPlanRow,
    CollectRecordFieldRow,
    CollectRecordRow,
    CollectReportRow,
    CollectSourceRow,
    CollectVerificationResultRow,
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


def _row_to_dict(row: Any) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for col in row.__table__.columns:
        val = getattr(row, col.name)
        if isinstance(val, datetime):
            out[col.name] = _iso(val)
        else:
            out[col.name] = val
    return out


class CollectRepository:
    """Async user-isolated persistence repository for Collect collections, jobs, records, and reports."""

    def __init__(self, session_factory: async_sessionmaker[AsyncSession]) -> None:
        self._sf = session_factory

    # ------------------------------------------------------------------
    # Collections & Conversations
    # ------------------------------------------------------------------

    async def create_collection(
        self,
        *,
        user_id: str,
        title: str,
        objective: str = "",
        model_name: str = "qwen3-8b",
        config_json: dict[str, Any] | None = None,
    ) -> tuple[dict[str, Any], dict[str, Any]]:
        now = _utcnow()
        col_id = _uuid()
        conv_id = _uuid()
        async with self._sf() as session:
            col = CollectCollectionRow(
                id=col_id,
                user_id=user_id,
                title=title[:200],
                objective=objective,
                status="draft",
                model_name=model_name,
                config_json=dict(config_json or {}),
                created_at=now,
                updated_at=now,
            )
            conv = CollectConversationRow(
                id=conv_id,
                collection_id=col_id,
                user_id=user_id,
                title=title[:200],
                state_json={},
                created_at=now,
                updated_at=now,
            )
            session.add(col)
            session.add(conv)
            await session.commit()
            await session.refresh(col)
            await session.refresh(conv)
            return _row_to_dict(col), _row_to_dict(conv)

    async def get_collection(self, collection_id: str, user_id: str) -> dict[str, Any] | None:
        async with self._sf() as session:
            row = await session.scalar(
                select(CollectCollectionRow).where(
                    CollectCollectionRow.id == collection_id,
                    CollectCollectionRow.user_id == user_id,
                )
            )
            return _row_to_dict(row) if row is not None else None

    async def list_collections(self, user_id: str, *, limit: int = 50) -> list[dict[str, Any]]:
        async with self._sf() as session:
            rows = (
                await session.scalars(
                    select(CollectCollectionRow)
                    .where(CollectCollectionRow.user_id == user_id)
                    .order_by(desc(CollectCollectionRow.updated_at))
                    .limit(limit)
                )
            ).all()
            if not rows:
                return []
            col_ids = [r.id for r in rows]
            rec_counts = dict(
                (
                    await session.execute(
                        select(CollectRecordRow.collection_id, func.count())
                        .where(CollectRecordRow.user_id == user_id, CollectRecordRow.collection_id.in_(col_ids))
                        .group_by(CollectRecordRow.collection_id)
                    )
                ).all()
            )
            src_counts = dict(
                (
                    await session.execute(
                        select(CollectSourceRow.collection_id, func.count())
                        .where(CollectSourceRow.user_id == user_id, CollectSourceRow.collection_id.in_(col_ids))
                        .group_by(CollectSourceRow.collection_id)
                    )
                ).all()
            )
            items = []
            for row in rows:
                d = _row_to_dict(row)
                d["records_count"] = int(rec_counts.get(row.id, 0))
                d["sources_count"] = int(src_counts.get(row.id, 0))
                items.append(d)
            return items

    async def update_collection(self, collection_id: str, user_id: str, values: dict[str, Any]) -> dict[str, Any] | None:
        async with self._sf() as session:
            vals = {k: v for k, v in values.items() if k not in {"id", "user_id", "created_at"}}
            vals["updated_at"] = _utcnow()
            await session.execute(
                update(CollectCollectionRow)
                .where(CollectCollectionRow.id == collection_id, CollectCollectionRow.user_id == user_id)
                .values(**vals)
            )
            await session.commit()
            row = await session.scalar(
                select(CollectCollectionRow).where(
                    CollectCollectionRow.id == collection_id,
                    CollectCollectionRow.user_id == user_id,
                )
            )
            return _row_to_dict(row) if row is not None else None

    async def delete_collection(self, collection_id: str, user_id: str) -> bool:
        async with self._sf() as session:
            res = await session.execute(
                delete(CollectCollectionRow).where(
                    CollectCollectionRow.id == collection_id,
                    CollectCollectionRow.user_id == user_id,
                )
            )
            await session.commit()
            return bool(res.rowcount)

    async def get_conversation_by_collection(self, collection_id: str, user_id: str) -> dict[str, Any] | None:
        async with self._sf() as session:
            row = await session.scalar(
                select(CollectConversationRow).where(
                    CollectConversationRow.collection_id == collection_id,
                    CollectConversationRow.user_id == user_id,
                )
            )
            return _row_to_dict(row) if row is not None else None

    async def update_conversation_state(self, conversation_id: str, user_id: str, state_json: dict[str, Any]) -> dict[str, Any] | None:
        async with self._sf() as session:
            await session.execute(
                update(CollectConversationRow)
                .where(CollectConversationRow.id == conversation_id, CollectConversationRow.user_id == user_id)
                .values(state_json=state_json, updated_at=_utcnow())
            )
            await session.commit()
            row = await session.scalar(
                select(CollectConversationRow).where(
                    CollectConversationRow.id == conversation_id,
                    CollectConversationRow.user_id == user_id,
                )
            )
            return _row_to_dict(row) if row is not None else None

    # ------------------------------------------------------------------
    # Messages
    # ------------------------------------------------------------------

    async def add_message(
        self,
        *,
        conversation_id: str,
        user_id: str,
        role: str,
        content: str,
        intent: str | None = None,
        action_taken_json: dict[str, Any] | None = None,
        citations_json: list[dict[str, Any]] | None = None,
    ) -> dict[str, Any]:
        async with self._sf() as session:
            msg = CollectMessageRow(
                id=_uuid(),
                conversation_id=conversation_id,
                user_id=user_id,
                role=role,
                content=content,
                intent=intent,
                action_taken_json=dict(action_taken_json or {}),
                citations_json=list(citations_json or []),
                created_at=_utcnow(),
            )
            session.add(msg)
            await session.commit()
            await session.refresh(msg)
            return _row_to_dict(msg)

    async def list_messages(self, conversation_id: str, user_id: str) -> list[dict[str, Any]]:
        async with self._sf() as session:
            rows = (
                await session.scalars(
                    select(CollectMessageRow)
                    .where(
                        CollectMessageRow.conversation_id == conversation_id,
                        CollectMessageRow.user_id == user_id,
                    )
                    .order_by(asc(CollectMessageRow.created_at))
                )
            ).all()
            return [_row_to_dict(r) for r in rows]

    # ------------------------------------------------------------------
    # Research Plans
    # ------------------------------------------------------------------

    async def create_or_update_plan(
        self,
        *,
        collection_id: str,
        user_id: str,
        objective: str,
        target_count: int,
        scope_json: dict[str, Any],
        fields_json: list[dict[str, Any]],
        source_strategy_json: dict[str, Any],
        verification_strategy: str,
        output_format: str = "structured_table",
        estimated_scope: str = "",
        approved_at: datetime | None = None,
    ) -> dict[str, Any]:
        async with self._sf() as session:
            latest = await session.scalar(
                select(CollectPlanRow)
                .where(CollectPlanRow.collection_id == collection_id, CollectPlanRow.user_id == user_id)
                .order_by(desc(CollectPlanRow.version))
            )
            now = _utcnow()
            if latest is None:
                plan = CollectPlanRow(
                    id=_uuid(),
                    collection_id=collection_id,
                    user_id=user_id,
                    version=1,
                    objective=objective,
                    target_count=target_count,
                    scope_json=scope_json,
                    fields_json=fields_json,
                    source_strategy_json=source_strategy_json,
                    verification_strategy=verification_strategy,
                    output_format=output_format,
                    estimated_scope=estimated_scope,
                    approved_at=approved_at,
                    created_at=now,
                    updated_at=now,
                )
                session.add(plan)
            else:
                latest.version += 1
                latest.objective = objective
                latest.target_count = target_count
                latest.scope_json = scope_json
                latest.fields_json = fields_json
                latest.source_strategy_json = source_strategy_json
                latest.verification_strategy = verification_strategy
                latest.output_format = output_format
                latest.estimated_scope = estimated_scope
                if approved_at is not None:
                    latest.approved_at = approved_at
                latest.updated_at = now
                plan = latest
            await session.commit()
            await session.refresh(plan)
            return _row_to_dict(plan)

    async def get_latest_plan(self, collection_id: str, user_id: str) -> dict[str, Any] | None:
        async with self._sf() as session:
            row = await session.scalar(
                select(CollectPlanRow)
                .where(CollectPlanRow.collection_id == collection_id, CollectPlanRow.user_id == user_id)
                .order_by(desc(CollectPlanRow.version))
            )
            return _row_to_dict(row) if row is not None else None

    async def approve_plan(self, collection_id: str, user_id: str) -> dict[str, Any] | None:
        async with self._sf() as session:
            plan = await session.scalar(
                select(CollectPlanRow)
                .where(CollectPlanRow.collection_id == collection_id, CollectPlanRow.user_id == user_id)
                .order_by(desc(CollectPlanRow.version))
            )
            if plan is None:
                return None
            plan.approved_at = _utcnow()
            plan.updated_at = _utcnow()
            await session.commit()
            await session.refresh(plan)
            return _row_to_dict(plan)

    # ------------------------------------------------------------------
    # Jobs, Agent Tasks & Events
    # ------------------------------------------------------------------

    async def create_job(
        self,
        *,
        collection_id: str,
        plan_id: str | None,
        user_id: str,
        stages_json: list[dict[str, Any]],
    ) -> dict[str, Any]:
        now = _utcnow()
        async with self._sf() as session:
            job = CollectJobRow(
                id=_uuid(),
                collection_id=collection_id,
                plan_id=plan_id,
                user_id=user_id,
                status="running",
                current_agent="Intent Agent",
                current_activity="Initializing autonomous research pipeline",
                stages_json=stages_json,
                started_at=now,
                created_at=now,
            )
            session.add(job)
            await session.commit()
            await session.refresh(job)
            return _row_to_dict(job)

    async def get_job(self, job_id: str, user_id: str) -> dict[str, Any] | None:
        async with self._sf() as session:
            row = await session.scalar(
                select(CollectJobRow).where(CollectJobRow.id == job_id, CollectJobRow.user_id == user_id)
            )
            return _row_to_dict(row) if row is not None else None

    async def get_latest_job(self, collection_id: str, user_id: str) -> dict[str, Any] | None:
        async with self._sf() as session:
            row = await session.scalar(
                select(CollectJobRow)
                .where(CollectJobRow.collection_id == collection_id, CollectJobRow.user_id == user_id)
                .order_by(desc(CollectJobRow.created_at))
            )
            return _row_to_dict(row) if row is not None else None

    async def update_job(self, job_id: str, user_id: str, values: dict[str, Any]) -> dict[str, Any] | None:
        async with self._sf() as session:
            vals = {k: v for k, v in values.items() if k not in {"id", "user_id", "collection_id", "created_at"}}
            await session.execute(
                update(CollectJobRow)
                .where(CollectJobRow.id == job_id, CollectJobRow.user_id == user_id)
                .values(**vals)
            )
            await session.commit()
            row = await session.scalar(
                select(CollectJobRow).where(CollectJobRow.id == job_id, CollectJobRow.user_id == user_id)
            )
            return _row_to_dict(row) if row is not None else None

    async def upsert_agent_task(
        self,
        *,
        job_id: str,
        collection_id: str,
        user_id: str,
        agent_name: str,
        status: str,
        input_json: dict[str, Any] | None = None,
        output_json: dict[str, Any] | None = None,
        error: str | None = None,
    ) -> dict[str, Any]:
        async with self._sf() as session:
            existing = await session.scalar(
                select(CollectAgentTaskRow).where(
                    CollectAgentTaskRow.job_id == job_id,
                    CollectAgentTaskRow.user_id == user_id,
                    CollectAgentTaskRow.agent_name == agent_name,
                )
            )
            now = _utcnow()
            if existing is None:
                row = CollectAgentTaskRow(
                    id=_uuid(),
                    job_id=job_id,
                    collection_id=collection_id,
                    user_id=user_id,
                    agent_name=agent_name,
                    status=status,
                    input_json=dict(input_json or {}),
                    output_json=dict(output_json or {}),
                    error=error,
                    started_at=now,
                    finished_at=now if status in {"completed", "failed", "cancelled"} else None,
                )
                session.add(row)
            else:
                existing.status = status
                if input_json is not None:
                    existing.input_json = input_json
                if output_json is not None:
                    existing.output_json = output_json
                if error is not None:
                    existing.error = error
                if status in {"completed", "failed", "cancelled"}:
                    existing.finished_at = now
                row = existing
            await session.commit()
            await session.refresh(row)
            return _row_to_dict(row)

    async def list_agent_tasks(self, job_id: str, user_id: str) -> list[dict[str, Any]]:
        async with self._sf() as session:
            rows = (
                await session.scalars(
                    select(CollectAgentTaskRow)
                    .where(CollectAgentTaskRow.job_id == job_id, CollectAgentTaskRow.user_id == user_id)
                    .order_by(asc(CollectAgentTaskRow.started_at))
                )
            ).all()
            return [_row_to_dict(r) for r in rows]

    async def add_event(
        self,
        *,
        collection_id: str,
        job_id: str | None,
        user_id: str,
        event_type: str,
        stage: str = "",
        agent_name: str = "",
        message: str = "",
        payload_json: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        async with self._sf() as session:
            ev = CollectEventRow(
                id=_uuid(),
                collection_id=collection_id,
                job_id=job_id,
                user_id=user_id,
                event_type=event_type,
                stage=stage,
                agent_name=agent_name,
                message=message,
                payload_json=dict(payload_json or {}),
                created_at=_utcnow(),
            )
            session.add(ev)
            await session.commit()
            await session.refresh(ev)
            return _row_to_dict(ev)

    async def list_events(self, collection_id: str, user_id: str, *, limit: int = 100) -> list[dict[str, Any]]:
        async with self._sf() as session:
            rows = (
                await session.scalars(
                    select(CollectEventRow)
                    .where(CollectEventRow.collection_id == collection_id, CollectEventRow.user_id == user_id)
                    .order_by(desc(CollectEventRow.created_at))
                    .limit(limit)
                )
            ).all()
            return [_row_to_dict(r) for r in reversed(rows)]

    # ------------------------------------------------------------------
    # Sources
    # ------------------------------------------------------------------

    async def upsert_source(
        self,
        *,
        collection_id: str,
        job_id: str | None,
        user_id: str,
        url: str,
        domain: str,
        title: str,
        source_type: str,
        is_official: bool,
        published_at: str | None = None,
        status: str = "pending",
        http_status: int | None = None,
        content_excerpt: str = "",
        content_hash: str | None = None,
        error: str | None = None,
    ) -> tuple[dict[str, Any], bool]:
        async with self._sf() as session:
            existing = await session.scalar(
                select(CollectSourceRow).where(
                    CollectSourceRow.collection_id == collection_id,
                    CollectSourceRow.user_id == user_id,
                    CollectSourceRow.url == url[:2048],
                )
            )
            now = _utcnow()
            created = False
            if existing is None:
                created = True
                row = CollectSourceRow(
                    id=_uuid(),
                    collection_id=collection_id,
                    job_id=job_id,
                    user_id=user_id,
                    url=url[:2048],
                    domain=domain[:255],
                    title=title[:512],
                    source_type=source_type,
                    is_official=is_official,
                    published_at=published_at,
                    status=status,
                    http_status=http_status,
                    content_excerpt=content_excerpt[:8000],
                    content_hash=content_hash,
                    error=error,
                    discovered_at=now,
                    fetched_at=now if status in {"fetched", "failed"} else None,
                )
                session.add(row)
            else:
                if title and not existing.title:
                    existing.title = title[:512]
                if job_id:
                    existing.job_id = job_id
                if status != "pending":
                    existing.status = status
                    existing.fetched_at = now
                if http_status is not None:
                    existing.http_status = http_status
                if content_excerpt:
                    existing.content_excerpt = content_excerpt[:8000]
                if content_hash:
                    existing.content_hash = content_hash
                if published_at:
                    existing.published_at = published_at
                existing.error = error
                row = existing
            await session.commit()
            await session.refresh(row)
            return _row_to_dict(row), created

    async def list_sources(
        self,
        collection_id: str,
        user_id: str,
        *,
        status: str | None = None,
    ) -> list[dict[str, Any]]:
        async with self._sf() as session:
            stmt = select(CollectSourceRow).where(
                CollectSourceRow.collection_id == collection_id,
                CollectSourceRow.user_id == user_id,
            )
            if status:
                stmt = stmt.where(CollectSourceRow.status == status)
            stmt = stmt.order_by(desc(CollectSourceRow.is_official), asc(CollectSourceRow.discovered_at))
            rows = (await session.scalars(stmt)).all()
            return [_row_to_dict(r) for r in rows]

    # ------------------------------------------------------------------
    # Records, Fields & Verification Results
    # ------------------------------------------------------------------

    async def upsert_record_with_fields(
        self,
        *,
        collection_id: str,
        user_id: str,
        job_id: str | None,
        record_key: str,
        primary_name: str,
        category: str,
        location: str,
        website_url: str,
        verification_status: str,
        verification_summary: str,
        confidence_score: float,
        missing_fields: list[str],
        fields: list[dict[str, Any]],
        verification_detail: dict[str, Any],
    ) -> tuple[dict[str, Any], bool]:
        """Insert or merge a record, its evidenced fields, and its verification explanation."""
        now = _utcnow()
        async with self._sf() as session:
            existing = await session.scalar(
                select(CollectRecordRow).where(
                    CollectRecordRow.collection_id == collection_id,
                    CollectRecordRow.user_id == user_id,
                    CollectRecordRow.record_key == record_key[:255],
                )
            )
            duplicate_merged = existing is not None
            if existing is None:
                rec = CollectRecordRow(
                    id=_uuid(),
                    collection_id=collection_id,
                    user_id=user_id,
                    job_id=job_id,
                    record_key=record_key[:255],
                    primary_name=primary_name[:255],
                    category=category[:128],
                    location=location[:128],
                    website_url=website_url[:1024],
                    verification_status=verification_status,
                    verification_summary=verification_summary,
                    confidence_score=confidence_score,
                    missing_fields_json=missing_fields,
                    notes="",
                    created_at=now,
                    updated_at=now,
                )
                session.add(rec)
                await session.flush()
            else:
                rec = existing
                if category and not rec.category:
                    rec.category = category[:128]
                if location and not rec.location:
                    rec.location = location[:128]
                if website_url and not rec.website_url:
                    rec.website_url = website_url[:1024]
                rec.verification_status = verification_status
                rec.verification_summary = verification_summary
                rec.confidence_score = max(rec.confidence_score, confidence_score)
                rec.missing_fields_json = missing_fields
                rec.updated_at = now

            for f in fields:
                fname = str(f.get("field_name") or "").strip()[:128]
                if not fname:
                    continue
                existing_field = await session.scalar(
                    select(CollectRecordFieldRow).where(
                        CollectRecordFieldRow.record_id == rec.id,
                        CollectRecordFieldRow.user_id == user_id,
                        CollectRecordFieldRow.field_name == fname,
                    )
                )
                fval = f.get("value")
                payload = {"value": fval}
                if existing_field is None:
                    session.add(
                        CollectRecordFieldRow(
                            id=_uuid(),
                            record_id=rec.id,
                            collection_id=collection_id,
                            user_id=user_id,
                            field_name=fname,
                            field_label=str(f.get("field_label") or fname)[:128],
                            field_value_json=payload,
                            verification_status=str(f.get("verification_status") or "unverified"),
                            source_id=f.get("source_id"),
                            source_url=str(f.get("source_url") or "")[:2048],
                            source_title=str(f.get("source_title") or "")[:512],
                            evidence_excerpt=str(f.get("evidence_excerpt") or "")[:2000],
                            conflicting_values_json=list(f.get("conflicts") or []),
                            collected_at=now,
                        )
                    )
                else:
                    old_val = (existing_field.field_value_json or {}).get("value")
                    if old_val in (None, "", []) and fval not in (None, "", []):
                        existing_field.field_value_json = payload
                        existing_field.source_id = f.get("source_id")
                        existing_field.source_url = str(f.get("source_url") or "")[:2048]
                        existing_field.source_title = str(f.get("source_title") or "")[:512]
                        existing_field.evidence_excerpt = str(f.get("evidence_excerpt") or "")[:2000]
                        existing_field.verification_status = str(f.get("verification_status") or existing_field.verification_status)
                    elif fval not in (None, "", []) and str(old_val).strip().lower() == str(fval).strip().lower():
                        # Corroborated by another source -> upgrade verification
                        existing_field.verification_status = "verified"
                    elif fval not in (None, "", []) and str(old_val).strip().lower() != str(fval).strip().lower():
                        conflicts = list(existing_field.conflicting_values_json or [])
                        conflicts.append({"value": fval, "source_url": str(f.get("source_url") or "")})
                        existing_field.conflicting_values_json = conflicts
                        existing_field.verification_status = "conflicting"
                    existing_field.collected_at = now

            existing_ver = await session.scalar(
                select(CollectVerificationResultRow).where(
                    CollectVerificationResultRow.record_id == rec.id,
                    CollectVerificationResultRow.user_id == user_id,
                )
            )
            if existing_ver is None:
                session.add(
                    CollectVerificationResultRow(
                        id=_uuid(),
                        record_id=rec.id,
                        collection_id=collection_id,
                        user_id=user_id,
                        status=verification_status,
                        verified_fields_count=int(verification_detail.get("verified_fields_count", 0)),
                        total_fields_count=int(verification_detail.get("total_fields_count", 0)),
                        conflicts_json=list(verification_detail.get("conflicts") or []),
                        missing_fields_json=missing_fields,
                        explanation=str(verification_detail.get("explanation") or verification_summary),
                        checked_at=now,
                    )
                )
            else:
                existing_ver.status = verification_status
                existing_ver.verified_fields_count = int(verification_detail.get("verified_fields_count", 0))
                existing_ver.total_fields_count = int(verification_detail.get("total_fields_count", 0))
                existing_ver.conflicts_json = list(verification_detail.get("conflicts") or [])
                existing_ver.missing_fields_json = missing_fields
                existing_ver.explanation = str(verification_detail.get("explanation") or verification_summary)
                existing_ver.checked_at = now

            await session.commit()
            await session.refresh(rec)
            return _row_to_dict(rec), duplicate_merged

    async def list_records(
        self,
        collection_id: str,
        user_id: str,
        *,
        q: str = "",
        verification: str = "",
        location: str = "",
        has_field: str = "",
        sort_by: str = "created_at",
        sort_dir: str = "desc",
        page: int = 1,
        page_size: int = 25,
    ) -> dict[str, Any]:
        async with self._sf() as session:
            stmt = select(CollectRecordRow).where(
                CollectRecordRow.collection_id == collection_id,
                CollectRecordRow.user_id == user_id,
            )
            if verification:
                stmt = stmt.where(CollectRecordRow.verification_status == verification)
            if location:
                stmt = stmt.where(CollectRecordRow.location.ilike(f"%{location}%"))
            if q:
                like = f"%{q}%"
                field_match_ids = select(CollectRecordFieldRow.record_id).where(
                    CollectRecordFieldRow.collection_id == collection_id,
                    CollectRecordFieldRow.user_id == user_id,
                    or_(
                        CollectRecordFieldRow.evidence_excerpt.ilike(like),
                        CollectRecordFieldRow.source_url.ilike(like),
                    ),
                )
                stmt = stmt.where(
                    or_(
                        CollectRecordRow.primary_name.ilike(like),
                        CollectRecordRow.category.ilike(like),
                        CollectRecordRow.location.ilike(like),
                        CollectRecordRow.website_url.ilike(like),
                        CollectRecordRow.id.in_(field_match_ids),
                    )
                )
            if has_field:
                has_match_ids = select(CollectRecordFieldRow.record_id).where(
                    CollectRecordFieldRow.collection_id == collection_id,
                    CollectRecordFieldRow.user_id == user_id,
                    CollectRecordFieldRow.field_name == has_field,
                )
                stmt = stmt.where(CollectRecordRow.id.in_(has_match_ids))

            total = int((await session.scalar(select(func.count()).select_from(stmt.subquery()))) or 0)
            sort_cols = {
                "primary_name": CollectRecordRow.primary_name,
                "location": CollectRecordRow.location,
                "verification_status": CollectRecordRow.verification_status,
                "confidence_score": CollectRecordRow.confidence_score,
                "created_at": CollectRecordRow.created_at,
            }
            sort_col = sort_cols.get(sort_by, CollectRecordRow.created_at)
            stmt = stmt.order_by(asc(sort_col) if sort_dir == "asc" else desc(sort_col))
            offset = max(0, (max(1, page) - 1) * max(1, page_size))
            rows = (await session.scalars(stmt.offset(offset).limit(max(1, page_size)))).all()
            if not rows:
                return {"items": [], "total": total, "page": page, "page_size": page_size}

            rec_ids = [r.id for r in rows]
            field_rows = (
                await session.scalars(
                    select(CollectRecordFieldRow).where(
                        CollectRecordFieldRow.record_id.in_(rec_ids),
                        CollectRecordFieldRow.user_id == user_id,
                    )
                )
            ).all()
            fields_by_rec: dict[str, list[dict[str, Any]]] = {}
            for fr in field_rows:
                fd = _row_to_dict(fr)
                fd["value"] = (fd.get("field_value_json") or {}).get("value")
                fields_by_rec.setdefault(fr.record_id, []).append(fd)

            items = []
            for row in rows:
                d = _row_to_dict(row)
                rec_fields = fields_by_rec.get(row.id, [])
                d["fields"] = rec_fields
                d["field_map"] = {f["field_name"]: f.get("value") for f in rec_fields}
                items.append(d)
            return {"items": items, "total": total, "page": page, "page_size": page_size}

    async def get_record_detail(self, record_id: str, user_id: str) -> dict[str, Any] | None:
        async with self._sf() as session:
            rec = await session.scalar(
                select(CollectRecordRow).where(CollectRecordRow.id == record_id, CollectRecordRow.user_id == user_id)
            )
            if rec is None:
                return None
            fields = (
                await session.scalars(
                    select(CollectRecordFieldRow).where(
                        CollectRecordFieldRow.record_id == record_id,
                        CollectRecordFieldRow.user_id == user_id,
                    )
                )
            ).all()
            ver = await session.scalar(
                select(CollectVerificationResultRow).where(
                    CollectVerificationResultRow.record_id == record_id,
                    CollectVerificationResultRow.user_id == user_id,
                )
            )
            d = _row_to_dict(rec)
            serialized_fields = []
            for fr in fields:
                fd = _row_to_dict(fr)
                fd["value"] = (fd.get("field_value_json") or {}).get("value")
                serialized_fields.append(fd)
            d["fields"] = serialized_fields
            d["verification_detail"] = _row_to_dict(ver) if ver is not None else None
            return d

    async def update_record_notes(self, record_id: str, user_id: str, notes: str) -> dict[str, Any] | None:
        async with self._sf() as session:
            await session.execute(
                update(CollectRecordRow)
                .where(CollectRecordRow.id == record_id, CollectRecordRow.user_id == user_id)
                .values(notes=notes, updated_at=_utcnow())
            )
            await session.commit()
            return await self.get_record_detail(record_id, user_id)

    # ------------------------------------------------------------------
    # Reports & Exports
    # ------------------------------------------------------------------

    async def save_report(
        self,
        *,
        collection_id: str,
        user_id: str,
        title: str,
        report_json: dict[str, Any],
        markdown_body: str,
        config_json: dict[str, Any],
    ) -> dict[str, Any]:
        async with self._sf() as session:
            latest = await session.scalar(
                select(CollectReportRow)
                .where(CollectReportRow.collection_id == collection_id, CollectReportRow.user_id == user_id)
                .order_by(desc(CollectReportRow.version))
            )
            version = (latest.version + 1) if latest is not None else 1
            now = _utcnow()
            row = CollectReportRow(
                id=_uuid(),
                collection_id=collection_id,
                user_id=user_id,
                version=version,
                title=title[:255],
                report_json=report_json,
                markdown_body=markdown_body,
                config_json=config_json,
                created_at=now,
                updated_at=now,
            )
            session.add(row)
            await session.commit()
            await session.refresh(row)
            return _row_to_dict(row)

    async def get_report(self, report_id: str, user_id: str) -> dict[str, Any] | None:
        async with self._sf() as session:
            row = await session.scalar(
                select(CollectReportRow).where(CollectReportRow.id == report_id, CollectReportRow.user_id == user_id)
            )
            return _row_to_dict(row) if row is not None else None

    async def list_reports(self, collection_id: str, user_id: str) -> list[dict[str, Any]]:
        async with self._sf() as session:
            rows = (
                await session.scalars(
                    select(CollectReportRow)
                    .where(CollectReportRow.collection_id == collection_id, CollectReportRow.user_id == user_id)
                    .order_by(desc(CollectReportRow.version))
                )
            ).all()
            return [_row_to_dict(r) for r in rows]

    async def create_export(
        self,
        *,
        collection_id: str,
        user_id: str,
        report_id: str | None,
        fmt: str,
        filename: str,
        file_path: str,
        record_count: int,
        size_bytes: int,
    ) -> dict[str, Any]:
        async with self._sf() as session:
            row = CollectExportRow(
                id=_uuid(),
                collection_id=collection_id,
                user_id=user_id,
                report_id=report_id,
                format=fmt,
                filename=filename[:255],
                file_path=file_path[:1024],
                record_count=record_count,
                size_bytes=size_bytes,
                created_at=_utcnow(),
            )
            session.add(row)
            await session.commit()
            await session.refresh(row)
            return _row_to_dict(row)

    async def get_export(self, export_id: str, user_id: str) -> dict[str, Any] | None:
        async with self._sf() as session:
            row = await session.scalar(
                select(CollectExportRow).where(CollectExportRow.id == export_id, CollectExportRow.user_id == user_id)
            )
            return _row_to_dict(row) if row is not None else None

    async def list_exports(self, collection_id: str, user_id: str) -> list[dict[str, Any]]:
        async with self._sf() as session:
            rows = (
                await session.scalars(
                    select(CollectExportRow)
                    .where(CollectExportRow.collection_id == collection_id, CollectExportRow.user_id == user_id)
                    .order_by(desc(CollectExportRow.created_at))
                )
            ).all()
            return [_row_to_dict(r) for r in rows]
