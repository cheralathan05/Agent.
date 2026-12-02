"""ORM models for MONOLITH Developer Automation & Project Control Center."""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from luminaai.persistence.base import Base


def _utcnow() -> datetime:
    return datetime.now(UTC)


class DevDeviceRow(Base):
    """Registered Windows (or local) workstation running the MONOLITH Local Agent."""

    __tablename__ = "dev_devices"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    hostname: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    os_version: Mapped[str] = mapped_column(String(128), default="", nullable=False)
    agent_version: Mapped[str] = mapped_column(String(32), default="", nullable=False)
    token_hash: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    previous_token_hash: Mapped[str | None] = mapped_column(String(128), nullable=True, index=True)
    token_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    status: Mapped[str] = mapped_column(String(24), default="offline", nullable=False, index=True)
    capabilities_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    last_heartbeat_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False)


class DevDevicePairingRow(Base):
    """Short-lived one-time pairing codes for enrolling a Windows Local Agent."""

    __tablename__ = "dev_device_pairings"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    pairing_code_hash: Mapped[str] = mapped_column(String(128), nullable=False, unique=True)
    device_name: Mapped[str] = mapped_column(String(128), default="Windows Workstation", nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    consumed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    device_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("dev_devices.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class DevProjectRow(Base):
    """Registered local codebase managed via the paired Local Agent."""

    __tablename__ = "dev_projects"
    __table_args__ = (
        UniqueConstraint("user_id", "device_id", "local_path", name="uq_dev_projects_user_device_path"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    device_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("dev_devices.id", ondelete="SET NULL"), nullable=True, index=True)
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    display_name: Mapped[str] = mapped_column(String(128), nullable=False)
    local_path: Mapped[str] = mapped_column(String(1024), nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="active", nullable=False, index=True)
    is_git_repo: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    default_branch: Mapped[str | None] = mapped_column(String(128), nullable=True)
    current_branch: Mapped[str | None] = mapped_column(String(128), nullable=True)
    git_remote_url: Mapped[str | None] = mapped_column(String(512), nullable=True)
    languages_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    frameworks_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    package_managers_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    scripts_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    dependencies_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    git_summary_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    last_inspected_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False)


class DevGitConfigRow(Base):
    """Per-project Git safety and automation policy."""

    __tablename__ = "dev_git_configs"

    project_id: Mapped[str] = mapped_column(String(64), ForeignKey("dev_projects.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    auto_commit_enabled: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    auto_push_enabled: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    require_approval_for_push: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    protected_branches_json: Mapped[list] = mapped_column(JSON, default=lambda: ["main", "master", "production"], nullable=False)
    excluded_paths_json: Mapped[list] = mapped_column(
        JSON,
        default=lambda: [".env", ".env.*", "*.pem", "*.key", "id_rsa*", "secrets.*", ".credentials_key"],
        nullable=False,
    )
    commit_template: Mapped[str] = mapped_column(String(255), default="chore(auto): daily sync for {project}", nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False)


class DevGitHubConnectionRow(Base):
    """Per-user encrypted GitHub credentials and account identity."""

    __tablename__ = "dev_github_connections"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, unique=True, index=True)
    github_user_id: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    username: Mapped[str] = mapped_column(String(128), default="", nullable=False)
    avatar_url: Mapped[str | None] = mapped_column(String(512), nullable=True)
    scopes_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    encrypted_access_token: Mapped[str] = mapped_column(Text, nullable=False)
    token_type: Mapped[str] = mapped_column(String(32), default="bearer", nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="connected", nullable=False)
    last_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    last_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False)


class DevGitHubRepositoryRow(Base):
    """Synced GitHub repositories and optional link to a local DevProjectRow."""

    __tablename__ = "dev_github_repositories"
    __table_args__ = (
        UniqueConstraint("user_id", "full_name", name="uq_dev_github_repos_user_full_name"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    connection_id: Mapped[str] = mapped_column(String(64), ForeignKey("dev_github_connections.id", ondelete="CASCADE"), nullable=False, index=True)
    project_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("dev_projects.id", ondelete="SET NULL"), nullable=True, index=True)
    github_repo_id: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    full_name: Mapped[str] = mapped_column(String(255), nullable=False)
    html_url: Mapped[str] = mapped_column(String(512), default="", nullable=False)
    default_branch: Mapped[str] = mapped_column(String(128), default="main", nullable=False)
    private: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    open_prs_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    open_issues_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    last_synced_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class DevAutomationRow(Base):
    """Persistent per-project scheduled automation rules."""

    __tablename__ = "dev_automations"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    project_id: Mapped[str] = mapped_column(String(64), ForeignKey("dev_projects.id", ondelete="CASCADE"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    schedule_type: Mapped[str] = mapped_column(String(24), default="daily", nullable=False)
    schedule_spec: Mapped[str] = mapped_column(String(128), default="20:00", nullable=False)
    timezone: Mapped[str] = mapped_column(String(64), default="UTC", nullable=False)
    commands_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    git_policy_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False, index=True)
    paused: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    retry_max: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    missed_policy: Mapped[str] = mapped_column(String(24), default="run_once", nullable=False)
    next_run_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    last_run_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_status: Mapped[str | None] = mapped_column(String(32), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False)


class DevWorkflowRow(Base):
    """Visual DAG workflow definitions saved in the database."""

    __tablename__ = "dev_workflows"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    project_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("dev_projects.id", ondelete="SET NULL"), nullable=True, index=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    nodes_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    edges_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    is_valid: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    validation_errors_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    schedule_spec: Mapped[str | None] = mapped_column(String(128), nullable=True)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False)


class DevExecutionRow(Base):
    """Unified execution history record for commands, Git ops, tests, builds, automations, and workflows."""

    __tablename__ = "dev_executions"
    __table_args__ = (
        Index("ix_dev_executions_user_created", "user_id", "created_at"),
        Index("ix_dev_executions_idempotency", "user_id", "idempotency_key"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    project_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("dev_projects.id", ondelete="SET NULL"), nullable=True, index=True)
    device_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("dev_devices.id", ondelete="SET NULL"), nullable=True, index=True)
    automation_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("dev_automations.id", ondelete="SET NULL"), nullable=True, index=True)
    workflow_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("dev_workflows.id", ondelete="SET NULL"), nullable=True, index=True)
    batch_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    kind: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    trigger: Mapped[str] = mapped_column(String(32), default="manual", nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    command: Mapped[str] = mapped_column(Text, default="", nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="pending", nullable=False, index=True)
    exit_code: Mapped[int | None] = mapped_column(Integer, nullable=True)
    commit_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    output: Mapped[str] = mapped_column(Text, default="", nullable=False)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    metadata_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    idempotency_key: Mapped[str | None] = mapped_column(String(128), nullable=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    duration_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class DevWorkflowStepRow(Base):
    """Per-node execution record for a workflow run."""

    __tablename__ = "dev_workflow_steps"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    execution_id: Mapped[str] = mapped_column(String(64), ForeignKey("dev_executions.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    node_id: Mapped[str] = mapped_column(String(64), nullable=False)
    node_type: Mapped[str] = mapped_column(String(48), nullable=False)
    label: Mapped[str] = mapped_column(String(160), default="", nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="pending", nullable=False)
    output: Mapped[str] = mapped_column(Text, default="", nullable=False)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    duration_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)


class DevApprovalRequestRow(Base):
    """Approval gate for risky commands, pushes, or AI-suggested actions."""

    __tablename__ = "dev_approval_requests"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    execution_id: Mapped[str] = mapped_column(String(64), ForeignKey("dev_executions.id", ondelete="CASCADE"), nullable=False, index=True)
    project_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("dev_projects.id", ondelete="SET NULL"), nullable=True, index=True)
    action_type: Mapped[str] = mapped_column(String(48), nullable=False)
    summary: Mapped[str] = mapped_column(String(255), nullable=False)
    command_preview: Mapped[str] = mapped_column(Text, default="", nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="pending", nullable=False, index=True)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class DevNotificationRow(Base):
    """Persistent user notifications across Git, builds, tests, workflows, and agent health."""

    __tablename__ = "dev_notifications"
    __table_args__ = (
        Index("ix_dev_notifications_user_created", "user_id", "created_at"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    project_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("dev_projects.id", ondelete="SET NULL"), nullable=True, index=True)
    execution_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("dev_executions.id", ondelete="SET NULL"), nullable=True)
    category: Mapped[str] = mapped_column(String(48), nullable=False, index=True)
    severity: Mapped[str] = mapped_column(String(16), default="info", nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    message: Mapped[str] = mapped_column(Text, default="", nullable=False)
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class DevAuditLogRow(Base):
    """Security and administrative audit log for device pairing, Git actions, and commands."""

    __tablename__ = "dev_audit_logs"
    __table_args__ = (
        Index("ix_dev_audit_logs_user_created", "user_id", "created_at"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    device_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    action: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    resource_type: Mapped[str] = mapped_column(String(48), nullable=False)
    resource_id: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    details_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
