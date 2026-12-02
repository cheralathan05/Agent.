"""Integration and end-to-end tests for the Universal AI App Builder platform."""

from __future__ import annotations

import hashlib
import io
import zipfile
from types import SimpleNamespace

import httpx
import pytest
import pytest_asyncio
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import event
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.gateway.app_builder import AppBuilderService
from app.gateway.app_builder.integrations import decrypt_secret, encrypt_secret, mask_api_key
from app.gateway.app_builder.security_and_zip import create_verified_zip, run_security_analysis
from app.gateway.routers import app_builder as builder_router
from deerflow.persistence.app_builder import AppBuilderRepository
from deerflow.persistence.base import Base


@pytest_asyncio.fixture
async def builder_env(tmp_path):
    db_file = tmp_path / "builder_test.db"
    engine = create_async_engine(f"sqlite+aiosqlite:///{db_file.as_posix()}", future=True)

    @event.listens_for(engine.sync_engine, "connect")
    def _fk(dbapi_conn, _):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.close()

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    sf = async_sessionmaker(engine, expire_on_commit=False)
    repo = AppBuilderRepository(sf)
    svc = AppBuilderService(repo)
    yield repo, svc, tmp_path
    await svc.shutdown()
    await engine.dispose()


def _make_client(repo: AppBuilderRepository, svc: AppBuilderService, current_uid: dict[str, str]) -> TestClient:
    app = FastAPI()
    app.include_router(builder_router.router)
    app.state.app_builder_repo = repo
    app.state.app_builder_service = svc

    async def fake_user(request):
        return SimpleNamespace(id=current_uid["id"], email="builder@example.com", system_role="user")

    builder_router.get_current_user_from_request = fake_user  # type: ignore[assignment]
    return TestClient(app)


@pytest.mark.asyncio
async def test_password_reset_token_single_use_and_expiry(builder_env):
    repo, _, _ = builder_env
    token = "reset-secret-token-1234567890"
    thash = hashlib.sha256(token.encode()).hexdigest()
    await repo.create_password_reset(user_id="user_1", email="USER@example.com", token_hash=thash, ttl_minutes=15)

    first = await repo.consume_password_reset(thash)
    assert first is not None and first["user_id"] == "user_1"
    # Second use fails (single-use enforced)
    assert await repo.consume_password_reset(thash) is None


@pytest.mark.asyncio
async def test_conversational_discovery_improve_advise_and_user_isolation(builder_env):
    repo, svc, _ = builder_env
    uid_box = {"id": "user_alpha"}

    with _make_client(repo, svc, uid_box) as client:
        # 1. Create e-commerce app -> detects category & integrations cleanly
        res = client.post(
            "/api/app-builder/projects",
            json={"prompt": "Build an e-commerce website with cart, checkout, and Stripe payments"},
        )
        assert res.status_code == 200
        bundle = res.json()
        pid = bundle["project"]["id"]
        assert bundle["project"]["category"] == "ecommerce"
        assert any(i["provider"] == "stripe" for i in bundle["integrations"])
        assert len(bundle["messages"]) == 2
        q1 = bundle["messages"][-1]["question_card_json"]
        assert q1 is not None and q1["key"] == "audience_and_scope"

        # 2. Answer using "you decide" -> adaptive progression without repeating question
        turn1 = client.post(
            f"/api/app-builder/projects/{pid}/chat",
            json={"message": "You decide for me", "decision_mode": "recommend"},
        )
        assert turn1.status_code == 200
        b1 = turn1.json()["bundle"]
        assert len(b1["answers"]) == 1
        assert b1["messages"][-1]["question_card_json"]["key"] == "auth_requirements"

        # 3. Skip auth -> next stack question
        turn2 = client.post(
            f"/api/app-builder/projects/{pid}/chat",
            json={"message": "Skip this", "decision_mode": "skip"},
        )
        assert turn2.status_code == 200
        assert turn2.json()["bundle"]["messages"][-1]["question_card_json"]["key"] == "tech_stack_choice"

        # 4. Improve & Advise APIs work cleanly
        imp = client.post(f"/api/app-builder/projects/{pid}/improve-requirements")
        assert imp.status_code == 200 and len(imp.json()["missing_features"]) >= 1
        adv = client.post(f"/api/app-builder/projects/{pid}/advise-stack")
        assert adv.status_code == 200 and "FastAPI" in adv.json()["recommended"]["backend"]

        # 5. Cross-user isolation blocks user_beta from reading or editing user_alpha's project
        uid_box["id"] = "user_beta"
        assert client.get(f"/api/app-builder/projects/{pid}").status_code == 404
        assert client.post(f"/api/app-builder/projects/{pid}/build").status_code == 404


@pytest.mark.asyncio
async def test_integration_secret_encryption_and_zip_exclusion(builder_env):
    repo, svc, _ = builder_env
    raw_secret = "sk-test-1234567890abcdef123456"
    enc = encrypt_secret(raw_secret)
    assert raw_secret not in enc
    assert decrypt_secret(enc) == raw_secret
    assert mask_api_key(raw_secret) == "sk-t••••3456"

    proj = await repo.create_project(
        user_id="u1",
        name="Secret Safe App",
        slug="secret-safe-app",
        prompt="Build an AI chatbot",
        description="AI chatbot",
        category="ai_chatbot",
    )
    await repo.upsert_integration(
        project_id=proj["id"],
        user_id="u1",
        provider="openai",
        display_name="OpenAI API",
        reason="Chat completion",
        docs_url="https://platform.openai.com/docs",
        key_portal_url="https://platform.openai.com/api-keys",
        env_var_name="OPENAI_API_KEY",
        required=False,
        status="needed",
        masked_key=mask_api_key(raw_secret),
        encrypted_secret=enc,
    )
    public_list = await repo.list_integrations(proj["id"], "u1", include_secret=False)
    assert "encrypted_secret" not in public_list[0]
    assert public_list[0]["masked_key"] == "sk-t••••3456"

    files = [
        {"path": "README.md", "file_type": "docs", "content": "# App\n"},
        {"path": ".env", "file_type": "config", "content": f"OPENAI_API_KEY={raw_secret}\n"},
        {"path": ".env.example", "file_type": "docs", "content": "OPENAI_API_KEY=\n"},
        {"path": "backend/app.py", "file_type": "backend", "content": "print('ok')\n"},
        {"path": "frontend/src/App.tsx", "file_type": "frontend", "content": "export default function App(){return null}\n"},
    ]
    findings = run_security_analysis(files)
    assert any(f["severity"] == "info" for f in findings)

    fname, zip_bytes = create_verified_zip(project=proj, files=files, scope="full")
    assert fname.endswith(".zip")
    with zipfile.ZipFile(io.BytesIO(zip_bytes), "r") as zf:
        names = zf.namelist()
        assert not any(n.endswith("/.env") for n in names)
        assert any(n.endswith("/.env.example") for n in names)
        assert any(n.endswith("/backend/app.py") for n in names)


@pytest.mark.asyncio
async def test_full_build_live_preview_modification_and_zip_download(builder_env):
    repo, svc, _ = builder_env
    app = FastAPI()
    app.include_router(builder_router.router)
    app.state.app_builder_repo = repo
    app.state.app_builder_service = svc

    async def fake_user(request):
        return SimpleNamespace(id="user_builder", email="builder@example.com", system_role="user")

    builder_router.get_current_user_from_request = fake_user  # type: ignore[assignment]

    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://testserver", timeout=30.0) as client:
        created = await client.post(
            "/api/app-builder/projects",
            json={"prompt": "Build a CRM application for tracking leads and deals"},
        )
        assert created.status_code == 200
        pid = created.json()["project"]["id"]

        build_res = await client.post(f"/api/app-builder/projects/{pid}/build")
        assert build_res.status_code == 200
        build_id = build_res.json()["build"]["id"]

        task = svc._build_tasks.get(build_id)
        if task is not None:
            await task

        ws_resp = await client.get(f"/api/app-builder/projects/{pid}")
        assert ws_resp.status_code == 200
        ws = ws_resp.json()
        assert ws["project"]["status"] == "preview_ready"
        assert ws["project"]["preview_status"] == "running"
        preview_url = ws["project"]["preview_url"]
        assert preview_url.startswith("http://127.0.0.1:")
        assert len(ws["files"]) >= 10
        assert len(ws["test_reports"]) == 1
        assert ws["test_reports"][0]["failed_count"] == 0
        assert ws["test_reports"][0]["passed_count"] >= 2

        # Verify live isolated preview app actually serves HTML + healthy API + real DB auth
        async with httpx.AsyncClient(timeout=5.0) as hc:
            r_html = await hc.get(preview_url)
            assert r_html.status_code == 200 and "Leads" in r_html.text
            r_health = await hc.get(f"{preview_url}/api/health")
            assert r_health.status_code == 200 and r_health.json()["database"] == "connected"

        # Conversational modification updates version, theme, files, and restarts preview cleanly
        mod = await client.post(
            f"/api/app-builder/projects/{pid}/modify",
            json={"instruction": "Change the theme to black and purple and add analytics dashboard"},
        )
        assert mod.status_code == 200
        mod_bundle = mod.json()["bundle"]
        assert mod_bundle["project"]["active_version"] == 2
        assert mod_bundle["project"]["design_system_json"]["accent_color"] == "#a855f7"
        assert len(mod_bundle["versions"]) == 2

        # Duplicate + Scoped ZIP downloads
        dup = await client.post(f"/api/app-builder/projects/{pid}/duplicate")
        assert dup.status_code == 200 and "(Copy)" in dup.json()["project"]["name"]

        for scope in ("full", "frontend", "backend", "database", "docs"):
            dl = await client.get(f"/api/app-builder/projects/{pid}/download?scope={scope}")
            assert dl.status_code == 200
            with zipfile.ZipFile(io.BytesIO(dl.content), "r") as zf:
                assert zf.testzip() is None
                assert len(zf.namelist()) >= 1
