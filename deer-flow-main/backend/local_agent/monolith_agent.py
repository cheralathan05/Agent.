"""MONOLITH Windows Local Agent.

Connects outbound via authenticated WebSocket to the MONOLITH Gateway so your
registered local projects (alongside VS Code) can be inspected, managed with real
Git, tested, built, and automated securely without exposing an open remote shell.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import logging
import os
import platform
import re
import shlex
import shutil
import socket
import subprocess
import sys
from pathlib import Path
from typing import Any

import httpx
import websockets

AGENT_VERSION = "1.0.0"

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [MONOLITH-AGENT] %(levelname)s %(message)s",
)
logger = logging.getLogger("monolith_agent")

_ALLOWED_EXECUTABLES = frozenset(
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

_SECRET_RE = re.compile(
    r"(?i)(\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{10,}|\bgithub_pat_[A-Za-z0-9_]{12,}|\bmlt_dev_[A-Za-z0-9_-]{12,}|\b(?:sk|pk|rk)-[A-Za-z0-9_-]{16,})"
)


def default_config_path() -> Path:
    if sys.platform == "win32":
        base = Path(os.environ.get("LOCALAPPDATA") or (Path.home() / "AppData" / "Local"))
        return base / "MONOLITH" / "agent.json"
    return Path.home() / ".config" / "monolith" / "agent.json"


def load_config(path: Path) -> dict[str, Any]:
    if not path.exists():
        raise FileNotFoundError(f"Agent config not found at {path}. Run `pair` first.")
    return json.loads(path.read_text(encoding="utf-8"))


def save_config(path: Path, data: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=2), encoding="utf-8")
    tmp.replace(path)


def redact(text: str) -> str:
    return _SECRET_RE.sub("***REDACTED***", text)


def detect_capabilities() -> dict[str, Any]:
    tools = {}
    for cmd in ("git", "code", "node", "npm", "pnpm", "yarn", "python", "uv", "pytest", "mvn", "gradle", "cargo", "go"):
        tools[cmd] = shutil.which(cmd) is not None
    return {
        "platform": sys.platform,
        "machine": platform.machine(),
        "python_version": platform.python_version(),
        "tools": tools,
    }


def _resolve_dir(raw_path: str) -> Path:
    if not raw_path or "\x00" in raw_path:
        raise ValueError("Directory path must be non-empty.")
    p = Path(raw_path).expanduser().resolve()
    if not p.exists() or not p.is_dir():
        raise FileNotFoundError(f"Directory does not exist: {raw_path}")
    return p


def _run_subprocess_sync(argv: list[str], cwd: Path, timeout: float = 30.0) -> tuple[int, str, str]:
    exe = shutil.which(argv[0]) or argv[0]
    proc = subprocess.run(
        [exe, *argv[1:]],
        cwd=str(cwd),
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=timeout,
        shell=False,
    )
    return proc.returncode, proc.stdout, proc.stderr


def browse_directories(raw_path: str) -> dict[str, Any]:
    if not raw_path.strip():
        if sys.platform == "win32":
            drives = []
            for letter in "CDEFGHIJKLMNOPQRSTUVWXYZ":
                drive = Path(f"{letter}:\\")
                if drive.exists():
                    drives.append({"name": f"{letter}:\\", "path": str(drive), "is_git_repo": False})
            home = Path.home()
            return {"current_path": "", "parent_path": None, "entries": [{"name": f"Home ({home.name})", "path": str(home), "is_git_repo": (home / ".git").exists()}, *drives]}
        root = Path("/")
        entries = [
            {"name": item.name, "path": str(item), "is_git_repo": (item / ".git").exists()}
            for item in sorted(root.iterdir(), key=lambda x: x.name.lower())
            if item.is_dir() and not item.name.startswith(".")
        ][:120]
        return {"current_path": str(root), "parent_path": None, "entries": entries}

    target = _resolve_dir(raw_path)
    entries = []
    for item in sorted(target.iterdir(), key=lambda x: x.name.lower()):
        try:
            if item.is_dir() and not item.name.startswith("."):
                entries.append(
                    {
                        "name": item.name,
                        "path": str(item),
                        "is_git_repo": (item / ".git").exists(),
                    }
                )
        except OSError:
            continue
        if len(entries) >= 160:
            break
    parent = str(target.parent) if target.parent != target else None
    return {"current_path": str(target), "parent_path": parent, "entries": entries}


def _scan_stack_dir(
    scan_dir: Path,
    *,
    prefix: str,
    languages: set[str],
    frameworks: set[str],
    package_managers: list[str],
    scripts: dict[str, str],
    dependencies: list[dict[str, str]],
) -> None:
    def _add_pm(pm: str) -> None:
        if pm not in package_managers:
            package_managers.append(pm)

    def _add_script(name: str, cmd: str) -> None:
        key = f"{prefix}:{name}" if prefix else name
        scripts.setdefault(key, cmd)

    pkg_json = scan_dir / "package.json"
    if pkg_json.is_file():
        languages.add("JavaScript")
        try:
            pkg = json.loads(pkg_json.read_text(encoding="utf-8", errors="replace"))
            for k, v in (pkg.get("scripts") or {}).items():
                _add_script(str(k), str(v))
            all_deps = {**(pkg.get("dependencies") or {}), **(pkg.get("devDependencies") or {})}
            if "typescript" in all_deps or (scan_dir / "tsconfig.json").is_file():
                languages.add("TypeScript")
            for fw, label in (
                ("next", "Next.js"),
                ("react", "React"),
                ("vue", "Vue"),
                ("express", "Express"),
                ("nestjs", "NestJS"),
                ("@nestjs/core", "NestJS"),
                ("tailwindcss", "Tailwind CSS"),
            ):
                if fw in all_deps:
                    frameworks.add(label)
            for dep_name, dep_ver in list(all_deps.items())[:80]:
                dependencies.append({"name": str(dep_name), "version": str(dep_ver)})
        except Exception:
            pass
        if (scan_dir / "pnpm-lock.yaml").is_file():
            _add_pm("pnpm")
        elif (scan_dir / "yarn.lock").is_file():
            _add_pm("yarn")
        else:
            _add_pm("npm")

    pyproject = scan_dir / "pyproject.toml"
    reqs = scan_dir / "requirements.txt"
    if pyproject.is_file() or reqs.is_file() or any(scan_dir.glob("*.py")):
        languages.add("Python")
        if (scan_dir / "uv.lock").is_file():
            _add_pm("uv")
        else:
            _add_pm("pip")
        if pyproject.is_file():
            text = pyproject.read_text(encoding="utf-8", errors="replace")
            for fw, label in (("fastapi", "FastAPI"), ("django", "Django"), ("flask", "Flask"), ("pytest", "pytest"), ("sqlalchemy", "SQLAlchemy")):
                if fw in text.lower():
                    frameworks.add(label)
            if "pytest" in text.lower() or (scan_dir / "tests").is_dir():
                _add_script("test", "pytest")

    if (scan_dir / "pom.xml").is_file():
        languages.add("Java")
        frameworks.add("Maven")
        _add_pm("maven")
        _add_script("test", "mvn test")
        _add_script("build", "mvn package -DskipTests")
    if (scan_dir / "build.gradle").is_file() or (scan_dir / "build.gradle.kts").is_file():
        languages.add("Java")
        _add_pm("gradle")
        _add_script("test", "gradle test")
        _add_script("build", "gradle build")
    if (scan_dir / "Cargo.toml").is_file():
        languages.add("Rust")
        _add_pm("cargo")
        _add_script("test", "cargo test")
        _add_script("build", "cargo build")
    if (scan_dir / "go.mod").is_file():
        languages.add("Go")
        _add_pm("go")
        _add_script("test", "go test ./...")
        _add_script("build", "go build ./...")


def inspect_directory(raw_path: str) -> dict[str, Any]:
    target = _resolve_dir(raw_path)
    languages: set[str] = set()
    frameworks: set[str] = set()
    package_managers: list[str] = []
    scripts: dict[str, str] = {}
    dependencies: list[dict[str, str]] = []

    _scan_stack_dir(
        target,
        prefix="",
        languages=languages,
        frameworks=frameworks,
        package_managers=package_managers,
        scripts=scripts,
        dependencies=dependencies,
    )
    # Inspect standard monorepo sub-packages (e.g. backend/, frontend/) when present
    for subdir in ("backend", "frontend", "server", "client", "web", "app", "api"):
        child = target / subdir
        if child.is_dir():
            _scan_stack_dir(
                child,
                prefix=subdir,
                languages=languages,
                frameworks=frameworks,
                package_managers=package_managers,
                scripts=scripts,
                dependencies=dependencies,
            )

    # Git inspection
    is_git_repo = (target / ".git").exists()
    current_branch: str | None = None
    default_branch: str | None = None
    git_remote_url: str | None = None
    git_summary: dict[str, Any] = {}

    if is_git_repo or _run_subprocess_sync(["git", "rev-parse", "--is-inside-work-tree"], target)[0] == 0:
        is_git_repo = True
        rc, out, _ = _run_subprocess_sync(["git", "rev-parse", "--abbrev-ref", "HEAD"], target)
        if rc == 0:
            current_branch = out.strip() or None
        rc_r, out_r, _ = _run_subprocess_sync(["git", "remote", "get-url", "origin"], target)
        if rc_r == 0:
            git_remote_url = out_r.strip() or None
        rc_d, out_d, _ = _run_subprocess_sync(["git", "symbolic-ref", "refs/remotes/origin/HEAD"], target)
        if rc_d == 0:
            default_branch = out_d.strip().rsplit("/", 1)[-1]
        elif current_branch in {"main", "master"}:
            default_branch = current_branch
        status = handle_git_op({"path": str(target), "op": "status"})
        git_summary = {
            "branch": status.get("branch"),
            "ahead": status.get("ahead", 0),
            "behind": status.get("behind", 0),
            "dirty_count": len(status.get("files") or []),
            "has_conflicts": bool(status.get("conflicts")),
        }

    return {
        "name": target.name,
        "path": str(target),
        "is_git_repo": is_git_repo,
        "default_branch": default_branch,
        "current_branch": current_branch,
        "git_remote_url": git_remote_url,
        "languages": sorted(languages),
        "frameworks": sorted(frameworks),
        "package_managers": package_managers,
        "scripts": scripts,
        "dependencies": dependencies,
        "git_summary": git_summary,
    }


def _git_op_result(op: str, rc: int, out: str, err: str, *, extra: dict[str, Any] | None = None) -> dict[str, Any]:
    """Build a standardized mutating Git RPC response with redacted output and real stdout fallback errors."""
    combined = out + ("\n" + err if out and err and not out.endswith("\n") else err)
    error_text = None if rc == 0 else redact(err.strip() or out.strip() or f"git {op} exited with code {rc}")
    payload: dict[str, Any] = {
        "ok": rc == 0,
        "exit_code": rc,
        "output": redact(combined),
        "error": error_text,
    }
    if extra:
        payload.update(extra)
    return payload


def _parse_porcelain_status(raw: str) -> dict[str, Any]:
    branch = ""
    ahead = 0
    behind = 0
    files: list[dict[str, Any]] = []
    conflicts: list[str] = []

    for line in raw.splitlines():
        if line.startswith("## "):
            header = line[3:]
            if "..." in header:
                branch_part, _, rest = header.partition("...")
                branch = branch_part.strip()
                m_ahead = re.search(r"ahead (\d+)", rest)
                m_behind = re.search(r"behind (\d+)", rest)
                if m_ahead:
                    ahead = int(m_ahead.group(1))
                if m_behind:
                    behind = int(m_behind.group(1))
            else:
                branch = header.replace("No commits yet on ", "").strip()
            continue
        if len(line) < 4:
            continue
        x = line[0]
        y = line[1]
        fpath = line[3:].strip()
        if " -> " in fpath:
            fpath = fpath.split(" -> ", 1)[1]
        conflicted = (x, y) in {("U", "U"), ("A", "A"), ("D", "D"), ("U", "A"), ("A", "U"), ("U", "D"), ("D", "U")}
        if conflicted:
            conflicts.append(fpath)
        files.append(
            {
                "path": fpath,
                "index_status": x,
                "worktree_status": y,
                "staged": x not in {" ", "?"},
                "unstaged": y != " " or (x == "?" and y == "?"),
                "untracked": x == "?" and y == "?",
                "conflicted": conflicted,
            }
        )
    return {
        "branch": branch,
        "ahead": ahead,
        "behind": behind,
        "files": files,
        "conflicts": conflicts,
    }


def handle_git_op(params: dict[str, Any]) -> dict[str, Any]:
    cwd = _resolve_dir(str(params.get("path") or ""))
    op = str(params.get("op") or "")

    if op == "status":
        rc, out, err = _run_subprocess_sync(["git", "status", "--porcelain=v1", "-b"], cwd)
        if rc != 0:
            raise RuntimeError(err.strip() or "Not a git repository")
        return _parse_porcelain_status(out)

    if op == "diff":
        argv = ["git", "diff"]
        if params.get("staged"):
            argv.append("--staged")
        file_path = params.get("file")
        if file_path:
            argv.extend(["--", str(file_path)])
        rc, out, err = _run_subprocess_sync(argv, cwd)
        return {"ok": rc == 0, "diff": out, "error": err.strip() if rc != 0 else None}

    if op == "branches":
        rc, out, err = _run_subprocess_sync(
            ["git", "for-each-ref", "--format=%(HEAD)|%(refname:short)|%(objectname:short)|%(upstream:short)", "refs/heads"],
            cwd,
        )
        if rc != 0:
            raise RuntimeError(err.strip() or "Failed to list branches")
        branches = []
        for line in out.splitlines():
            parts = line.split("|")
            if len(parts) >= 2:
                branches.append(
                    {
                        "current": parts[0].strip() == "*",
                        "name": parts[1].strip(),
                        "commit": parts[2].strip() if len(parts) > 2 else "",
                        "upstream": parts[3].strip() if len(parts) > 3 else "",
                    }
                )
        return {"branches": branches}

    if op == "log":
        limit = min(200, max(1, int(params.get("limit") or 30)))
        rc, out, err = _run_subprocess_sync(
            ["git", "log", f"-n{limit}", "--format=%H%x1f%h%x1f%an%x1f%ae%x1f%aI%x1f%s"],
            cwd,
        )
        if rc != 0:
            if "does not have any commits yet" in err.lower():
                return {"commits": []}
            raise RuntimeError(err.strip() or "Failed to read git log")
        commits = []
        for line in out.splitlines():
            parts = line.split("\x1f")
            if len(parts) == 6:
                commits.append(
                    {
                        "hash": parts[0],
                        "short_hash": parts[1],
                        "author_name": parts[2],
                        "author_email": parts[3],
                        "date": parts[4],
                        "subject": parts[5],
                    }
                )
        return {"commits": commits}

    if op == "commit_detail":
        commit_hash = str(params.get("commit_hash") or "").strip()
        if not re.fullmatch(r"[0-9A-Za-z._/-]{4,64}", commit_hash):
            raise ValueError("Invalid commit reference.")
        rc, out, err = _run_subprocess_sync(["git", "show", "--stat", "--patch", commit_hash], cwd)
        if rc != 0:
            raise RuntimeError(err.strip() or "Failed to load commit details")
        return {"detail": out}

    if op == "compare":
        base = str(params.get("base") or "").strip()
        head = str(params.get("head") or "").strip()
        if not base or not head:
            raise ValueError("Both 'base' and 'head' branches are required.")
        rc, out, err = _run_subprocess_sync(["git", "diff", "--stat", f"{base}...{head}"], cwd)
        rc2, log_out, _ = _run_subprocess_sync(["git", "log", "--oneline", f"{base}..{head}"], cwd)
        return {"ok": rc == 0, "diff_stat": out, "commits": log_out.splitlines() if rc2 == 0 else [], "error": err.strip() if rc != 0 else None}

    if op == "remotes":
        rc, out, err = _run_subprocess_sync(["git", "remote", "-v"], cwd)
        if rc != 0:
            raise RuntimeError(err.strip() or "Failed to list remotes")
        remotes: dict[str, dict[str, str]] = {}
        for line in out.splitlines():
            parts = line.split()
            if len(parts) >= 3:
                name, url, kind = parts[0], parts[1], parts[2].strip("()")
                remotes.setdefault(name, {"name": name})[kind] = url
        return {"remotes": list(remotes.values())}

    if op == "stage":
        files = [str(f) for f in (params.get("files") or ["."]) if str(f).strip()]
        rc, out, err = _run_subprocess_sync(["git", "add", "--", *files], cwd)
        return _git_op_result(op, rc, out, err)

    if op == "unstage":
        files = [str(f) for f in (params.get("files") or ["."]) if str(f).strip()]
        rc, out, err = _run_subprocess_sync(["git", "reset", "HEAD", "--", *files], cwd)
        return _git_op_result(op, rc, out, err)

    if op == "commit":
        msg = str(params.get("message") or "").strip()
        if not msg:
            raise ValueError("Commit message cannot be empty.")
        files = params.get("files")
        if files:
            _run_subprocess_sync(["git", "add", "--", *[str(f) for f in files]], cwd)
        rc, out, err = _run_subprocess_sync(["git", "commit", "-m", msg], cwd)
        commit_hash = None
        if rc == 0:
            rc_h, out_h, _ = _run_subprocess_sync(["git", "rev-parse", "HEAD"], cwd)
            if rc_h == 0:
                commit_hash = out_h.strip()
        return _git_op_result(op, rc, out, err, extra={"commit_hash": commit_hash})

    if op == "push":
        remote = str(params.get("remote") or "origin").strip()
        branch = str(params.get("branch") or "").strip()
        argv = ["git", "push", remote]
        if branch:
            argv.append(branch)
        rc, out, err = _run_subprocess_sync(argv, cwd, timeout=60.0)
        return _git_op_result(op, rc, out, err)

    if op == "pull":
        remote = str(params.get("remote") or "origin").strip()
        branch = str(params.get("branch") or "").strip()
        argv = ["git", "pull", remote]
        if branch:
            argv.append(branch)
        rc, out, err = _run_subprocess_sync(argv, cwd, timeout=60.0)
        return _git_op_result(op, rc, out, err)

    if op == "fetch":
        remote = str(params.get("remote") or "origin").strip()
        rc, out, err = _run_subprocess_sync(["git", "fetch", remote, "--prune"], cwd, timeout=60.0)
        return _git_op_result(op, rc, out, err)

    if op == "create_branch":
        name = str(params.get("name") or "").strip()
        if not name or name.startswith("-"):
            raise ValueError("Invalid branch name.")
        checkout = bool(params.get("checkout", True))
        start_point = str(params.get("start_point") or "").strip()
        argv = ["git", "checkout", "-b", name] if checkout else ["git", "branch", name]
        if start_point:
            argv.append(start_point)
        rc, out, err = _run_subprocess_sync(argv, cwd)
        return _git_op_result(op, rc, out, err)

    if op == "checkout":
        branch = str(params.get("branch") or "").strip()
        if not branch or branch.startswith("-"):
            raise ValueError("Invalid branch name.")
        rc, out, err = _run_subprocess_sync(["git", "checkout", branch], cwd)
        return _git_op_result(op, rc, out, err)

    if op == "delete_branch":
        branch = str(params.get("branch") or "").strip()
        if not branch or branch.startswith("-"):
            raise ValueError("Invalid branch name.")
        flag = "-D" if params.get("force") else "-d"
        rc, out, err = _run_subprocess_sync(["git", "branch", flag, branch], cwd)
        return _git_op_result(op, rc, out, err)

    if op == "add_remote":
        name = str(params.get("name") or "").strip()
        url = str(params.get("url") or "").strip()
        if not name or not url or name.startswith("-"):
            raise ValueError("Remote name and url are required.")
        rc, out, err = _run_subprocess_sync(["git", "remote", "add", name, url], cwd)
        return _git_op_result(op, rc, out, err)

    raise ValueError(f"Unsupported git operation: {op}")


def open_local_target(params: dict[str, Any]) -> dict[str, Any]:
    cwd = _resolve_dir(str(params.get("path") or ""))
    target = str(params.get("target") or "")
    if target == "vscode":
        code_exe = shutil.which("code")
        if not code_exe:
            raise RuntimeError("VS Code CLI ('code') was not found on PATH.")
        subprocess.Popen([code_exe, str(cwd)], shell=False)
        return {"launched": "vscode", "path": str(cwd)}
    if target == "folder":
        if sys.platform == "win32":
            subprocess.Popen(["explorer.exe", str(cwd)], shell=False)
        elif sys.platform == "darwin":
            subprocess.Popen(["open", str(cwd)], shell=False)
        else:
            subprocess.Popen(["xdg-open", str(cwd)], shell=False)
        return {"launched": "folder", "path": str(cwd)}
    if target == "terminal":
        if sys.platform == "win32":
            wt = shutil.which("wt")
            if wt:
                subprocess.Popen([wt, "-d", str(cwd)], shell=False)
            else:
                subprocess.Popen(["cmd.exe", "/c", "start", "cmd.exe", "/K", f"cd /d {cwd}"], shell=False)
        else:
            return {"launched": "terminal", "path": str(cwd), "note": "Desktop terminal launch is optimized for Windows."}
        return {"launched": "terminal", "path": str(cwd)}
    raise ValueError(f"Unknown target '{target}'")


class AgentRuntime:
    """Active WebSocket agent runtime handling RPCs and live process streaming."""

    def __init__(self, config_path: Path, *, allow_roots: list[str] | None = None) -> None:
        self.config_path = config_path
        self.config = load_config(config_path)
        self.allow_roots = [Path(r).resolve() for r in (allow_roots or [])]
        self.active_processes: dict[str, asyncio.subprocess.Process] = {}
        self.cancelled_executions: set[str] = set()

    def _ws_url(self) -> str:
        base = str(self.config["server_url"]).rstrip("/")
        if base.startswith("https://"):
            return "wss://" + base[len("https://") :] + "/api/dev-automation/ws/agent"
        if base.startswith("http://"):
            return "ws://" + base[len("http://") :] + "/api/dev-automation/ws/agent"
        return base + "/api/dev-automation/ws/agent"

    def _validate_cwd_allowed(self, raw_path: str) -> Path:
        target = _resolve_dir(raw_path)
        if self.allow_roots:
            if not any(target == root or root in target.parents for root in self.allow_roots):
                raise PermissionError(f"Path '{target}' is outside the configured --allow-root directories.")
        return target

    async def run_command_streaming(self, ws: Any, params: dict[str, Any]) -> dict[str, Any]:
        exec_id = str(params.get("execution_id") or "")
        cwd = self._validate_cwd_allowed(str(params.get("path") or ""))
        command = str(params.get("command") or "").strip()
        timeout_s = float(params.get("timeout_seconds") or 300)

        argv = shlex.split(command, posix=True)
        if not argv:
            raise ValueError("Empty command")
        exe_name = Path(argv[0]).stem.lower()
        if exe_name not in _ALLOWED_EXECUTABLES and not params.get("approved"):
            raise PermissionError(f"Executable '{exe_name}' requires explicit approval before running.")
        resolved_exe = shutil.which(argv[0]) or argv[0]

        proc = await asyncio.create_subprocess_exec(
            resolved_exe,
            *argv[1:],
            cwd=str(cwd),
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.STDOUT,
        )
        if exec_id:
            self.active_processes[exec_id] = proc

        chunks: list[str] = []

        async def _read_stream() -> None:
            assert proc.stdout is not None
            while True:
                line_bytes = await proc.stdout.readline()
                if not line_bytes:
                    break
                text = redact(line_bytes.decode("utf-8", errors="replace"))
                chunks.append(text)
                if exec_id:
                    try:
                        await ws.send(json.dumps({"type": "exec_output", "execution_id": exec_id, "chunk": text}))
                    except Exception:
                        pass

        try:
            await asyncio.wait_for(asyncio.gather(_read_stream(), proc.wait()), timeout=timeout_s)
        except TimeoutError:
            proc.kill()
            await proc.wait()
            return {
                "exit_code": 124,
                "output": "".join(chunks),
                "error": f"Command timed out after {timeout_s:.0f}s.",
                "cancelled": False,
            }
        finally:
            if exec_id:
                self.active_processes.pop(exec_id, None)

        cancelled = exec_id in self.cancelled_executions
        self.cancelled_executions.discard(exec_id)
        return {
            "exit_code": int(proc.returncode or 0),
            "output": "".join(chunks),
            "cancelled": cancelled,
        }

    async def handle_rpc(self, ws: Any, message: dict[str, Any]) -> None:
        rpc_id = message.get("id")
        method = str(message.get("method") or "")
        params = dict(message.get("params") or {})
        try:
            if method == "browse_directories":
                result = await asyncio.to_thread(browse_directories, str(params.get("path") or ""))
            elif method == "inspect_directory":
                self._validate_cwd_allowed(str(params.get("path") or ""))
                result = await asyncio.to_thread(inspect_directory, str(params.get("path") or ""))
            elif method == "git_op":
                self._validate_cwd_allowed(str(params.get("path") or ""))
                result = await asyncio.to_thread(handle_git_op, params)
            elif method == "open_local_target":
                self._validate_cwd_allowed(str(params.get("path") or ""))
                result = await asyncio.to_thread(open_local_target, params)
            elif method == "run_command":
                result = await self.run_command_streaming(ws, params)
            elif method == "cancel_execution":
                exec_id = str(params.get("execution_id") or "")
                proc = self.active_processes.get(exec_id)
                if proc is not None and proc.returncode is None:
                    self.cancelled_executions.add(exec_id)
                    proc.kill()
                result = {"cancelled": True}
            elif method == "github_local_token":
                def _read_gh_token() -> dict[str, str]:
                    gh_exe = shutil.which("gh")
                    if not gh_exe:
                        raise RuntimeError("GitHub CLI ('gh') is not installed on this Windows machine.")
                    rc, out, err = _run_subprocess_sync([gh_exe, "auth", "token"], Path.cwd(), timeout=10.0)
                    tok = out.strip()
                    if rc != 0 or not tok:
                        raise RuntimeError(err.strip() or "GitHub CLI is not signed in. Run 'gh auth login' on Windows first.")
                    return {"token": tok}
                result = await asyncio.to_thread(_read_gh_token)
            else:
                raise ValueError(f"Unsupported RPC method '{method}'")

            await ws.send(json.dumps({"type": "rpc_result", "id": rpc_id, "result": result}))
        except Exception as exc:
            await ws.send(json.dumps({"type": "rpc_result", "id": rpc_id, "error": str(exc)}))

    async def run_forever(self) -> None:
        backoff = 1.0
        while True:
            self.config = load_config(self.config_path)
            ws_url = self._ws_url()
            headers = {"Authorization": f"Device {self.config['device_token']}"}
            try:
                logger.info("Connecting to MONOLITH Gateway at %s ...", ws_url)
                async with websockets.connect(ws_url, additional_headers=headers, ping_interval=20, ping_timeout=20) as ws:
                    logger.info("Connected! Device '%s' is online.", self.config.get("device_name"))
                    backoff = 1.0

                    async def _heartbeat_loop() -> None:
                        while True:
                            await asyncio.sleep(25)
                            await ws.send(
                                json.dumps(
                                    {
                                        "type": "heartbeat",
                                        "hostname": socket.gethostname(),
                                        "os_version": platform.platform(),
                                        "agent_version": AGENT_VERSION,
                                        "capabilities": detect_capabilities(),
                                    }
                                )
                            )

                    hb_task = asyncio.create_task(_heartbeat_loop())
                    try:
                        async for raw in ws:
                            msg = json.loads(raw)
                            if msg.get("type") == "rpc":
                                asyncio.create_task(self.handle_rpc(ws, msg))
                    finally:
                        hb_task.cancel()
            except Exception as exc:
                msg = str(exc)
                if "403" in msg or "4401" in msg:
                    logger.warning(
                        "Disconnected (%s). Your device token was rotated or revoked — run `monolith_agent.py set-token --token <NEW_TOKEN>` or delete old device & run `pair`. Retrying in %.1fs...",
                        msg,
                        backoff,
                    )
                else:
                    logger.warning("Disconnected (%s). Reconnecting in %.1fs...", exc, backoff)
                await asyncio.sleep(backoff)
                backoff = min(30.0, backoff * 1.8)


def cmd_pair(args: argparse.Namespace) -> int:
    server = args.server.rstrip("/")
    url = f"{server}/api/dev-automation/devices/pair/complete"
    payload = {
        "pairing_code": args.code.strip().upper(),
        "hostname": socket.gethostname(),
        "os_version": platform.platform(),
        "agent_version": AGENT_VERSION,
        "device_name": args.name,
        "capabilities": detect_capabilities(),
    }
    resp = httpx.post(url, json=payload, timeout=15.0)
    if resp.status_code >= 400:
        logger.error("Pairing failed (%s): %s", resp.status_code, resp.text)
        return 1
    data = resp.json()
    device = data["device"]
    cfg_path = Path(args.config) if args.config else default_config_path()
    save_config(
        cfg_path,
        {
            "server_url": server,
            "device_id": device["id"],
            "device_name": device["name"],
            "device_token": data["device_token"],
            "token_expires_at": data["token_expires_at"],
        },
    )
    logger.info("Paired successfully as '%s' (%s). Config saved to %s", device["name"], device["id"], cfg_path)
    return 0


def cmd_run(args: argparse.Namespace) -> int:
    cfg_path = Path(args.config) if args.config else default_config_path()
    runtime = AgentRuntime(cfg_path, allow_roots=args.allow_root)
    try:
        asyncio.run(runtime.run_forever())
    except KeyboardInterrupt:
        logger.info("MONOLITH Local Agent stopped.")
    return 0


def cmd_set_token(args: argparse.Namespace) -> int:
    cfg_path = Path(args.config) if args.config else default_config_path()
    cfg = load_config(cfg_path)
    cfg["device_token"] = args.token.strip()
    save_config(cfg_path, cfg)
    logger.info("Updated device_token in %s", cfg_path)
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="MONOLITH Windows Local Agent")
    sub = parser.add_subparsers(dest="command", required=True)

    p_pair = sub.add_parser("pair", help="Pair this Windows machine using a code from the MONOLITH web UI")
    p_pair.add_argument("--server", default="http://127.0.0.1:8001", help="Gateway base URL")
    p_pair.add_argument("--code", required=True, help="Pairing code from Local Agent page")
    p_pair.add_argument("--name", default=None, help="Optional display name for this machine")
    p_pair.add_argument("--config", default=None, help="Optional custom config file path")
    p_pair.set_defaults(func=cmd_pair)

    p_run = sub.add_parser("run", help="Start the outbound WebSocket Local Agent daemon")
    p_run.add_argument("--config", default=None, help="Optional custom config file path")
    p_run.add_argument("--allow-root", action="append", default=[], help="Optional root directory allowlist (repeatable)")
    p_run.set_defaults(func=cmd_run)

    p_tok = sub.add_parser("set-token", help="Update the rotated device_token in local agent config")
    p_tok.add_argument("--token", required=True, help="New mlt_dev_* token from Rotate Token")
    p_tok.add_argument("--config", default=None, help="Optional custom config file path")
    p_tok.set_defaults(func=cmd_set_token)

    args = parser.parse_args()
    return int(args.func(args))


if __name__ == "__main__":
    raise SystemExit(main())
