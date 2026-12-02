"""Device registration, pairing, token rotation, and Local Agent RPC helpers."""

from __future__ import annotations

import socket
from datetime import UTC, datetime, timedelta
from typing import Any

from app.gateway.dev_automation.agent_hub import AgentConnectionHub
from app.gateway.dev_automation.local_bridge import InProcessAgentWebSocket, local_host_metadata
from app.gateway.dev_automation.security import (
    generate_device_token,
    generate_pairing_code,
    hash_secret_token,
)
from deerflow.persistence.dev_automation import DevAutomationRepository

_PAIRING_TTL_MINUTES = 15
_DEVICE_TOKEN_TTL_DAYS = 30


class DeviceService:
    """Manages Windows Local Agent devices, pairing codes, and rotating tokens."""

    def __init__(
        self,
        repo: DevAutomationRepository,
        hub: AgentConnectionHub,
        *,
        local_bridge_enabled: bool = False,
    ) -> None:
        self._repo = repo
        self._hub = hub
        self.local_bridge_enabled = local_bridge_enabled

    async def create_pairing_code(self, *, user_id: str, device_name: str = "Windows Workstation") -> dict[str, Any]:
        code = generate_pairing_code()
        expires_at = datetime.now(UTC) + timedelta(minutes=_PAIRING_TTL_MINUTES)
        record = await self._repo.create_pairing(
            user_id=user_id,
            pairing_code_hash=hash_secret_token(code),
            device_name=device_name.strip() or "Windows Workstation",
            expires_at=expires_at,
        )
        await self._repo.record_audit(
            user_id=user_id,
            action="device_pairing_created",
            resource_type="device_pairing",
            resource_id=record["id"],
            details={"device_name": record["device_name"]},
        )
        return {
            **record,
            "pairing_code": code,
            "expires_in_seconds": _PAIRING_TTL_MINUTES * 60,
        }

    async def complete_pairing(
        self,
        *,
        pairing_code: str,
        hostname: str,
        os_version: str,
        agent_version: str,
        capabilities: dict[str, Any] | None = None,
        device_name: str | None = None,
    ) -> dict[str, Any] | None:
        raw_code = pairing_code.strip().upper()
        if not raw_code:
            return None
        token = generate_device_token()
        expires_at = datetime.now(UTC) + timedelta(days=_DEVICE_TOKEN_TTL_DAYS)
        device = await self._repo.complete_pairing(
            pairing_code_hash=hash_secret_token(raw_code),
            device_token_hash=hash_secret_token(token),
            token_expires_at=expires_at,
            hostname=hostname,
            os_version=os_version,
            agent_version=agent_version,
            capabilities=capabilities or {},
            device_name_override=device_name,
        )
        if device is None:
            return None
        await self._repo.record_audit(
            user_id=device["user_id"],
            device_id=device["id"],
            action="device_paired",
            resource_type="device",
            resource_id=device["id"],
            details={"hostname": device["hostname"], "os_version": device["os_version"]},
        )
        await self._repo.create_notification(
            user_id=device["user_id"],
            category="agent_paired",
            severity="success",
            title=f"Local Agent paired: {device['name']}",
            message=f"Connected workstation {device['hostname']} ({device['os_version']}).",
        )
        return {
            "device": device,
            "device_token": token,
            "token_expires_at": device["token_expires_at"],
        }

    async def authenticate_token(self, raw_token: str) -> dict[str, Any] | None:
        token = raw_token.strip()
        if not token:
            return None
        return await self._repo.authenticate_device_by_token_hash(hash_secret_token(token))

    async def rotate_token(self, *, device_id: str, user_id: str) -> dict[str, Any] | None:
        new_token = generate_device_token()
        new_expires_at = datetime.now(UTC) + timedelta(days=_DEVICE_TOKEN_TTL_DAYS)
        updated = await self._repo.rotate_device_token(
            device_id=device_id,
            user_id=user_id,
            new_token_hash=hash_secret_token(new_token),
            new_expires_at=new_expires_at,
        )
        if updated is None:
            return None
        await self._repo.record_audit(
            user_id=user_id,
            device_id=device_id,
            action="device_token_rotated",
            resource_type="device",
            resource_id=device_id,
        )
        return {
            "device": updated,
            "device_token": new_token,
            "token_expires_at": updated["token_expires_at"],
        }

    async def ensure_local_host_connected(self, user_id: str) -> dict[str, Any]:
        """Ensure an in-process Windows Local Host bridge is registered & online for local deployments."""
        meta = local_host_metadata()
        device = await self._repo.upsert_local_host_device(
            user_id=user_id,
            hostname=meta["hostname"],
            os_version=meta["os_version"],
            agent_version=meta["agent_version"],
            capabilities=meta["capabilities"],
            token_hash=hash_secret_token(generate_device_token()),
        )
        if not self._hub.is_device_online(device["id"]):
            bridge_ws = InProcessAgentWebSocket(hub=self._hub, device_id=device["id"], user_id=user_id)
            session = await self._hub.register_agent(
                device_id=device["id"],
                user_id=user_id,
                websocket=bridge_ws,  # type: ignore[arg-type]
            )
            bridge_ws.session = session
        device["connected"] = True
        device["status"] = "online"
        return device

    async def list_devices(self, user_id: str) -> list[dict[str, Any]]:
        devices = await self._repo.list_devices(user_id)
        for dev in devices:
            dev["connected"] = self._hub.is_device_online(dev["id"])
            if not dev["connected"] and dev["status"] == "online":
                dev["status"] = "offline"
        return devices

    async def resolve_online_device(self, user_id: str, preferred_device_id: str | None = None) -> dict[str, Any]:
        devices = await self.list_devices(user_id)
        if preferred_device_id:
            match = next((d for d in devices if d["id"] == preferred_device_id), None)
            if match is not None and match["connected"]:
                return match
            # If this deployment runs locally on the same Windows host, auto-bridge when
            # the external PowerShell agent for this machine isn't open (or was removed).
            local_hostname = socket.gethostname()
            if self.local_bridge_enabled and (match is None or match.get("hostname") == local_hostname):
                return await self.ensure_local_host_connected(user_id)
            if match is None:
                online = [d for d in devices if d["connected"]]
                if online:
                    return online[0]
                raise ValueError("Linked device no longer exists and no other Windows Local Agent is online.")
            raise ConnectionError(f"Device '{match['name']}' is offline. Start the Windows Local Agent and try again.")
        online = [d for d in devices if d["connected"]]
        if online:
            return online[0]
        if self.local_bridge_enabled:
            return await self.ensure_local_host_connected(user_id)
        raise ConnectionError("No Windows Local Agent is currently connected. Pair and start your Local Agent first.")

    async def browse_directories(
        self,
        *,
        user_id: str,
        device_id: str | None = None,
        path: str | None = None,
    ) -> dict[str, Any]:
        device = await self.resolve_online_device(user_id, device_id)
        return await self._hub.send_rpc(
            device_id=device["id"],
            user_id=user_id,
            method="browse_directories",
            params={"path": path or ""},
            timeout=20.0,
        )

    async def revoke_device(self, *, device_id: str, user_id: str) -> bool:
        deleted = await self._repo.delete_or_revoke_device(device_id, user_id)
        if deleted:
            await self._repo.record_audit(
                user_id=user_id,
                device_id=device_id,
                action="device_removed",
                resource_type="device",
                resource_id=device_id,
            )
        return deleted
