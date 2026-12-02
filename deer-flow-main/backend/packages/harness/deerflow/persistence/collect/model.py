"""SQLAlchemy ORM models for the COLLECT Conversational AI Research Platform."""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from deerflow.persistence.base import Base


def _utcnow() -> datetime:
    return datetime.now(UTC)


class CollectCollectionRow(Base):
    """Top-level research collection owned by a single user."""

    __tablename__ = "collect_collections"
    __table_args__ = (
        Index("ix_collect_collections_user_updated", "user_id", "updated_at"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    objective: Mapped[str] = mapped_column(Text, default="", nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="draft", nullable=False, index=True)
    active_job_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    model_name: Mapped[str] = mapped_column(String(128), default="qwen3-8b", nullable=False)
    config_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False)


class CollectConversationRow(Base):
    """Conversational state tied to a research collection."""

    __tablename__ = "collect_conversations"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    collection_id: Mapped[str] = mapped_column(String(64), ForeignKey("collect_collections.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(200), default="Research Conversation", nullable=False)
    state_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False)


class CollectMessageRow(Base):
    """Persistent conversation message with intent and executed action metadata."""

    __tablename__ = "collect_messages"
    __table_args__ = (
        Index("ix_collect_messages_conv_created", "conversation_id", "created_at"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    conversation_id: Mapped[str] = mapped_column(String(64), ForeignKey("collect_conversations.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    role: Mapped[str] = mapped_column(String(16), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    intent: Mapped[str | None] = mapped_column(String(64), nullable=True)
    action_taken_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    citations_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class CollectPlanRow(Base):
    """Versioned structured research specification and execution plan."""

    __tablename__ = "collect_plans"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    collection_id: Mapped[str] = mapped_column(String(64), ForeignKey("collect_collections.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    objective: Mapped[str] = mapped_column(Text, default="", nullable=False)
    target_count: Mapped[int] = mapped_column(Integer, default=20, nullable=False)
    scope_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    fields_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    source_strategy_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    verification_strategy: Mapped[str] = mapped_column(Text, default="", nullable=False)
    output_format: Mapped[str] = mapped_column(String(32), default="structured_table", nullable=False)
    estimated_scope: Mapped[str] = mapped_column(String(128), default="", nullable=False)
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False)


class CollectJobRow(Base):
    """Persistent autonomous multi-agent execution job."""

    __tablename__ = "collect_jobs"
    __table_args__ = (
        Index("ix_collect_jobs_collection_created", "collection_id", "created_at"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    collection_id: Mapped[str] = mapped_column(String(64), ForeignKey("collect_collections.id", ondelete="CASCADE"), nullable=False, index=True)
    plan_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("collect_plans.id", ondelete="SET NULL"), nullable=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(24), default="pending", nullable=False, index=True)
    current_agent: Mapped[str] = mapped_column(String(48), default="Intent Agent", nullable=False)
    current_activity: Mapped[str] = mapped_column(String(255), default="Queued", nullable=False)
    sources_discovered: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    sources_processed: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    records_extracted: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    records_verified: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    duplicates_detected: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    failed_operations: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    stages_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class CollectAgentTaskRow(Base):
    """Per-agent execution task record for traceability."""

    __tablename__ = "collect_agent_tasks"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    job_id: Mapped[str] = mapped_column(String(64), ForeignKey("collect_jobs.id", ondelete="CASCADE"), nullable=False, index=True)
    collection_id: Mapped[str] = mapped_column(String(64), ForeignKey("collect_collections.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    agent_name: Mapped[str] = mapped_column(String(64), nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="pending", nullable=False, index=True)
    input_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    output_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class CollectSourceRow(Base):
    """Discovered or attached URL / uploaded document processed during collection."""

    __tablename__ = "collect_sources"
    __table_args__ = (
        Index("ix_collect_sources_collection_url", "collection_id", "url"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    collection_id: Mapped[str] = mapped_column(String(64), ForeignKey("collect_collections.id", ondelete="CASCADE"), nullable=False, index=True)
    job_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("collect_jobs.id", ondelete="SET NULL"), nullable=True, index=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    url: Mapped[str] = mapped_column(String(2048), nullable=False)
    domain: Mapped[str] = mapped_column(String(255), default="", nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(512), default="", nullable=False)
    source_type: Mapped[str] = mapped_column(String(48), default="search_result", nullable=False)
    is_official: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    published_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    status: Mapped[str] = mapped_column(String(24), default="pending", nullable=False, index=True)
    http_status: Mapped[int | None] = mapped_column(Integer, nullable=True)
    content_excerpt: Mapped[str] = mapped_column(Text, default="", nullable=False)
    content_hash: Mapped[str | None] = mapped_column(String(128), nullable=True)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    discovered_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    fetched_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class CollectRecordRow(Base):
    """Structured normalized research entity extracted from real sources."""

    __tablename__ = "collect_records"
    __table_args__ = (
        Index("ix_collect_records_collection_key", "collection_id", "record_key"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    collection_id: Mapped[str] = mapped_column(String(64), ForeignKey("collect_collections.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    job_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("collect_jobs.id", ondelete="SET NULL"), nullable=True, index=True)
    record_key: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    primary_name: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    category: Mapped[str] = mapped_column(String(128), default="", nullable=False)
    location: Mapped[str] = mapped_column(String(128), default="", nullable=False, index=True)
    website_url: Mapped[str] = mapped_column(String(1024), default="", nullable=False)
    verification_status: Mapped[str] = mapped_column(String(32), default="unverified", nullable=False, index=True)
    verification_summary: Mapped[str] = mapped_column(Text, default="", nullable=False)
    confidence_score: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    missing_fields_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False)


class CollectRecordFieldRow(Base):
    """Per-field extracted value with direct evidence and source citation."""

    __tablename__ = "collect_record_fields"
    __table_args__ = (
        Index("ix_collect_record_fields_record_name", "record_id", "field_name"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    record_id: Mapped[str] = mapped_column(String(64), ForeignKey("collect_records.id", ondelete="CASCADE"), nullable=False, index=True)
    collection_id: Mapped[str] = mapped_column(String(64), ForeignKey("collect_collections.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    field_name: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    field_label: Mapped[str] = mapped_column(String(128), nullable=False)
    field_value_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    verification_status: Mapped[str] = mapped_column(String(32), default="unverified", nullable=False)
    source_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("collect_sources.id", ondelete="SET NULL"), nullable=True)
    source_url: Mapped[str] = mapped_column(String(2048), default="", nullable=False)
    source_title: Mapped[str] = mapped_column(String(512), default="", nullable=False)
    evidence_excerpt: Mapped[str] = mapped_column(Text, default="", nullable=False)
    conflicting_values_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    collected_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class CollectVerificationResultRow(Base):
    """Audit record explaining verification outcome for a research record."""

    __tablename__ = "collect_verification_results"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    record_id: Mapped[str] = mapped_column(String(64), ForeignKey("collect_records.id", ondelete="CASCADE"), nullable=False, index=True)
    collection_id: Mapped[str] = mapped_column(String(64), ForeignKey("collect_collections.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(32), nullable=False)
    verified_fields_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_fields_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    conflicts_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    missing_fields_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    explanation: Mapped[str] = mapped_column(Text, default="", nullable=False)
    checked_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class CollectEventRow(Base):
    """Persisted real-time execution telemetry event streamed via SSE."""

    __tablename__ = "collect_events"
    __table_args__ = (
        Index("ix_collect_events_collection_created", "collection_id", "created_at"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    collection_id: Mapped[str] = mapped_column(String(64), ForeignKey("collect_collections.id", ondelete="CASCADE"), nullable=False, index=True)
    job_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("collect_jobs.id", ondelete="SET NULL"), nullable=True, index=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    event_type: Mapped[str] = mapped_column(String(48), nullable=False)
    stage: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    agent_name: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    message: Mapped[str] = mapped_column(Text, default="", nullable=False)
    payload_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class CollectReportRow(Base):
    """Structured multi-section research report generated from stored records."""

    __tablename__ = "collect_reports"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    collection_id: Mapped[str] = mapped_column(String(64), ForeignKey("collect_collections.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    report_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    markdown_body: Mapped[str] = mapped_column(Text, default="", nullable=False)
    config_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False)


class CollectExportRow(Base):
    """Generated downloadable research export artifact (XLSX, PDF, DOCX, CSV, JSON)."""

    __tablename__ = "collect_exports"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    collection_id: Mapped[str] = mapped_column(String(64), ForeignKey("collect_collections.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    report_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("collect_reports.id", ondelete="SET NULL"), nullable=True)
    format: Mapped[str] = mapped_column(String(16), nullable=False)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    file_path: Mapped[str] = mapped_column(String(1024), nullable=False)
    record_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
