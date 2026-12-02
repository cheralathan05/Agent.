"""Add Universal AI App Builder and password reset tables."""

import sqlalchemy as sa
from alembic import op

revision = "0067_universal_app_builder"
down_revision = "0066_collect_research_platform"
branch_labels = None
depends_on = None


def _has_table(name: str) -> bool:
    return sa.inspect(op.get_bind()).has_table(name)


def upgrade() -> None:
    if not _has_table("auth_password_resets"):
        op.create_table(
            "auth_password_resets",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("email", sa.String(255), nullable=False, index=True),
            sa.Column("token_hash", sa.String(128), nullable=False, unique=True, index=True),
            sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )

    if not _has_table("builder_projects"):
        op.create_table(
            "builder_projects",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("name", sa.String(200), nullable=False),
            sa.Column("slug", sa.String(120), nullable=False, index=True),
            sa.Column("prompt", sa.Text(), nullable=False),
            sa.Column("description", sa.Text(), nullable=False),
            sa.Column("category", sa.String(64), nullable=False, index=True),
            sa.Column("status", sa.String(32), nullable=False, index=True),
            sa.Column("build_mode", sa.String(32), nullable=False),
            sa.Column("model_name", sa.String(128), nullable=False),
            sa.Column("active_version", sa.Integer(), nullable=False),
            sa.Column("requirements_json", sa.JSON(), nullable=False),
            sa.Column("tech_stack_json", sa.JSON(), nullable=False),
            sa.Column("design_system_json", sa.JSON(), nullable=False),
            sa.Column("architecture_json", sa.JSON(), nullable=False),
            sa.Column("attachments_json", sa.JSON(), nullable=False),
            sa.Column("preview_url", sa.String(512), nullable=False),
            sa.Column("preview_port", sa.Integer(), nullable=True),
            sa.Column("preview_status", sa.String(24), nullable=False),
            sa.Column("workspace_path", sa.String(1024), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_builder_projects_user_updated", "builder_projects", ["user_id", "updated_at"])

    if not _has_table("builder_messages"):
        op.create_table(
            "builder_messages",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("project_id", sa.String(64), sa.ForeignKey("builder_projects.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("role", sa.String(24), nullable=False),
            sa.Column("content", sa.Text(), nullable=False),
            sa.Column("attachments_json", sa.JSON(), nullable=False),
            sa.Column("question_card_json", sa.JSON(), nullable=True),
            sa.Column("action_json", sa.JSON(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )

    if not _has_table("builder_answers"):
        op.create_table(
            "builder_answers",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("project_id", sa.String(64), sa.ForeignKey("builder_projects.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("question_key", sa.String(120), nullable=False),
            sa.Column("question_text", sa.String(500), nullable=False),
            sa.Column("category", sa.String(64), nullable=False),
            sa.Column("answer_json", sa.JSON(), nullable=False),
            sa.Column("is_skipped", sa.Boolean(), nullable=False),
            sa.Column("is_ai_recommended", sa.Boolean(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_builder_answers_project_key", "builder_answers", ["project_id", "question_key"])

    if not _has_table("builder_integrations"):
        op.create_table(
            "builder_integrations",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("project_id", sa.String(64), sa.ForeignKey("builder_projects.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("provider", sa.String(64), nullable=False),
            sa.Column("display_name", sa.String(120), nullable=False),
            sa.Column("reason", sa.Text(), nullable=False),
            sa.Column("docs_url", sa.String(512), nullable=False),
            sa.Column("key_portal_url", sa.String(512), nullable=False),
            sa.Column("env_var_name", sa.String(120), nullable=False),
            sa.Column("required", sa.Boolean(), nullable=False),
            sa.Column("status", sa.String(24), nullable=False),
            sa.Column("masked_key", sa.String(64), nullable=False),
            sa.Column("encrypted_secret", sa.Text(), nullable=False),
            sa.Column("error_message", sa.Text(), nullable=True),
            sa.Column("last_checked_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_builder_integrations_project_provider", "builder_integrations", ["project_id", "provider"])

    if not _has_table("builder_files"):
        op.create_table(
            "builder_files",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("project_id", sa.String(64), sa.ForeignKey("builder_projects.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("version", sa.Integer(), nullable=False, index=True),
            sa.Column("path", sa.String(512), nullable=False),
            sa.Column("language", sa.String(32), nullable=False),
            sa.Column("file_type", sa.String(32), nullable=False),
            sa.Column("content", sa.Text(), nullable=False),
            sa.Column("size_bytes", sa.Integer(), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_builder_files_project_ver_path", "builder_files", ["project_id", "version", "path"])

    if not _has_table("builder_tasks"):
        op.create_table(
            "builder_tasks",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("project_id", sa.String(64), sa.ForeignKey("builder_projects.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("version", sa.Integer(), nullable=False),
            sa.Column("stage_key", sa.String(48), nullable=False),
            sa.Column("title", sa.String(200), nullable=False),
            sa.Column("description", sa.Text(), nullable=False),
            sa.Column("depends_on_json", sa.JSON(), nullable=False),
            sa.Column("status", sa.String(24), nullable=False, index=True),
            sa.Column("output_summary", sa.Text(), nullable=False),
            sa.Column("error_message", sa.Text(), nullable=True),
            sa.Column("order_index", sa.Integer(), nullable=False),
            sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        )

    if not _has_table("builder_builds"):
        op.create_table(
            "builder_builds",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("project_id", sa.String(64), sa.ForeignKey("builder_projects.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("version", sa.Integer(), nullable=False),
            sa.Column("status", sa.String(24), nullable=False, index=True),
            sa.Column("current_stage", sa.String(48), nullable=False),
            sa.Column("stages_json", sa.JSON(), nullable=False),
            sa.Column("estimated_seconds", sa.Integer(), nullable=False),
            sa.Column("logs_text", sa.Text(), nullable=False),
            sa.Column("error_summary", sa.Text(), nullable=True),
            sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        )

    if not _has_table("builder_versions"):
        op.create_table(
            "builder_versions",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("project_id", sa.String(64), sa.ForeignKey("builder_projects.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("version_number", sa.Integer(), nullable=False),
            sa.Column("summary", sa.String(300), nullable=False),
            sa.Column("prompt_instruction", sa.Text(), nullable=False),
            sa.Column("snapshot_meta_json", sa.JSON(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )

    if not _has_table("builder_test_reports"):
        op.create_table(
            "builder_test_reports",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("project_id", sa.String(64), sa.ForeignKey("builder_projects.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("build_id", sa.String(64), sa.ForeignKey("builder_builds.id", ondelete="SET NULL"), nullable=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("version", sa.Integer(), nullable=False),
            sa.Column("passed_count", sa.Integer(), nullable=False),
            sa.Column("failed_count", sa.Integer(), nullable=False),
            sa.Column("skipped_count", sa.Integer(), nullable=False),
            sa.Column("lint_passed", sa.Boolean(), nullable=False),
            sa.Column("typecheck_passed", sa.Boolean(), nullable=False),
            sa.Column("security_findings_json", sa.JSON(), nullable=False),
            sa.Column("checks_json", sa.JSON(), nullable=False),
            sa.Column("summary", sa.Text(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )


def downgrade() -> None:
    for table in (
        "builder_test_reports",
        "builder_versions",
        "builder_builds",
        "builder_tasks",
        "builder_files",
        "builder_integrations",
        "builder_answers",
        "builder_messages",
        "builder_projects",
        "auth_password_resets",
    ):
        if _has_table(table):
            op.drop_table(table)
