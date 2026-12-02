"""Security helpers for MONOLITH Developer Automation: token hashing, path validation, command allowlisting, and secret redaction."""

from __future__ import annotations

import hashlib
import hmac
import re
import secrets
import shlex
from pathlib import PurePosixPath, PureWindowsPath
from typing import Any

# Allowed primary executables for unprompted execution; anything outside or
# containing shell control operators requires explicit user approval.
ALLOWED_EXECUTABLES: frozenset[str] = frozenset(
    {
        "git",
        "npm",
        "pnpm",
        "yarn",
        "npx",
        "python",
        "python3",
        "py",
        "pytest",
        "uv",
        "ruff",
        "mypy",
        "tsc",
        "eslint",
        "prettier",
        "vitest",
        "rstest",
        "playwright",
        "node",
        "mvn",
        "mvnw",
        "gradle",
        "gradlew",
        "cargo",
        "go",
        "dotnet",
        "make",
    }
)

# Dangerous subcommands or flags that always require explicit human approval
DANGEROUS_GIT_SUBCOMMANDS: frozenset[str] = frozenset({"push", "reset", "clean", "rebase", "merge"})

_SHELL_META_RE = re.compile(r"[;&|`$><\r\n]")

_SECRET_PATTERNS: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{10,}\b"), r"\1_***REDACTED***"),
    (re.compile(r"\bgithub_pat_[A-Za-z0-9_]{12,}\b"), "github_pat_***REDACTED***"),
    (re.compile(r"\bmlt_dev_[A-Za-z0-9_-]{12,}\b"), "mlt_dev_***REDACTED***"),
    (re.compile(r"\b(sk|pk|rk)-[A-Za-z0-9_-]{16,}\b"), r"\1-***REDACTED***"),
    (re.compile(r"(?i)(authorization\s*[:=]\s*(?:bearer|token|device)\s+)[^\s\"']+"), r"\1***REDACTED***"),
    (
        re.compile(
            r"(?i)\b([A-Z0-9_]*(?:API_KEY|SECRET|TOKEN|PASSWORD|PASSWD|PRIVATE_KEY|ACCESS_KEY)[A-Z0-9_]*\s*=\s*)([^\s\"']+)"
        ),
        r"\1***REDACTED***",
    ),
)


def hash_secret_token(raw_token: str) -> str:
    """Return SHA-256 hex digest of a pairing code or device token."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def constant_time_hash_equals(a: str, b: str) -> bool:
    return hmac.compare_digest(a.encode("utf-8"), b.encode("utf-8"))


def generate_pairing_code() -> str:
    """Return a short-lived human-enterable pairing code (e.g. MLT-7F3A-9C12)."""
    raw = secrets.token_hex(4).upper()
    return f"MLT-{raw[:4]}-{raw[4:]}"


def generate_device_token() -> str:
    """Return a high-entropy device bearer token."""
    return f"mlt_dev_{secrets.token_urlsafe(36)}"


def redact_secrets(text: str | None) -> str:
    """Mask credential tokens, Bearer headers, and secret env assignments in text."""
    if not text:
        return ""
    masked = text
    for pattern, repl in _SECRET_PATTERNS:
        masked = pattern.sub(repl, masked)
    return masked


def normalize_and_validate_project_path(raw_path: str) -> str:
    """Validate a local project directory path against traversal and malformed syntax."""
    if not raw_path or "\x00" in raw_path:
        raise ValueError("Project path must be a non-empty valid directory path.")
    cleaned = raw_path.strip()
    if not cleaned:
        raise ValueError("Project path must not be blank.")

    # Detect Windows path (e.g. C:\Users\...) vs POSIX path (/tmp/...)
    if re.match(r"^[A-Za-z]:[\\/]", cleaned):
        parts = PureWindowsPath(cleaned).parts
        if ".." in parts:
            raise ValueError("Path traversal ('..') is not allowed in project paths.")
        return str(PureWindowsPath(cleaned))
    if cleaned.startswith("\\\\"):
        raise ValueError("UNC network paths are not permitted.")
    posix = PurePosixPath(cleaned)
    if not posix.is_absolute():
        raise ValueError("Project path must be an absolute path (e.g., C:\\Projects\\my-app or /workspace/app).")
    if ".." in posix.parts:
        raise ValueError("Path traversal ('..') is not allowed in project paths.")
    return str(posix)


def parse_command_argv(command: str) -> list[str]:
    """Parse a command string into argv tokens safely."""
    if not command or not command.strip():
        raise ValueError("Command cannot be empty.")
    if _SHELL_META_RE.search(command):
        raise ValueError("Shell metacharacters (;, &, |, `, $, >, <) are blocked; run one command per step.")
    try:
        # posix=False preserves Windows backslashes if quoted, strip surrounding quotes
        tokens = shlex.split(command, posix=True)
    except ValueError as exc:
        raise ValueError(f"Malformed command quoting: {exc}") from exc
    if not tokens:
        raise ValueError("Command cannot be empty.")
    return tokens


def classify_command(command: str, *, scripts: dict[str, Any] | None = None) -> tuple[bool, bool, str]:
    """Classify a command for allowlist & approval enforcement.

    Returns:
        ``(is_allowed, requires_approval, reason)``
        - ``is_allowed=False`` means hard-blocked (shell metacharacters or empty).
        - ``requires_approval=True`` means valid syntax but outside automatic allowlist.
    """
    try:
        argv = parse_command_argv(command)
    except ValueError as exc:
        return False, True, str(exc)

    exe_raw = argv[0].replace("\\", "/").rsplit("/", 1)[-1].lower()
    if exe_raw.endswith(".exe") or exe_raw.endswith(".cmd") or exe_raw.endswith(".bat") or exe_raw.endswith(".ps1"):
        exe_base = exe_raw.rsplit(".", 1)[0]
    else:
        exe_base = exe_raw

    if exe_base not in ALLOWED_EXECUTABLES:
        return True, True, f"Executable '{exe_base}' is outside the automatic allowlist and requires approval."

    if exe_base == "git" and len(argv) >= 2:
        sub = argv[1].lower()
        if sub in DANGEROUS_GIT_SUBCOMMANDS or "--force" in argv or "-f" in argv:
            return True, True, f"Git operation 'git {sub}' modifies history or remotes and requires approval."

    # Check if running a package manager script (npm/pnpm/yarn run <script>)
    if exe_base in {"npm", "pnpm", "yarn"} and scripts is not None and len(argv) >= 2:
        sub = argv[1].lower()
        if sub in {"test", "build", "lint", "typecheck"}:
            return True, False, "Standard allowlisted package script."
        if sub == "run" and len(argv) >= 3 and argv[2] in scripts:
            return True, False, f"Detected project script '{argv[2]}'."

    return True, False, "Allowlisted developer command."


def is_sensitive_file_path(rel_path: str, excluded_patterns: list[str] | None = None) -> bool:
    """Return True if a repo-relative path matches protected secret/credential patterns."""
    norm = rel_path.replace("\\", "/").strip()
    name = norm.rsplit("/", 1)[-1].lower()
    if name in {".env", ".credentials_key", "id_rsa", "id_ed25519"} or name.startswith(".env."):
        return True
    if name.endswith((".pem", ".key", ".p12", ".pfx", ".keystore")):
        return True
    for pat in excluded_patterns or []:
        p = pat.strip().lower()
        if not p:
            continue
        if p.startswith("*.") and name.endswith(p[1:]):
            return True
        if p.endswith("*") and name.startswith(p[:-1]):
            return True
        if name == p or norm.lower() == p:
            return True
    return False
