"""Typed Pydantic schemas for Universal AI App Builder."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class AttachmentMeta(BaseModel):
    name: str
    mime_type: str = "text/plain"
    size_bytes: int = 0
    content_excerpt: str = ""
    is_image: bool = False


class CreateProjectRequest(BaseModel):
    prompt: str = Field(..., min_length=3, max_length=8000)
    name: str | None = Field(default=None, max_length=200)
    build_mode: Literal["full_stack", "rapid", "enterprise"] = "full_stack"
    model_name: str = Field(default="qwen3:8b", max_length=128)
    attachments: list[AttachmentMeta] = Field(default_factory=list)


class UpdateProjectSpecRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=4000)
    category: str | None = Field(default=None, max_length=64)
    status: str | None = Field(default=None, max_length=32)
    requirements_json: dict[str, Any] | None = None
    tech_stack_json: dict[str, Any] | None = None
    design_system_json: dict[str, Any] | None = None


class ChatTurnRequest(BaseModel):
    message: str = Field(default="", max_length=8000)
    question_key: str | None = None
    selected_option: str | None = None
    decision_mode: Literal["answer", "decide", "recommend", "skip", "unknown", "change"] = "answer"
    answer_payload: dict[str, Any] = Field(default_factory=dict)


class ConfigureIntegrationRequest(BaseModel):
    provider: str = Field(..., min_length=1, max_length=64)
    api_key: str | None = Field(default=None, max_length=512)
    skip: bool = False


class ModifyAppRequest(BaseModel):
    instruction: str = Field(..., min_length=2, max_length=4000)


class SaveFileRequest(BaseModel):
    path: str = Field(..., min_length=1, max_length=512)
    content: str = Field(..., max_length=500_000)
