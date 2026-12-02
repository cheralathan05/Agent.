"""
Web Search Tool - Search the web using DuckDuckGo (no API key required).
"""

import json
import logging
from urllib.parse import parse_qs, unquote, urlparse

from langchain.tools import tool

from luminaai.community.search_max_results import DEFAULT_MAX_RESULTS, coerce_max_results
from luminaai.community.search_time_range import DDGS_TIMELIMIT_BY_TIME_RANGE, SearchTimeRange
from luminaai.community.url_safety import safe_public_result_url
from luminaai.config import get_app_config

logger = logging.getLogger(__name__)


class DDGSearchError(RuntimeError):
    """Raised when a DuckDuckGo search cannot be executed.

    ``_search_text`` returns an empty list when the search ran and matched
    nothing. Execution failures (client initialization, rate limits,
    timeouts, blocked requests, SDK errors, a missing ddgs dependency) raise
    this error instead, so ``web_search_tool`` can report the failure rather
    than "No results found".
    """


DEFAULT_BACKEND = "auto"
DEFAULT_REGION = "wt-wt"
DEFAULT_SAFESEARCH = "moderate"
DEFAULT_WIKIPEDIA_REGION = "us-en"

WIKIPEDIA_BACKENDS = {"auto", "all", "wikipedia"}
# ddgs 9.14.1: enabled text engines whose implementations honor ``timelimit``.
# Google and Bing also implement it but are disabled upstream in this release.
TIME_RANGE_CAPABLE_BACKENDS = ("brave", "duckduckgo", "yahoo")
DEFAULT_TIME_RANGE_BACKEND = ",".join(TIME_RANGE_CAPABLE_BACKENDS)
WIKIPEDIA_LANGUAGE_ALIASES = {
    "jp": "ja",
    "kr": "ko",
    "tzh": "zh",
    "wt": "en",
}


def _normalize_backend(backend: str | list[str] | tuple[str, ...] | None) -> str:
    if backend is None:
        return DEFAULT_BACKEND
    if isinstance(backend, (list, tuple)):
        return ",".join(str(part).strip() for part in backend if str(part).strip()) or DEFAULT_BACKEND
    return str(backend).strip() or DEFAULT_BACKEND


def _normalize_setting(value: str | None, default: str) -> str:
    return str(value).strip() if value else default


def _resolve_time_range_backend(backend: str | list[str] | tuple[str, ...] | None) -> str:
    """Exclude DDGS text backends that ignore the native time limit."""
    normalized_backend = _normalize_backend(backend)
    configured_backends = [part.strip().lower() for part in normalized_backend.split(",") if part.strip()]
    if any(part in {"auto", "all"} for part in configured_backends):
        return DEFAULT_TIME_RANGE_BACKEND

    supported_backends = [part for part in configured_backends if part in TIME_RANGE_CAPABLE_BACKENDS]
    excluded_backends = [part for part in configured_backends if part not in TIME_RANGE_CAPABLE_BACKENDS]
    if excluded_backends:
        logger.warning("Ignoring DDGS backends without time-range support: %s", ", ".join(excluded_backends))
    return ",".join(supported_backends) or DEFAULT_TIME_RANGE_BACKEND


def _backend_includes_wikipedia(backend: str | list[str] | tuple[str, ...] | None) -> bool:
    backend = _normalize_backend(backend)
    return any(part.strip().lower() in WIKIPEDIA_BACKENDS for part in backend.split(","))


def _contains_codepoint(query: str, ranges: tuple[tuple[int, int], ...]) -> bool:
    return any(start <= ord(char) <= end for char in query for start, end in ranges)


def _infer_wikipedia_region(query: str) -> str:
    """Pick a valid Wikipedia language region when DDGS' worldwide region is used."""
    if _contains_codepoint(query, ((0x3040, 0x30FF), (0x31F0, 0x31FF))):
        return "jp-ja"
    if _contains_codepoint(query, ((0xAC00, 0xD7AF), (0x1100, 0x11FF), (0x3130, 0x318F))):
        return "kr-ko"
    if _contains_codepoint(query, ((0x3400, 0x9FFF),)):
        return "cn-zh"
    if _contains_codepoint(query, ((0x0400, 0x04FF),)):
        return "ru-ru"
    if _contains_codepoint(query, ((0x0370, 0x03FF),)):
        return "gr-el"
    if _contains_codepoint(query, ((0x0590, 0x05FF),)):
        return "il-he"
    if _contains_codepoint(query, ((0x0600, 0x06FF),)):
        return "xa-ar"
    return DEFAULT_WIKIPEDIA_REGION


def _resolve_ddgs_region(query: str, region: str | None, backend: str | list[str] | tuple[str, ...] | None) -> str:
    """
    DDGS' wikipedia engine treats the second part of region as a Wikipedia
    subdomain. Its default worldwide region, wt-wt, becomes wt.wikipedia.org.
    """
    normalized_region = _normalize_setting(region, DEFAULT_REGION).lower()
    if not _backend_includes_wikipedia(backend):
        return normalized_region

    if normalized_region == DEFAULT_REGION:
        return _infer_wikipedia_region(query)

    if "-" not in normalized_region:
        return DEFAULT_WIKIPEDIA_REGION

    country, language = normalized_region.split("-", 1)
    return f"{country}-{WIKIPEDIA_LANGUAGE_ALIASES.get(language, language)}"


def _unwrap_ddg_href(raw_href: str) -> str:
    href = raw_href.strip()
    if href.startswith("//"):
        href = "https:" + href
    parsed = urlparse(href)
    if "duckduckgo.com" in (parsed.hostname or "") and parsed.path.startswith("/l/"):
        uddg = parse_qs(parsed.query).get("uddg")
        if uddg:
            return unquote(uddg[0])
    return href


def _search_ddg_html(
    query: str,
    max_results: int = DEFAULT_MAX_RESULTS,
    time_range: SearchTimeRange | None = None,
) -> list[dict]:
    """Pure-Python httpx + BeautifulSoup DuckDuckGo HTML fallback when native ddgs/primp DLL is unavailable."""
    import httpx
    from bs4 import BeautifulSoup

    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    }
    data: dict[str, str] = {"q": query}
    if time_range in {"day", "week", "month", "year"}:
        data["df"] = time_range[0]
    resp = httpx.post("https://html.duckduckgo.com/html/", data=data, headers=headers, timeout=15.0, follow_redirects=True)
    resp.raise_for_status()
    soup = BeautifulSoup(resp.text, "html.parser")
    results: list[dict] = []
    for block in soup.select(".result"):
        a_tag = block.select_one(".result__a")
        if not a_tag:
            continue
        href = _unwrap_ddg_href(str(a_tag.get("href") or ""))
        if not href.startswith(("http://", "https://")):
            continue
        snip_el = block.select_one(".result__snippet")
        results.append(
            {
                "title": a_tag.get_text(" ", strip=True),
                "href": href,
                "body": snip_el.get_text(" ", strip=True) if snip_el else "",
            }
        )
        if len(results) >= max_results:
            break
    return results


_DDGS_BLOCKED = False


def _search_text(
    query: str,
    max_results: int = DEFAULT_MAX_RESULTS,
    region: str | None = DEFAULT_REGION,
    safesearch: str | None = DEFAULT_SAFESEARCH,
    backend: str | list[str] | tuple[str, ...] | None = DEFAULT_BACKEND,
    time_range: SearchTimeRange | None = None,
) -> list[dict]:
    """
    Execute text search using DuckDuckGo, falling back to pure-Python httpx HTML search
    when ddgs/primp native bindings are blocked or unavailable.
    """
    global _DDGS_BLOCKED
    if _DDGS_BLOCKED:
        try:
            return _search_ddg_html(query, max_results=max_results, time_range=time_range)
        except Exception as fallback_exc:
            raise DDGSearchError(f"ddgs blocked and HTML fallback failed: {fallback_exc}") from fallback_exc

    try:
        from ddgs import DDGS
    except (ImportError, OSError):
        _DDGS_BLOCKED = True
        try:
            return _search_ddg_html(query, max_results=max_results, time_range=time_range)
        except Exception as fallback_exc:
            raise DDGSearchError(f"ddgs unavailable and HTML fallback failed: {fallback_exc}") from fallback_exc

    try:
        ddgs = DDGS(timeout=30)

        backend = _resolve_time_range_backend(backend) if time_range is not None else _normalize_backend(backend)
        safesearch = _normalize_setting(safesearch, DEFAULT_SAFESEARCH)
        effective_region = _resolve_ddgs_region(query, region, backend)
        search_kwargs: dict[str, object] = {
            "region": effective_region,
            "safesearch": safesearch,
            "max_results": max_results,
            "backend": backend,
        }
        if time_range is not None:
            search_kwargs["timelimit"] = DDGS_TIMELIMIT_BY_TIME_RANGE[time_range]
        results = ddgs.text(query, **search_kwargs)
        return list(results) if results else []

    except Exception as e:
        if str(e).strip().rstrip(".!").lower() == "no results found":
            return []
        try:
            return _search_ddg_html(query, max_results=max_results, time_range=time_range)
        except Exception:
            raise DDGSearchError(f"{type(e).__name__}: {e}") from e


@tool("web_search", parse_docstring=True)
def web_search_tool(
    query: str,
    max_results: int = DEFAULT_MAX_RESULTS,
    time_range: SearchTimeRange | None = None,
) -> str:
    """Search the web for information. Use this tool to find current information, news, articles, and facts from the internet.

    Args:
        query: Search keywords describing what you want to find. Be specific for better results.
        max_results: Maximum number of results to return. Default is 5.
        time_range: Optional relative publication/update window. Use only when the request requires recent results.
    """
    config = get_app_config().get_tool_config("web_search")
    region = DEFAULT_REGION
    safesearch = DEFAULT_SAFESEARCH
    backend = DEFAULT_BACKEND

    if config is not None:
        # Override tool call defaults from config if set.
        max_results = config.model_extra.get("max_results", max_results)
        region = config.model_extra.get("region", region)
        safesearch = config.model_extra.get("safesearch", safesearch)
        backend = config.model_extra.get("backend", backend)

    try:
        results = _search_text(
            query=query,
            max_results=coerce_max_results(max_results, provider="DDG Search", logger=logger),
            region=region,
            safesearch=safesearch,
            backend=backend,
            time_range=time_range,
        )
    except DDGSearchError as e:
        logger.error("DuckDuckGo search failed: %s", e)
        return json.dumps({"error": f"DuckDuckGo search failed: {e}", "query": query}, ensure_ascii=False)

    if not results:
        return json.dumps({"error": "No results found", "query": query}, ensure_ascii=False)

    normalized_results = [
        {
            "title": r.get("title", ""),
            "url": safe_public_result_url(r.get("href", r.get("link"))),
            "content": r.get("body", r.get("snippet", "")),
        }
        for r in results
    ]

    output = {
        "query": query,
        "total_results": len(normalized_results),
        "results": normalized_results,
    }

    return json.dumps(output, indent=2, ensure_ascii=False)
