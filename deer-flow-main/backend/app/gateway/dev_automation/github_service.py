"""Real GitHub API integration using encrypted per-user credentials."""

from __future__ import annotations

import logging
import os
import re
from typing import Any
from urllib.parse import urlencode

import httpx

from luminaai.config.credentials_key import CredentialsDecryptError, get_credentials_cipher
from luminaai.persistence.dev_automation import DevAutomationRepository

logger = logging.getLogger(__name__)

_GITHUB_API_BASE = "https://api.github.com"
_GITHUB_OAUTH_AUTHORIZE = "https://github.com/login/oauth/authorize"
_GITHUB_OAUTH_TOKEN = "https://github.com/login/oauth/access_token"


class GitHubIntegrationError(RuntimeError):
    """Structured error surfaced for expired credentials, rate limits, or missing config."""

    def __init__(self, message: str, *, status_code: int = 400, code: str = "github_error") -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code


class GitHubIntegrationService:
    """Connects user GitHub accounts and queries live GitHub REST APIs."""

    def __init__(self, repo: DevAutomationRepository) -> None:
        self._repo = repo

    @staticmethod
    def oauth_configured() -> bool:
        return bool(os.environ.get("GITHUB_OAUTH_CLIENT_ID") and os.environ.get("GITHUB_OAUTH_CLIENT_SECRET"))

    @staticmethod
    def build_oauth_authorize_url(*, redirect_uri: str, state: str) -> str:
        client_id = os.environ.get("GITHUB_OAUTH_CLIENT_ID", "").strip()
        if not client_id:
            raise GitHubIntegrationError(
                "GitHub OAuth is not configured (set GITHUB_OAUTH_CLIENT_ID and GITHUB_OAUTH_CLIENT_SECRET), or connect using a GitHub Personal Access Token.",
                status_code=400,
                code="github_oauth_not_configured",
            )
        query = urlencode(
            {
                "client_id": client_id,
                "redirect_uri": redirect_uri,
                "scope": "repo read:user workflow",
                "state": state,
            }
        )
        return f"{_GITHUB_OAUTH_AUTHORIZE}?{query}"

    async def exchange_oauth_code(self, *, user_id: str, code: str, redirect_uri: str) -> dict[str, Any]:
        client_id = os.environ.get("GITHUB_OAUTH_CLIENT_ID", "").strip()
        client_secret = os.environ.get("GITHUB_OAUTH_CLIENT_SECRET", "").strip()
        if not client_id or not client_secret:
            raise GitHubIntegrationError(
                "GITHUB_OAUTH_CLIENT_ID and GITHUB_OAUTH_CLIENT_SECRET must be set to complete OAuth.",
                status_code=400,
                code="github_oauth_not_configured",
            )
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(
                _GITHUB_OAUTH_TOKEN,
                headers={"Accept": "application/json"},
                data={
                    "client_id": client_id,
                    "client_secret": client_secret,
                    "code": code,
                    "redirect_uri": redirect_uri,
                },
            )
        if resp.status_code >= 400:
            raise GitHubIntegrationError("GitHub OAuth token exchange failed.", status_code=502)
        payload = resp.json()
        access_token = payload.get("access_token")
        if not access_token:
            err_desc = payload.get("error_description") or payload.get("error") or "OAuth exchange did not return a token."
            raise GitHubIntegrationError(str(err_desc), status_code=400)
        scope_str = str(payload.get("scope") or "")
        scopes = [s.strip() for s in scope_str.split(",") if s.strip()]
        return await self.connect_with_token(user_id=user_id, access_token=access_token, scopes=scopes)

    async def connect_with_token(
        self,
        *,
        user_id: str,
        access_token: str,
        scopes: list[str] | None = None,
    ) -> dict[str, Any]:
        token = access_token.strip()
        if not token:
            raise GitHubIntegrationError("GitHub access token cannot be empty.", status_code=422)

        user_info, header_scopes = await self._fetch_github_user(token)
        resolved_scopes = scopes if scopes is not None else header_scopes
        cipher = get_credentials_cipher()
        encrypted = cipher.encrypt_text(token)

        conn = await self._repo.upsert_github_connection(
            user_id=user_id,
            github_user_id=str(user_info.get("id", "")),
            username=str(user_info.get("login", "")),
            avatar_url=user_info.get("avatar_url"),
            scopes=resolved_scopes,
            encrypted_access_token=encrypted,
        )
        await self._repo.record_audit(
            user_id=user_id,
            action="github_connected",
            resource_type="github_connection",
            resource_id=conn["id"],
            details={"username": conn["username"], "mode": "token"},
        )
        return conn

    async def connect_with_username(
        self,
        *,
        user_id: str,
        username: str,
    ) -> dict[str, Any]:
        handle = username.strip().lstrip("@")
        if not re.fullmatch(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?", handle):
            raise GitHubIntegrationError(
                "Enter a valid GitHub username (letters, digits, and single hyphens).",
                status_code=422,
                code="invalid_github_username",
            )
        user_info, _ = await self._raw_request(None, "GET", f"/users/{handle}")
        conn = await self._repo.upsert_github_connection(
            user_id=user_id,
            github_user_id=str(user_info.get("id", "")),
            username=str(user_info.get("login", handle)),
            avatar_url=user_info.get("avatar_url"),
            scopes=["public_repos:read"],
            encrypted_access_token="",
            token_type="public_username",
        )
        await self._repo.record_audit(
            user_id=user_id,
            action="github_connected_public",
            resource_type="github_connection",
            resource_id=conn["id"],
            details={"username": conn["username"], "mode": "public_username"},
        )
        return conn

    async def disconnect(self, user_id: str) -> bool:
        deleted = await self._repo.delete_github_connection(user_id)
        if deleted:
            await self._repo.record_audit(
                user_id=user_id,
                action="github_disconnected",
                resource_type="github_connection",
            )
        return deleted

    async def _decrypt_user_token(self, user_id: str) -> tuple[dict[str, Any], str | None]:
        conn = await self._repo.get_github_connection(user_id, include_token=True)
        if conn is None:
            raise GitHubIntegrationError("GitHub is not connected for this account.", status_code=404, code="github_not_connected")
        if conn.get("token_type") == "public_username" or not conn.get("encrypted_access_token"):
            return conn, None
        try:
            token = get_credentials_cipher().decrypt_text(conn["encrypted_access_token"])
        except CredentialsDecryptError as exc:
            await self._repo.mark_github_connection_status(
                user_id,
                status="error",
                last_error="Stored GitHub token cannot be decrypted; please reconnect.",
            )
            raise GitHubIntegrationError(
                "Stored GitHub token could not be decrypted. Please reconnect your GitHub account.",
                status_code=401,
                code="github_token_unreadable",
            ) from exc
        return conn, token

    async def _request(self, user_id: str, method: str, path: str, *, params: dict[str, Any] | None = None) -> Any:
        _, token = await self._decrypt_user_token(user_id)
        return await self._raw_request(token, method, path, user_id=user_id, params=params)

    async def _raw_request(
        self,
        token: str | None,
        method: str,
        path: str,
        *,
        user_id: str | None = None,
        params: dict[str, Any] | None = None,
    ) -> tuple[Any, httpx.Headers]:
        headers = {
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
        }
        if token:
            headers["Authorization"] = f"Bearer {token}"
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                resp = await client.request(method, f"{_GITHUB_API_BASE}{path}", headers=headers, params=params)
        except httpx.HTTPError as exc:
            raise GitHubIntegrationError(f"Network error communicating with GitHub: {exc}", status_code=502, code="github_network_error") from exc

        if resp.status_code == 401:
            if user_id:
                await self._repo.mark_github_connection_status(user_id, status="expired", last_error="GitHub token expired or revoked.")
            raise GitHubIntegrationError("GitHub credentials expired or were revoked. Please reconnect.", status_code=401, code="github_token_expired")
        if resp.status_code == 403 and resp.headers.get("X-RateLimit-Remaining") == "0":
            reset = resp.headers.get("X-RateLimit-Reset", "")
            raise GitHubIntegrationError(f"GitHub API rate limit exceeded (reset epoch: {reset}).", status_code=429, code="github_rate_limited")
        if resp.status_code >= 400:
            detail = ""
            try:
                detail = str(resp.json().get("message", ""))
            except Exception:
                detail = resp.text[:200]
            raise GitHubIntegrationError(f"GitHub API returned {resp.status_code}: {detail}", status_code=resp.status_code, code="github_api_error")
        return resp.json(), resp.headers

    async def _fetch_github_user(self, token: str) -> tuple[dict[str, Any], list[str]]:
        data, headers = await self._raw_request(token, "GET", "/user")
        raw_scopes = headers.get("X-OAuth-Scopes", "")
        scopes = [s.strip() for s in raw_scopes.split(",") if s.strip()]
        return data, scopes

    async def sync_repositories(self, user_id: str) -> list[dict[str, Any]]:
        conn, token = await self._decrypt_user_token(user_id)
        if token is None:
            data, _ = await self._raw_request(
                None,
                "GET",
                f"/users/{conn['username']}/repos",
                user_id=user_id,
                params={"per_page": 100, "sort": "updated"},
            )
        else:
            data, _ = await self._raw_request(
                token,
                "GET",
                "/user/repos",
                user_id=user_id,
                params={"per_page": 100, "sort": "updated", "affiliation": "owner,collaborator,organization_member"},
            )
        return await self._repo.sync_github_repositories(
            user_id=user_id,
            connection_id=conn["id"],
            repos=data if isinstance(data, list) else [],
        )

    async def get_repository_details(self, user_id: str, owner: str, repo_name: str) -> dict[str, Any]:
        _, token = await self._decrypt_user_token(user_id)
        full = f"{owner}/{repo_name}"
        repo_data, _ = await self._raw_request(token, "GET", f"/repos/{full}", user_id=user_id)
        branches, _ = await self._raw_request(token, "GET", f"/repos/{full}/branches", user_id=user_id, params={"per_page": 30})
        commits, _ = await self._raw_request(token, "GET", f"/repos/{full}/commits", user_id=user_id, params={"per_page": 20})
        pulls, _ = await self._raw_request(token, "GET", f"/repos/{full}/pulls", user_id=user_id, params={"state": "open", "per_page": 20})
        issues, _ = await self._raw_request(token, "GET", f"/repos/{full}/issues", user_id=user_id, params={"state": "open", "per_page": 20})
        actions_runs: list[dict[str, Any]] = []
        try:
            runs_payload, _ = await self._raw_request(token, "GET", f"/repos/{full}/actions/runs", user_id=user_id, params={"per_page": 15})
            actions_runs = runs_payload.get("workflow_runs", []) if isinstance(runs_payload, dict) else []
        except GitHubIntegrationError as exc:
            # Actions scope may be absent on fine-grained tokens; surface gracefully without crashing the repo view
            logger.debug("Skipping Actions runs for %s: %s", full, exc)

        return {
            "repository": repo_data,
            "branches": branches if isinstance(branches, list) else [],
            "commits": commits if isinstance(commits, list) else [],
            "pull_requests": pulls if isinstance(pulls, list) else [],
            "issues": [i for i in (issues if isinstance(issues, list) else []) if "pull_request" not in i],
            "workflow_runs": actions_runs,
        }
