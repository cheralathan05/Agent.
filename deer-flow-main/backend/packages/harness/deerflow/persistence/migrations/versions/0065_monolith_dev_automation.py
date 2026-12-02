"""Add MONOLITH Developer Automation & Project Control Center tables."""

import sqlalchemy as sa
from alembic import op

revision = "0065_monolith_dev_automation"
down_revision = "0064_coordination_channel_origin"
branch_labels = None
depends_on = None


def _has_table(name: str) -> bool:
    return sa.inspect(op.get_bind()).has_table(name)


def upgrade() -> None:
    if not _has_table("dev_devices"):
        op.create_table(
            "dev_devices",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("name", sa.String(128), nullable=False),
            sa.Column("hostname", sa.String(255), nullable=False),
            sa.Column("os_version", sa.String(128), nullable=False),
            sa.Column("agent_version", sa.String(32), nullable=False),
            sa.Column("token_hash", sa.String(128), nullable=False, index=True),
            sa.Column("previous_token_hash", sa.String(128), nullable=True, index=True),
            sa.Column("token_expires_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("status", sa.String(24), nullable=False, index=True),
            sa.Column("capabilities_json", sa.JSON(), nullable=False),
            sa.Column("last_heartbeat_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )

    if not _has_table("dev_device_pairings"):
        op.create_table(
            "dev_device_pairings",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("pairing_code_hash", sa.String(128), nullable=False, unique=True),
            sa.Column("device_name", sa.String(128), nullable=False),
            sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("device_id", sa.String(64), sa.ForeignKey("dev_devices.id", ondelete="SET NULL"), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )

    if not _has_table("dev_projects"):
        op.create_table(
            "dev_projects",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("device_id", sa.String(64), sa.ForeignKey("dev_devices.id", ondelete="SET NULL"), nullable=True, index=True),
            sa.Column("name", sa.String(128), nullable=False),
            sa.Column("display_name", sa.String(128), nullable=False),
            sa.Column("local_path", sa.String(1024), nullable=False),
            sa.Column("status", sa.String(24), nullable=False, index=True),
            sa.Column("is_git_repo", sa.Boolean(), nullable=False),
            sa.Column("default_branch", sa.String(128), nullable=True),
            sa.Column("current_branch", sa.String(128), nullable=True),
            sa.Column("git_remote_url", sa.String(512), nullable=True),
            sa.Column("languages_json", sa.JSON(), nullable=False),
            sa.Column("frameworks_json", sa.JSON(), nullable=False),
            sa.Column("package_managers_json", sa.JSON(), nullable=False),
            sa.Column("scripts_json", sa.JSON(), nullable=False),
            sa.Column("dependencies_json", sa.JSON(), nullable=False),
            sa.Column("git_summary_json", sa.JSON(), nullable=False),
            sa.Column("last_inspected_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.UniqueConstraint("user_id", "device_id", "local_path", name="uq_dev_projects_user_device_path"),
        )

    if not _has_table("dev_git_configs"):
        op.create_table(
            "dev_git_configs",
            sa.Column("project_id", sa.String(64), sa.ForeignKey("dev_projects.id", ondelete="CASCADE"), primary_key=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("auto_commit_enabled", sa.Boolean(), nullable=False),
            sa.Column("auto_push_enabled", sa.Boolean(), nullable=False),
            sa.Column("require_approval_for_push", sa.Boolean(), nullable=False),
            sa.Column("protected_branches_json", sa.JSON(), nullable=False),
            sa.Column("excluded_paths_json", sa.JSON(), nullable=False),
            sa.Column("commit_template", sa.String(255), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )

    if not _has_table("dev_github_connections"):
        op.create_table(
            "dev_github_connections",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("user_id", sa.String(64), nullable=False, unique=True, index=True),
            sa.Column("github_user_id", sa.String(64), nullable=False),
            sa.Column("username", sa.String(128), nullable=False),
            sa.Column("avatar_url", sa.String(512), nullable=True),
            sa.Column("scopes_json", sa.JSON(), nullable=False),
            sa.Column("encrypted_access_token", sa.Text(), nullable=False),
            sa.Column("token_type", sa.String(32), nullable=False),
            sa.Column("status", sa.String(24), nullable=False),
            sa.Column("last_error", sa.Text(), nullable=True),
            sa.Column("last_verified_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )

    if not _has_table("dev_github_repositories"):
        op.create_table(
            "dev_github_repositories",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("connection_id", sa.String(64), sa.ForeignKey("dev_github_connections.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("project_id", sa.String(64), sa.ForeignKey("dev_projects.id", ondelete="SET NULL"), nullable=True, index=True),
            sa.Column("github_repo_id", sa.String(64), nullable=False),
            sa.Column("full_name", sa.String(255), nullable=False),
            sa.Column("html_url", sa.String(512), nullable=False),
            sa.Column("default_branch", sa.String(128), nullable=False),
            sa.Column("private", sa.Boolean(), nullable=False),
            sa.Column("open_prs_count", sa.Integer(), nullable=False),
            sa.Column("open_issues_count", sa.Integer(), nullable=False),
            sa.Column("last_synced_at", sa.DateTime(timezone=True), nullable=False),
            sa.UniqueConstraint("user_id", "full_name", name="uq_dev_github_repos_user_full_name"),
        )

    if not _has_table("dev_automations"):
        op.create_table(
            "dev_automations",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("project_id", sa.String(64), sa.ForeignKey("dev_projects.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("name", sa.String(160), nullable=False),
            sa.Column("description", sa.Text(), nullable=False),
            sa.Column("schedule_type", sa.String(24), nullable=False),
            sa.Column("schedule_spec", sa.String(128), nullable=False),
            sa.Column("timezone", sa.String(64), nullable=False),
            sa.Column("commands_json", sa.JSON(), nullable=False),
            sa.Column("git_policy_json", sa.JSON(), nullable=False),
            sa.Column("enabled", sa.Boolean(), nullable=False, index=True),
            sa.Column("paused", sa.Boolean(), nullable=False),
            sa.Column("retry_max", sa.Integer(), nullable=False),
            sa.Column("missed_policy", sa.String(24), nullable=False),
            sa.Column("next_run_at", sa.DateTime(timezone=True), nullable=True, index=True),
            sa.Column("last_run_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("last_status", sa.String(32), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )

    if not _has_table("dev_workflows"):
        op.create_table(
            "dev_workflows",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("project_id", sa.String(64), sa.ForeignKey("dev_projects.id", ondelete="SET NULL"), nullable=True, index=True),
            sa.Column("name", sa.String(160), nullable=False),
            sa.Column("description", sa.Text(), nullable=False),
            sa.Column("nodes_json", sa.JSON(), nullable=False),
            sa.Column("edges_json", sa.JSON(), nullable=False),
            sa.Column("is_valid", sa.Boolean(), nullable=False),
            sa.Column("validation_errors_json", sa.JSON(), nullable=False),
            sa.Column("schedule_spec", sa.String(128), nullable=True),
            sa.Column("enabled", sa.Boolean(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )

    if not _has_table("dev_executions"):
        op.create_table(
            "dev_executions",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("project_id", sa.String(64), sa.ForeignKey("dev_projects.id", ondelete="SET NULL"), nullable=True, index=True),
            sa.Column("device_id", sa.String(64), sa.ForeignKey("dev_devices.id", ondelete="SET NULL"), nullable=True, index=True),
            sa.Column("automation_id", sa.String(64), sa.ForeignKey("dev_automations.id", ondelete="SET NULL"), nullable=True, index=True),
            sa.Column("workflow_id", sa.String(64), sa.ForeignKey("dev_workflows.id", ondelete="SET NULL"), nullable=True, index=True),
            sa.Column("batch_id", sa.String(64), nullable=True, index=True),
            sa.Column("kind", sa.String(32), nullable=False, index=True),
            sa.Column("trigger", sa.String(32), nullable=False),
            sa.Column("title", sa.String(255), nullable=False),
            sa.Column("command", sa.Text(), nullable=False),
            sa.Column("status", sa.String(32), nullable=False, index=True),
            sa.Column("exit_code", sa.Integer(), nullable=True),
            sa.Column("commit_hash", sa.String(64), nullable=True),
            sa.Column("output", sa.Text(), nullable=False),
            sa.Column("error", sa.Text(), nullable=True),
            sa.Column("metadata_json", sa.JSON(), nullable=False),
            sa.Column("idempotency_key", sa.String(128), nullable=True),
            sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("duration_ms", sa.Integer(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_dev_executions_user_created", "dev_executions", ["user_id", "created_at"])
        op.create_index("ix_dev_executions_idempotency", "dev_executions", ["user_id", "idempotency_key"])

    if not _has_table("dev_workflow_steps"):
        op.create_table(
            "dev_workflow_steps",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("execution_id", sa.String(64), sa.ForeignKey("dev_executions.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("node_id", sa.String(64), nullable=False),
            sa.Column("node_type", sa.String(48), nullable=False),
            sa.Column("label", sa.String(160), nullable=False),
            sa.Column("status", sa.String(32), nullable=False),
            sa.Column("output", sa.Text(), nullable=False),
            sa.Column("error", sa.Text(), nullable=True),
            sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("duration_ms", sa.Integer(), nullable=True),
        )

    if not _has_table("dev_approval_requests"):
        op.create_table(
            "dev_approval_requests",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("execution_id", sa.String(64), sa.ForeignKey("dev_executions.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("project_id", sa.String(64), sa.ForeignKey("dev_projects.id", ondelete="SET NULL"), nullable=True, index=True),
            sa.Column("action_type", sa.String(48), nullable=False),
            sa.Column("summary", sa.String(255), nullable=False),
            sa.Column("command_preview", sa.Text(), nullable=False),
            sa.Column("status", sa.String(24), nullable=False, index=True),
            sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )

    if not _has_table("dev_notifications"):
        op.create_table(
            "dev_notifications",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("project_id", sa.String(64), sa.ForeignKey("dev_projects.id", ondelete="SET NULL"), nullable=True, index=True),
            sa.Column("execution_id", sa.String(64), sa.ForeignKey("dev_executions.id", ondelete="SET NULL"), nullable=True),
            sa.Column("category", sa.String(48), nullable=False, index=True),
            sa.Column("severity", sa.String(16), nullable=False),
            sa.Column("title", sa.String(200), nullable=False),
            sa.Column("message", sa.Text(), nullable=False),
            sa.Column("read_at", sa.DateTime(timezone=True), nullable=True, index=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_dev_notifications_user_created", "dev_notifications", ["user_id", "created_at"])

    if not _has_table("dev_audit_logs"):
        op.create_table(
            "dev_audit_logs",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("device_id", sa.String(64), nullable=True, index=True),
            sa.Column("action", sa.String(64), nullable=False, index=True),
            sa.Column("resource_type", sa.String(48), nullable=False),
            sa.Column("resource_id", sa.String(64), nullable=False),
            sa.Column("details_json", sa.JSON(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_dev_audit_logs_user_created", "dev_audit_logs", ["user_id", "created_at"])


def downgrade() -> None:
    for table in (
        "dev_audit_logs",
        "dev_notifications",
        "dev_approval_requests",
        "dev_workflow_steps",
        "dev_executions",
        "dev_workflows",
        "dev_automations",
        "dev_github_repositories",
        "dev_github_connections",
        "dev_git_configs",
        "dev_projects",
        "dev_device_pairings",
        "dev_devices",
    ):
        if _has_table(table):
            op.drop_table(table)
