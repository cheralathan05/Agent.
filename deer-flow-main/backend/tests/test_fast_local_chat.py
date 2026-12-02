"""Tests for FastLocalChatMiddleware and local Ollama CPU optimization."""

from __future__ import annotations

from types import SimpleNamespace

from langchain.agents.middleware.types import ModelRequest
from langchain_core.messages import AIMessage, HumanMessage, SystemMessage, ToolMessage
from langchain_core.tools import tool

from luminaai.agents.middlewares.fast_local_chat_middleware import (
    FastLocalChatMiddleware,
    should_use_fast_local_chat,
)


@tool
def dummy_tool(query: str) -> str:
    """Dummy tool for testing request tool stripping."""
    return query


def _make_request(messages, *, system_text: str = "Huge 4000-token system prompt") -> ModelRequest:
    return ModelRequest(
        model=SimpleNamespace(),
        messages=messages,
        system_message=SystemMessage(content=system_text),
        tools=[dummy_tool],
        tool_choice=None,
        state={"messages": messages},
        runtime=SimpleNamespace(),
    )


def test_fast_local_chat_activates_for_casual_turns():
    mw = FastLocalChatMiddleware(enabled=True)
    req = _make_request(
        [
            SystemMessage(content="<system-reminder>large context</system-reminder>"),
            HumanMessage(content="--- BEGIN USER INPUT ---\nhyi\n--- END USER INPUT ---"),
        ]
    )
    assert should_use_fast_local_chat(req) is True

    captured: list[ModelRequest] = []
    mw.wrap_model_call(req, lambda r: captured.append(r) or r)  # type: ignore[arg-type, return-value]
    assert len(captured) == 1
    out = captured[0]
    assert out.tools == []
    assert "LuminaAI" in str(out.system_message.content)
    assert len(str(out.system_message.content)) < 120
    assert all(not isinstance(m, SystemMessage) for m in out.messages)
    assert out.messages[-1].content == "hyi"


def test_fast_local_chat_preserves_tools_for_real_tasks():
    mw = FastLocalChatMiddleware(enabled=True)
    tool_prompts = [
        "read package.json",
        "create a python script to parse CSV",
        "run pytest in my project",
        "check git status",
        "https://example.com summarize this page",
        "/brainstorm features",
        "<uploaded_files>report.pdf</uploaded_files>\nsummarize",
        "Conduct a deep dive research on chatgpt, and summarize the findings.",
        "Collect data from companies and create a report.",
    ]
    for prompt in tool_prompts:
        req = _make_request([HumanMessage(content=prompt)])
        assert should_use_fast_local_chat(req) is False, f"Should keep full tools for: {prompt}"
        captured: list[ModelRequest] = []
        mw.wrap_model_call(req, lambda r: captured.append(r) or r)  # type: ignore[arg-type, return-value]
        assert len(captured[0].tools) == 1


def test_fast_local_chat_preserves_tool_loops_and_disabled_state():
    mw_disabled = FastLocalChatMiddleware(enabled=False)
    req_hi = _make_request([HumanMessage(content="hi")])
    captured: list[ModelRequest] = []
    mw_disabled.wrap_model_call(req_hi, lambda r: captured.append(r) or r)  # type: ignore[arg-type, return-value]
    assert len(captured[0].tools) == 1

    mw_enabled = FastLocalChatMiddleware(enabled=True)
    req_after_tool = _make_request(
        [
            HumanMessage(content="hi"),
            AIMessage(content="", tool_calls=[{"name": "dummy_tool", "args": {"query": "x"}, "id": "1"}]),
            ToolMessage(content="ok", tool_call_id="1"),
            HumanMessage(content="thanks"),
        ]
    )
    assert should_use_fast_local_chat(req_after_tool) is False
    captured_tool: list[ModelRequest] = []
    mw_enabled.wrap_model_call(req_after_tool, lambda r: captured_tool.append(r) or r)  # type: ignore[arg-type, return-value]
    assert len(captured_tool[0].tools) == 1
