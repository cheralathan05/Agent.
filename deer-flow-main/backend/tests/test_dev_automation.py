"""Comprehensive unit, security, persistence, and end-to-end tests for MONOLITH Developer Automation."""

from __future__ import annotations

import asyncio
import json
import subprocess
import sys
import time
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import event
from sqlalchemy import inspect as sa_inspect
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool
from starlette.middleware.base import BaseHTTPMiddleware

import deerflow.persistence.models  # noqa: F401
from app.gateway.auth.models import User
from app.gateway.auth_disabled import AUTH_SOURCE_SESSION
from app.gateway.dev_automation.agent_hub import AgentConnectionHub
from app.gateway.dev_automation.ai_service import AIDevAssistantService
from app.gateway.dev_automation.automation_service import (
    AutomationSchedulerService,
    compute_next_run_at,
)
from app.gateway.dev_automation.device_service import DeviceService
from app.gateway.dev_automation.execution_service import ExecutionService
from app.gateway.dev_automation.git_service import GitService
from app.gateway.dev_automation.github_service import GitHubIntegrationService
from app.gateway.dev_automation.project_service import ProjectService
from app.gateway.dev_automation.security import (
    classify_command,
    hash_secret_token,
    is_sensitive_file_path,
    normalize_and_validate_project_path,
    parse_command_argv,
    redact_secrets,
)
from app.gateway.dev_automation.workflow_service import (
    WorkflowEngineService,
    validate_workflow_graph,
)
from app.gateway.routers.dev_automation import router as dev_automation_router
from deerflow.persistence.bootstrap import bootstrap_schema
from deerflow.persistence.dev_automation import DevAutomationRepository
from deerflow.persistence.models import UserRow
from deerflow.runtime.user_context import reset_current_user, set_current_user
from local_agent import monolith_agent

USER_A_ID = "00000000-0000-0000-0000-00000000000a"
USER_B_ID = "00000000-0000-0000-0000-00000000000b"


class _TestAuthMiddleware(BaseHTTPMiddleware):
    """Minimal header-switched test auth middleware honoring strict 401 when omitted."""

    async def dispatch(self, request, call_next):
        uid = request.headers.get("x-test-user")
        if uid:
            user = User(id=UUID(uid), email=f"{uid}@example.com", system_role="user")
            request.state.user = user
            request.state.auth_source = AUTH_SOURCE_SESSION
            token = set_current_user(user)
            try:
                return await call_next(request)
            finally:
                reset_current_user(token)
        return await call_next(request)


class _BridgeAgentWebSocket:
    """In-process WebSocket bridge connecting AgentConnectionHub directly to real monolith_agent.AgentRuntime."""

    def __init__(self, runtime: monolith_agent.AgentRuntime, hub: AgentConnectionHub) -> None:
        self.runtime = runtime
        self.hub = hub
        self.session: Any = None
        self._tasks: set[asyncio.Task[Any]] = set()

    async def send(self, text_payload: str) -> None:
        msg = json.loads(text_payload)
        mtype = msg.get("type")
        if mtype == "rpc_result" and self.session is not None:
            self.hub.resolve_rpc_response(self.session, msg)
        elif mtype == "exec_output" and self.session is not None:
            await self.hub.publish_ui_event(
                self.session.user_id,
                "exec_output",
                {
                    "execution_id": msg.get("execution_id"),
                    "chunk": msg.get("chunk", ""),
                },
            )

    async def send_json(self, payload: dict[str, Any]) -> None:
        task = asyncio.create_task(self.runtime.handle_rpc(self, payload))
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)


def _git(cwd: Path, *args: str) -> str:
    proc = subprocess.run(
        ["git", *args],
        cwd=str(cwd),
        capture_output=True,
        text=True,
        check=True,
    )
    return proc.stdout.strip()


def _create_temp_git_repo(repo_dir: Path) -> Path:
    repo_dir.mkdir(parents=True, exist_ok=True)
    _git(repo_dir, "init", "-b", "main")
    _git(repo_dir, "config", "user.name", "MONOLITH Tester")
    _git(repo_dir, "config", "user.email", "tester@monolith.local")
    (repo_dir / "package.json").write_text(
        json.dumps(
            {
                "name": "sample-monolith-app",
                "scripts": {"test": "pytest -q", "build": "python -m compileall ."},
                "dependencies": {"next": "16.0.0"},
            }
        ),
        encoding="utf-8",
    )
    (repo_dir / "pyproject.toml").write_text(
        "[project]\nname = 'sample-app'\ndependencies = ['pytest']\n",
        encoding="utf-8",
    )
    (repo_dir / "test_sample.py").write_text(
        "def test_truth():\n    assert 2 + 2 == 4\n",
        encoding="utf-8",
    )
    _git(repo_dir, "add", ".")
    _git(repo_dir, "commit", "-m", "chore: initial commit")
    return repo_dir


@pytest.fixture()
def dev_env(tmp_path: Path):
    """Build an isolated SQLite DB (Alembic upgraded), seeded users, services, and FastAPI app."""
    db_file = tmp_path / "monolith_test.db"
    engine = create_async_engine(
        f"sqlite+aiosqlite:///{db_file.as_posix()}",
        echo=False,
        poolclass=NullPool,
        connect_args={"timeout": 30},
    )

    @event.listens_for(engine.sync_engine, "connect")
    def _set_sqlite_pragmas(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.execute("PRAGMA busy_timeout=30000")
        cursor.close()

    session_factory = async_sessionmaker(engine, expire_on_commit=False)

    async def _setup_db():
        await bootstrap_schema(engine, backend="sqlite")

        def _check_tables(sync_conn):
            inspector = sa_inspect(sync_conn)
            tables = set(inspector.get_table_names())
            expected_tables = {
                "dev_devices",
                "dev_device_pairings",
                "dev_projects",
                "dev_git_configs",
                "dev_github_connections",
                "dev_github_repositories",
                "dev_automations",
                "dev_workflows",
                "dev_executions",
                "dev_workflow_steps",
                "dev_approval_requests",
                "dev_notifications",
                "dev_audit_logs",
            }
            assert expected_tables.issubset(tables)

        async with engine.connect() as conn:
            await conn.run_sync(_check_tables)

        async with session_factory() as session:
            session.add(
                UserRow(
                    id=USER_A_ID,
                    email="a@example.com",
                    system_role="user",
                    created_at=datetime.now(UTC),
                )
            )
            session.add(
                UserRow(
                    id=USER_B_ID,
                    email="b@example.com",
                    system_role="user",
                    created_at=datetime.now(UTC),
                )
            )
            await session.commit()

    asyncio.run(_setup_db())

    repo = DevAutomationRepository(session_factory)
    hub = AgentConnectionHub()
    device_svc = DeviceService(repo, hub)
    project_svc = ProjectService(repo, hub, device_svc)
    git_svc = GitService(repo, hub, device_svc)
    exec_svc = ExecutionService(repo, hub, device_svc, git_svc)
    scheduler_svc = AutomationSchedulerService(repo, hub, git_svc, exec_svc)
    ai_svc = AIDevAssistantService(repo, git_svc, exec_svc)
    workflow_svc = WorkflowEngineService(repo, git_svc, exec_svc, ai_svc)
    github_svc = GitHubIntegrationService(repo)

    app = FastAPI()
    app.add_middleware(_TestAuthMiddleware)
    app.state.dev_automation_repo = repo
    app.state.dev_hub = hub
    app.state.dev_device_service = device_svc
    app.state.dev_project_service = project_svc
    app.state.dev_git_service = git_svc
    app.state.dev_execution_service = exec_svc
    app.state.dev_automation_scheduler = scheduler_svc
    app.state.dev_workflow_service = workflow_svc
    app.state.dev_ai_service = ai_svc
    app.state.dev_github_service = github_svc
    app.include_router(dev_automation_router)

    yield {
        "app": app,
        "client": TestClient(app),
        "repo": repo,
        "hub": hub,
        "device_svc": device_svc,
        "project_svc": project_svc,
        "git_svc": git_svc,
        "exec_svc": exec_svc,
        "scheduler_svc": scheduler_svc,
        "workflow_svc": workflow_svc,
        "ai_svc": ai_svc,
        "tmp_path": tmp_path,
        "engine": engine,
    }
    asyncio.run(engine.dispose())


# ======================================================================
# Security & Policy Unit Tests
# ======================================================================
def test_security_policies_and_redaction():
    # Path normalization & traversal rejection
    assert normalize_and_validate_project_path(r"C:\Users\dev\my-project") == r"C:\Users\dev\my-project"
    with pytest.raises(ValueError, match="absolute path"):
        normalize_and_validate_project_path("relative/folder")
    with pytest.raises(ValueError, match="\\.\\."):
        normalize_and_validate_project_path("/home/dev/../etc/passwd")

    # Command parsing & allowlisting
    assert parse_command_argv("pytest -q tests/test_ok.py") == ["pytest", "-q", "tests/test_ok.py"]
    with pytest.raises(ValueError):
        parse_command_argv("pytest; rm -rf /")
    with pytest.raises(ValueError):
        parse_command_argv("git status && whoami")

    ok_pytest, req_pytest, _ = classify_command("pytest -q")
    assert ok_pytest is True and req_pytest is False
    ok_ps, req_ps, _ = classify_command("powershell -Command Get-Process")
    assert ok_ps is True and req_ps is True
    ok_push, req_push, _ = classify_command("git push origin main")
    assert ok_push is True and req_push is True

    # Sensitive files
    assert is_sensitive_file_path(".env") is True
    assert is_sensitive_file_path("certs/prod.pem") is True
    assert is_sensitive_file_path("src/app.py") is False

    # Secret redaction
    raw = "Authorization: Bearer supersecret123 OPENAI_API_KEY=sk-1234567890abcdef1234 ghp_abcdef1234567890"
    cleaned = redact_secrets(raw)
    assert "supersecret123" not in cleaned
    assert "sk-1234567890abcdef1234" not in cleaned
    assert "ghp_abcdef1234567890" not in cleaned


@pytest.mark.asyncio
async def test_github_public_username_connection(dev_env: dict[str, Any], monkeypatch: pytest.MonkeyPatch):
    repo: DevAutomationRepository = dev_env["repo"]
    svc = GitHubIntegrationService(repo)

    calls: list[tuple[str | None, str]] = []

    async def _fake_raw_request(self, token, method, path, *, user_id=None, params=None):
        calls.append((token, path))
        if path == "/users/octocat":
            return {"id": 583231, "login": "octocat", "avatar_url": "https://avatars.githubusercontent.com/u/583231"}, {}
        if path == "/users/octocat/repos":
            return [
                {
                    "id": 1296269,
                    "full_name": "octocat/Hello-World",
                    "html_url": "https://github.com/octocat/Hello-World",
                    "default_branch": "main",
                    "private": False,
                    "open_issues_count": 2,
                }
            ], {}
        raise AssertionError(f"Unexpected path: {path}")

    monkeypatch.setattr(GitHubIntegrationService, "_raw_request", _fake_raw_request)

    conn = await svc.connect_with_username(user_id=USER_A_ID, username="@octocat")
    assert conn["username"] == "octocat"
    assert conn["token_type"] == "public_username"
    assert conn["scopes_json"] == ["public_repos:read"]

    repos = await svc.sync_repositories(USER_A_ID)
    assert len(repos) == 1
    assert repos[0]["full_name"] == "octocat/Hello-World"
    assert calls == [(None, "/users/octocat"), (None, "/users/octocat/repos")]

    from app.gateway.dev_automation.github_service import GitHubIntegrationError

    with pytest.raises(GitHubIntegrationError, match="valid GitHub username"):
        await svc.connect_with_username(user_id=USER_A_ID, username="bad user!name")


def test_schedule_computation_and_workflow_validation():
    now = datetime(2026, 6, 15, 10, 0, tzinfo=UTC)
    nxt = compute_next_run_at(
        schedule_type="daily",
        schedule_spec="18:30",
        timezone_name="America/New_York",
        from_dt=now,
    )
    assert nxt is not None and nxt > now

    weekly = compute_next_run_at(
        schedule_type="weekly",
        schedule_spec="mon,fri@09:00",
        timezone_name="UTC",
        from_dt=now,
    )
    assert weekly is not None and weekly.weekday() in {0, 4}

    monthly = compute_next_run_at(
        schedule_type="monthly",
        schedule_spec="20@08:00",
        timezone_name="UTC",
        from_dt=now,
    )
    assert monthly is not None and monthly.day == 20

    once = compute_next_run_at(
        schedule_type="once",
        schedule_spec="2026-07-01T12:00",
        timezone_name="UTC",
        from_dt=now,
    )
    assert once == datetime(2026, 7, 1, 12, 0, tzinfo=UTC)

    with pytest.raises(ValueError):
        compute_next_run_at(schedule_type="daily", schedule_spec="10:00", timezone_name="Bad/Timezone")

    # Cycle detection in workflow DAG
    ok_bad, errors = validate_workflow_graph(
        [
            {"id": "s", "type": "start"},
            {"id": "a", "type": "git_status"},
            {"id": "b", "type": "run_tests"},
        ],
        [
            {"id": "e1", "source": "s", "target": "a"},
            {"id": "e2", "source": "a", "target": "b"},
            {"id": "e3", "source": "b", "target": "a"},
        ],
    )
    assert ok_bad is False
    assert any("cycle" in e.lower() for e in errors)


# ======================================================================
# Auth Boundary & Multi-User Isolation Tests
# ======================================================================
def test_auth_boundary_and_cross_user_isolation(dev_env: dict[str, Any]):
    client: TestClient = dev_env["client"]
    repo: DevAutomationRepository = dev_env["repo"]

    # Unauthenticated request denied with 401
    assert client.get("/api/dev-automation/overview").status_code == 401

    headers_a = {"x-test-user": USER_A_ID}
    headers_b = {"x-test-user": USER_B_ID}

    # User A creates pairing code, workflow, and notification
    pair_res = client.post("/api/dev-automation/devices/pair", json={"device_name": "A-PC"}, headers=headers_a)
    assert pair_res.status_code == 200
    pairing_code = pair_res.json()["pairing_code"]

    complete_res = client.post(
        "/api/dev-automation/devices/pair/complete",
        json={"pairing_code": pairing_code, "hostname": "A-HOST", "os_version": "Windows 11"},
    )
    assert complete_res.status_code == 200
    device_a = complete_res.json()["device"]
    token_a = complete_res.json()["device_token"]
    assert token_a.startswith("mlt_dev_")

    # Verify token hash storage (raw token & code NOT stored)
    assert hash_secret_token(token_a) != token_a

    # User B cannot see or rotate/delete User A's device
    assert client.get("/api/dev-automation/devices", headers=headers_b).json()["devices"] == []
    assert client.post(f"/api/dev-automation/devices/{device_a['id']}/rotate-token", headers=headers_b).status_code == 404
    assert client.delete(f"/api/dev-automation/devices/{device_a['id']}", headers=headers_b).status_code == 404

    # User A creates workflow
    wf_res = client.post(
        "/api/dev-automation/workflows",
        json={
            "name": "User A Workflow",
            "nodes_json": [
                {"id": "n1", "type": "start", "label": "Start", "x": 10, "y": 10, "config": {}},
                {"id": "n2", "type": "end", "label": "End", "x": 100, "y": 10, "config": {}},
            ],
            "edges_json": [{"id": "e1", "source": "n1", "target": "n2"}],
        },
        headers=headers_a,
    )
    assert wf_res.status_code == 200
    wf_id = wf_res.json()["workflow"]["id"]

    # User B cannot run, modify, or delete User A's workflow
    assert client.get("/api/dev-automation/workflows", headers=headers_b).json()["workflows"] == []
    assert client.post(f"/api/dev-automation/workflows/{wf_id}/run", json={}, headers=headers_b).status_code == 404
    assert client.delete(f"/api/dev-automation/workflows/{wf_id}", headers=headers_b).status_code == 404

    # Seed notification for User A & verify User B cannot read or mark it
    async def _seed_notif():
        return await repo.create_notification(
            user_id=USER_A_ID,
            category="test",
            severity="info",
            title="Private Alert",
            message="User A only",
        )

    notif_a = asyncio.run(_seed_notif())
    assert client.get("/api/dev-automation/notifications", headers=headers_b).json()["notifications"] == []
    mark_b = client.post(
        "/api/dev-automation/notifications/read",
        json={"notification_ids": [notif_a["id"]]},
        headers=headers_b,
    )
    assert mark_b.json()["updated"] == 0


# ======================================================================
# WebSocket Agent Auth & Token Rotation Test
# ======================================================================
def test_websocket_agent_auth_and_token_rotation(dev_env: dict[str, Any]):
    client: TestClient = dev_env["client"]
    headers_a = {"x-test-user": USER_A_ID}

    pair = client.post("/api/dev-automation/devices/pair", json={"device_name": "Win-Agent"}, headers=headers_a).json()
    comp = client.post(
        "/api/dev-automation/devices/pair/complete",
        json={"pairing_code": pair["pairing_code"], "hostname": "WINBOX", "os_version": "Windows 11"},
    ).json()
    device_id = comp["device"]["id"]
    old_token = comp["device_token"]

    # Invalid token rejected
    with pytest.raises(Exception):
        with client.websocket_connect("/api/dev-automation/ws/agent?token=mlt_dev_invalid"):
            pass

    # Valid token connects & handles heartbeat
    with client.websocket_connect(f"/api/dev-automation/ws/agent?token={old_token}") as ws:
        ws.send_json({"type": "heartbeat", "capabilities": {"tools": {"git": True}}})
        connected = False
        for _ in range(30):
            devices = client.get("/api/dev-automation/devices", headers=headers_a).json()["devices"]
            if any(d["id"] == device_id and d["connected"] is True for d in devices):
                connected = True
                break
            time.sleep(0.05)
        assert connected is True

    # Allow TestClient websocket disconnect handler to settle before token rotation
    time.sleep(0.1)

    # Rotate token invalidates old token
    rot = client.post(f"/api/dev-automation/devices/{device_id}/rotate-token", headers=headers_a).json()
    new_token = rot["device_token"]
    assert new_token != old_token

    with pytest.raises(Exception):
        with client.websocket_connect(f"/api/dev-automation/ws/agent?token={old_token}"):
            pass

    with client.websocket_connect(f"/api/dev-automation/ws/agent?token={new_token}") as ws:
        ws.send_json({"type": "heartbeat"})


# ======================================================================
# Full End-to-End Integration Test With Real Git Repo & Real Local Agent
# ======================================================================
@pytest.mark.asyncio
async def test_full_end_to_end_real_repo_git_tests_automation_workflow(dev_env: dict[str, Any], tmp_path: Path):
    """End-to-end verification using real Services + real AgentRuntime + real temporary Git repository."""
    repo_dir = _create_temp_git_repo(tmp_path / "real-project")

    db_repo: DevAutomationRepository = dev_env["repo"]
    hub: AgentConnectionHub = dev_env["hub"]
    device_svc: DeviceService = dev_env["device_svc"]
    project_svc: ProjectService = dev_env["project_svc"]
    git_svc: GitService = dev_env["git_svc"]
    exec_svc: ExecutionService = dev_env["exec_svc"]
    scheduler_svc: AutomationSchedulerService = dev_env["scheduler_svc"]
    workflow_svc: WorkflowEngineService = dev_env["workflow_svc"]
    ai_svc: AIDevAssistantService = dev_env["ai_svc"]

    # 1. Pair device through DeviceService & instantiate real monolith_agent.AgentRuntime
    pairing = await device_svc.create_pairing_code(user_id=USER_A_ID, device_name="Local E2E PC")
    completed = await device_svc.complete_pairing(
        pairing_code=pairing["pairing_code"],
        hostname="E2E-WIN",
        os_version="Windows 11 Pro",
        agent_version="1.0.0",
    )
    device_id = completed["device"]["id"]
    raw_token = completed["device_token"]

    agent_cfg = tmp_path / "agent.json"
    monolith_agent.save_config(
        agent_cfg,
        {"server_url": "http://127.0.0.1:8001", "device_id": device_id, "device_token": raw_token},
    )
    runtime = monolith_agent.AgentRuntime(agent_cfg, allow_roots=[tmp_path])
    bridge_ws = _BridgeAgentWebSocket(runtime, hub)
    session = await hub.register_agent(device_id=device_id, user_id=USER_A_ID, websocket=bridge_ws)  # type: ignore[arg-type]
    bridge_ws.session = session
    await db_repo.update_device_status(device_id=device_id, user_id=USER_A_ID, status="online")

    # 2. Browse directory & register real temp Git repository
    browse = await device_svc.browse_directories(user_id=USER_A_ID, device_id=device_id, path=str(tmp_path))
    assert any(entry["path"] == str(repo_dir.resolve()) and entry["is_git_repo"] for entry in browse["entries"])

    project = await project_svc.register_project(
        user_id=USER_A_ID,
        device_id=device_id,
        local_path=str(repo_dir),
        display_name="Real E2E Repo",
    )
    assert project["is_git_repo"] is True
    assert project["current_branch"] == "main"
    assert "test" in project["scripts_json"]

    # 3. Modify tracked file & create untracked .env secret file
    (repo_dir / "test_sample.py").write_text(
        "def test_truth():\n    assert 2 + 2 == 4\n\ndef test_extra():\n    assert 'monolith'.startswith('mono')\n",
        encoding="utf-8",
    )
    (repo_dir / ".env").write_text("SECRET_TOKEN=ghp_supersecret1234567890\n", encoding="utf-8")

    status = await git_svc.read_git(project_id=project["id"], user_id=USER_A_ID, op="status")
    changed_paths = {f["path"] for f in status["files"]}
    assert "test_sample.py" in changed_paths
    assert ".env" in changed_paths

    # 4. Stage & commit test_sample.py and verify real commit hash & log
    await git_svc.mutate_git(
        project_id=project["id"],
        user_id=USER_A_ID,
        op="stage",
        params={"files": ["test_sample.py"]},
    )
    commit_res = await git_svc.mutate_git(
        project_id=project["id"],
        user_id=USER_A_ID,
        op="commit",
        params={"message": "test: expand test_sample"},
    )
    commit_hash = commit_res["result"]["commit_hash"]
    assert len(commit_hash) >= 7
    log_res = await git_svc.read_git(project_id=project["id"], user_id=USER_A_ID, op="log", params={"limit": 5})
    assert log_res["commits"][0]["subject"] == "test: expand test_sample"

    # 5. Execute real pytest test suite via AgentRuntime
    py_exe = Path(sys.executable).as_posix()
    test_cmd = f"{py_exe} -m pytest test_sample.py -q"
    test_exec = await exec_svc.run_command(
        project_id=project["id"],
        user_id=USER_A_ID,
        command=test_cmd,
        kind="test",
    )
    assert test_exec["execution"]["status"] == "succeeded"
    assert test_exec["execution"]["exit_code"] == 0
    assert "2 passed" in test_exec["execution"]["output"]

    # 6. Secret redaction verification on command output
    secret_exec = await exec_svc.run_command(
        project_id=project["id"],
        user_id=USER_A_ID,
        command=f"{py_exe} -c \"print('LEAK=ghp_1234567890abcdef')\"",
        kind="command",
    )
    assert "ghp_1234567890abcdef" not in secret_exec["execution"]["output"]
    assert "***REDACTED***" in secret_exec["execution"]["output"]

    # 7. Approval gate enforcement for non-allowlisted command / push
    push_gate = await git_svc.mutate_git(
        project_id=project["id"],
        user_id=USER_A_ID,
        op="push",
        params={"remote": "origin", "branch": "main"},
    )
    assert push_gate["requires_approval"] is True
    assert push_gate["approval"]["status"] == "pending"

    # Reject push approval
    rejected = await exec_svc.resolve_approval(
        approval_id=push_gate["approval"]["id"],
        user_id=USER_A_ID,
        decision="rejected",
    )
    assert rejected["approval"]["status"] == "rejected"

    # Non-allowlisted executable triggers approval -> approve -> executes!
    gate_cmd = await exec_svc.run_command(
        project_id=project["id"],
        user_id=USER_A_ID,
        command="whoami",
        kind="command",
    )
    assert gate_cmd["requires_approval"] is True
    approved_res = await exec_svc.resolve_approval(
        approval_id=gate_cmd["approval"]["id"],
        user_id=USER_A_ID,
        decision="approved",
    )
    assert approved_res["execution"]["status"] == "succeeded"
    assert approved_res["execution"]["exit_code"] == 0

    # 8. Safe Daily Automation: add a safe file, keep .env present, run automation & check .env was excluded
    (repo_dir / "notes.txt").write_text("daily automation checkpoint\n", encoding="utf-8")
    auto_row = await db_repo.create_automation(
        user_id=USER_A_ID,
        data={
            "project_id": project["id"],
            "name": "Safe Daily Sync",
            "description": "Commits safe work and runs pytest",
            "schedule_type": "daily",
            "schedule_spec": "23:59",
            "timezone": "UTC",
            "commands_json": [test_cmd],
            "git_policy_json": {
                "git_sync_enabled": True,
                "push_enabled": False,
                "commit_message": "chore: daily safe sync",
            },
            "next_run_at": datetime.now(UTC) - timedelta(minutes=1),
        },
    )
    auto_exec = await scheduler_svc.run_automation(
        automation=auto_row,
        trigger="schedule",
    )
    assert auto_exec["status"] == "succeeded"

    # Verify .env remained untracked & was NEVER committed
    tracked_files = _git(repo_dir, "ls-files")
    assert "notes.txt" in tracked_files
    assert ".env" not in tracked_files

    # Verify idempotency prevents duplicate run for same scheduled slot
    dup = await scheduler_svc.run_automation(
        automation=auto_row,
        trigger="schedule",
    )
    assert dup["id"] == auto_exec["id"]

    # 9. Visual Workflow DAG execution & DB step persistence
    wf_row = await db_repo.create_workflow(
        user_id=USER_A_ID,
        data={
            "project_id": project["id"],
            "name": "E2E DAG",
            "description": "Status -> Test -> Notify -> End",
            "nodes_json": [
                {"id": "n1", "type": "start", "label": "Start", "x": 0, "y": 0, "config": {}},
                {"id": "n2", "type": "git_status", "label": "Status", "x": 100, "y": 0, "config": {}},
                {"id": "n3", "type": "run_tests", "label": "Pytest", "x": 200, "y": 0, "config": {"command": test_cmd}},
                {"id": "n4", "type": "notification", "label": "Notify", "x": 300, "y": 0, "config": {"title": "E2E", "message": "Done"}},
                {"id": "n5", "type": "end", "label": "End", "x": 400, "y": 0, "config": {}},
            ],
            "edges_json": [
                {"id": "e1", "source": "n1", "target": "n2"},
                {"id": "e2", "source": "n2", "target": "n3"},
                {"id": "e3", "source": "n3", "target": "n4"},
                {"id": "e4", "source": "n4", "target": "n5"},
            ],
            "is_valid": True,
            "validation_errors_json": [],
        },
    )
    wf_run = await workflow_svc.execute_workflow(workflow_id=wf_row["id"], user_id=USER_A_ID, project_id_override=project["id"])
    assert wf_run["execution"]["status"] == "succeeded"
    assert len(wf_run["steps"]) == 5
    assert all(s["status"] == "succeeded" for s in wf_run["steps"])

    # 10. Multi-project Command Center batch execution
    batch = await exec_svc.run_multi_project_batch(
        user_id=USER_A_ID,
        project_ids=[project["id"]],
        operation="health_check",
        mode="parallel",
    )
    assert batch["summary"]["succeeded"] == 1

    # 11. AI Assistant grounded context check
    ai_reply = await ai_svc.analyze_project_request(
        user_id=USER_A_ID,
        prompt="Summarize project state",
        project_id=project["id"],
        execute_if_safe=False,
    )
    assert ai_reply["project_id"] == project["id"]
    assert ai_reply["context_summary"]["selected_project"]["name"] == "Real E2E Repo"
    assert bool(ai_reply["reply"].strip())

    # 12. Disconnect agent -> verify clean offline handling -> reconnect & recover
    await hub.unregister_agent(session)
    await db_repo.update_device_status(device_id=device_id, user_id=USER_A_ID, status="offline")
    with pytest.raises(ConnectionError, match="offline"):
        await git_svc.read_git(project_id=project["id"], user_id=USER_A_ID, op="status")

    # Offline scheduled run records failure + notification instead of crashing
    auto_offline = await db_repo.create_automation(
        user_id=USER_A_ID,
        data={
            "project_id": project["id"],
            "name": "Offline Auto Test",
            "description": "",
            "schedule_type": "once",
            "schedule_spec": datetime.now(UTC).isoformat(),
            "timezone": "UTC",
            "commands_json": [test_cmd],
            "git_policy_json": {},
            "next_run_at": datetime.now(UTC),
        },
    )
    offline_exec = await scheduler_svc.run_automation(
        automation=auto_offline,
        trigger="schedule",
    )
    assert offline_exec["status"] == "failed"

    # Reconnect agent & confirm Git status succeeds again
    session2 = await hub.register_agent(device_id=device_id, user_id=USER_A_ID, websocket=bridge_ws)  # type: ignore[arg-type]
    bridge_ws.session = session2
    recovered = await git_svc.read_git(project_id=project["id"], user_id=USER_A_ID, op="status")
    assert recovered["branch"] == "main"
    await hub.unregister_agent(session2)


@pytest.mark.asyncio
async def test_local_host_auto_bridge_fallback(dev_env: dict[str, Any], tmp_path: Path):
    """When local_bridge_enabled=True, offline same-host devices seamlessly bridge locally."""
    import socket

    repo_dir = _create_temp_git_repo(tmp_path / "auto-bridge-repo")
    db_repo: DevAutomationRepository = dev_env["repo"]
    hub: AgentConnectionHub = dev_env["hub"]

    device_svc = DeviceService(db_repo, hub, local_bridge_enabled=True)
    project_svc = ProjectService(db_repo, hub, device_svc)
    git_svc = GitService(db_repo, hub, device_svc)
    exec_svc = ExecutionService(db_repo, hub, device_svc, git_svc)
    scheduler_svc = AutomationSchedulerService(db_repo, hub, git_svc, exec_svc)

    # Simulate an old paired CLI device on the same Windows hostname that went offline
    pairing = await device_svc.create_pairing_code(user_id=USER_A_ID, device_name="Old CLI PC")
    old_comp = await device_svc.complete_pairing(
        pairing_code=pairing["pairing_code"],
        hostname=socket.gethostname(),
        os_version="Windows 11",
        agent_version="1.0.0",
    )
    old_device_id = old_comp["device"]["id"]

    # Register project while online via auto-bridge (no CLI WebSocket connected!)
    project = await project_svc.register_project(
        user_id=USER_A_ID,
        device_id=old_device_id,
        local_path=str(repo_dir),
        display_name="Auto Bridged Repo",
    )
    assert project["is_git_repo"] is True

    # Git status + real pytest execution + automation run all succeed with zero external agent terminal!
    status = await git_svc.read_git(project_id=project["id"], user_id=USER_A_ID, op="status")
    assert status["branch"] == "main"

    py_exe = Path(sys.executable).as_posix()
    test_cmd = f"{py_exe} -m pytest test_sample.py -q"
    run_res = await exec_svc.run_command(
        project_id=project["id"],
        user_id=USER_A_ID,
        command=test_cmd,
        kind="test",
    )
    assert run_res["execution"]["status"] == "succeeded"

    auto_row = await db_repo.create_automation(
        user_id=USER_A_ID,
        data={
            "project_id": project["id"],
            "name": "Auto Bridge Daily",
            "description": "",
            "schedule_type": "daily",
            "schedule_spec": "18:00",
            "timezone": "UTC",
            "commands_json": [test_cmd],
            "git_policy_json": {"git_sync_enabled": True, "push_enabled": False},
            "next_run_at": datetime.now(UTC),
        },
    )
    auto_exec = await scheduler_svc.run_automation(automation=auto_row, trigger="manual")
    assert auto_exec["status"] == "succeeded"


@pytest.mark.asyncio
async def test_workflow_git_commit_safe_and_error_reporting(dev_env: dict[str, Any], tmp_path: Path):
    """Workflow git_commit skips clean repos, safely auto-stages dirty repos, and reports real Git errors."""
    repo_dir = _create_temp_git_repo(tmp_path / "wf-commit-repo")
    db_repo: DevAutomationRepository = dev_env["repo"]
    hub: AgentConnectionHub = dev_env["hub"]

    device_svc = DeviceService(db_repo, hub, local_bridge_enabled=True)
    project_svc = ProjectService(db_repo, hub, device_svc)
    git_svc = GitService(db_repo, hub, device_svc)
    exec_svc = ExecutionService(db_repo, hub, device_svc, git_svc)
    workflow_svc = WorkflowEngineService(db_repo, git_svc, exec_svc)

    local_device = await device_svc.ensure_local_host_connected(USER_A_ID)
    project = await project_svc.register_project(
        user_id=USER_A_ID,
        device_id=local_device["id"],
        local_path=str(repo_dir),
        display_name="WF Commit Repo",
    )

    # 1. Direct manual commit on a clean repo should surface real Git stdout reason, not generic placeholder
    empty_commit = await git_svc.mutate_git(
        project_id=project["id"],
        user_id=USER_A_ID,
        op="commit",
        params={"message": "chore: should fail"},
    )
    assert empty_commit["execution"]["status"] == "failed"
    assert "nothing to commit" in (empty_commit["execution"]["error"] or "").lower()

    # 2. Workflow Start -> Git Status -> Git Commit succeeds cleanly on a clean repo (skipping empty commit)
    wf_row = await db_repo.create_workflow(
        user_id=USER_A_ID,
        data={
            "project_id": project["id"],
            "name": "Status & Commit",
            "description": "",
            "nodes_json": [
                {"id": "n1", "type": "start", "label": "Start", "x": 0, "y": 0, "config": {}},
                {"id": "n2", "type": "git_status", "label": "Git Status", "x": 100, "y": 0, "config": {}},
                {"id": "n3", "type": "git_commit", "label": "Git Commit", "x": 200, "y": 0, "config": {"message": "chore: wf commit"}},
            ],
            "edges_json": [
                {"id": "e1", "source": "n1", "target": "n2"},
                {"id": "e2", "source": "n2", "target": "n3"},
            ],
            "is_valid": True,
            "validation_errors_json": [],
        },
    )
    clean_run = await workflow_svc.execute_workflow(workflow_id=wf_row["id"], user_id=USER_A_ID, project_id_override=project["id"])
    assert clean_run["execution"]["status"] == "succeeded"
    assert clean_run["steps"][-1]["status"] == "skipped"
    assert "no code changes to commit" in (clean_run["steps"][-1]["output"] or "").lower()
    notifs, _ = await db_repo.list_notifications(USER_A_ID, limit=5)
    assert any(n["category"] == "git_commit_skipped" and "no changes to commit" in n["title"].lower() for n in notifs)

    # 3. With unstaged safe file + sensitive .env, Git Commit auto-stages only safe file and excludes .env
    (repo_dir / "feature.py").write_text("VALUE = 42\n", encoding="utf-8")
    (repo_dir / ".env").write_text("API_KEY=secret123\n", encoding="utf-8")
    dirty_run = await workflow_svc.execute_workflow(workflow_id=wf_row["id"], user_id=USER_A_ID, project_id_override=project["id"])
    assert dirty_run["execution"]["status"] == "succeeded"
    tracked = _git(repo_dir, "ls-files")
    assert "feature.py" in tracked
    assert ".env" not in tracked
