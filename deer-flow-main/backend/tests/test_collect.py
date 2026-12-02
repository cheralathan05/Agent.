"""Comprehensive backend, DB, auth isolation, multi-agent, and export tests for COLLECT."""

from __future__ import annotations

import io
import json
import zipfile
from pathlib import Path
from typing import Any

import openpyxl
import pytest
import pytest_asyncio
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.gateway.collect import CollectService
from app.gateway.collect.retrieval import is_safe_public_url, parse_uploaded_file_bytes
from app.gateway.routers import collect as collect_router
from deerflow.persistence.base import Base
from deerflow.persistence.collect import CollectRepository
from deerflow.persistence.collect.model import (
    CollectAgentTaskRow,
    CollectCollectionRow,
    CollectConversationRow,
    CollectEventRow,
    CollectExportRow,
    CollectJobRow,
    CollectMessageRow,
    CollectPlanRow,
    CollectRecordFieldRow,
    CollectRecordRow,
    CollectReportRow,
    CollectSourceRow,
    CollectVerificationResultRow,
)

USER_A = "collect-user-a"
USER_B = "collect-user-b"


@pytest_asyncio.fixture
async def collect_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.chdir(tmp_path)
    db_path = tmp_path / "collect_test.db"
    engine = create_async_engine(f"sqlite+aiosqlite:///{db_path}")
    async with engine.begin() as conn:
        await conn.run_sync(
            Base.metadata.create_all,
            tables=[
                CollectCollectionRow.__table__,
                CollectConversationRow.__table__,
                CollectMessageRow.__table__,
                CollectPlanRow.__table__,
                CollectJobRow.__table__,
                CollectAgentTaskRow.__table__,
                CollectSourceRow.__table__,
                CollectRecordRow.__table__,
                CollectRecordFieldRow.__table__,
                CollectVerificationResultRow.__table__,
                CollectEventRow.__table__,
                CollectReportRow.__table__,
                CollectExportRow.__table__,
            ],
        )

    sf = async_sessionmaker(engine, expire_on_commit=False)
    repo = CollectRepository(sf)
    svc = CollectService(repo)

    app = FastAPI()
    app.state.collect_repo = repo
    app.state.collect_service = svc
    app.include_router(collect_router.router)

    yield {"repo": repo, "svc": svc, "app": app, "engine": engine}
    await svc.shutdown()
    await engine.dispose()


@pytest.mark.asyncio
async def test_ssrf_guard_and_document_ingestion():
    ok, _ = is_safe_public_url("https://example.com/startups")
    assert ok is True
    for bad in ("http://127.0.0.1:8001", "http://169.254.169.254/latest/meta-data/", "file:///etc/passwd", "http://10.0.0.5/admin"):
        safe, _ = is_safe_public_url(bad)
        assert safe is False

    # Parse CSV + XLSX attachments
    csv_parsed = parse_uploaded_file_bytes("seed.csv", b"name,url\nAcme AI,https://acme.example.com\n")
    assert "Acme AI" in csv_parsed["text"]
    assert "https://acme.example.com" in csv_parsed["extracted_urls"]

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append(["Startup", "City"])
    ws.append(["ChennaiBot", "Chennai"])
    buf = io.BytesIO()
    wb.save(buf)
    xlsx_parsed = parse_uploaded_file_bytes("seed.xlsx", buf.getvalue())
    assert "ChennaiBot" in xlsx_parsed["text"]


@pytest.mark.asyncio
async def test_conversational_intent_plan_refinement_and_analysis(collect_env: dict[str, Any], monkeypatch: pytest.MonkeyPatch):
    repo: CollectRepository = collect_env["repo"]
    svc: CollectService = collect_env["svc"]

    # Stub Ollama so tests stay deterministic & fast even if Ollama is busy
    async def fake_struct(*args, **kwargs):
        return None, "offline"

    async def fake_chat(*args, **kwargs):
        return "Synthesized comparison from stored records.", None

    monkeypatch.setattr("app.gateway.collect.agents.structured_json_completion", fake_struct)
    monkeypatch.setattr("app.gateway.collect.agents.chat_completion", fake_chat)

    col, _ = await repo.create_collection(user_id=USER_A, title="New Research Collection")

    # 1. Ambiguous prompt triggers 1 clarification question
    t0 = await svc.handle_chat_turn(collection_id=col["id"], user_id=USER_A, message="Research companies")
    assert t0["action_taken"]["intent"] == "clarify_needed"
    assert "?" in t0["assistant_message"]["content"]

    # 2. Full research request -> structured plan created
    t1 = await svc.handle_chat_turn(collection_id=col["id"], user_id=USER_A, message="Collect information about 50 AI companies in India.")
    assert t1["action_taken"]["type"] == "plan_created"
    plan = t1["bundle"]["plan"]
    assert plan["target_count"] == 50
    assert plan["scope_json"]["region"] == "India"
    field_names = {f["name"] for f in plan["fields_json"]}
    assert {"name", "website", "location", "founders", "products", "ai_technologies"}.issubset(field_names)

    # 3. Follow-up conversational modifications preserve & update same collection plan
    t2 = await svc.handle_chat_turn(collection_id=col["id"], user_id=USER_A, message="Yes, and include their LinkedIn pages.")
    assert t2["action_taken"]["type"] == "plan_updated"
    assert any(f["name"] == "linkedin_page" for f in t2["bundle"]["plan"]["fields_json"])

    t3 = await svc.handle_chat_turn(collection_id=col["id"], user_id=USER_A, message="Also identify which companies are hiring freshers.")
    assert any(f["name"] == "fresher_jobs" for f in t3["bundle"]["plan"]["fields_json"])

    t4 = await svc.handle_chat_turn(collection_id=col["id"], user_id=USER_A, message="Make it 100 companies")
    assert t4["bundle"]["plan"]["target_count"] == 100

    t5 = await svc.handle_chat_turn(collection_id=col["id"], user_id=USER_A, message="Focus on Chennai and remove the founder information")
    plan5 = t5["bundle"]["plan"]
    assert plan5["scope_json"]["region"] == "Chennai"
    assert all(f["name"] != "founders" for f in plan5["fields_json"])

    # 4. Seed two real records & sources and test conversational result queries, ordinal refs, reports & exports
    s1, _ = await repo.upsert_source(
        collection_id=col["id"],
        job_id=None,
        user_id=USER_A,
        url="https://madras-ai.example.com",
        domain="madras-ai.example.com",
        title="Madras AI Labs",
        source_type="official_website",
        is_official=True,
        status="fetched",
        http_status=200,
        content_excerpt="Madras AI Labs is headquartered in Chennai. Founders: Priya Raman.",
    )
    await repo.upsert_record_with_fields(
        collection_id=col["id"],
        user_id=USER_A,
        job_id=None,
        record_key="madras-ai.example.com",
        primary_name="Madras AI Labs",
        category="AI Startup",
        location="Chennai",
        website_url="https://madras-ai.example.com",
        verification_status="verified",
        verification_summary="Verified from official website.",
        confidence_score=0.92,
        missing_fields=[],
        fields=[
            {"field_name": "name", "field_label": "Name", "value": "Madras AI Labs", "source_id": s1["id"], "source_url": s1["url"], "verification_status": "verified"},
            {"field_name": "founders", "field_label": "Founders", "value": "Priya Raman", "source_id": s1["id"], "source_url": s1["url"], "evidence_excerpt": "Founders: Priya Raman", "verification_status": "verified"},
            {"field_name": "fresher_jobs", "field_label": "Fresher Job Opportunities", "value": "Graduate ML Engineer in Chennai", "source_id": s1["id"], "source_url": s1["url"], "verification_status": "verified"},
        ],
        verification_detail={"verified_fields_count": 3, "total_fields_count": 3, "conflicts": [], "explanation": "Official site verified."},
    )
    await repo.upsert_record_with_fields(
        collection_id=col["id"],
        user_id=USER_A,
        job_id=None,
        record_key="bengaluru-ml.example.com",
        primary_name="Bengaluru ML Studio",
        category="AI Startup",
        location="Bangalore",
        website_url="https://bengaluru-ml.example.com",
        verification_status="partially_verified",
        verification_summary="Missing founders.",
        confidence_score=0.6,
        missing_fields=["founders"],
        fields=[
            {"field_name": "name", "field_label": "Name", "value": "Bengaluru ML Studio", "source_url": "https://bengaluru-ml.example.com", "verification_status": "partially_verified"},
            {"field_name": "founders", "field_label": "Founders", "value": None, "source_url": "", "verification_status": "unverified"},
        ],
        verification_detail={"verified_fields_count": 1, "total_fields_count": 2, "conflicts": [], "explanation": "Founders missing."},
    )

    q_chennai = await svc.handle_chat_turn(collection_id=col["id"], user_id=USER_A, message="Show only Chennai companies.")
    assert "Madras AI Labs" in q_chennai["assistant_message"]["content"]
    assert q_chennai["action_taken"]["filters"]["location"] == "Chennai"

    q_fresher = await svc.handle_chat_turn(collection_id=col["id"], user_id=USER_A, message="Which companies have fresher opportunities?")
    assert "Madras AI Labs" in q_fresher["assistant_message"]["content"]

    q_missing = await svc.handle_chat_turn(collection_id=col["id"], user_id=USER_A, message="Which records have missing founders?")
    assert "Bengaluru ML Studio" in q_missing["assistant_message"]["content"]

    q_source = await svc.handle_chat_turn(collection_id=col["id"], user_id=USER_A, message="Explain the source for the founder information on Madras AI Labs.")
    assert "https://madras-ai.example.com" in q_source["assistant_message"]["content"]

    # 5. Report generation + refinement + real binary exports (xlsx, pdf, docx, csv, json)
    rep = await svc.generate_report(collection_id=col["id"], user_id=USER_A)
    assert len(rep["report_json"]) >= 12
    refined = await svc.refine_report(report_id=rep["id"], user_id=USER_A, instruction="Make the summary shorter")
    assert refined["version"] == 2
    assert refined["config_json"]["summary_length"] == "short"

    for fmt in ("xlsx", "pdf", "docx", "csv", "json"):
        exp = await svc.create_export(collection_id=col["id"], user_id=USER_A, fmt=fmt)
        p = Path(exp["file_path"])
        assert p.is_file()
        assert exp["size_bytes"] > 50
        raw = p.read_bytes()
        if fmt == "pdf":
            assert raw.startswith(b"%PDF-1.4") and b"%%EOF" in raw
        elif fmt == "docx":
            with zipfile.ZipFile(io.BytesIO(raw)) as zf:
                assert "word/document.xml" in zf.namelist()
        elif fmt == "xlsx":
            wb_loaded = openpyxl.load_workbook(p)
            assert "Records" in wb_loaded.sheetnames
            assert "Sources & Evidence" in wb_loaded.sheetnames
        elif fmt == "json":
            assert json.loads(raw.decode("utf-8"))["collection"]["id"] == col["id"]


@pytest.mark.asyncio
async def test_auth_and_cross_user_isolation(collect_env: dict[str, Any]):
    app: FastAPI = collect_env["app"]
    repo: CollectRepository = collect_env["repo"]

    col_a, _ = await repo.create_collection(user_id=USER_A, title="User A Private Research")

    # Unauthenticated request is rejected
    client_anon = TestClient(app)
    assert client_anon.get("/api/collect/collections").status_code == 401

    # User B cannot read or mutate User A's collection
    async def override_b(request=None):
        return type("U", (), {"id": USER_B})()

    app.dependency_overrides = {}
    orig_get_user = collect_router.get_current_user_from_request
    collect_router.get_current_user_from_request = override_b  # type: ignore[assignment]
    try:
        client_b = TestClient(app)
        assert client_b.get("/api/collect/collections").json()["items"] == []
        assert client_b.get(f"/api/collect/collections/{col_a['id']}").status_code == 404
        assert client_b.delete(f"/api/collect/collections/{col_a['id']}").status_code == 404
        assert client_b.post(f"/api/collect/collections/{col_a['id']}/chat", json={"message": "hi"}).status_code == 404
    finally:
        collect_router.get_current_user_from_request = orig_get_user


@pytest.mark.asyncio
async def test_full_job_pipeline_with_real_extraction(collect_env: dict[str, Any], monkeypatch: pytest.MonkeyPatch):
    repo: CollectRepository = collect_env["repo"]
    svc: CollectService = collect_env["svc"]

    async def fake_search(query: str, *, max_results: int = 8, recent_only: bool = False):
        return [
            {
                "url": "https://coromandel-ai.in",
                "title": "Coromandel AI Systems — Enterprise AI in Chennai",
                "snippet": "Coromandel AI Systems builds LLM agents in Chennai.",
                "published_at": "2026-10-01",
            }
        ], None

    async def fake_fetch(url: str, *, timeout: float = 12.0):
        return {
            "ok": True,
            "url": url,
            "domain": "coromandel-ai.in",
            "status": 200,
            "title": "Coromandel AI Systems",
            "meta_desc": "AI automation platform based in Chennai.",
            "published_at": "2026-10-01",
            "text": "Coromandel AI Systems in Chennai builds enterprise AI agents. Contact hello@coromandel-ai.in.",
            "linkedin_url": "https://www.linkedin.com/company/coromandel-ai",
            "careers_url": "https://coromandel-ai.in/careers",
            "emails": ["hello@coromandel-ai.in"],
            "links": [],
            "content_hash": "abc123",
        }

    async def fake_struct(*args, **kwargs):
        return None, "offline"

    monkeypatch.setattr("app.gateway.collect.orchestrator.search_web_real", fake_search)
    monkeypatch.setattr("app.gateway.collect.orchestrator.fetch_webpage_real", fake_fetch)
    monkeypatch.setattr("app.gateway.collect.agents.structured_json_completion", fake_struct)

    col, _ = await repo.create_collection(user_id=USER_A, title="AI Startups in Chennai")
    turn = await svc.handle_chat_turn(
        collection_id=col["id"],
        user_id=USER_A,
        message="Research 5 AI startups in Chennai including LinkedIn pages and fresher jobs.",
    )
    assert turn["action_taken"]["type"] == "plan_created"

    job = await svc.start_job(collection_id=col["id"], user_id=USER_A)
    task = svc._tasks.get(job["id"])
    if task:
        await task

    bundle = await svc.get_workspace_bundle(col["id"], USER_A)
    assert bundle["job"]["status"] == "completed"
    assert bundle["records"]["total"] >= 1
    rec = bundle["records"]["items"][0]
    assert rec["primary_name"] == "Coromandel AI Systems"
    assert rec["field_map"].get("linkedin_page") == "https://www.linkedin.com/company/coromandel-ai"
    assert "careers" in (rec["field_map"].get("fresher_jobs") or "").lower()
    assert len(bundle["reports"]) == 1
    assert len(bundle["events"]) >= 5
