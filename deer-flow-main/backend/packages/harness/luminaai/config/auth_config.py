"""OIDC / SSO authentication configuration models."""

from __future__ import annotations

import logging
import os
from enum import StrEnum
from typing import Literal

from pydantic import BaseModel, Field, PrivateAttr

from luminaai.config.reload_boundary import format_field_description

logger = logging.getLogger(__name__)

GOOGLE_OIDC_PROVIDER_ID = "google"
GOOGLE_OIDC_ISSUER = "https://accounts.google.com"
GOOGLE_OIDC_DISPLAY_NAME = "Google"
GOOGLE_OIDC_DEFAULT_SCOPES: tuple[str, ...] = ("openid", "email", "profile")

_missing_google_secret_warned = False


class OIDCProviderConfig(BaseModel):
    """Configuration for a single OIDC identity provider (Keycloak, Google, Azure AD, etc.)."""

    display_name: str = Field(description="Human-readable name shown on the login button")
    issuer: str = Field(description="OIDC issuer URL (e.g. https://keycloak.example.com/realms/luminaai)")
    client_id: str = Field(description="OAuth2 client ID assigned by the provider")
    client_secret: str | None = Field(default=None, description="OAuth2 client secret ($ENV_VAR references supported)")
    redirect_uri: str | None = Field(default=None, description="Callback URL the provider will redirect to after auth")
    scopes: list[str] = Field(
        default_factory=lambda: ["openid", "email", "profile"],
        description="OIDC scopes to request (must include openid)",
    )
    token_endpoint_auth_method: Literal["client_secret_post", "client_secret_basic", "none"] = Field(
        default="client_secret_post",
        description="How the client authenticates at the token endpoint",
    )

    # ── User provisioning ─────────────────────────────────────────────
    auto_create_users: bool = Field(
        default=True,
        description="Automatically create a LuminaAI user on first SSO login",
    )
    require_verified_email: bool = Field(
        default=True,
        description="Reject authentication if the provider does not report the email as verified",
    )
    allowed_email_domains: list[str] = Field(
        default_factory=list,
        description="If non-empty, only allow users whose email domain is in this list (e.g. ['example.com'])",
    )
    admin_emails: list[str] = Field(
        default_factory=list,
        description="Users with these email addresses are automatically granted the admin role on first login",
    )
    link_existing_users: bool = Field(
        default=False,
        description="If true, automatically link verified OIDC logins onto an existing unlinked local account with the same email",
    )

    # ── PKCE / nonce ──────────────────────────────────────────────────
    pkce_enabled: bool = Field(default=True, description="Enable PKCE (S256) for the authorization code flow")
    nonce_enabled: bool = Field(default=True, description="Include and validate the nonce claim in ID tokens")

    # ── Endpoint overrides (for providers with non-standard discovery) ─
    authorization_endpoint: str | None = Field(default=None)
    token_endpoint: str | None = Field(default=None)
    userinfo_endpoint: str | None = Field(default=None)
    jwks_uri: str | None = Field(default=None)
    extra_auth_params: dict[str, str] = Field(
        default_factory=dict,
        description="Optional extra query parameters appended to the authorization URL (e.g. prompt=select_account, hd=example.com)",
    )


class OIDCAuthConfig(BaseModel):
    """Top-level OIDC authentication configuration."""

    enabled: bool = Field(default=False, description="Enable OIDC SSO authentication")
    frontend_base_url: str | None = Field(
        default=None,
        description="Base URL of the frontend (used for callback redirects when behind a reverse proxy)",
    )
    providers: dict[str, OIDCProviderConfig] = Field(
        default_factory=dict,
        description="Map of provider IDs to their configuration (e.g. keycloak, google, azure)",
    )
    _explicit_enabled: bool | None = PrivateAttr(default=None)


class LoginThrottleStorage(StrEnum):
    """Where the per-IP failed-login counter behind ``POST /api/v1/auth/login/local`` lives."""

    AUTO = "auto"
    MEMORY = "memory"
    DB = "db"


def resolve_login_throttle_storage(selector: LoginThrottleStorage | str | None, database_backend: str | None) -> Literal["memory", "db"]:
    """Resolve ``auth.local.throttle_storage`` against ``database.backend``.

    ``auto`` (the default) shares the counter through the application database
    whenever one exists (``sqlite`` or ``postgres``), so every Gateway replica
    using that database enforces one lockout per IP; a ``memory`` database has
    no shared table and falls back to the per-process counter. ``memory``
    always keeps the per-process counter. ``db`` asks for the shared table and
    degrades to ``memory`` when there is no database to hold it — the caller
    warns about that misconfiguration.
    """
    value = str(selector.value if isinstance(selector, StrEnum) else selector or LoginThrottleStorage.AUTO)
    if value == LoginThrottleStorage.MEMORY:
        return "memory"
    return "db" if database_backend in ("sqlite", "postgres") else "memory"


class LocalAuthConfig(BaseModel):
    """Configuration for the built-in email/password authentication provider."""

    allow_registration: bool = Field(
        default=True,
        description=(
            "Allow visitors to self-register a local account via POST /api/v1/auth/register. "
            "Set to false when accounts are provisioned exclusively through SSO — the OIDC "
            "provisioning policy (allowed_email_domains, require_verified_email, auto_create_users) "
            "does not apply to local registration."
        ),
    )
    max_login_attempts: int = Field(
        default=5,
        ge=2,
        description=(
            "Failed login attempts allowed from one client IP before it is locked out of "
            "POST /api/v1/auth/login/local. Defaults preserve the historical hardcoded policy. "
            "Raise it when many users share an egress IP (corporate proxy / NAT); lower it for "
            "a stricter posture. Minimum 2: one failed attempt must never lock an IP, or a "
            "single typo would block everyone behind a shared egress — the strictest legal "
            "value locks after the second failure. Where the counter lives is decided by "
            "throttle_storage: shared through the application database (the default whenever "
            "one exists) every Gateway replica enforces one limit per IP; the in-process "
            "counter is per worker, so effective attempts scale with the worker count."
        ),
    )
    lockout_seconds: float = Field(
        default=300.0,
        gt=0,
        allow_inf_nan=False,
        description=("Seconds an IP stays locked out after reaching auth.local.max_login_attempts. Defaults preserve the historical hardcoded policy (5 minutes)."),
    )
    throttle_storage: LoginThrottleStorage = Field(
        default=LoginThrottleStorage.AUTO,
        description=format_field_description(
            "auth.local.throttle_storage",
            field_doc=(
                "Where failed-login counters and lockouts for POST /api/v1/auth/login/local are kept. "
                "'auto' uses the application database whenever database.backend is sqlite or postgres, so every "
                "Gateway replica sharing that database enforces one lockout per client IP; with database.backend=memory "
                "it falls back to an in-process counter. 'memory' forces the in-process counter (per process: N replicas "
                "give an attacker N x max_login_attempts guesses and a lockout on one replica is invisible to the others). "
                "'db' forces the shared table: it falls back to memory with a warning when the database backend is memory, and refuses to start when the configured "
                "database's engine is unavailable."
            ),
        ),
    )


class AuthAppConfig(BaseModel):
    """Authentication configuration section for the LuminaAI app config."""

    oidc: OIDCAuthConfig = Field(default_factory=OIDCAuthConfig, description="OIDC SSO authentication settings")
    local: LocalAuthConfig = Field(default_factory=LocalAuthConfig, description="Built-in email/password authentication settings")


def _parse_env_bool(name: str, default: bool | None = None) -> bool | None:
    """Parse an environment variable boolean flag."""
    raw = os.environ.get(name)
    if raw is None or not raw.strip():
        return default
    normalized = raw.strip().lower()
    if normalized in {"1", "true", "yes", "on"}:
        return True
    if normalized in {"0", "false", "no", "off"}:
        return False
    logger.warning("Ignoring invalid boolean value for %s=%r", name, raw)
    return default


def _parse_env_csv(name: str) -> list[str]:
    """Parse a comma-separated environment variable into non-empty stripped items."""
    raw = os.environ.get(name, "")
    if not raw.strip():
        return []
    return [item.strip() for item in raw.split(",") if item.strip()]


def get_google_client_id_from_env() -> str | None:
    """Return the configured Google OAuth client ID from environment variables, if set."""
    client_id = (os.environ.get("GOOGLE_CLIENT_ID") or os.environ.get("GOOGLE_OAUTH_CLIENT_ID") or "").strip()
    return client_id or None


def _build_google_provider_config_from_env_fields(*, client_id: str, client_secret: str | None) -> OIDCProviderConfig:
    """Build a Google ``OIDCProviderConfig`` from environment fields."""
    redirect_uri = (os.environ.get("GOOGLE_REDIRECT_URI") or "").strip() or None
    allowed_email_domains = [domain.lower().lstrip("@") for domain in _parse_env_csv("GOOGLE_ALLOWED_EMAIL_DOMAINS")]
    admin_emails = [email.lower() for email in _parse_env_csv("GOOGLE_ADMIN_EMAILS")]
    auto_create_users = _parse_env_bool("GOOGLE_AUTO_CREATE_USERS", default=True)
    require_verified_email = _parse_env_bool("GOOGLE_REQUIRE_VERIFIED_EMAIL", default=True)
    link_existing_users = _parse_env_bool("GOOGLE_LINK_EXISTING_USERS", default=False)

    extra_auth_params: dict[str, str] = {}
    prompt = (os.environ.get("GOOGLE_AUTH_PROMPT") or "").strip()
    if prompt:
        extra_auth_params["prompt"] = prompt
    hosted_domain = (os.environ.get("GOOGLE_HOSTED_DOMAIN") or "").strip()
    if hosted_domain:
        extra_auth_params["hd"] = hosted_domain

    return OIDCProviderConfig(
        display_name=GOOGLE_OIDC_DISPLAY_NAME,
        issuer=GOOGLE_OIDC_ISSUER,
        client_id=client_id,
        client_secret=client_secret,
        redirect_uri=redirect_uri,
        scopes=list(GOOGLE_OIDC_DEFAULT_SCOPES),
        token_endpoint_auth_method="client_secret_post",
        auto_create_users=bool(auto_create_users),
        require_verified_email=bool(require_verified_email),
        allowed_email_domains=allowed_email_domains,
        admin_emails=admin_emails,
        link_existing_users=bool(link_existing_users),
        pkce_enabled=True,
        nonce_enabled=True,
        extra_auth_params=extra_auth_params,
    )


def build_google_id_token_provider_config_from_env() -> OIDCProviderConfig | None:
    """Build a Google OIDC provider config for ID-token verification (One Tap / GIS).

    Works when ``GOOGLE_CLIENT_ID`` (or ``GOOGLE_OAUTH_CLIENT_ID``) is set even if
    ``GOOGLE_CLIENT_SECRET`` is omitted (in which case authorization-code redirect
    login remains disabled while ID-token sign-in can still operate).
    """
    client_id = get_google_client_id_from_env()
    if not client_id:
        return None
    client_secret = (os.environ.get("GOOGLE_CLIENT_SECRET") or os.environ.get("GOOGLE_OAUTH_CLIENT_SECRET") or "").strip() or None
    return _build_google_provider_config_from_env_fields(client_id=client_id, client_secret=client_secret)


def build_google_provider_config_from_env() -> OIDCProviderConfig | None:
    """Build a Google OIDC provider config from environment variables, if configured.

    Reads ``GOOGLE_CLIENT_ID`` (or ``GOOGLE_OAUTH_CLIENT_ID``) and
    ``GOOGLE_CLIENT_SECRET`` (or ``GOOGLE_OAUTH_CLIENT_SECRET``) along with optional
    ``GOOGLE_REDIRECT_URI``, ``GOOGLE_ALLOWED_EMAIL_DOMAINS``,
    ``GOOGLE_ADMIN_EMAILS``, ``GOOGLE_AUTO_CREATE_USERS``,
    ``GOOGLE_REQUIRE_VERIFIED_EMAIL``, ``GOOGLE_AUTH_PROMPT``, and
    ``GOOGLE_HOSTED_DOMAIN``.
    """
    global _missing_google_secret_warned

    client_id = get_google_client_id_from_env()
    if not client_id:
        return None

    client_secret = (os.environ.get("GOOGLE_CLIENT_SECRET") or os.environ.get("GOOGLE_OAUTH_CLIENT_SECRET") or "").strip()
    if not client_secret:
        if not _missing_google_secret_warned:
            _missing_google_secret_warned = True
            logger.warning(
                "GOOGLE_CLIENT_ID is set without GOOGLE_CLIENT_SECRET; Google OAuth redirect flow will remain disabled until GOOGLE_CLIENT_SECRET is provided."
            )
        return None

    return _build_google_provider_config_from_env_fields(client_id=client_id, client_secret=client_secret)


def is_google_one_tap_enabled_from_env() -> bool:
    """Return True when Google One Tap / GIS client-side prompt is enabled via env."""
    return bool(_parse_env_bool("GOOGLE_ONE_TAP_ENABLED", default=False))


def apply_oidc_env_defaults(oidc_config: OIDCAuthConfig, *, explicit_enabled: bool | None = None) -> OIDCAuthConfig:
    """Merge Google OIDC environment configuration into *oidc_config*.

    Explicit ``config.yaml`` provider entries and explicit ``enabled: false``
    settings take precedence unless overridden by ``AUTH_OIDC_ENABLED``.
    """
    resolved_explicit_enabled = explicit_enabled if explicit_enabled is not None else oidc_config._explicit_enabled
    env_enabled = _parse_env_bool("AUTH_OIDC_ENABLED", default=None)
    frontend_base_url = (
        oidc_config.frontend_base_url
        or (os.environ.get("AUTH_OIDC_FRONTEND_BASE_URL") or os.environ.get("AUTH_FRONTEND_BASE_URL") or "").strip()
        or None
    )

    if env_enabled is False:
        updated = oidc_config.model_copy(update={"enabled": False, "frontend_base_url": frontend_base_url})
        updated._explicit_enabled = resolved_explicit_enabled
        return updated

    if resolved_explicit_enabled is False and env_enabled is not True:
        updated = oidc_config.model_copy(update={"frontend_base_url": frontend_base_url})
        updated._explicit_enabled = resolved_explicit_enabled
        return updated

    providers = dict(oidc_config.providers)
    enabled = oidc_config.enabled

    if GOOGLE_OIDC_PROVIDER_ID not in providers:
        google_provider = build_google_provider_config_from_env()
        if google_provider is not None:
            providers[GOOGLE_OIDC_PROVIDER_ID] = google_provider
            if resolved_explicit_enabled is None:
                enabled = True

    if env_enabled is True and providers:
        enabled = True

    updated = oidc_config.model_copy(
        update={
            "enabled": enabled,
            "frontend_base_url": frontend_base_url,
            "providers": providers,
        }
    )
    updated._explicit_enabled = resolved_explicit_enabled
    return updated
