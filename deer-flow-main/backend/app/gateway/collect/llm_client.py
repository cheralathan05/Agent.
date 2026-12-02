"""Local Ollama (qwen3:8b) integration for Collect intent, planning, extraction, and Q&A."""

from __future__ import annotations

import json
import logging
import re
from typing import Any

import httpx

logger = logging.getLogger(__name__)

OLLAMA_BASE_URL = "http://127.0.0.1:11434"
DEFAULT_COLLECT_MODEL = "qwen3:8b"
EXPECTED_MODEL_ID_PREFIX = "500a1f067a9f"


def _strip_json_fences(raw: str) -> str:
    txt = raw.strip()
    txt = re.sub(r"<think>[\s\S]*?</think>", "", txt, flags=re.IGNORECASE).strip()
    m = re.search(r"```(?:json)?\s*([\s\S]*?)```", txt, flags=re.IGNORECASE)
    if m:
        return m.group(1).strip()
    return txt


def _extract_json_object(raw: str) -> dict[str, Any] | None:
    cleaned = _strip_json_fences(raw)
    try:
        parsed = json.loads(cleaned)
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        m = re.search(r"\{[\s\S]*\}", cleaned)
        if not m:
            return None
        try:
            parsed = json.loads(m.group(0))
            return parsed if isinstance(parsed, dict) else None
        except Exception:
            return None


def resolve_ollama_model_tag(model_name: str | None) -> str:
    if not model_name or model_name in {"qwen3-8b", "qwen3:8b", EXPECTED_MODEL_ID_PREFIX}:
        return DEFAULT_COLLECT_MODEL
    if model_name in {"qwen2-5-0-5b", "qwen2.5:0.5b"}:
        return "qwen2.5:0.5b"
    return model_name


async def check_ollama_health(model_name: str | None = None) -> dict[str, Any]:
    """Inspect live local Ollama availability and qwen3:8b model presence."""
    tag = resolve_ollama_model_tag(model_name)
    try:
        async with httpx.AsyncClient(timeout=4.0) as client:
            resp = await client.get(f"{OLLAMA_BASE_URL}/api/tags")
            resp.raise_for_status()
            data = resp.json()
            models = data.get("models") or []
            matched = next((m for m in models if m.get("name") == tag or str(m.get("digest", "")).startswith(EXPECTED_MODEL_ID_PREFIX)), None)
            return {
                "available": matched is not None,
                "ollama_reachable": True,
                "model_tag": tag,
                "model_digest": (matched or {}).get("digest"),
                "models": [m.get("name") for m in models],
            }
    except Exception as exc:
        return {
            "available": False,
            "ollama_reachable": False,
            "model_tag": tag,
            "error": str(exc),
            "models": [],
        }


async def chat_completion(
    *,
    system_prompt: str,
    user_prompt: str,
    history: list[dict[str, str]] | None = None,
    model_name: str | None = None,
    temperature: float = 0.2,
    num_predict: int = 512,
    timeout: float = 45.0,
) -> tuple[str | None, str | None]:
    """Call local Ollama qwen3:8b directly; returns (text, error) and never invents success."""
    tag = resolve_ollama_model_tag(model_name)
    messages: list[dict[str, str]] = [{"role": "system", "content": system_prompt}]
    for item in (history or [])[-6:]:
        role = item.get("role", "user")
        if role in {"user", "assistant"} and item.get("content"):
            messages.append({"role": role, "content": str(item["content"])[:1500]})
    messages.append({"role": "user", "content": user_prompt})

    payload = {
        "model": tag,
        "messages": messages,
        "think": False,
        "stream": False,
        "keep_alive": "30m",
        "options": {
            "num_ctx": 4096,
            "num_predict": num_predict,
            "num_thread": 8,
            "temperature": temperature,
        },
    }
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            resp = await client.post(f"{OLLAMA_BASE_URL}/api/chat", json=payload)
            resp.raise_for_status()
            data = resp.json()
            text = str((data.get("message") or {}).get("content") or "").strip()
            return (text or None), (None if text else "Ollama returned an empty response.")
    except (httpx.HTTPError, TimeoutError, ValueError) as exc:
        logger.warning("Collect Ollama call failed (%s): %s", tag, exc)
        return None, str(exc)


async def structured_json_completion(
    *,
    system_prompt: str,
    user_prompt: str,
    model_name: str | None = None,
    timeout: float = 35.0,
) -> tuple[dict[str, Any] | None, str | None]:
    raw, err = await chat_completion(
        system_prompt=system_prompt + "\nReturn valid JSON only with no markdown commentary.",
        user_prompt=user_prompt,
        model_name=model_name,
        temperature=0.05,
        num_predict=600,
        timeout=timeout,
    )
    if err or not raw:
        return None, err or "Empty LLM output"
    parsed = _extract_json_object(raw)
    if parsed is None:
        return None, "Model output was not valid JSON"
    return parsed, None
