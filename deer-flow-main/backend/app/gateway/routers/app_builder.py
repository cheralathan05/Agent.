"""FastAPI router for the Universal AI App Builder platform."""

from __future__ import annotations

import asyncio
import json
from typing import Literal

from fastapi import APIRouter, HTTPException, Query, Request, Response
from sse_starlette.sse import EventSourceResponse

from app.gateway.app_builder.architect import generate_architecture_and_tasks
from app.gateway.app_builder.schemas import (
    ChatTurnRequest,
    ConfigureIntegrationRequest,
    CreateProjectRequest,
    ModifyAppRequest,
    SaveFileRequest,
    UpdateProjectSpecRequest,
)
from app.gateway.app_builder.service import AppBuilderService
from app.gateway.deps import get_current_user_from_request
from luminaai.persistence.app_builder import AppBuilderRepository

router = APIRouter(prefix="/api/app-builder", tags=["app-builder"])


def _repo(request: Request) -> AppBuilderRepository:
    r = getattr(request.app.state, "app_builder_repo", None)
    if r is None:
        raise HTTPException(status_code=503, detail="App Builder repository not initialized")
    return r


def _svc(request: Request) -> AppBuilderService:
    s = getattr(request.app.state, "app_builder_service", None)
    if s is None:
        raise HTTPException(status_code=503, detail="App Builder service not initialized")
    return s


async def _uid(request: Request) -> str:
    user = await get_current_user_from_request(request)
    return str(user.id)


def _err(exc: Exception) -> HTTPException:
    if isinstance(exc, KeyError):
        return HTTPException(status_code=404, detail=str(exc))
    if isinstance(exc, ValueError):
        return HTTPException(status_code=400, detail=str(exc))
    return HTTPException(status_code=500, detail=str(exc))


@router.get("/health")
async def builder_health(request: Request):
    uid = await _uid(request)
    return await _svc(request).health_summary(uid)


@router.get("/projects")
async def list_projects(request: Request, limit: int = Query(default=50, ge=1, le=200)):
    uid = await _uid(request)
    return {"items": await _repo(request).list_projects(uid, limit=limit)}


@router.post("/projects")
async def create_project(request: Request, body: CreateProjectRequest):
    uid = await _uid(request)
    try:
        return await _svc(request).create_project(
            user_id=uid,
            prompt=body.prompt,
            name=body.name,
            build_mode=body.build_mode,
            model_name=body.model_name,
            attachments=[a.model_dump() for a in body.attachments],
        )
    except Exception as exc:
        raise _err(exc)


@router.get("/projects/{project_id}")
async def get_project_workspace(request: Request, project_id: str):
    uid = await _uid(request)
    try:
        return await _svc(request).get_workspace_bundle(project_id, uid)
    except Exception as exc:
        raise _err(exc)


@router.patch("/projects/{project_id}")
async def update_project_spec(request: Request, project_id: str, body: UpdateProjectSpecRequest):
    uid = await _uid(request)
    repo = _repo(request)
    values = body.model_dump(exclude_none=True)
    updated = await repo.update_project(project_id, uid, values)
    if updated is None:
        raise HTTPException(status_code=404, detail="Project not found")
    arch, tasks = generate_architecture_and_tasks(updated)
    await repo.update_project(project_id, uid, {"architecture_json": arch})
    await repo.replace_tasks(project_id=project_id, user_id=uid, version=updated["active_version"], tasks=tasks)
    return await _svc(request).get_workspace_bundle(project_id, uid)


@router.delete("/projects/{project_id}")
async def delete_project(request: Request, project_id: str):
    uid = await _uid(request)
    deleted = await _svc(request).delete_project(project_id, uid)
    if not deleted:
        raise HTTPException(status_code=404, detail="Project not found")
    return {"deleted": True}


@router.post("/projects/{project_id}/duplicate")
async def duplicate_project(request: Request, project_id: str):
    uid = await _uid(request)
    try:
        return await _svc(request).duplicate_project(project_id, uid)
    except Exception as exc:
        raise _err(exc)


@router.post("/projects/{project_id}/chat")
async def chat_turn(request: Request, project_id: str, body: ChatTurnRequest):
    uid = await _uid(request)
    try:
        return await _svc(request).handle_chat_turn(
            project_id=project_id,
            user_id=uid,
            message=body.message,
            question_key=body.question_key,
            selected_option=body.selected_option,
            decision_mode=body.decision_mode,
            answer_payload=body.answer_payload,
        )
    except Exception as exc:
        raise _err(exc)


@router.post("/projects/{project_id}/improve-requirements")
async def improve_requirements(request: Request, project_id: str):
    uid = await _uid(request)
    try:
        return await _svc(request).improve_requirements(project_id, uid)
    except Exception as exc:
        raise _err(exc)


@router.post("/projects/{project_id}/advise-stack")
async def advise_stack(request: Request, project_id: str):
    uid = await _uid(request)
    try:
        return await _svc(request).advise_stack(project_id, uid)
    except Exception as exc:
        raise _err(exc)


@router.post("/projects/{project_id}/integrations")
async def configure_integration(request: Request, project_id: str, body: ConfigureIntegrationRequest):
    uid = await _uid(request)
    try:
        integ = await _svc(request).configure_integration(
            project_id=project_id,
            user_id=uid,
            provider=body.provider,
            api_key=body.api_key,
            skip=body.skip,
        )
        return {"integration": integ}
    except Exception as exc:
        raise _err(exc)


@router.post("/projects/{project_id}/build")
async def start_build(request: Request, project_id: str):
    uid = await _uid(request)
    try:
        build = await _svc(request).start_build(project_id, uid, recover=False)
        return {"build": build}
    except Exception as exc:
        raise _err(exc)


@router.post("/projects/{project_id}/recover")
async def recover_build(request: Request, project_id: str):
    uid = await _uid(request)
    try:
        build = await _svc(request).start_build(project_id, uid, recover=True)
        return {"build": build}
    except Exception as exc:
        raise _err(exc)


@router.post("/projects/{project_id}/modify")
async def modify_app(request: Request, project_id: str, body: ModifyAppRequest):
    uid = await _uid(request)
    try:
        return await _svc(request).modify_application(project_id=project_id, user_id=uid, instruction=body.instruction)
    except Exception as exc:
        raise _err(exc)


@router.post("/projects/{project_id}/files")
async def save_file(request: Request, project_id: str, body: SaveFileRequest):
    uid = await _uid(request)
    try:
        return await _svc(request).save_manual_file(project_id=project_id, user_id=uid, path=body.path, content=body.content)
    except Exception as exc:
        raise _err(exc)


@router.post("/projects/{project_id}/preview/start")
async def start_preview(request: Request, project_id: str):
    uid = await _uid(request)
    try:
        return await _svc(request).start_preview(project_id, uid)
    except Exception as exc:
        raise _err(exc)


@router.post("/projects/{project_id}/preview/stop")
async def stop_preview(request: Request, project_id: str):
    uid = await _uid(request)
    try:
        return await _svc(request).stop_preview(project_id, uid)
    except Exception as exc:
        raise _err(exc)


@router.get("/projects/{project_id}/preview/health")
async def preview_health(request: Request, project_id: str):
    uid = await _uid(request)
    try:
        return await _svc(request).preview_health(project_id, uid)
    except Exception as exc:
        raise _err(exc)


@router.get("/projects/{project_id}/events/stream")
async def stream_build_events(request: Request, project_id: str):
    uid = await _uid(request)
    proj = await _repo(request).get_project(project_id, uid)
    if proj is None:
        raise HTTPException(status_code=404, detail="Project not found")
    svc = _svc(request)
    q = svc.subscribe(project_id)

    async def gen():
        try:
            yield {"event": "connected", "data": json.dumps({"project_id": project_id})}
            while True:
                if await request.is_disconnected():
                    break
                try:
                    ev = await asyncio.wait_for(q.get(), timeout=15.0)
                    yield {"event": ev.get("event") or "update", "data": json.dumps(ev)}
                except TimeoutError:
                    yield {"event": "ping", "data": "{}"}
        finally:
            svc.unsubscribe(project_id, q)

    return EventSourceResponse(gen())


@router.get("/projects/{project_id}/download")
async def download_project_zip(
    request: Request,
    project_id: str,
    scope: Literal["full", "frontend", "backend", "database", "docs"] = Query(default="full"),
):
    uid = await _uid(request)
    try:
        filename, data = await _svc(request).export_project_zip(project_id=project_id, user_id=uid, scope=scope)
        return Response(
            content=data,
            media_type="application/zip",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )
    except Exception as exc:
        raise _err(exc)
