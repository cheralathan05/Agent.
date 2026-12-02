"""COLLECT — Conversational AI Research Platform API router."""

from __future__ import annotations

import asyncio
import json
import logging
from pathlib import Path

from fastapi import APIRouter, File, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse
from sse_starlette.sse import EventSourceResponse

from app.gateway.collect.agents import build_research_plan
from app.gateway.collect.schemas import (
    AttachUrlRequest,
    ChatTurnRequest,
    CreateCollectionRequest,
    ExportRequest,
    GenerateReportRequest,
    LiveInstructionRequest,
    RefineReportRequest,
    UpdateCollectionRequest,
    UpdatePlanRequest,
    UpdateRecordNotesRequest,
)
from app.gateway.deps import get_collect_repo, get_collect_service, get_current_user_from_request

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/collect", tags=["collect"])

_MIME_TYPES = {
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "pdf": "application/pdf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "csv": "text/csv; charset=utf-8",
    "json": "application/json; charset=utf-8",
}


async def _uid(request: Request) -> str:
    user = await get_current_user_from_request(request)
    return str(user.id)


def _http_err(exc: Exception) -> HTTPException:
    if isinstance(exc, KeyError):
        return HTTPException(status_code=404, detail=str(exc).strip("'\""))
    if isinstance(exc, ValueError):
        return HTTPException(status_code=422, detail=str(exc))
    if isinstance(exc, FileNotFoundError):
        return HTTPException(status_code=404, detail="Requested export artifact was not found on disk.")
    logger.exception("Collect API error")
    return HTTPException(status_code=500, detail=str(exc))


@router.get("/health")
async def collect_health(request: Request):
    uid = await _uid(request)
    svc = get_collect_service(request)
    return await svc.health_summary(uid)


@router.get("/collections")
async def list_collections(request: Request, limit: int = Query(default=50, ge=1, le=200)):
    uid = await _uid(request)
    repo = get_collect_repo(request)
    items = await repo.list_collections(uid, limit=limit)
    return {"items": items}


@router.post("/collections")
async def create_collection(request: Request, body: CreateCollectionRequest):
    uid = await _uid(request)
    repo = get_collect_repo(request)
    svc = get_collect_service(request)
    col, _ = await repo.create_collection(
        user_id=uid,
        title=body.title,
        objective=body.objective,
        model_name=body.model_name,
        config_json=body.config_json,
    )
    if body.objective.strip():
        spec = build_research_plan(objective=body.objective, target_count=int(body.config_json.get("default_target_count") or 20))
        await repo.create_or_update_plan(collection_id=col["id"], user_id=uid, **spec)
    return await svc.get_workspace_bundle(col["id"], uid)


@router.get("/collections/{collection_id}")
async def get_collection_workspace(request: Request, collection_id: str):
    uid = await _uid(request)
    svc = get_collect_service(request)
    try:
        return await svc.get_workspace_bundle(collection_id, uid)
    except Exception as exc:
        raise _http_err(exc)


@router.patch("/collections/{collection_id}")
async def update_collection(request: Request, collection_id: str, body: UpdateCollectionRequest):
    uid = await _uid(request)
    repo = get_collect_repo(request)
    values = body.model_dump(exclude_none=True)
    updated = await repo.update_collection(collection_id, uid, values)
    if updated is None:
        raise HTTPException(status_code=404, detail="Collection not found")
    return {"collection": updated}


@router.delete("/collections/{collection_id}")
async def delete_collection(request: Request, collection_id: str):
    uid = await _uid(request)
    repo = get_collect_repo(request)
    deleted = await repo.delete_collection(collection_id, uid)
    if not deleted:
        raise HTTPException(status_code=404, detail="Collection not found")
    return {"deleted": True}


@router.post("/collections/{collection_id}/chat")
async def chat_turn(request: Request, collection_id: str, body: ChatTurnRequest):
    uid = await _uid(request)
    svc = get_collect_service(request)
    try:
        return await svc.handle_chat_turn(
            collection_id=collection_id,
            user_id=uid,
            message=body.message,
            urls=body.urls,
            model_name=body.model_name,
        )
    except Exception as exc:
        raise _http_err(exc)


@router.post("/collections/{collection_id}/attachments/urls")
async def attach_urls(request: Request, collection_id: str, body: AttachUrlRequest):
    uid = await _uid(request)
    svc = get_collect_service(request)
    try:
        sources = await svc.attach_urls(collection_id=collection_id, user_id=uid, urls=body.urls)
        return {"sources": sources}
    except Exception as exc:
        raise _http_err(exc)


@router.post("/collections/{collection_id}/attachments/files")
async def attach_file(request: Request, collection_id: str, file: UploadFile = File(...)):
    uid = await _uid(request)
    svc = get_collect_service(request)
    try:
        raw = await file.read()
        if len(raw) > 10 * 1024 * 1024:
            raise ValueError("Uploaded file exceeds 10 MB limit.")
        src = await svc.attach_file(
            collection_id=collection_id,
            user_id=uid,
            filename=file.filename or "document.txt",
            content=raw,
        )
        return {"source": src}
    except Exception as exc:
        raise _http_err(exc)


@router.get("/collections/{collection_id}/plan")
async def get_plan(request: Request, collection_id: str):
    uid = await _uid(request)
    repo = get_collect_repo(request)
    plan = await repo.get_latest_plan(collection_id, uid)
    if plan is None:
        raise HTTPException(status_code=404, detail="Plan not found")
    return {"plan": plan}


@router.patch("/collections/{collection_id}/plan")
async def update_plan(request: Request, collection_id: str, body: UpdatePlanRequest):
    uid = await _uid(request)
    repo = get_collect_repo(request)
    col = await repo.get_collection(collection_id, uid)
    if col is None:
        raise HTTPException(status_code=404, detail="Collection not found")
    existing = await repo.get_latest_plan(collection_id, uid)
    spec = build_research_plan(
        objective=body.objective or (existing or {}).get("objective") or col.get("objective") or col["title"],
        target_count=body.target_count or (existing or {}).get("target_count") or 20,
        scope=body.scope_json if body.scope_json is not None else (existing or {}).get("scope_json"),
        fields=[f.model_dump() for f in body.fields_json] if body.fields_json is not None else (existing or {}).get("fields_json"),
    )
    if body.source_strategy_json is not None:
        spec["source_strategy_json"] = body.source_strategy_json
    if body.verification_strategy is not None:
        spec["verification_strategy"] = body.verification_strategy
    if body.output_format is not None:
        spec["output_format"] = body.output_format
    if body.estimated_scope is not None:
        spec["estimated_scope"] = body.estimated_scope
    plan = await repo.create_or_update_plan(collection_id=collection_id, user_id=uid, **spec)
    return {"plan": plan}


@router.post("/collections/{collection_id}/plan/approve")
async def approve_and_optionally_start(request: Request, collection_id: str, start: bool = Query(default=True)):
    uid = await _uid(request)
    repo = get_collect_repo(request)
    svc = get_collect_service(request)
    plan = await repo.approve_plan(collection_id, uid)
    if plan is None:
        raise HTTPException(status_code=404, detail="Plan not found")
    job = await svc.start_job(collection_id=collection_id, user_id=uid) if start else None
    return {"plan": plan, "job": job}


@router.post("/collections/{collection_id}/jobs/start")
async def start_job(request: Request, collection_id: str):
    uid = await _uid(request)
    svc = get_collect_service(request)
    try:
        job = await svc.start_job(collection_id=collection_id, user_id=uid)
        return {"job": job}
    except Exception as exc:
        raise _http_err(exc)


@router.post("/jobs/{job_id}/pause")
async def pause_job(request: Request, job_id: str):
    uid = await _uid(request)
    svc = get_collect_service(request)
    try:
        return {"job": await svc.pause_job(job_id, uid)}
    except Exception as exc:
        raise _http_err(exc)


@router.post("/jobs/{job_id}/resume")
async def resume_job(request: Request, job_id: str):
    uid = await _uid(request)
    svc = get_collect_service(request)
    try:
        return {"job": await svc.resume_job(job_id, uid)}
    except Exception as exc:
        raise _http_err(exc)


@router.post("/jobs/{job_id}/cancel")
async def cancel_job(request: Request, job_id: str):
    uid = await _uid(request)
    svc = get_collect_service(request)
    try:
        return {"job": await svc.cancel_job(job_id, uid)}
    except Exception as exc:
        raise _http_err(exc)


@router.post("/jobs/{job_id}/retry-failed")
async def retry_failed_sources(request: Request, job_id: str):
    uid = await _uid(request)
    svc = get_collect_service(request)
    try:
        return await svc.retry_failed_sources(job_id=job_id, user_id=uid)
    except Exception as exc:
        raise _http_err(exc)


@router.post("/jobs/{job_id}/live-instruction")
async def live_instruction(request: Request, job_id: str, body: LiveInstructionRequest):
    uid = await _uid(request)
    svc = get_collect_service(request)
    try:
        return await svc.apply_live_instruction(
            job_id=job_id,
            user_id=uid,
            instruction=body.instruction,
            confirmed=body.confirmed,
        )
    except Exception as exc:
        raise _http_err(exc)


@router.get("/collections/{collection_id}/events/stream")
async def stream_events(request: Request, collection_id: str):
    uid = await _uid(request)
    repo = get_collect_repo(request)
    svc = get_collect_service(request)
    col = await repo.get_collection(collection_id, uid)
    if col is None:
        raise HTTPException(status_code=404, detail="Collection not found")
    q = svc.subscribe(collection_id)

    async def event_gen():
        try:
            yield {"event": "connected", "data": json.dumps({"collection_id": collection_id})}
            while True:
                if await request.is_disconnected():
                    break
                try:
                    ev = await asyncio.wait_for(q.get(), timeout=15.0)
                    yield {"event": ev.get("event_type") or "update", "data": json.dumps(ev)}
                except TimeoutError:
                    yield {"event": "ping", "data": "{}"}
        finally:
            svc.unsubscribe(collection_id, q)

    return EventSourceResponse(event_gen())


@router.get("/collections/{collection_id}/sources")
async def list_sources(request: Request, collection_id: str, status: str | None = None):
    uid = await _uid(request)
    repo = get_collect_repo(request)
    col = await repo.get_collection(collection_id, uid)
    if col is None:
        raise HTTPException(status_code=404, detail="Collection not found")
    return {"items": await repo.list_sources(collection_id, uid, status=status)}


@router.get("/collections/{collection_id}/records")
async def list_records(
    request: Request,
    collection_id: str,
    q: str = "",
    verification: str = "",
    location: str = "",
    has_field: str = "",
    sort_by: str = "created_at",
    sort_dir: str = "desc",
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=200),
):
    uid = await _uid(request)
    repo = get_collect_repo(request)
    col = await repo.get_collection(collection_id, uid)
    if col is None:
        raise HTTPException(status_code=404, detail="Collection not found")
    return await repo.list_records(
        collection_id,
        uid,
        q=q,
        verification=verification,
        location=location,
        has_field=has_field,
        sort_by=sort_by,
        sort_dir=sort_dir,
        page=page,
        page_size=page_size,
    )


@router.get("/records/{record_id}")
async def get_record_detail(request: Request, record_id: str):
    uid = await _uid(request)
    repo = get_collect_repo(request)
    rec = await repo.get_record_detail(record_id, uid)
    if rec is None:
        raise HTTPException(status_code=404, detail="Record not found")
    return {"record": rec}


@router.patch("/records/{record_id}")
async def update_record_notes(request: Request, record_id: str, body: UpdateRecordNotesRequest):
    uid = await _uid(request)
    repo = get_collect_repo(request)
    rec = await repo.update_record_notes(record_id, uid, body.notes)
    if rec is None:
        raise HTTPException(status_code=404, detail="Record not found")
    return {"record": rec}


@router.post("/collections/{collection_id}/reports")
async def generate_report(request: Request, collection_id: str, body: GenerateReportRequest):
    uid = await _uid(request)
    svc = get_collect_service(request)
    try:
        rep = await svc.generate_report(collection_id=collection_id, user_id=uid, config=body.model_dump(exclude_none=True))
        return {"report": rep}
    except Exception as exc:
        raise _http_err(exc)


@router.get("/collections/{collection_id}/reports")
async def list_reports(request: Request, collection_id: str):
    uid = await _uid(request)
    repo = get_collect_repo(request)
    return {"items": await repo.list_reports(collection_id, uid)}


@router.post("/reports/{report_id}/refine")
async def refine_report(request: Request, report_id: str, body: RefineReportRequest):
    uid = await _uid(request)
    svc = get_collect_service(request)
    try:
        rep = await svc.refine_report(report_id=report_id, user_id=uid, instruction=body.instruction)
        return {"report": rep}
    except Exception as exc:
        raise _http_err(exc)


@router.post("/collections/{collection_id}/exports")
async def create_export(request: Request, collection_id: str, body: ExportRequest):
    uid = await _uid(request)
    svc = get_collect_service(request)
    try:
        exp = await svc.create_export(
            collection_id=collection_id,
            user_id=uid,
            fmt=body.format,
            report_id=body.report_id,
            record_ids=body.record_ids,
        )
        return {
            "export": exp,
            "download_url": f"/api/collect/exports/{exp['id']}/download",
        }
    except Exception as exc:
        raise _http_err(exc)


@router.get("/collections/{collection_id}/exports")
async def list_exports(request: Request, collection_id: str):
    uid = await _uid(request)
    repo = get_collect_repo(request)
    return {"items": await repo.list_exports(collection_id, uid)}


@router.get("/exports/{export_id}/download")
async def download_export(request: Request, export_id: str):
    uid = await _uid(request)
    repo = get_collect_repo(request)
    exp = await repo.get_export(export_id, uid)
    if exp is None:
        raise HTTPException(status_code=404, detail="Export not found")
    path = Path(exp["file_path"])
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Export file missing on disk")
    media_type = _MIME_TYPES.get(exp["format"], "application/octet-stream")
    return FileResponse(path=str(path), filename=exp["filename"], media_type=media_type)
