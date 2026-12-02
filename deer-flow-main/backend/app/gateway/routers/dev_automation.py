"""MONOLITH Developer Automation & Project Control Center API router."""

from __future__ import annotations

import asyncio
import json
import logging
import secrets
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field
from sse_starlette.sse import EventSourceResponse

from app.gateway.deps import (
    get_current_user_from_request,
    get_dev_ai_service,
    get_dev_automation_repo,
    get_dev_automation_scheduler,
    get_dev_device_service,
    get_dev_execution_service,
    get_dev_git_service,
    get_dev_github_service,
    get_dev_hub,
    get_dev_project_service,
    get_dev_workflow_service,
)
from app.gateway.dev_automation.automation_service import compute_next_run_at
from app.gateway.dev_automation.github_service import GitHubIntegrationError
from app.gateway.dev_automation.security import redact_secrets
from app.gateway.dev_automation.workflow_service import validate_workflow_graph

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/dev-automation", tags=["dev-automation"])


async def _user_id(request: Request) -> str:
    user = await get_current_user_from_request(request)
    return str(user.id)


def _extract_device_bearer(header_val: str | None) -> str | None:
    if not header_val:
        return None
    parts = header_val.strip().split(" ", 1)
    if len(parts) == 2 and parts[0].lower() in {"device", "bearer"} and parts[1].strip():
        return parts[1].strip()
    return None


def _handle_service_error(exc: Exception) -> HTTPException:
    if isinstance(exc, KeyError):
        return HTTPException(status_code=404, detail=str(exc).strip("'\""))
    if isinstance(exc, ValueError):
        return HTTPException(status_code=422, detail=str(exc))
    if isinstance(exc, ConnectionError):
        return HTTPException(status_code=503, detail=str(exc))
    if isinstance(exc, TimeoutError):
        return HTTPException(status_code=504, detail=str(exc))
    if isinstance(exc, GitHubIntegrationError):
        return HTTPException(status_code=exc.status_code, detail={"code": exc.code, "message": str(exc)})
    return HTTPException(status_code=500, detail=str(exc))


# ======================================================================
# Request / Response Models
# ======================================================================
class PairingCreateRequest(BaseModel):
    device_name: str = Field(default="Windows Workstation", min_length=1, max_length=128)


class PairingCompleteRequest(BaseModel):
    pairing_code: str = Field(..., min_length=4, max_length=64)
    hostname: str = Field(..., min_length=1, max_length=255)
    os_version: str = Field(default="Windows", max_length=128)
    agent_version: str = Field(default="1.0.0", max_length=32)
    device_name: str | None = Field(default=None, max_length=128)
    capabilities: dict[str, Any] = Field(default_factory=dict)


class BrowseDirectoryRequest(BaseModel):
    path: str = ""


class RegisterProjectRequest(BaseModel):
    local_path: str = Field(..., min_length=1, max_length=1024)
    device_id: str | None = None
    display_name: str | None = Field(default=None, max_length=128)


class UpdateProjectRequest(BaseModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=128)
    status: Literal["active", "archived"] | None = None


class OpenProjectToolRequest(BaseModel):
    target: Literal["vscode", "folder", "terminal"]


class GitConfigPatchRequest(BaseModel):
    auto_commit_enabled: bool | None = None
    auto_push_enabled: bool | None = None
    require_approval_for_push: bool | None = None
    protected_branches_json: list[str] | None = None
    excluded_paths_json: list[str] | None = None
    commit_template: str | None = Field(default=None, max_length=255)


class GitFilesRequest(BaseModel):
    files: list[str] = Field(default_factory=list)


class GitCommitRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    files: list[str] | None = None


class GitRemoteOpRequest(BaseModel):
    remote: str = "origin"
    branch: str | None = None


class GitCreateBranchRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=128)
    checkout: bool = True
    start_point: str | None = None


class GitCheckoutRequest(BaseModel):
    branch: str = Field(..., min_length=1, max_length=128)


class GitAddRemoteRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=64)
    url: str = Field(..., min_length=1, max_length=512)


class GitHubConnectTokenRequest(BaseModel):
    access_token: str = Field(..., min_length=8, max_length=512)


class GitHubConnectUsernameRequest(BaseModel):
    username: str = Field(..., min_length=1, max_length=64)


class GitHubLinkRepoRequest(BaseModel):
    project_id: str | None = None


class AutomationCreateRequest(BaseModel):
    project_id: str
    name: str = Field(..., min_length=1, max_length=160)
    description: str = ""
    schedule_type: Literal["daily", "weekly", "monthly", "once"] = "daily"
    schedule_spec: str = "20:00"
    timezone: str = "UTC"
    commands_json: list[str] = Field(default_factory=list)
    git_policy_json: dict[str, Any] = Field(default_factory=dict)
    enabled: bool = True
    paused: bool = False
    retry_max: int = Field(default=1, ge=0, le=5)
    missed_policy: Literal["run_once", "skip"] = "run_once"


class AutomationPatchRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    description: str | None = None
    schedule_type: Literal["daily", "weekly", "monthly", "once"] | None = None
    schedule_spec: str | None = None
    timezone: str | None = None
    commands_json: list[str] | None = None
    git_policy_json: dict[str, Any] | None = None
    enabled: bool | None = None
    paused: bool | None = None
    retry_max: int | None = Field(default=None, ge=0, le=5)
    missed_policy: Literal["run_once", "skip"] | None = None


class WorkflowCreateRequest(BaseModel):
    project_id: str | None = None
    name: str = Field(..., min_length=1, max_length=160)
    description: str = ""
    nodes_json: list[dict[str, Any]] = Field(default_factory=list)
    edges_json: list[dict[str, Any]] = Field(default_factory=list)
    schedule_spec: str | None = None
    enabled: bool = True


class WorkflowPatchRequest(BaseModel):
    project_id: str | None = None
    name: str | None = Field(default=None, min_length=1, max_length=160)
    description: str | None = None
    nodes_json: list[dict[str, Any]] | None = None
    edges_json: list[dict[str, Any]] | None = None
    schedule_spec: str | None = None
    enabled: bool | None = None


class WorkflowValidateRequest(BaseModel):
    nodes_json: list[dict[str, Any]] = Field(default_factory=list)
    edges_json: list[dict[str, Any]] = Field(default_factory=list)


class WorkflowRunRequest(BaseModel):
    project_id: str | None = None


class ExecuteCommandRequest(BaseModel):
    command: str = Field(..., min_length=1, max_length=1000)
    kind: Literal["command", "test", "build", "lint", "typecheck"] = "command"
    timeout_seconds: int = Field(default=300, ge=5, le=1800)


class MultiProjectBatchRequest(BaseModel):
    project_ids: list[str] = Field(..., min_length=1)
    operation: Literal["git_status", "git_fetch", "test", "build", "lint", "typecheck", "health_check", "command"]
    command: str | None = None
    mode: Literal["sequential", "parallel"] = "sequential"
    concurrency: int = Field(default=3, ge=1, le=8)


class ApprovalDecisionRequest(BaseModel):
    decision: Literal["approved", "rejected"]


class AIAssistRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=4000)
    project_id: str | None = None
    model_name: str | None = None
    execute_if_safe: bool = False


class MarkNotificationsReadRequest(BaseModel):
    notification_ids: list[str] | None = None


# ======================================================================
# Overview
# ======================================================================
@router.get("/overview")
async def get_overview(request: Request) -> dict[str, Any]:
    uid = await _user_id(request)
    repo = get_dev_automation_repo(request)
    device_svc = get_dev_device_service(request)
    gh_svc = get_dev_github_service(request)

    devices = await device_svc.list_devices(uid)
    if device_svc.local_bridge_enabled and not any(d.get("connected") for d in devices):
        await device_svc.ensure_local_host_connected(uid)
        devices = await device_svc.list_devices(uid)
    projects = await repo.list_projects(uid, status="active")
    automations = await repo.list_automations(uid)
    workflows = await repo.list_workflows(uid)
    executions, total_execs = await repo.list_executions(uid, limit=12)
    approvals = await repo.list_approvals(uid, status="pending")
    notifications, unread_count = await repo.list_notifications(uid, limit=10)
    gh_conn = await repo.get_github_connection(uid)

    return {
        "counts": {
            "projects_active": len(projects),
            "devices_total": len(devices),
            "devices_online": sum(1 for d in devices if d.get("connected")),
            "automations_enabled": sum(1 for a in automations if a.get("enabled") and not a.get("paused")),
            "workflows_total": len(workflows),
            "executions_total": total_execs,
            "pending_approvals": len(approvals),
            "unread_notifications": unread_count,
        },
        "github": {
            "connected": bool(gh_conn and gh_conn.get("status") == "connected"),
            "username": gh_conn.get("username") if gh_conn else None,
            "oauth_configured": gh_svc.oauth_configured(),
        },
        "devices": devices,
        "projects": projects[:8],
        "recent_executions": executions,
        "pending_approvals": approvals,
        "recent_notifications": notifications,
    }


# ======================================================================
# Devices & Local Agent
# ======================================================================
@router.get("/devices")
async def list_devices(request: Request) -> dict[str, Any]:
    uid = await _user_id(request)
    svc = get_dev_device_service(request)
    devices = await svc.list_devices(uid)
    if svc.local_bridge_enabled and not any(d.get("connected") for d in devices):
        await svc.ensure_local_host_connected(uid)
        devices = await svc.list_devices(uid)
    return {"devices": devices}


@router.post("/devices/connect-local-host")
async def connect_local_host(request: Request) -> dict[str, Any]:
    uid = await _user_id(request)
    svc = get_dev_device_service(request)
    if not svc.local_bridge_enabled:
        raise HTTPException(
            status_code=400,
            detail="Automatic Local Host Bridge is disabled in this environment (MONOLITH_DISABLE_LOCAL_BRIDGE=1 or container).",
        )
    device = await svc.ensure_local_host_connected(uid)
    return {"device": device}


@router.post("/devices/pair")
async def create_device_pairing(request: Request, body: PairingCreateRequest) -> dict[str, Any]:
    uid = await _user_id(request)
    svc = get_dev_device_service(request)
    return await svc.create_pairing_code(user_id=uid, device_name=body.device_name)


@router.post("/devices/pair/complete")
async def complete_device_pairing(request: Request, body: PairingCompleteRequest) -> dict[str, Any]:
    svc = get_dev_device_service(request)
    result = await svc.complete_pairing(
        pairing_code=body.pairing_code,
        hostname=body.hostname,
        os_version=body.os_version,
        agent_version=body.agent_version,
        capabilities=body.capabilities,
        device_name=body.device_name,
    )
    if result is None:
        raise HTTPException(status_code=401, detail="Invalid, expired, or already used pairing code.")
    return result


@router.post("/devices/{device_id}/rotate-token")
async def rotate_device_token(request: Request, device_id: str) -> dict[str, Any]:
    uid = await _user_id(request)
    svc = get_dev_device_service(request)
    res = await svc.rotate_token(device_id=device_id, user_id=uid)
    if res is None:
        raise HTTPException(status_code=404, detail="Device not found")
    return res


@router.delete("/devices/{device_id}")
async def delete_device(request: Request, device_id: str) -> dict[str, bool]:
    uid = await _user_id(request)
    svc = get_dev_device_service(request)
    if not await svc.revoke_device(device_id=device_id, user_id=uid):
        raise HTTPException(status_code=404, detail="Device not found")
    return {"deleted": True}


@router.post("/devices/{device_id}/browse")
async def browse_device_directories(request: Request, device_id: str, body: BrowseDirectoryRequest) -> dict[str, Any]:
    uid = await _user_id(request)
    svc = get_dev_device_service(request)
    try:
        return await svc.browse_directories(user_id=uid, device_id=device_id, path=body.path)
    except Exception as exc:
        raise _handle_service_error(exc) from exc


@router.post("/agent/heartbeat")
async def agent_heartbeat(request: Request) -> dict[str, Any]:
    token = _extract_device_bearer(request.headers.get("authorization")) or request.headers.get("x-device-token")
    if not token:
        raise HTTPException(status_code=401, detail="Device token required")
    svc = get_dev_device_service(request)
    repo = get_dev_automation_repo(request)
    device = await svc.authenticate_token(token)
    if device is None:
        raise HTTPException(status_code=401, detail="Invalid or expired device token")
    body: dict[str, Any] = {}
    try:
        body = await request.json()
    except Exception:
        body = {}
    updated = await repo.update_device_status(
        device_id=device["id"],
        user_id=device["user_id"],
        status="online",
        capabilities=body.get("capabilities"),
        hostname=body.get("hostname"),
        os_version=body.get("os_version"),
        agent_version=body.get("agent_version"),
    )
    return {"device": updated}


@router.post("/agent/token/rotate")
async def agent_rotate_self_token(request: Request) -> dict[str, Any]:
    token = _extract_device_bearer(request.headers.get("authorization")) or request.headers.get("x-device-token")
    if not token:
        raise HTTPException(status_code=401, detail="Device token required")
    svc = get_dev_device_service(request)
    device = await svc.authenticate_token(token)
    if device is None:
        raise HTTPException(status_code=401, detail="Invalid or expired device token")
    res = await svc.rotate_token(device_id=device["id"], user_id=device["user_id"])
    if res is None:
        raise HTTPException(status_code=404, detail="Device not found")
    return res


@router.websocket("/ws/agent")
async def agent_websocket(websocket: WebSocket) -> None:
    raw_token = _extract_device_bearer(websocket.headers.get("authorization")) or websocket.query_params.get("token")
    if not raw_token:
        await websocket.close(code=4401, reason="Device token required")
        return

    app_state = websocket.app.state
    device_svc = getattr(app_state, "dev_device_service", None)
    repo = getattr(app_state, "dev_automation_repo", None)
    hub = getattr(app_state, "dev_hub", None)
    if device_svc is None or repo is None or hub is None:
        await websocket.close(code=1013, reason="Service unavailable")
        return

    device = await device_svc.authenticate_token(raw_token)
    if device is None:
        await websocket.close(code=4401, reason="Invalid or expired device token")
        return

    await websocket.accept()
    await repo.update_device_status(device_id=device["id"], user_id=device["user_id"], status="online")
    session = await hub.register_agent(device_id=device["id"], user_id=device["user_id"], websocket=websocket)

    try:
        while True:
            msg = await websocket.receive_json()
            mtype = msg.get("type")
            if mtype == "rpc_result":
                hub.resolve_rpc_response(session, msg)
            elif mtype == "heartbeat":
                await repo.update_device_status(
                    device_id=device["id"],
                    user_id=device["user_id"],
                    status="online",
                    capabilities=msg.get("capabilities"),
                    hostname=msg.get("hostname"),
                    os_version=msg.get("os_version"),
                    agent_version=msg.get("agent_version"),
                )
                async with session.send_lock:
                    await websocket.send_json({"type": "heartbeat_ack"})
            elif mtype == "exec_output":
                exec_id = msg.get("execution_id")
                chunk = redact_secrets(str(msg.get("chunk") or ""))
                if isinstance(exec_id, str) and chunk:
                    await repo.append_execution_output(exec_id, device["user_id"], chunk)
                    await hub.publish_ui_event(
                        device["user_id"],
                        "execution_log",
                        {"execution_id": exec_id, "chunk": chunk},
                    )
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        logger.warning("Local Agent WebSocket terminated for device %s: %s", device["id"], exc)
    finally:
        await hub.unregister_agent(session)
        await repo.update_device_status(device_id=device["id"], user_id=device["user_id"], status="offline")
        await repo.create_notification(
            user_id=device["user_id"],
            category="agent_disconnected",
            severity="warning",
            title=f"Local Agent offline: {device['name']}",
            message=f"Workstation {device['hostname'] or device['name']} disconnected.",
        )


@router.get("/events/stream")
async def stream_ui_events(request: Request):
    uid = await _user_id(request)
    hub = get_dev_hub(request)
    queue = await hub.subscribe_ui(uid)

    async def _gen():
        try:
            yield {"event": "connected", "data": json.dumps({"status": "connected"})}
            while True:
                if await request.is_disconnected():
                    break
                try:
                    event = await asyncio.wait_for(queue.get(), timeout=20.0)
                    yield {"event": event["type"], "data": json.dumps(event["payload"])}
                except TimeoutError:
                    yield {"event": "ping", "data": "{}"}
        finally:
            hub.unsubscribe_ui(uid, queue)

    return EventSourceResponse(_gen())


# ======================================================================
# Projects
# ======================================================================
@router.get("/projects")
async def list_projects(
    request: Request,
    status: str = Query(default="active"),
    search: str | None = Query(default=None),
    language: str | None = Query(default=None),
    sort: str = Query(default="updated_desc"),
) -> dict[str, Any]:
    uid = await _user_id(request)
    repo = get_dev_automation_repo(request)
    projects = await repo.list_projects(uid, status=status, search=search, language=language, sort=sort)
    return {"projects": projects}


@router.post("/projects")
async def register_project(request: Request, body: RegisterProjectRequest) -> dict[str, Any]:
    uid = await _user_id(request)
    svc = get_dev_project_service(request)
    try:
        project = await svc.register_project(
            user_id=uid,
            local_path=body.local_path,
            device_id=body.device_id,
            display_name=body.display_name,
        )
        return {"project": project}
    except Exception as exc:
        raise _handle_service_error(exc) from exc


@router.get("/projects/{project_id}")
async def get_project_detail(request: Request, project_id: str) -> dict[str, Any]:
    uid = await _user_id(request)
    repo = get_dev_automation_repo(request)
    project = await repo.get_project(project_id, uid)
    if project is None:
        raise HTTPException(status_code=404, detail="Project not found")

    git_config = await repo.get_git_config(project_id, uid)
    automations = await repo.list_automations(uid, project_id=project_id)
    workflows = await repo.list_workflows(uid, project_id=project_id)
    executions, _ = await repo.list_executions(uid, project_id=project_id, limit=25)
    gh_repos = [r for r in await repo.list_github_repositories(uid) if r.get("project_id") == project_id]

    return {
        "project": project,
        "git_config": git_config,
        "automations": automations,
        "workflows": workflows,
        "executions": executions,
        "github_repository": gh_repos[0] if gh_repos else None,
    }


@router.patch("/projects/{project_id}")
async def update_project(request: Request, project_id: str, body: UpdateProjectRequest) -> dict[str, Any]:
    uid = await _user_id(request)
    repo = get_dev_automation_repo(request)
    updated = await repo.update_project(
        project_id,
        uid,
        display_name=body.display_name,
        status=body.status,
    )
    if updated is None:
        raise HTTPException(status_code=404, detail="Project not found")
    return {"project": updated}


@router.delete("/projects/{project_id}")
async def delete_project(request: Request, project_id: str) -> dict[str, bool]:
    uid = await _user_id(request)
    repo = get_dev_automation_repo(request)
    if not await repo.delete_project(project_id, uid):
        raise HTTPException(status_code=404, detail="Project not found")
    return {"deleted": True}


@router.post("/projects/{project_id}/refresh")
async def refresh_project(request: Request, project_id: str) -> dict[str, Any]:
    uid = await _user_id(request)
    svc = get_dev_project_service(request)
    try:
        return {"project": await svc.refresh_project(project_id=project_id, user_id=uid)}
    except Exception as exc:
        raise _handle_service_error(exc) from exc


@router.post("/projects/{project_id}/open")
async def open_project_tool(request: Request, project_id: str, body: OpenProjectToolRequest) -> dict[str, Any]:
    uid = await _user_id(request)
    svc = get_dev_project_service(request)
    try:
        return await svc.open_in_tool(project_id=project_id, user_id=uid, target=body.target)
    except Exception as exc:
        raise _handle_service_error(exc) from exc


@router.get("/projects/{project_id}/git-config")
async def get_project_git_config(request: Request, project_id: str) -> dict[str, Any]:
    uid = await _user_id(request)
    repo = get_dev_automation_repo(request)
    cfg = await repo.get_git_config(project_id, uid)
    if cfg is None:
        raise HTTPException(status_code=404, detail="Project not found")
    return {"git_config": cfg}


@router.patch("/projects/{project_id}/git-config")
async def patch_project_git_config(request: Request, project_id: str, body: GitConfigPatchRequest) -> dict[str, Any]:
    uid = await _user_id(request)
    repo = get_dev_automation_repo(request)
    cfg = await repo.update_git_config(project_id, uid, body.model_dump(exclude_none=True))
    if cfg is None:
        raise HTTPException(status_code=404, detail="Project not found")
    return {"git_config": cfg}


# ======================================================================
# Git Manager
# ======================================================================
@router.get("/projects/{project_id}/git/status")
async def git_status(request: Request, project_id: str) -> dict[str, Any]:
    uid = await _user_id(request)
    try:
        return await get_dev_git_service(request).read_git(project_id=project_id, user_id=uid, op="status")
    except Exception as exc:
        raise _handle_service_error(exc) from exc


@router.get("/projects/{project_id}/git/diff")
async def git_diff(
    request: Request,
    project_id: str,
    file: str | None = Query(default=None),
    staged: bool = Query(default=False),
) -> dict[str, Any]:
    uid = await _user_id(request)
    try:
        return await get_dev_git_service(request).read_git(
            project_id=project_id,
            user_id=uid,
            op="diff",
            params={"file": file, "staged": staged},
        )
    except Exception as exc:
        raise _handle_service_error(exc) from exc


@router.get("/projects/{project_id}/git/branches")
async def git_branches(request: Request, project_id: str) -> dict[str, Any]:
    uid = await _user_id(request)
    try:
        return await get_dev_git_service(request).read_git(project_id=project_id, user_id=uid, op="branches")
    except Exception as exc:
        raise _handle_service_error(exc) from exc


@router.get("/projects/{project_id}/git/log")
async def git_log(request: Request, project_id: str, limit: int = Query(default=30, ge=1, le=200)) -> dict[str, Any]:
    uid = await _user_id(request)
    try:
        return await get_dev_git_service(request).read_git(
            project_id=project_id,
            user_id=uid,
            op="log",
            params={"limit": limit},
        )
    except Exception as exc:
        raise _handle_service_error(exc) from exc


@router.get("/projects/{project_id}/git/commit/{commit_hash}")
async def git_commit_detail(request: Request, project_id: str, commit_hash: str) -> dict[str, Any]:
    uid = await _user_id(request)
    try:
        return await get_dev_git_service(request).read_git(
            project_id=project_id,
            user_id=uid,
            op="commit_detail",
            params={"commit_hash": commit_hash},
        )
    except Exception as exc:
        raise _handle_service_error(exc) from exc


@router.get("/projects/{project_id}/git/compare")
async def git_compare(
    request: Request,
    project_id: str,
    base: str = Query(...),
    head: str = Query(...),
) -> dict[str, Any]:
    uid = await _user_id(request)
    try:
        return await get_dev_git_service(request).read_git(
            project_id=project_id,
            user_id=uid,
            op="compare",
            params={"base": base, "head": head},
        )
    except Exception as exc:
        raise _handle_service_error(exc) from exc


@router.get("/projects/{project_id}/git/remotes")
async def git_remotes(request: Request, project_id: str) -> dict[str, Any]:
    uid = await _user_id(request)
    try:
        return await get_dev_git_service(request).read_git(project_id=project_id, user_id=uid, op="remotes")
    except Exception as exc:
        raise _handle_service_error(exc) from exc


@router.post("/projects/{project_id}/git/stage")
async def git_stage(request: Request, project_id: str, body: GitFilesRequest) -> dict[str, Any]:
    uid = await _user_id(request)
    try:
        return await get_dev_git_service(request).mutate_git(
            project_id=project_id,
            user_id=uid,
            op="stage",
            params={"files": body.files or ["."]},
        )
    except Exception as exc:
        raise _handle_service_error(exc) from exc


@router.post("/projects/{project_id}/git/unstage")
async def git_unstage(request: Request, project_id: str, body: GitFilesRequest) -> dict[str, Any]:
    uid = await _user_id(request)
    try:
        return await get_dev_git_service(request).mutate_git(
            project_id=project_id,
            user_id=uid,
            op="unstage",
            params={"files": body.files or ["."]},
        )
    except Exception as exc:
        raise _handle_service_error(exc) from exc


@router.post("/projects/{project_id}/git/commit")
async def git_commit(request: Request, project_id: str, body: GitCommitRequest) -> dict[str, Any]:
    uid = await _user_id(request)
    try:
        return await get_dev_git_service(request).mutate_git(
            project_id=project_id,
            user_id=uid,
            op="commit",
            params={"message": body.message, "files": body.files},
        )
    except Exception as exc:
        raise _handle_service_error(exc) from exc


@router.post("/projects/{project_id}/git/push")
async def git_push(request: Request, project_id: str, body: GitRemoteOpRequest) -> dict[str, Any]:
    uid = await _user_id(request)
    try:
        return await get_dev_git_service(request).mutate_git(
            project_id=project_id,
            user_id=uid,
            op="push",
            params={"remote": body.remote, "branch": body.branch},
        )
    except Exception as exc:
        raise _handle_service_error(exc) from exc


@router.post("/projects/{project_id}/git/pull")
async def git_pull(request: Request, project_id: str, body: GitRemoteOpRequest) -> dict[str, Any]:
    uid = await _user_id(request)
    try:
        return await get_dev_git_service(request).mutate_git(
            project_id=project_id,
            user_id=uid,
            op="pull",
            params={"remote": body.remote, "branch": body.branch},
        )
    except Exception as exc:
        raise _handle_service_error(exc) from exc


@router.post("/projects/{project_id}/git/fetch")
async def git_fetch(request: Request, project_id: str, body: GitRemoteOpRequest) -> dict[str, Any]:
    uid = await _user_id(request)
    try:
        return await get_dev_git_service(request).mutate_git(
            project_id=project_id,
            user_id=uid,
            op="fetch",
            params={"remote": body.remote},
        )
    except Exception as exc:
        raise _handle_service_error(exc) from exc


@router.post("/projects/{project_id}/git/branches")
async def git_create_branch(request: Request, project_id: str, body: GitCreateBranchRequest) -> dict[str, Any]:
    uid = await _user_id(request)
    try:
        return await get_dev_git_service(request).mutate_git(
            project_id=project_id,
            user_id=uid,
            op="create_branch",
            params={"name": body.name, "checkout": body.checkout, "start_point": body.start_point},
        )
    except Exception as exc:
        raise _handle_service_error(exc) from exc


@router.post("/projects/{project_id}/git/checkout")
async def git_checkout(request: Request, project_id: str, body: GitCheckoutRequest) -> dict[str, Any]:
    uid = await _user_id(request)
    try:
        return await get_dev_git_service(request).mutate_git(
            project_id=project_id,
            user_id=uid,
            op="checkout",
            params={"branch": body.branch},
        )
    except Exception as exc:
        raise _handle_service_error(exc) from exc


@router.delete("/projects/{project_id}/git/branches/{branch_name}")
async def git_delete_branch(request: Request, project_id: str, branch_name: str, force: bool = Query(default=False)) -> dict[str, Any]:
    uid = await _user_id(request)
    try:
        return await get_dev_git_service(request).mutate_git(
            project_id=project_id,
            user_id=uid,
            op="delete_branch",
            params={"branch": branch_name, "force": force},
        )
    except Exception as exc:
        raise _handle_service_error(exc) from exc


@router.post("/projects/{project_id}/git/remotes")
async def git_add_remote(request: Request, project_id: str, body: GitAddRemoteRequest) -> dict[str, Any]:
    uid = await _user_id(request)
    try:
        return await get_dev_git_service(request).mutate_git(
            project_id=project_id,
            user_id=uid,
            op="add_remote",
            params={"name": body.name, "url": body.url},
        )
    except Exception as exc:
        raise _handle_service_error(exc) from exc


# ======================================================================
# GitHub Integration
# ======================================================================
@router.get("/github/status")
async def github_status(request: Request) -> dict[str, Any]:
    uid = await _user_id(request)
    repo = get_dev_automation_repo(request)
    svc = get_dev_github_service(request)
    conn = await repo.get_github_connection(uid)
    return {
        "connection": conn,
        "oauth_configured": svc.oauth_configured(),
    }


@router.get("/github/oauth/start")
async def github_oauth_start(request: Request) -> dict[str, str]:
    uid = await _user_id(request)
    svc = get_dev_github_service(request)
    state = f"{uid}:{secrets.token_urlsafe(16)}"
    redirect_uri = str(request.url_for("github_oauth_callback"))
    try:
        url = svc.build_oauth_authorize_url(redirect_uri=redirect_uri, state=state)
        return {"authorize_url": url}
    except GitHubIntegrationError as exc:
        raise _handle_service_error(exc) from exc


@router.get("/github/oauth/callback", name="github_oauth_callback")
async def github_oauth_callback(request: Request, code: str = Query(...)) -> RedirectResponse:
    uid = await _user_id(request)
    svc = get_dev_github_service(request)
    redirect_uri = str(request.url_for("github_oauth_callback"))
    try:
        await svc.exchange_oauth_code(user_id=uid, code=code, redirect_uri=redirect_uri)
        return RedirectResponse(url="/workspace/automation/github?connected=1")
    except GitHubIntegrationError as exc:
        raise _handle_service_error(exc) from exc


@router.post("/github/connect-token")
async def github_connect_token(request: Request, body: GitHubConnectTokenRequest) -> dict[str, Any]:
    uid = await _user_id(request)
    svc = get_dev_github_service(request)
    try:
        conn = await svc.connect_with_token(user_id=uid, access_token=body.access_token)
        return {"connection": conn}
    except GitHubIntegrationError as exc:
        raise _handle_service_error(exc) from exc


@router.post("/github/connect-username")
async def github_connect_username(request: Request, body: GitHubConnectUsernameRequest) -> dict[str, Any]:
    uid = await _user_id(request)
    svc = get_dev_github_service(request)
    try:
        conn = await svc.connect_with_username(user_id=uid, username=body.username)
        return {"connection": conn}
    except GitHubIntegrationError as exc:
        raise _handle_service_error(exc) from exc


@router.post("/github/connect-local-agent")
async def github_connect_local_agent(request: Request) -> dict[str, Any]:
    uid = await _user_id(request)
    dev_svc = get_dev_device_service(request)
    hub = get_dev_hub(request)
    gh_svc = get_dev_github_service(request)
    try:
        device = await dev_svc.resolve_online_device(uid)
        rpc_res = await hub.send_rpc(
            device_id=device["id"],
            user_id=uid,
            method="github_local_token",
            params={},
            timeout=15.0,
        )
        token = str(rpc_res.get("token") or "").strip()
        if not token:
            raise GitHubIntegrationError("Local Agent did not return a GitHub CLI token.", status_code=400)
        conn = await gh_svc.connect_with_token(user_id=uid, access_token=token)
        return {"connection": conn}
    except GitHubIntegrationError as exc:
        raise _handle_service_error(exc) from exc
    except Exception as exc:
        raise _handle_service_error(exc) from exc


@router.delete("/github/connection")
async def github_disconnect(request: Request) -> dict[str, bool]:
    uid = await _user_id(request)
    svc = get_dev_github_service(request)
    return {"disconnected": await svc.disconnect(uid)}


@router.get("/github/repositories")
async def list_github_repositories(request: Request) -> dict[str, Any]:
    uid = await _user_id(request)
    repo = get_dev_automation_repo(request)
    return {"repositories": await repo.list_github_repositories(uid)}


@router.post("/github/repositories/sync")
async def sync_github_repositories(request: Request) -> dict[str, Any]:
    uid = await _user_id(request)
    svc = get_dev_github_service(request)
    try:
        return {"repositories": await svc.sync_repositories(uid)}
    except GitHubIntegrationError as exc:
        raise _handle_service_error(exc) from exc


@router.post("/github/repositories/{repo_id}/link")
async def link_github_repository(request: Request, repo_id: str, body: GitHubLinkRepoRequest) -> dict[str, Any]:
    uid = await _user_id(request)
    repo = get_dev_automation_repo(request)
    updated = await repo.link_github_repository(repo_id, uid, body.project_id)
    if updated is None:
        raise HTTPException(status_code=404, detail="Repository or project not found")
    return {"repository": updated}


@router.get("/github/repositories/{owner}/{repo_name}/details")
async def get_github_repository_details(request: Request, owner: str, repo_name: str) -> dict[str, Any]:
    uid = await _user_id(request)
    svc = get_dev_github_service(request)
    try:
        return await svc.get_repository_details(uid, owner, repo_name)
    except GitHubIntegrationError as exc:
        raise _handle_service_error(exc) from exc


# ======================================================================
# Automations (Scheduler)
# ======================================================================
@router.get("/automations")
async def list_automations(request: Request, project_id: str | None = Query(default=None)) -> dict[str, Any]:
    uid = await _user_id(request)
    repo = get_dev_automation_repo(request)
    return {"automations": await repo.list_automations(uid, project_id=project_id)}


@router.post("/automations")
async def create_automation(request: Request, body: AutomationCreateRequest) -> dict[str, Any]:
    uid = await _user_id(request)
    repo = get_dev_automation_repo(request)
    try:
        next_run = (
            compute_next_run_at(
                schedule_type=body.schedule_type,
                schedule_spec=body.schedule_spec,
                timezone_name=body.timezone,
            )
            if (body.enabled and not body.paused)
            else None
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    created = await repo.create_automation(
        user_id=uid,
        data={**body.model_dump(), "next_run_at": next_run},
    )
    if created is None:
        raise HTTPException(status_code=404, detail="Project not found")
    return {"automation": created}


@router.patch("/automations/{automation_id}")
async def update_automation(request: Request, automation_id: str, body: AutomationPatchRequest) -> dict[str, Any]:
    uid = await _user_id(request)
    repo = get_dev_automation_repo(request)
    existing = await repo.get_automation(automation_id, uid)
    if existing is None:
        raise HTTPException(status_code=404, detail="Automation not found")
    updates = body.model_dump(exclude_none=True)
    merged = {**existing, **updates}
    try:
        if merged["enabled"] and not merged["paused"]:
            updates["next_run_at"] = compute_next_run_at(
                schedule_type=merged["schedule_type"],
                schedule_spec=merged["schedule_spec"],
                timezone_name=merged["timezone"],
            )
        else:
            updates["next_run_at"] = None
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    updated = await repo.update_automation(automation_id, uid, updates)
    return {"automation": updated}


@router.delete("/automations/{automation_id}")
async def delete_automation(request: Request, automation_id: str) -> dict[str, bool]:
    uid = await _user_id(request)
    repo = get_dev_automation_repo(request)
    if not await repo.delete_automation(automation_id, uid):
        raise HTTPException(status_code=404, detail="Automation not found")
    return {"deleted": True}


@router.post("/automations/{automation_id}/run")
async def run_automation_now(request: Request, automation_id: str) -> dict[str, Any]:
    uid = await _user_id(request)
    repo = get_dev_automation_repo(request)
    scheduler = get_dev_automation_scheduler(request)
    automation = await repo.get_automation(automation_id, uid)
    if automation is None:
        raise HTTPException(status_code=404, detail="Automation not found")
    try:
        execution = await scheduler.run_automation(automation=automation, trigger="manual")
        return {"execution": execution}
    except Exception as exc:
        raise _handle_service_error(exc) from exc


# ======================================================================
# Workflows
# ======================================================================
@router.get("/workflows")
async def list_workflows(request: Request, project_id: str | None = Query(default=None)) -> dict[str, Any]:
    uid = await _user_id(request)
    repo = get_dev_automation_repo(request)
    return {"workflows": await repo.list_workflows(uid, project_id=project_id)}


@router.post("/workflows/validate")
async def validate_workflow(request: Request, body: WorkflowValidateRequest) -> dict[str, Any]:
    await _user_id(request)
    valid, errors = validate_workflow_graph(body.nodes_json, body.edges_json)
    return {"valid": valid, "errors": errors}


@router.post("/workflows")
async def create_workflow(request: Request, body: WorkflowCreateRequest) -> dict[str, Any]:
    uid = await _user_id(request)
    repo = get_dev_automation_repo(request)
    valid, errors = validate_workflow_graph(body.nodes_json, body.edges_json)
    created = await repo.create_workflow(
        user_id=uid,
        data={**body.model_dump(), "is_valid": valid, "validation_errors_json": errors},
    )
    return {"workflow": created}


@router.get("/workflows/{workflow_id}")
async def get_workflow(request: Request, workflow_id: str) -> dict[str, Any]:
    uid = await _user_id(request)
    repo = get_dev_automation_repo(request)
    wf = await repo.get_workflow(workflow_id, uid)
    if wf is None:
        raise HTTPException(status_code=404, detail="Workflow not found")
    return {"workflow": wf}


@router.patch("/workflows/{workflow_id}")
async def update_workflow(request: Request, workflow_id: str, body: WorkflowPatchRequest) -> dict[str, Any]:
    uid = await _user_id(request)
    repo = get_dev_automation_repo(request)
    existing = await repo.get_workflow(workflow_id, uid)
    if existing is None:
        raise HTTPException(status_code=404, detail="Workflow not found")
    updates = body.model_dump(exclude_unset=True)
    nodes = updates.get("nodes_json", existing["nodes_json"])
    edges = updates.get("edges_json", existing["edges_json"])
    valid, errors = validate_workflow_graph(nodes, edges)
    updates["is_valid"] = valid
    updates["validation_errors_json"] = errors
    updated = await repo.update_workflow(workflow_id, uid, updates)
    return {"workflow": updated}


@router.post("/workflows/{workflow_id}/duplicate")
async def duplicate_workflow(request: Request, workflow_id: str) -> dict[str, Any]:
    uid = await _user_id(request)
    repo = get_dev_automation_repo(request)
    existing = await repo.get_workflow(workflow_id, uid)
    if existing is None:
        raise HTTPException(status_code=404, detail="Workflow not found")
    copy = await repo.create_workflow(
        user_id=uid,
        data={
            "project_id": existing.get("project_id"),
            "name": f"{existing['name']} (Copy)",
            "description": existing.get("description", ""),
            "nodes_json": existing.get("nodes_json", []),
            "edges_json": existing.get("edges_json", []),
            "is_valid": existing.get("is_valid", True),
            "validation_errors_json": existing.get("validation_errors_json", []),
            "schedule_spec": existing.get("schedule_spec"),
            "enabled": existing.get("enabled", True),
        },
    )
    return {"workflow": copy}


@router.delete("/workflows/{workflow_id}")
async def delete_workflow(request: Request, workflow_id: str) -> dict[str, bool]:
    uid = await _user_id(request)
    repo = get_dev_automation_repo(request)
    if not await repo.delete_workflow(workflow_id, uid):
        raise HTTPException(status_code=404, detail="Workflow not found")
    return {"deleted": True}


@router.post("/workflows/{workflow_id}/run")
async def run_workflow(request: Request, workflow_id: str, body: WorkflowRunRequest | None = None) -> dict[str, Any]:
    uid = await _user_id(request)
    svc = get_dev_workflow_service(request)
    try:
        return await svc.execute_workflow(
            workflow_id=workflow_id,
            user_id=uid,
            project_id_override=body.project_id if body else None,
        )
    except Exception as exc:
        raise _handle_service_error(exc) from exc


# ======================================================================
# Command Center, Execution History, Approvals
# ======================================================================
@router.post("/projects/{project_id}/execute")
async def execute_project_command(request: Request, project_id: str, body: ExecuteCommandRequest) -> dict[str, Any]:
    uid = await _user_id(request)
    svc = get_dev_execution_service(request)
    try:
        return await svc.run_command(
            user_id=uid,
            project_id=project_id,
            command=body.command,
            kind=body.kind,
            timeout_seconds=body.timeout_seconds,
        )
    except Exception as exc:
        raise _handle_service_error(exc) from exc


@router.post("/command-center/batch")
async def run_command_center_batch(request: Request, body: MultiProjectBatchRequest) -> dict[str, Any]:
    uid = await _user_id(request)
    svc = get_dev_execution_service(request)
    try:
        return await svc.run_multi_project_batch(
            user_id=uid,
            project_ids=body.project_ids,
            operation=body.operation,
            command=body.command,
            mode=body.mode,
            concurrency=body.concurrency,
        )
    except Exception as exc:
        raise _handle_service_error(exc) from exc


@router.get("/executions")
async def list_executions(
    request: Request,
    project_id: str | None = Query(default=None),
    kind: str | None = Query(default=None),
    status: str | None = Query(default=None),
    batch_id: str | None = Query(default=None),
    search: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
) -> dict[str, Any]:
    uid = await _user_id(request)
    repo = get_dev_automation_repo(request)
    rows, total = await repo.list_executions(
        uid,
        project_id=project_id,
        kind=kind,
        status=status,
        batch_id=batch_id,
        search=search,
        limit=limit,
        offset=offset,
    )
    return {"executions": rows, "total": total, "limit": limit, "offset": offset}


@router.get("/executions/{execution_id}")
async def get_execution_detail(request: Request, execution_id: str) -> dict[str, Any]:
    uid = await _user_id(request)
    repo = get_dev_automation_repo(request)
    execution = await repo.get_execution(execution_id, uid)
    if execution is None:
        raise HTTPException(status_code=404, detail="Execution not found")
    steps = await repo.list_workflow_steps(execution_id, uid) if execution.get("kind") == "workflow" else []
    return {"execution": execution, "steps": steps}


@router.post("/executions/{execution_id}/cancel")
async def cancel_execution(request: Request, execution_id: str) -> dict[str, Any]:
    uid = await _user_id(request)
    exec_svc = get_dev_execution_service(request)
    wf_svc = get_dev_workflow_service(request)
    wf_svc.request_cancel(execution_id)
    try:
        return {"execution": await exec_svc.cancel_execution(execution_id=execution_id, user_id=uid)}
    except Exception as exc:
        raise _handle_service_error(exc) from exc


@router.get("/approvals")
async def list_approvals(request: Request, status: str = Query(default="pending")) -> dict[str, Any]:
    uid = await _user_id(request)
    repo = get_dev_automation_repo(request)
    return {"approvals": await repo.list_approvals(uid, status=status)}


@router.post("/approvals/{approval_id}/decide")
async def decide_approval(request: Request, approval_id: str, body: ApprovalDecisionRequest) -> dict[str, Any]:
    uid = await _user_id(request)
    svc = get_dev_execution_service(request)
    try:
        return await svc.resolve_approval(approval_id=approval_id, user_id=uid, decision=body.decision)
    except Exception as exc:
        raise _handle_service_error(exc) from exc


# ======================================================================
# AI Developer Assistant
# ======================================================================
@router.post("/ai/assist")
async def ai_developer_assist(request: Request, body: AIAssistRequest) -> dict[str, Any]:
    uid = await _user_id(request)
    svc = get_dev_ai_service(request)
    try:
        return await svc.analyze_project_request(
            user_id=uid,
            prompt=body.prompt,
            project_id=body.project_id,
            model_name=body.model_name,
            execute_if_safe=body.execute_if_safe,
        )
    except Exception as exc:
        raise _handle_service_error(exc) from exc


# ======================================================================
# Notifications & Audit Logs
# ======================================================================
@router.get("/notifications")
async def list_notifications(
    request: Request,
    unread_only: bool = Query(default=False),
    limit: int = Query(default=50, ge=1, le=200),
) -> dict[str, Any]:
    uid = await _user_id(request)
    repo = get_dev_automation_repo(request)
    items, unread_count = await repo.list_notifications(uid, unread_only=unread_only, limit=limit)
    return {"notifications": items, "unread_count": unread_count}


@router.post("/notifications/read")
async def mark_notifications_read(request: Request, body: MarkNotificationsReadRequest) -> dict[str, int]:
    uid = await _user_id(request)
    repo = get_dev_automation_repo(request)
    updated = await repo.mark_notifications_read(uid, body.notification_ids)
    return {"updated": updated}


@router.delete("/notifications")
async def clear_notifications(request: Request) -> dict[str, int]:
    uid = await _user_id(request)
    repo = get_dev_automation_repo(request)
    return {"deleted": await repo.clear_notifications(uid)}


@router.get("/audit-logs")
async def list_audit_logs(
    request: Request,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
) -> dict[str, Any]:
    uid = await _user_id(request)
    repo = get_dev_automation_repo(request)
    return {"audit_logs": await repo.list_audit_logs(uid, limit=limit, offset=offset)}
