"""End-to-end tests for Google OAuth / OIDC & One Tap authentication."""

from __future__ import annotations

import asyncio
import time
from types import SimpleNamespace
from unittest.mock import AsyncMock

import httpx
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi import FastAPI
from fastapi.testclient import TestClient
from jwt.algorithms import RSAAlgorithm

from app.gateway.auth.models import User
from app.gateway.auth.oidc import OIDCService
from app.gateway.auth.oidc_state import OIDCStatePayload, _sign_state_payload
from app.gateway.csrf_middleware import CSRFMiddleware


_GOOGLE_ISSUER = "https://accounts.google.com"
_GOOGLE_CLIENT_ID = "1234567890-test.apps.googleusercontent.com"
_GOOGLE_SECRET = "google-test-client-secret"


def _google_discovery() -> dict[str, str]:
    return {
        "issuer": _GOOGLE_ISSUER,
        "authorization_endpoint": "https://accounts.google.com/o/oauth2/v2/auth",
        "token_endpoint": "https://oauth2.googleapis.com/token",
        "userinfo_endpoint": "https://openidconnect.googleapis.com/v1/userinfo",
        "jwks_uri": "https://www.googleapis.com/oauth2/v3/certs",
    }


def _signed_google_id_token(*, issuer: str = _GOOGLE_ISSUER, audience: str = _GOOGLE_CLIENT_ID, nonce: str | None = None, **claims) -> tuple[str, dict]:
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    now = int(time.time())
    payload = {
        "iss": issuer,
        "aud": audience,
        "sub": "google-sub-123",
        "email": "user@example.com",
        "email_verified": True,
        "name": "Google User",
        "exp": now + 300,
        "iat": now,
        **claims,
    }
    if nonce is not None:
        payload["nonce"] = nonce
    token = jwt.encode(payload, private_key, algorithm="RS256", headers={"kid": "google-k1"})
    jwk = RSAAlgorithm.to_jwk(private_key.public_key(), as_dict=True)
    return token, {"keys": [{**jwk, "kid": "google-k1"}]}


def _mock_google_oidc_service(responses: dict[str, object]) -> OIDCService:
    service = OIDCService()

    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        for suffix, body in responses.items():
            if url.endswith(suffix):
                return body if isinstance(body, httpx.Response) else httpx.Response(200, json=body)
        return httpx.Response(404, json={"error": "not_found"})

    service._http = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    return service


@pytest.fixture
def google_auth_env(monkeypatch: pytest.MonkeyPatch):
    import luminaai.config.app_config as app_config_module
    from app.gateway.auth import login_throttle, oidc_state
    from app.gateway.auth.config import AuthConfig, get_auth_config, set_auth_config
    from app.gateway.routers import auth as auth_router
    from luminaai.config.auth_config import OIDCAuthConfig
    from luminaai.persistence.login_throttle import MemoryLoginThrottleStore

    prev_auth_cfg = get_auth_config()
    set_auth_config(AuthConfig(jwt_secret="test-secret-key-for-google-auth-min-32-chars"))
    monkeypatch.setattr(oidc_state, "get_auth_config", lambda: AuthConfig(jwt_secret="test-secret-key-for-google-auth-min-32-chars"))
    monkeypatch.setattr(login_throttle, "_store", MemoryLoginThrottleStore())

    oidc_cfg = OIDCAuthConfig()
    monkeypatch.setattr(app_config_module, "get_app_config", lambda: SimpleNamespace(auth=SimpleNamespace(oidc=oidc_cfg)))

    for var in (
        "GOOGLE_CLIENT_ID",
        "GOOGLE_OAUTH_CLIENT_ID",
        "GOOGLE_CLIENT_SECRET",
        "GOOGLE_OAUTH_CLIENT_SECRET",
        "GOOGLE_REDIRECT_URI",
        "GOOGLE_ALLOWED_EMAIL_DOMAINS",
        "GOOGLE_ADMIN_EMAILS",
        "GOOGLE_HOSTED_DOMAIN",
        "GOOGLE_ONE_TAP_ENABLED",
        "GOOGLE_LINK_EXISTING_USERS",
        "AUTH_OIDC_ENABLED",
    ):
        monkeypatch.delenv(var, raising=False)

    yield auth_router
    set_auth_config(prev_auth_cfg)


def _make_client(auth_router) -> TestClient:
    app = FastAPI()
    app.add_middleware(CSRFMiddleware)
    app.include_router(auth_router.router)
    return TestClient(app, follow_redirects=False)


def test_google_public_config_unconfigured(google_auth_env):
    client = _make_client(google_auth_env)
    resp = client.get("/api/v1/auth/oauth/google/config")
    assert resp.status_code == 200
    assert resp.json() == {
        "enabled": False,
        "provider_id": "google",
        "display_name": "Google",
        "client_id": None,
        "redirect_flow_enabled": False,
        "one_tap_enabled": False,
        "hosted_domain": None,
    }


def test_google_public_config_with_full_oauth_env(google_auth_env, monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", _GOOGLE_CLIENT_ID)
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", _GOOGLE_SECRET)
    monkeypatch.setenv("GOOGLE_HOSTED_DOMAIN", "acme.com")
    monkeypatch.setenv("GOOGLE_ADMIN_EMAILS", "boss@acme.com")

    client = _make_client(google_auth_env)
    resp = client.get("/api/v1/auth/oauth/google/config")
    assert resp.status_code == 200
    body = resp.json()
    assert body == {
        "enabled": True,
        "provider_id": "google",
        "display_name": "Google",
        "client_id": _GOOGLE_CLIENT_ID,
        "redirect_flow_enabled": True,
        "one_tap_enabled": False,
        "hosted_domain": "acme.com",
    }
    assert _GOOGLE_SECRET not in resp.text
    assert "boss@acme.com" not in resp.text


def test_google_public_config_id_token_only_mode(google_auth_env, monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", _GOOGLE_CLIENT_ID)

    client = _make_client(google_auth_env)
    resp = client.get("/api/v1/auth/oauth/google/config")
    assert resp.status_code == 200
    assert resp.json()["enabled"] is True
    assert resp.json()["redirect_flow_enabled"] is False
    assert resp.json()["one_tap_enabled"] is True

    providers_resp = client.get("/api/v1/auth/providers")
    assert providers_resp.json() == {"providers": []}


def test_google_public_config_respects_auth_oidc_disabled(google_auth_env, monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", _GOOGLE_CLIENT_ID)
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", _GOOGLE_SECRET)
    monkeypatch.setenv("AUTH_OIDC_ENABLED", "false")

    client = _make_client(google_auth_env)
    resp = client.get("/api/v1/auth/oauth/google/config")
    assert resp.status_code == 200
    assert resp.json()["enabled"] is False


@pytest.mark.parametrize("issuer", [_GOOGLE_ISSUER, "accounts.google.com"])
def test_google_id_token_login_success_for_both_google_issuers(google_auth_env, monkeypatch, issuer):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", _GOOGLE_CLIENT_ID)
    id_token, jwks = _signed_google_id_token(issuer=issuer)
    service = _mock_google_oidc_service(
        {
            "/.well-known/openid-configuration": _google_discovery(),
            "/oauth2/v3/certs": jwks,
        }
    )
    monkeypatch.setattr(google_auth_env, "_get_oidc_service", lambda: service)

    created_user = User(
        email="user@example.com",
        password_hash=None,
        system_role="user",
        oauth_provider="google",
        oauth_id="google-sub-123",
    )
    local_provider = AsyncMock()
    local_provider.get_user_by_oauth.return_value = None
    local_provider.get_user_by_email.return_value = None
    local_provider.create_oauth_user.return_value = created_user
    monkeypatch.setattr(google_auth_env, "get_local_provider", lambda: local_provider)

    client = _make_client(google_auth_env)
    try:
        resp = client.post(
            "/api/v1/auth/oauth/google/token",
            json={"id_token": id_token, "remember_me": True},
        )
    finally:
        asyncio.run(service.close())

    assert resp.status_code == 200
    assert resp.json()["needs_setup"] is False
    assert resp.cookies.get("access_token")
    assert resp.cookies.get("csrf_token")
    local_provider.create_oauth_user.assert_awaited_once()


def test_google_id_token_login_disabled_user_returns_account_disabled_code(google_auth_env, monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", _GOOGLE_CLIENT_ID)
    id_token, jwks = _signed_google_id_token()
    service = _mock_google_oidc_service(
        {
            "/.well-known/openid-configuration": _google_discovery(),
            "/oauth2/v3/certs": jwks,
        }
    )
    monkeypatch.setattr(google_auth_env, "_get_oidc_service", lambda: service)

    disabled_user = User(
        email="user@example.com",
        password_hash=None,
        system_role="user",
        oauth_provider="google",
        oauth_id="google-sub-123",
        disabled=True,
    )
    local_provider = AsyncMock()
    local_provider.get_user_by_oauth.return_value = disabled_user
    monkeypatch.setattr(google_auth_env, "get_local_provider", lambda: local_provider)

    client = _make_client(google_auth_env)
    try:
        resp = client.post("/api/v1/auth/oauth/google/token", json={"id_token": id_token})
    finally:
        asyncio.run(service.close())

    assert resp.status_code == 403
    assert resp.json()["detail"]["code"] == "account_disabled"
    assert not resp.cookies.get("access_token")


def test_google_id_token_login_local_account_collision_returns_409(google_auth_env, monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", _GOOGLE_CLIENT_ID)
    id_token, jwks = _signed_google_id_token()
    service = _mock_google_oidc_service(
        {
            "/.well-known/openid-configuration": _google_discovery(),
            "/oauth2/v3/certs": jwks,
        }
    )
    monkeypatch.setattr(google_auth_env, "_get_oidc_service", lambda: service)

    local_provider = AsyncMock()
    local_provider.get_user_by_oauth.return_value = None
    local_provider.get_user_by_email.return_value = User(email="user@example.com", password_hash="hashed")
    monkeypatch.setattr(google_auth_env, "get_local_provider", lambda: local_provider)

    client = _make_client(google_auth_env)
    try:
        resp = client.post("/api/v1/auth/oauth/google/token", json={"id_token": id_token})
    finally:
        asyncio.run(service.close())

    assert resp.status_code == 409
    assert resp.json()["detail"]["code"] == "email_already_exists"


def test_google_oauth_callback_disabled_user_redirects_account_disabled(google_auth_env, monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", _GOOGLE_CLIENT_ID)
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", _GOOGLE_SECRET)

    id_token, jwks = _signed_google_id_token(nonce="expected-nonce")
    service = _mock_google_oidc_service(
        {
            "/.well-known/openid-configuration": _google_discovery(),
            "/token": {"id_token": id_token, "access_token": "google-access"},
            "/oauth2/v3/certs": jwks,
            "/v1/userinfo": {"sub": "google-sub-123", "email": "user@example.com", "email_verified": True},
        }
    )
    monkeypatch.setattr(google_auth_env, "_get_oidc_service", lambda: service)

    local_provider = AsyncMock()
    local_provider.get_user_by_oauth.return_value = User(
        email="user@example.com",
        password_hash=None,
        oauth_provider="google",
        oauth_id="google-sub-123",
        disabled=True,
    )
    monkeypatch.setattr(google_auth_env, "get_local_provider", lambda: local_provider)

    client = _make_client(google_auth_env)
    state_cookie = _sign_state_payload(
        OIDCStatePayload(
            provider="google",
            state="expected-state",
            nonce="expected-nonce",
            next_path="/workspace",
            remember_me=True,
        )
    )
    client.cookies.set("df_oidc_state_google", state_cookie)

    try:
        resp = client.get("/api/v1/auth/callback/google", params={"code": "auth-code", "state": "expected-state"})
    finally:
        asyncio.run(service.close())

    assert resp.status_code == 302
    assert resp.headers["location"] == "/login?error=account_disabled"


def test_google_oauth_callback_success_sets_cookies_and_redirects(google_auth_env, monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", _GOOGLE_CLIENT_ID)
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", _GOOGLE_SECRET)

    id_token, jwks = _signed_google_id_token(nonce="expected-nonce")
    service = _mock_google_oidc_service(
        {
            "/.well-known/openid-configuration": _google_discovery(),
            "/token": {"id_token": id_token, "access_token": "google-access"},
            "/oauth2/v3/certs": jwks,
            "/v1/userinfo": {"sub": "google-sub-123", "email": "user@example.com", "email_verified": True},
        }
    )
    monkeypatch.setattr(google_auth_env, "_get_oidc_service", lambda: service)

    local_provider = AsyncMock()
    local_provider.get_user_by_oauth.return_value = None
    local_provider.get_user_by_email.return_value = None
    local_provider.create_oauth_user.return_value = User(
        email="user@example.com",
        password_hash=None,
        oauth_provider="google",
        oauth_id="google-sub-123",
    )
    monkeypatch.setattr(google_auth_env, "get_local_provider", lambda: local_provider)

    client = _make_client(google_auth_env)
    state_cookie = _sign_state_payload(
        OIDCStatePayload(
            provider="google",
            state="expected-state",
            nonce="expected-nonce",
            next_path="/workspace/chats/123?tab=files",
            remember_me=False,
        )
    )
    client.cookies.set("df_oidc_state_google", state_cookie)

    try:
        resp = client.get("/api/v1/auth/callback/google", params={"code": "auth-code", "state": "expected-state"})
    finally:
        asyncio.run(service.close())

    assert resp.status_code == 302
    assert resp.headers["location"] == "/auth/callback?next=/workspace/chats/123%3Ftab%3Dfiles"
    assert resp.cookies.get("access_token")
    assert resp.cookies.get("csrf_token")


def test_google_link_existing_users_env_links_verified_local_account(google_auth_env, monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", _GOOGLE_CLIENT_ID)
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", _GOOGLE_SECRET)
    monkeypatch.setenv("GOOGLE_LINK_EXISTING_USERS", "true")

    id_token, jwks = _signed_google_id_token(nonce="expected-nonce")
    service = _mock_google_oidc_service(
        {
            "/.well-known/openid-configuration": _google_discovery(),
            "/token": {"id_token": id_token, "access_token": "google-access"},
            "/oauth2/v3/certs": jwks,
            "/v1/userinfo": {"sub": "google-sub-123", "email": "user@example.com", "email_verified": True},
        }
    )
    monkeypatch.setattr(google_auth_env, "_get_oidc_service", lambda: service)

    existing_local = User(email="user@example.com", password_hash="hashed-pw", system_role="admin")
    local_provider = AsyncMock()
    local_provider.get_user_by_oauth.return_value = None
    local_provider.get_user_by_email.return_value = existing_local
    local_provider.update_user.return_value = existing_local
    monkeypatch.setattr(google_auth_env, "get_local_provider", lambda: local_provider)

    client = _make_client(google_auth_env)
    state_cookie = _sign_state_payload(
        OIDCStatePayload(
            provider="google",
            state="expected-state",
            nonce="expected-nonce",
            next_path="/workspace",
            remember_me=True,
        )
    )
    client.cookies.set("df_oidc_state_google", state_cookie)

    try:
        resp = client.get("/api/v1/auth/callback/google", params={"code": "auth-code", "state": "expected-state"})
    finally:
        asyncio.run(service.close())

    assert resp.status_code == 302
    assert resp.headers["location"] == "/auth/callback?next=/workspace"
    assert existing_local.oauth_provider == "google"
    assert existing_local.oauth_id == "google-sub-123"
    local_provider.update_user.assert_awaited_once_with(existing_local)


def test_google_explicit_link_intent_links_authenticated_user(google_auth_env, monkeypatch):
    from app.gateway.auth import create_access_token

    monkeypatch.setenv("GOOGLE_CLIENT_ID", _GOOGLE_CLIENT_ID)
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", _GOOGLE_SECRET)

    id_token, jwks = _signed_google_id_token(nonce="link-nonce")
    service = _mock_google_oidc_service(
        {
            "/.well-known/openid-configuration": _google_discovery(),
            "/token": {"id_token": id_token, "access_token": "google-access"},
            "/oauth2/v3/certs": jwks,
            "/v1/userinfo": {"sub": "google-sub-123", "email": "user@example.com", "email_verified": True},
        }
    )
    monkeypatch.setattr(google_auth_env, "_get_oidc_service", lambda: service)

    existing_local = User(email="user@example.com", password_hash="hashed-pw", system_role="admin")
    local_provider = AsyncMock()
    local_provider.get_user.return_value = existing_local
    local_provider.get_user_by_oauth.return_value = None
    local_provider.update_user.return_value = existing_local
    monkeypatch.setattr(google_auth_env, "get_local_provider", lambda: local_provider)
    monkeypatch.setattr("app.gateway.deps.get_local_provider", lambda: local_provider)

    client = _make_client(google_auth_env)
    session_jwt = create_access_token(str(existing_local.id), token_version=existing_local.token_version)
    client.cookies.set("access_token", session_jwt)

    try:
        start_resp = client.get("/api/v1/auth/oauth/google", params={"intent": "link", "next": "/workspace"})
        assert start_resp.status_code == 302
        state_cookie = start_resp.cookies.get("df_oidc_state_google")
        assert state_cookie

        from urllib.parse import parse_qs, urlsplit

        state_param = parse_qs(urlsplit(start_resp.headers["location"]).query)["state"][0]
        nonce_param = parse_qs(urlsplit(start_resp.headers["location"]).query)["nonce"][0]
        assert nonce_param
        # Re-sign token with the generated nonce for callback verification
        link_id_token, link_jwks = _signed_google_id_token(nonce=nonce_param)
        service._http = httpx.AsyncClient(
            transport=httpx.MockTransport(
                lambda req: httpx.Response(
                    200,
                    json=(
                        _google_discovery()
                        if str(req.url).endswith("/.well-known/openid-configuration")
                        else (
                            {"id_token": link_id_token, "access_token": "google-access"}
                            if str(req.url).endswith("/token")
                            else (link_jwks if str(req.url).endswith("/oauth2/v3/certs") else {"sub": "google-sub-123", "email": "user@example.com", "email_verified": True})
                        )
                    ),
                )
            )
        )

        client.cookies.set("df_oidc_state_google", state_cookie)
        cb_resp = client.get("/api/v1/auth/callback/google", params={"code": "auth-code", "state": state_param})
    finally:
        asyncio.run(service.close())

    assert cb_resp.status_code == 302
    assert cb_resp.headers["location"] == "/auth/callback?next=/workspace"
    assert existing_local.oauth_provider == "google"
    assert existing_local.oauth_id == "google-sub-123"
    local_provider.update_user.assert_awaited_once_with(existing_local)
