"""SQLAlchemy ORM models for the Universal AI App Builder platform."""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from luminaai.persistence.base import Base


def _utcnow() -> datetime:
    return datetime.now(UTC)


class AuthPasswordResetRow(Base):
    """Single-use password reset token hash for local auth password recovery."""

    __tablename__ = "auth_password_resets"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    email: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    token_hash: Mapped[str] = mapped_column(String(128), nullable=False, unique=True, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class BuilderProjectRow(Base):
    """Top-level Universal AI App Builder workspace project owned by one user."""

    __tablename__ = "builder_projects"
    __table_args__ = (
        Index("ix_builder_projects_user_updated", "user_id", "updated_at"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    slug: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    prompt: Mapped[str] = mapped_column(Text, default="", nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    category: Mapped[str] = mapped_column(String(64), default="custom", nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(32), default="clarifying", nullable=False, index=True)
    build_mode: Mapped[str] = mapped_column(String(32), default="full_stack", nullable=False)
    model_name: Mapped[str] = mapped_column(String(128), default="qwen3:8b", nullable=False)
    active_version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    requirements_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    tech_stack_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    design_system_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    architecture_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    attachments_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    preview_url: Mapped[str] = mapped_column(String(512), default="", nullable=False)
    preview_port: Mapped[int | None] = mapped_column(Integer, nullable=True)
    preview_status: Mapped[str] = mapped_column(String(24), default="stopped", nullable=False)
    workspace_path: Mapped[str] = mapped_column(String(1024), default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False)


class BuilderMessageRow(Base):
    """Conversational architect turn tied to a builder project."""

    __tablename__ = "builder_messages"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    project_id: Mapped[str] = mapped_column(String(64), ForeignKey("builder_projects.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    role: Mapped[str] = mapped_column(String(24), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    attachments_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    question_card_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    action_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class BuilderAnswerRow(Base):
    """Structured discovery answer persisted for adaptive memory (never ask twice)."""

    __tablename__ = "builder_answers"
    __table_args__ = (
        Index("ix_builder_answers_project_key", "project_id", "question_key"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    project_id: Mapped[str] = mapped_column(String(64), ForeignKey("builder_projects.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    question_key: Mapped[str] = mapped_column(String(120), nullable=False)
    question_text: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    category: Mapped[str] = mapped_column(String(64), default="general", nullable=False)
    answer_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    is_skipped: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_ai_recommended: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False)


class BuilderIntegrationRow(Base):
    """User-project external API integration metadata & encrypted secret config."""

    __tablename__ = "builder_integrations"
    __table_args__ = (
        Index("ix_builder_integrations_project_provider", "project_id", "provider"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    project_id: Mapped[str] = mapped_column(String(64), ForeignKey("builder_projects.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    provider: Mapped[str] = mapped_column(String(64), nullable=False)
    display_name: Mapped[str] = mapped_column(String(120), nullable=False)
    reason: Mapped[str] = mapped_column(Text, default="", nullable=False)
    docs_url: Mapped[str] = mapped_column(String(512), default="", nullable=False)
    key_portal_url: Mapped[str] = mapped_column(String(512), default="", nullable=False)
    env_var_name: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    required: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="needed", nullable=False)
    masked_key: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    encrypted_secret: Mapped[str] = mapped_column(Text, default="", nullable=False)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    last_checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False)


class BuilderFileRow(Base):
    """Generated source file persisted per project version."""

    __tablename__ = "builder_files"
    __table_args__ = (
        Index("ix_builder_files_project_ver_path", "project_id", "version", "path"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    project_id: Mapped[str] = mapped_column(String(64), ForeignKey("builder_projects.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    version: Mapped[int] = mapped_column(Integer, default=1, nullable=False, index=True)
    path: Mapped[str] = mapped_column(String(512), nullable=False)
    language: Mapped[str] = mapped_column(String(32), default="text", nullable=False)
    file_type: Mapped[str] = mapped_column(String(32), default="frontend", nullable=False)
    content: Mapped[str] = mapped_column(Text, default="", nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False)


class BuilderTaskRow(Base):
    """Dependency-aware implementation checklist task."""

    __tablename__ = "builder_tasks"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    project_id: Mapped[str] = mapped_column(String(64), ForeignKey("builder_projects.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    stage_key: Mapped[str] = mapped_column(String(48), nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    depends_on_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="pending", nullable=False, index=True)
    output_summary: Mapped[str] = mapped_column(Text, default="", nullable=False)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    order_index: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class BuilderBuildRow(Base):
    """Individual build/generation execution run with real logs & stages."""

    __tablename__ = "builder_builds"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    project_id: Mapped[str] = mapped_column(String(64), ForeignKey("builder_projects.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="running", nullable=False, index=True)
    current_stage: Mapped[str] = mapped_column(String(48), default="initialization", nullable=False)
    stages_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    estimated_seconds: Mapped[int] = mapped_column(Integer, default=18, nullable=False)
    logs_text: Mapped[str] = mapped_column(Text, default="", nullable=False)
    error_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class BuilderVersionRow(Base):
    """Tracked application versions created via builds & conversational edits."""

    __tablename__ = "builder_versions"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    project_id: Mapped[str] = mapped_column(String(64), ForeignKey("builder_projects.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    version_number: Mapped[int] = mapped_column(Integer, nullable=False)
    summary: Mapped[str] = mapped_column(String(300), nullable=False)
    prompt_instruction: Mapped[str] = mapped_column(Text, default="", nullable=False)
    snapshot_meta_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class BuilderTestReportRow(Base):
    """Real automated test, syntax, smoke, and security analysis report."""

    __tablename__ = "builder_test_reports"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    project_id: Mapped[str] = mapped_column(String(64), ForeignKey("builder_projects.id", ondelete="CASCADE"), nullable=False, index=True)
    build_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("builder_builds.id", ondelete="SET NULL"), nullable=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    passed_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    failed_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    skipped_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    lint_passed: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    typecheck_passed: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    security_findings_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    checks_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    summary: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
