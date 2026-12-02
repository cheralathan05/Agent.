"""Typed Pydantic schemas for COLLECT APIs and multi-agent specs."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class PlanFieldSpec(BaseModel):
    name: str
    label: str
    description: str = ""
    required: bool = True


class CreateCollectionRequest(BaseModel):
    title: str = Field(default="New Research Collection", min_length=1, max_length=200)
    objective: str = Field(default="", max_length=2000)
    model_name: str = Field(default="qwen3-8b", max_length=128)
    config_json: dict[str, Any] = Field(default_factory=dict)


class UpdateCollectionRequest(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    objective: str | None = Field(default=None, max_length=2000)
    model_name: str | None = Field(default=None, max_length=128)
    config_json: dict[str, Any] | None = None


class ChatTurnRequest(BaseModel):
    message: str = Field(min_length=1, max_length=8000)
    urls: list[str] = Field(default_factory=list)
    model_name: str | None = None


class UpdatePlanRequest(BaseModel):
    objective: str | None = None
    target_count: int | None = Field(default=None, ge=1, le=500)
    scope_json: dict[str, Any] | None = None
    fields_json: list[PlanFieldSpec] | None = None
    source_strategy_json: dict[str, Any] | None = None
    verification_strategy: str | None = None
    output_format: str | None = None
    estimated_scope: str | None = None


class AttachUrlRequest(BaseModel):
    urls: list[str] = Field(min_length=1, max_length=25)


class LiveInstructionRequest(BaseModel):
    instruction: str = Field(min_length=1, max_length=2000)
    confirmed: bool = False


class UpdateRecordNotesRequest(BaseModel):
    notes: str = Field(max_length=8000)


class GenerateReportRequest(BaseModel):
    title: str | None = None
    summary_length: Literal["short", "standard", "detailed"] = "standard"
    include_comparison: bool = True
    include_sources: bool = True
    include_limitations: bool = True
    top_findings_limit: int = Field(default=5, ge=1, le=20)


class RefineReportRequest(BaseModel):
    instruction: str = Field(min_length=1, max_length=2000)


class ExportRequest(BaseModel):
    format: Literal["xlsx", "pdf", "docx", "csv", "json"]
    report_id: str | None = None
    record_ids: list[str] | None = None
    filters: dict[str, Any] = Field(default_factory=dict)


class IntentClassification(BaseModel):
    intent: Literal[
        "new_research",
        "clarify_needed",
        "modify_plan",
        "start_research",
        "live_instruction",
        "continue_research",
        "find_more",
        "retry_failed",
        "pause_job",
        "resume_job",
        "cancel_job",
        "analyze_results",
        "explain_record",
        "explain_verification",
        "generate_report",
        "refine_report",
        "export_data",
        "general_chat",
    ]
    confidence: float = 0.8
    objective: str | None = None
    target_count: int | None = None
    location_focus: str | None = None
    add_fields: list[str] = Field(default_factory=list)
    remove_fields: list[str] = Field(default_factory=list)
    official_only: bool | None = None
    recent_only: bool | None = None
    export_format: Literal["xlsx", "pdf", "docx", "csv", "json"] | None = None
    clarification_question: str | None = None
    target_record_hint: str | None = None
