"""Add COLLECT Conversational AI Research Platform tables."""

import sqlalchemy as sa
from alembic import op

revision = "0066_collect_research_platform"
down_revision = "0065_monolith_dev_automation"
branch_labels = None
depends_on = None


def _has_table(name: str) -> bool:
    return sa.inspect(op.get_bind()).has_table(name)


def upgrade() -> None:
    if not _has_table("collect_collections"):
        op.create_table(
            "collect_collections",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("title", sa.String(200), nullable=False),
            sa.Column("objective", sa.Text(), nullable=False),
            sa.Column("status", sa.String(24), nullable=False, index=True),
            sa.Column("active_job_id", sa.String(64), nullable=True),
            sa.Column("model_name", sa.String(128), nullable=False),
            sa.Column("config_json", sa.JSON(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_collect_collections_user_updated", "collect_collections", ["user_id", "updated_at"])

    if not _has_table("collect_conversations"):
        op.create_table(
            "collect_conversations",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("collection_id", sa.String(64), sa.ForeignKey("collect_collections.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("title", sa.String(200), nullable=False),
            sa.Column("state_json", sa.JSON(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )

    if not _has_table("collect_messages"):
        op.create_table(
            "collect_messages",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("conversation_id", sa.String(64), sa.ForeignKey("collect_conversations.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("role", sa.String(16), nullable=False),
            sa.Column("content", sa.Text(), nullable=False),
            sa.Column("intent", sa.String(64), nullable=True),
            sa.Column("action_taken_json", sa.JSON(), nullable=False),
            sa.Column("citations_json", sa.JSON(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_collect_messages_conv_created", "collect_messages", ["conversation_id", "created_at"])

    if not _has_table("collect_plans"):
        op.create_table(
            "collect_plans",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("collection_id", sa.String(64), sa.ForeignKey("collect_collections.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("version", sa.Integer(), nullable=False),
            sa.Column("objective", sa.Text(), nullable=False),
            sa.Column("target_count", sa.Integer(), nullable=False),
            sa.Column("scope_json", sa.JSON(), nullable=False),
            sa.Column("fields_json", sa.JSON(), nullable=False),
            sa.Column("source_strategy_json", sa.JSON(), nullable=False),
            sa.Column("verification_strategy", sa.Text(), nullable=False),
            sa.Column("output_format", sa.String(32), nullable=False),
            sa.Column("estimated_scope", sa.String(128), nullable=False),
            sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )

    if not _has_table("collect_jobs"):
        op.create_table(
            "collect_jobs",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("collection_id", sa.String(64), sa.ForeignKey("collect_collections.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("plan_id", sa.String(64), sa.ForeignKey("collect_plans.id", ondelete="SET NULL"), nullable=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("status", sa.String(24), nullable=False, index=True),
            sa.Column("current_agent", sa.String(48), nullable=False),
            sa.Column("current_activity", sa.String(255), nullable=False),
            sa.Column("sources_discovered", sa.Integer(), nullable=False),
            sa.Column("sources_processed", sa.Integer(), nullable=False),
            sa.Column("records_extracted", sa.Integer(), nullable=False),
            sa.Column("records_verified", sa.Integer(), nullable=False),
            sa.Column("duplicates_detected", sa.Integer(), nullable=False),
            sa.Column("failed_operations", sa.Integer(), nullable=False),
            sa.Column("stages_json", sa.JSON(), nullable=False),
            sa.Column("error", sa.Text(), nullable=True),
            sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_collect_jobs_collection_created", "collect_jobs", ["collection_id", "created_at"])

    if not _has_table("collect_agent_tasks"):
        op.create_table(
            "collect_agent_tasks",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("job_id", sa.String(64), sa.ForeignKey("collect_jobs.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("collection_id", sa.String(64), sa.ForeignKey("collect_collections.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("agent_name", sa.String(64), nullable=False),
            sa.Column("status", sa.String(24), nullable=False, index=True),
            sa.Column("input_json", sa.JSON(), nullable=False),
            sa.Column("output_json", sa.JSON(), nullable=False),
            sa.Column("error", sa.Text(), nullable=True),
            sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        )

    if not _has_table("collect_sources"):
        op.create_table(
            "collect_sources",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("collection_id", sa.String(64), sa.ForeignKey("collect_collections.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("job_id", sa.String(64), sa.ForeignKey("collect_jobs.id", ondelete="SET NULL"), nullable=True, index=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("url", sa.String(2048), nullable=False),
            sa.Column("domain", sa.String(255), nullable=False, index=True),
            sa.Column("title", sa.String(512), nullable=False),
            sa.Column("source_type", sa.String(48), nullable=False),
            sa.Column("is_official", sa.Boolean(), nullable=False),
            sa.Column("published_at", sa.String(64), nullable=True),
            sa.Column("status", sa.String(24), nullable=False, index=True),
            sa.Column("http_status", sa.Integer(), nullable=True),
            sa.Column("content_excerpt", sa.Text(), nullable=False),
            sa.Column("content_hash", sa.String(128), nullable=True),
            sa.Column("error", sa.Text(), nullable=True),
            sa.Column("discovered_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("fetched_at", sa.DateTime(timezone=True), nullable=True),
        )
        op.create_index("ix_collect_sources_collection_url", "collect_sources", ["collection_id", "url"])

    if not _has_table("collect_records"):
        op.create_table(
            "collect_records",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("collection_id", sa.String(64), sa.ForeignKey("collect_collections.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("job_id", sa.String(64), sa.ForeignKey("collect_jobs.id", ondelete="SET NULL"), nullable=True, index=True),
            sa.Column("record_key", sa.String(255), nullable=False, index=True),
            sa.Column("primary_name", sa.String(255), nullable=False, index=True),
            sa.Column("category", sa.String(128), nullable=False),
            sa.Column("location", sa.String(128), nullable=False, index=True),
            sa.Column("website_url", sa.String(1024), nullable=False),
            sa.Column("verification_status", sa.String(32), nullable=False, index=True),
            sa.Column("verification_summary", sa.Text(), nullable=False),
            sa.Column("confidence_score", sa.Float(), nullable=False),
            sa.Column("missing_fields_json", sa.JSON(), nullable=False),
            sa.Column("notes", sa.Text(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_collect_records_collection_key", "collect_records", ["collection_id", "record_key"])

    if not _has_table("collect_record_fields"):
        op.create_table(
            "collect_record_fields",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("record_id", sa.String(64), sa.ForeignKey("collect_records.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("collection_id", sa.String(64), sa.ForeignKey("collect_collections.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("field_name", sa.String(128), nullable=False, index=True),
            sa.Column("field_label", sa.String(128), nullable=False),
            sa.Column("field_value_json", sa.JSON(), nullable=False),
            sa.Column("verification_status", sa.String(32), nullable=False),
            sa.Column("source_id", sa.String(64), sa.ForeignKey("collect_sources.id", ondelete="SET NULL"), nullable=True),
            sa.Column("source_url", sa.String(2048), nullable=False),
            sa.Column("source_title", sa.String(512), nullable=False),
            sa.Column("evidence_excerpt", sa.Text(), nullable=False),
            sa.Column("conflicting_values_json", sa.JSON(), nullable=False),
            sa.Column("collected_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_collect_record_fields_record_name", "collect_record_fields", ["record_id", "field_name"])

    if not _has_table("collect_verification_results"):
        op.create_table(
            "collect_verification_results",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("record_id", sa.String(64), sa.ForeignKey("collect_records.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("collection_id", sa.String(64), sa.ForeignKey("collect_collections.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("status", sa.String(32), nullable=False),
            sa.Column("verified_fields_count", sa.Integer(), nullable=False),
            sa.Column("total_fields_count", sa.Integer(), nullable=False),
            sa.Column("conflicts_json", sa.JSON(), nullable=False),
            sa.Column("missing_fields_json", sa.JSON(), nullable=False),
            sa.Column("explanation", sa.Text(), nullable=False),
            sa.Column("checked_at", sa.DateTime(timezone=True), nullable=False),
        )

    if not _has_table("collect_events"):
        op.create_table(
            "collect_events",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("collection_id", sa.String(64), sa.ForeignKey("collect_collections.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("job_id", sa.String(64), sa.ForeignKey("collect_jobs.id", ondelete="SET NULL"), nullable=True, index=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("event_type", sa.String(48), nullable=False),
            sa.Column("stage", sa.String(64), nullable=False),
            sa.Column("agent_name", sa.String(64), nullable=False),
            sa.Column("message", sa.Text(), nullable=False),
            sa.Column("payload_json", sa.JSON(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_collect_events_collection_created", "collect_events", ["collection_id", "created_at"])

    if not _has_table("collect_reports"):
        op.create_table(
            "collect_reports",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("collection_id", sa.String(64), sa.ForeignKey("collect_collections.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("version", sa.Integer(), nullable=False),
            sa.Column("title", sa.String(255), nullable=False),
            sa.Column("report_json", sa.JSON(), nullable=False),
            sa.Column("markdown_body", sa.Text(), nullable=False),
            sa.Column("config_json", sa.JSON(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )

    if not _has_table("collect_exports"):
        op.create_table(
            "collect_exports",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("collection_id", sa.String(64), sa.ForeignKey("collect_collections.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("user_id", sa.String(64), nullable=False, index=True),
            sa.Column("report_id", sa.String(64), sa.ForeignKey("collect_reports.id", ondelete="SET NULL"), nullable=True),
            sa.Column("format", sa.String(16), nullable=False),
            sa.Column("filename", sa.String(255), nullable=False),
            sa.Column("file_path", sa.String(1024), nullable=False),
            sa.Column("record_count", sa.Integer(), nullable=False),
            sa.Column("size_bytes", sa.Integer(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )


def downgrade() -> None:
    for table in (
        "collect_exports",
        "collect_reports",
        "collect_events",
        "collect_verification_results",
        "collect_record_fields",
        "collect_records",
        "collect_sources",
        "collect_agent_tasks",
        "collect_jobs",
        "collect_plans",
        "collect_messages",
        "collect_conversations",
        "collect_collections",
    ):
        if _has_table(table):
            op.drop_table(table)
