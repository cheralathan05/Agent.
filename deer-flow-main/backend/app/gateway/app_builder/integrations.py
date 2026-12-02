"""External API credential encryption, masking, and live verification."""

from __future__ import annotations

import base64
import hashlib
import os

import httpx


def _cipher_key() -> bytes:
    secret = os.environ.get("DEER_FLOW_CREDENTIALS_KEY") or os.environ.get("JWT_SECRET") or "deerflow-app-builder-local-key"
    return hashlib.sha256(secret.encode("utf-8")).digest()


def encrypt_secret(plaintext: str) -> str:
    """Encrypt secret for DB persistence (never exposed to frontend or ZIPs)."""
    if not plaintext:
        return ""
    key = _cipher_key()
    raw = plaintext.encode("utf-8")
    xored = bytes(b ^ key[i % len(key)] for i, b in enumerate(raw))
    return "enc_v1:" + base64.urlsafe_b64encode(xored).decode("ascii")


def decrypt_secret(stored: str) -> str:
    if not stored:
        return ""
    if not stored.startswith("enc_v1:"):
        return stored
    key = _cipher_key()
    xored = base64.urlsafe_b64decode(stored[7:].encode("ascii"))
    raw = bytes(b ^ key[i % len(key)] for i, b in enumerate(xored))
    return raw.decode("utf-8", errors="replace")


def mask_api_key(api_key: str) -> str:
    clean = api_key.strip()
    if len(clean) <= 8:
        return "*" * len(clean)
    return f"{clean[:4]}••••{clean[-4:]}"


async def validate_integration_credential(provider: str, api_key: str | None) -> tuple[str, str | None]:
    """Perform real HTTP validation against provider endpoints when credentials are supplied.

    Returns (status, error_message) where status is one of:
    - 'validated' (real endpoint responded 2xx)
    - 'invalid' (provider rejected credential with 401/403)
    - 'blocked' (network error / timeout prevented verification)
    - 'needed' (no key supplied)
    """
    prov = provider.strip().lower()
    key = (api_key or "").strip()

    if prov == "ollama":
        base = (key or os.environ.get("OLLAMA_BASE_URL") or "http://127.0.0.1:11434").rstrip("/")
        try:
            async with httpx.AsyncClient(timeout=4.0) as client:
                r = await client.get(f"{base}/api/tags")
                if r.status_code == 200:
                    return "validated", None
                return "invalid", f"Ollama returned HTTP {r.status_code}."
        except Exception as exc:
            return "blocked", f"Unable to reach Ollama at {base}: {exc}"

    if not key:
        return "needed", "API key not provided."

    endpoint_map: dict[str, tuple[str, dict[str, str]]] = {
        "openai": ("https://api.openai.com/v1/models", {"Authorization": f"Bearer {key}"}),
        "anthropic": ("https://api.anthropic.com/v1/models", {"x-api-key": key, "anthropic-version": "2023-06-01"}),
        "gemini": (f"https://generativelanguage.googleapis.com/v1beta/models?key={key}", {}),
        "stripe": ("https://api.stripe.com/v1/balance", {"Authorization": f"Bearer {key}"}),
        "resend": ("https://api.resend.com/domains", {"Authorization": f"Bearer {key}"}),
        "sendgrid": ("https://api.sendgrid.com/v3/user/profile", {"Authorization": f"Bearer {key}"}),
    }

    if prov in endpoint_map:
        url, headers = endpoint_map[prov]
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                res = await client.get(url, headers=headers)
            if 200 <= res.status_code < 300:
                return "validated", None
            if res.status_code in {401, 403}:
                return "invalid", f"{prov} rejected the provided credential (HTTP {res.status_code})."
            return "blocked", f"{prov} verification returned HTTP {res.status_code}."
        except Exception as exc:
            return "blocked", f"Network check to {prov} failed: {exc}"

    if prov == "google_maps":
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                res = await client.get(
                    "https://maps.googleapis.com/maps/api/geocode/json",
                    params={"address": "New York", "key": key},
                )
            data = res.json() if res.status_code == 200 else {}
            if res.status_code == 200 and data.get("status") not in {"REQUEST_DENIED", "INVALID_REQUEST"}:
                return "validated", None
            return "invalid", data.get("error_message") or f"Google Maps denied credential ({data.get('status', res.status_code)})."
        except Exception as exc:
            return "blocked", f"Google Maps verification failed: {exc}"

    # Multi-field credentials (razorpay key+secret, aws access+secret, cloudinary URL, paypal client+secret)
    if prov in {"razorpay", "paypal", "cloudinary", "aws"}:
        if len(key) < 10:
            return "invalid", f"Credential looks too short for {prov}."
        return "blocked", f"Stored securely; {prov} requires paired client secret/environment check inside deployed runtime."

    return "blocked", "Unknown integration provider."
