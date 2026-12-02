"""Real web search, SSRF-safe webpage retrieval, DOM/link parsing, and document ingestion."""

from __future__ import annotations

import asyncio
import csv
import hashlib
import io
import ipaddress
import json
import logging
import os
import re
import socket
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, unquote, urljoin, urlparse

import httpx
from bs4 import BeautifulSoup

logger = logging.getLogger(__name__)
_DDGS_BLOCKED = False

_SOCIAL_OR_AGGREGATOR_HOSTS = {
    "linkedin.com",
    "www.linkedin.com",
    "in.linkedin.com",
    "crunchbase.com",
    "www.crunchbase.com",
    "tracxn.com",
    "yourstory.com",
    "inc42.com",
    "wikipedia.org",
    "en.wikipedia.org",
    "github.com",
    "wellfound.com",
    "angel.co",
    "ambitionbox.com",
    "glassdoor.com",
    "naukri.com",
    "indeed.com",
    "youtube.com",
    "x.com",
    "twitter.com",
    "medium.com",
    "reddit.com",
}


def is_safe_public_url(raw_url: str) -> tuple[bool, str]:
    """Reject non-HTTP(S) schemes and loopback/private/link-local SSRF targets."""
    try:
        parsed = urlparse(raw_url.strip())
    except Exception:
        return False, "Malformed URL"
    if parsed.scheme not in {"http", "https"} or not parsed.netloc or not parsed.hostname:
        return False, "Only http/https public URLs are allowed"
    host = parsed.hostname.lower()
    if host in {"localhost", "127.0.0.1", "::1", "0.0.0.0"} or host.endswith(".local"):
        return False, "Localhost and internal hosts are blocked"
    try:
        ip = ipaddress.ip_address(host)
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
            return False, "Private or reserved IP targets are blocked"
    except ValueError:
        try:
            infos = socket.getaddrinfo(host, None)
            for info in infos[:3]:
                addr = info[4][0]
                ip = ipaddress.ip_address(addr.split("%")[0])
                if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
                    return False, "Resolved host points to a private/reserved IP"
        except Exception:
            # Allow DNS lookup to happen during actual httpx fetch if transient
            pass
    return True, ""


def classify_source(url: str) -> tuple[str, bool]:
    host = (urlparse(url).hostname or "").lower()
    if "linkedin.com" in host:
        return "linkedin", ("/company/" in url.lower())
    if any(k in url.lower() for k in ("/careers", "/jobs", "greenhouse.io", "lever.co", "workable.com")):
        return "careers_page", True
    if host in _SOCIAL_OR_AGGREGATOR_HOSTS or any(host.endswith("." + d) for d in _SOCIAL_OR_AGGREGATOR_HOSTS):
        return "search_result", False
    return "official_website", True


async def search_web_real(
    query: str,
    *,
    max_results: int = 8,
    recent_only: bool = False,
) -> tuple[list[dict[str, Any]], str | None]:
    """Discover real web sources via Serper/Exa (if keys exist) or DuckDuckGo (ddgs)."""
    serper_key = os.environ.get("SERPER_API_KEY", "").strip()
    if serper_key:
        try:
            payload: dict[str, Any] = {"q": query, "num": min(20, max_results)}
            if recent_only:
                payload["tbs"] = "qdr:y"
            async with httpx.AsyncClient(timeout=12.0) as client:
                resp = await client.post(
                    os.environ.get("SERPER_BASE_URL", "https://google.serper.dev") + "/search",
                    json=payload,
                    headers={"X-API-KEY": serper_key, "Content-Type": "application/json"},
                )
                resp.raise_for_status()
                items = []
                for row in (resp.json().get("organic") or [])[:max_results]:
                    link = str(row.get("link") or "").strip()
                    if link:
                        items.append(
                            {
                                "url": link,
                                "title": str(row.get("title") or ""),
                                "snippet": str(row.get("snippet") or ""),
                                "published_at": row.get("date"),
                            }
                        )
                if items:
                    return items, None
        except Exception as exc:
            logger.warning("Serper search failed, falling back to ddgs: %s", exc)

    global _DDGS_BLOCKED
    if not _DDGS_BLOCKED:
        def _ddgs_sync() -> list[dict[str, Any]]:
            from ddgs import DDGS

            timelimit = "y" if recent_only else None
            out: list[dict[str, Any]] = []
            with DDGS() as ddgs:
                for r in ddgs.text(query, max_results=max_results, timelimit=timelimit):
                    href = str(r.get("href") or r.get("url") or "").strip()
                    if not href:
                        continue
                    out.append(
                        {
                            "url": href,
                            "title": str(r.get("title") or ""),
                            "snippet": str(r.get("body") or r.get("snippet") or ""),
                            "published_at": None,
                        }
                    )
            return out

        try:
            rows = await asyncio.to_thread(_ddgs_sync)
            if rows:
                return rows, None
        except Exception as exc:
            msg = str(exc).lower()
            if isinstance(exc, (ImportError, OSError)) or "primp" in msg or "dll" in msg:
                _DDGS_BLOCKED = True
            logger.warning("DDGS search failed for %r (%s); trying pure-Python DuckDuckGo HTML fallback", query, exc)

    # Pure-Python httpx + BeautifulSoup fallback (resilient when primp DLL is blocked on Windows)
    try:
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        }
        form_data: dict[str, str] = {"q": query}
        if recent_only:
            form_data["df"] = "y"
        async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
            resp = await client.post("https://html.duckduckgo.com/html/", data=form_data, headers=headers)
            resp.raise_for_status()
        soup = BeautifulSoup(resp.text, "html.parser")
        items: list[dict[str, Any]] = []
        for block in soup.select(".result"):
            a_tag = block.select_one(".result__a")
            if not a_tag:
                continue
            href = str(a_tag.get("href") or "").strip()
            if href.startswith("//"):
                href = "https:" + href
            parsed = urlparse(href)
            if "duckduckgo.com" in (parsed.hostname or "") and parsed.path.startswith("/l/"):
                uddg = parse_qs(parsed.query).get("uddg")
                if uddg:
                    href = unquote(uddg[0])
            if not href.startswith(("http://", "https://")):
                continue
            snip_el = block.select_one(".result__snippet")
            items.append(
                {
                    "url": href,
                    "title": a_tag.get_text(" ", strip=True),
                    "snippet": snip_el.get_text(" ", strip=True) if snip_el else "",
                    "published_at": None,
                }
            )
            if len(items) >= max_results:
                break
        return items, None
    except Exception as html_exc:
        logger.warning("DuckDuckGo HTML fallback failed for %r: %s", query, html_exc)
        return [], str(html_exc)


async def fetch_webpage_real(url: str, *, timeout: float = 6.0) -> dict[str, Any]:
    """Fetch a public webpage with BeautifulSoup parsing and factual link/contact extraction."""
    safe, reason = is_safe_public_url(url)
    if not safe:
        return {"ok": False, "url": url, "status": None, "error": reason}

    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
    }
    try:
        async with httpx.AsyncClient(timeout=timeout, follow_redirects=True) as client:
            resp = await client.get(url, headers=headers)
            status = resp.status_code
            ctype = (resp.headers.get("content-type") or "").lower()
            if status >= 400:
                return {"ok": False, "url": str(resp.url), "status": status, "error": f"HTTP {status}"}
            if "html" not in ctype and "text" not in ctype and "json" not in ctype and "xml" not in ctype:
                return {"ok": False, "url": str(resp.url), "status": status, "error": f"Unsupported content-type: {ctype}"}

            raw_text = resp.text[:350_000]
            final_url = str(resp.url)
            soup = BeautifulSoup(raw_text, "html.parser")
            for tag in soup(["script", "style", "noscript", "svg"]):
                tag.decompose()

            title = ""
            if soup.title and soup.title.string:
                title = soup.title.string.strip()
            meta_desc = ""
            desc_tag = soup.find("meta", attrs={"name": "description"}) or soup.find("meta", attrs={"property": "og:description"})
            if desc_tag and desc_tag.get("content"):
                meta_desc = str(desc_tag.get("content")).strip()

            published_at = None
            for attr_key, attr_val in [
                ("property", "article:published_time"),
                ("property", "article:modified_time"),
                ("name", "date"),
                ("name", "pubdate"),
            ]:
                mtag = soup.find("meta", attrs={attr_key: attr_val})
                if mtag and mtag.get("content"):
                    published_at = str(mtag.get("content")).strip()[:64]
                    break

            links: list[str] = []
            linkedin_url = ""
            careers_url = ""
            emails: set[str] = set()
            for a in soup.find_all("a", href=True):
                href = str(a["href"]).strip()
                if href.startswith("mailto:"):
                    email = href[7:].split("?")[0].strip()
                    if "@" in email and "." in email:
                        emails.add(email)
                    continue
                abs_url = urljoin(final_url, href)
                low = abs_url.lower()
                if "linkedin.com/company/" in low and not linkedin_url:
                    linkedin_url = abs_url.split("?")[0]
                if any(k in low for k in ("/careers", "/jobs", "careers.", "jobs.")) and not careers_url:
                    careers_url = abs_url
                if abs_url.startswith(("http://", "https://")) and len(links) < 40:
                    links.append(abs_url)

            body_text = re.sub(r"\s+", " ", soup.get_text(" ", strip=True)).strip()
            for m in re.findall(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", body_text[:8000]):
                if not m.endswith((".png", ".jpg", ".svg", ".webp")):
                    emails.add(m)

            content_hash = hashlib.sha256(body_text[:12000].encode("utf-8", errors="ignore")).hexdigest()[:32]
            return {
                "ok": True,
                "url": final_url,
                "domain": (urlparse(final_url).hostname or "").lower(),
                "status": status,
                "title": title[:512],
                "meta_desc": meta_desc[:1000],
                "published_at": published_at,
                "text": body_text[:12000],
                "linkedin_url": linkedin_url,
                "careers_url": careers_url,
                "emails": sorted(emails)[:5],
                "links": links,
                "content_hash": content_hash,
            }
    except Exception as exc:
        return {"ok": False, "url": url, "status": None, "error": str(exc)}


def parse_uploaded_file_bytes(filename: str, content: bytes) -> dict[str, Any]:
    """Parse uploaded documents (.txt, .md, .csv, .json, .xlsx, .html) into readable research text."""
    ext = Path(filename).suffix.lower()
    text = ""
    extracted_urls: list[str] = []
    if ext in {".txt", ".md", ".log"}:
        text = content.decode("utf-8", errors="ignore")
    elif ext == ".json":
        try:
            obj = json.loads(content.decode("utf-8", errors="ignore"))
            text = json.dumps(obj, indent=2, ensure_ascii=False)
        except Exception:
            text = content.decode("utf-8", errors="ignore")
    elif ext == ".csv":
        decoded = content.decode("utf-8", errors="ignore")
        reader = csv.reader(io.StringIO(decoded))
        rows = list(reader)[:200]
        text = "\n".join(" | ".join(r) for r in rows)
    elif ext == ".xlsx":
        import openpyxl

        wb = openpyxl.load_workbook(io.BytesIO(content), read_only=True, data_only=True)
        parts: list[str] = []
        for sheet_name in wb.sheetnames[:5]:
            ws = wb[sheet_name]
            parts.append(f"[Sheet: {sheet_name}]")
            for idx, row in enumerate(ws.iter_rows(values_only=True)):
                if idx >= 150:
                    break
                vals = [str(c) if c is not None else "" for c in row]
                if any(vals):
                    parts.append(" | ".join(vals))
        text = "\n".join(parts)
    elif ext in {".html", ".htm"}:
        soup = BeautifulSoup(content.decode("utf-8", errors="ignore"), "html.parser")
        for tag in soup(["script", "style"]):
            tag.decompose()
        text = re.sub(r"\s+", " ", soup.get_text(" ", strip=True)).strip()
    else:
        text = content.decode("utf-8", errors="ignore")

    extracted_urls = re.findall(r"https?://[^\s<>\"')]+", text)[:30]
    return {
        "filename": filename,
        "text": text[:16000],
        "extracted_urls": extracted_urls,
        "content_hash": hashlib.sha256(content).hexdigest()[:32],
    }
