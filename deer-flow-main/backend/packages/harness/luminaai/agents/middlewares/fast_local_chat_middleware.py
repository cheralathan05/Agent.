"""Middleware to accelerate casual Flash-mode chats on local CPU Ollama models.

LuminaAI's full lead-agent prompt and bound tool schemas exceed 4,000 input tokens,
which forces local CPU-bound Ollama models (e.g. ``qwen3:8b`` with ``size_vram=0``)
to spend 60-180+ seconds evaluating boilerplate instructions on simple greetings
or general conversational turns.

When running in non-thinking, non-plan, non-subagent (Flash) mode on a local
``ChatOllama`` backend for a short conversational prompt that clearly does not
require tools, files, URLs, or workspace commands, this middleware replaces the
ephemeral request's system prompt with a compact assistant instruction, drops
injected reminder SystemMessages, and clears bound tool schemas in-request only.
Persisted thread state and checkpoints are never modified.
"""

from __future__ import annotations

import re
from collections.abc import Awaitable, Callable
from typing import Any, override

from langchain.agents import AgentState
from langchain.agents.middleware import AgentMiddleware
from langchain.agents.middleware.types import ModelCallResult, ModelRequest, ModelResponse
from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage, ToolMessage
from luminaai_extension_api import ContentKind, provenance_kwargs

_COMPACT_LOCAL_CHAT_PROMPT = "You are LuminaAI. Reply directly and concisely (1-2 short sentences for casual chat)."

_BEGIN_MARKER = "--- BEGIN USER INPUT ---"
_END_MARKER = "--- END USER INPUT ---"


def _unwrap_sanitized_input(text: str) -> str:
    stripped = text.strip()
    if stripped.startswith(_BEGIN_MARKER) and stripped.endswith(_END_MARKER):
        inner = stripped[len(_BEGIN_MARKER) : len(stripped) - len(_END_MARKER)]
        return inner.strip()
    return stripped

_ACTION_OR_TOOL_RE = re.compile(
    r"\b("
    r"file|files|folder|directory|path|read|write|edit|create|delete|remove|"
    r"run|execute|bash|command|shell|terminal|test|tests|pytest|build|"
    r"git|github|commit|push|pull|branch|search|web|fetch|browse|"
    r"research|collect|report|summarize|summary|findings|compare|companies|"
    r"startups|scrape|tutorial|learn|website|app|application|data|discover|investigate|"
    r"image|upload|download|skill|schedule|cron|subagent|delegate|"
    r"workspace|repo|repository|project|codebase|inspect|analyze|audit|install|"
    r"script|debug|fix|refactor|tool|tools|memory"
    r")\b",
    re.IGNORECASE,
)

_PATH_OR_URL_RE = re.compile(
    r"(https?://|[/\\][^\s]+|\.(?:py|ts|tsx|js|jsx|json|ya?ml|md|sql|csv|txt|sh|ps1)\b)",
    re.IGNORECASE,
)


def _message_text(msg: BaseMessage) -> str:
    content = getattr(msg, "content", "")
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts: list[str] = []
        for item in content:
            if isinstance(item, str):
                parts.append(item)
            elif isinstance(item, dict) and item.get("type") == "text":
                parts.append(str(item.get("text") or ""))
        return "\n".join(parts)
    return str(content or "")


def should_use_fast_local_chat(request: ModelRequest) -> bool:
    """Return True when the in-flight request is a casual non-tool turn."""
    messages = list(request.messages or [])
    if not messages:
        return False

    # Any prior tool activity means the turn belongs in the full tool-enabled loop.
    for msg in messages:
        if isinstance(msg, ToolMessage):
            return False
        if isinstance(msg, AIMessage) and getattr(msg, "tool_calls", None):
            return False

    human_messages = [m for m in messages if isinstance(m, HumanMessage)]
    if not human_messages:
        return False

    for hm in human_messages:
        if "<uploaded_files>" in _message_text(hm):
            return False

    latest_text = _unwrap_sanitized_input(_message_text(human_messages[-1]))
    if not latest_text or len(latest_text) > 220 or "\n" in latest_text:
        return False
    if latest_text.startswith("/") or "@" in latest_text:
        return False
    if _PATH_OR_URL_RE.search(latest_text):
        return False
    if _ACTION_OR_TOOL_RE.search(latest_text):
        return False
    return True


class FastLocalChatMiddleware(AgentMiddleware[AgentState]):
    """Trim boilerplate prompt and tool schemas for casual Flash local-Ollama turns."""

    def __init__(self, *, enabled: bool = True) -> None:
        super().__init__()
        self._enabled = bool(enabled)

    def release_policy_parameters(self) -> dict[str, object]:
        return {
            "enabled": self._enabled,
            "scope": "flash_local_ollama_casual_turn",
        }

    def _maybe_compact_request(self, request: ModelRequest) -> ModelRequest:
        if not self._enabled or not should_use_fast_local_chat(request):
            return request

        compact_sys = SystemMessage(
            content=_COMPACT_LOCAL_CHAT_PROMPT,
            id=getattr(request.system_message, "id", None),
            additional_kwargs=provenance_kwargs(ContentKind.MIDDLEWARE_INJECTION, "fast_local_chat"),
        )
        non_system: list[Any] = []
        for msg in request.messages:
            if isinstance(msg, SystemMessage):
                continue
            if isinstance(msg, HumanMessage) and isinstance(msg.content, str):
                unwrapped = _unwrap_sanitized_input(msg.content)
                if unwrapped != msg.content:
                    non_system.append(msg.model_copy(update={"content": unwrapped}))
                    continue
            non_system.append(msg)
        return request.override(system_message=compact_sys, messages=non_system, tools=[])

    @override
    def wrap_model_call(
        self,
        request: ModelRequest,
        handler: Callable[[ModelRequest], ModelResponse],
    ) -> ModelCallResult:
        return handler(self._maybe_compact_request(request))

    @override
    async def awrap_model_call(
        self,
        request: ModelRequest,
        handler: Callable[[ModelRequest], Awaitable[ModelResponse]],
    ) -> ModelCallResult:
        return await handler(self._maybe_compact_request(request))
