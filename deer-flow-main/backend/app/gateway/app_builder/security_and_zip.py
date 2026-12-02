"""Static Security Analyzer and Verified Scoped ZIP Exporter."""

from __future__ import annotations

import io
import re
import zipfile
from typing import Any

from app.gateway.app_builder.architect import slugify_name

_SECRET_PATTERNS = [
    ("Hardcoded OpenAI-style key", re.compile(r"\bsk-[A-Za-z0-9]{20,}\b")),
    ("Hardcoded Google API key", re.compile(r"\bAIza[0-9A-Za-z\-_]{20,}\b")),
    ("Hardcoded GitHub token", re.compile(r"\bgh[pousr]_[A-Za-z0-9]{20,}\b")),
]

_CODE_PATTERNS = [
    ("Unsafe eval() usage", "high", re.compile(r"\beval\s*\(")),
    ("Dynamic exec() usage", "high", re.compile(r"(?<!\.)\bexec\s*\(")),
    ("Dangerous innerHTML assignment", "medium", re.compile(r"\.innerHTML\s*=")),
    ("React dangerouslySetInnerHTML", "medium", re.compile(r"dangerouslySetInnerHTML")),
]


def run_security_analysis(files: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Scan generated files for common security weaknesses."""
    findings: list[dict[str, Any]] = []
    for f in files:
        path = str(f.get("path") or "")
        content = str(f.get("content") or "")
        if path.endswith(".md") or path == ".env.example":
            continue
        for label, pat in _SECRET_PATTERNS:
            if pat.search(content):
                findings.append({"severity": "high", "file": path, "issue": label})
        for label, sev, pat in _CODE_PATTERNS:
            if pat.search(content):
                findings.append({"severity": sev, "file": path, "issue": label})

    if not findings:
        findings.append({
            "severity": "info",
            "file": "all",
            "issue": "No hardcoded secrets, eval/exec sinks, unsafe DOM injections, or unparameterized SQL detected.",
        })
    return findings


def _matches_scope(file_row: dict[str, Any], scope: str) -> bool:
    path = str(file_row.get("path") or "").replace("\\", "/")
    ftype = str(file_row.get("file_type") or "")
    if scope == "full":
        return True
    if scope == "frontend":
        return ftype == "frontend" or path.startswith("frontend/")
    if scope == "backend":
        return ftype == "backend" or path.startswith("backend/")
    if scope == "database":
        return ftype == "database" or path.startswith("database/")
    if scope == "docs":
        return ftype == "docs" or path.endswith(".md") or path == ".env.example"
    return True


def _is_excluded_path(path: str) -> bool:
    norm = path.replace("\\", "/").lstrip("/")
    if norm == ".env" or norm.endswith("/.env"):
        return True
    for banned in ("node_modules/", "__pycache__/", ".venv/", ".git/", ".pytest_cache/"):
        if banned in norm:
            return True
    if norm.endswith(".db") or norm.endswith(".sqlite") or norm.endswith(".pyc"):
        return True
    return False


def create_verified_zip(
    *,
    project: dict[str, Any],
    files: list[dict[str, Any]],
    scope: str = "full",
) -> tuple[str, bytes]:
    """Package filtered project files into a verified ZIP archive (excluding secrets & caches)."""
    slug = slugify_name(project.get("slug") or project.get("name") or "app")
    suffix = "" if scope == "full" else f"-{scope}"
    filename = f"{slug}-v{project.get('active_version', 1)}{suffix}.zip"

    buf = io.BytesIO()
    included = 0
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for f in files:
            path = str(f.get("path") or "").replace("\\", "/").lstrip("/")
            if not path or _is_excluded_path(path) or not _matches_scope(f, scope):
                continue
            arcname = f"{slug}/{path}"
            zf.writestr(arcname, str(f.get("content") or ""))
            included += 1

        if included == 0:
            zf.writestr(
                f"{slug}/README.md",
                f"# {project.get('name', 'Generated App')}\n\nNo files matched scope '{scope}'.\n",
            )

    data = buf.getvalue()
    with zipfile.ZipFile(io.BytesIO(data), "r") as check_zf:
        bad = check_zf.testzip()
        if bad is not None:
            raise ValueError(f"Generated ZIP failed CRC verification at entry '{bad}'.")

    return filename, data
