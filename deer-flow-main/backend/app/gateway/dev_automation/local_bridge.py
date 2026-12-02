"""In-process Windows Local Host Bridge binding MONOLITH Gateway directly to local AgentRuntime handlers."""

from __future__ import annotations

import asyncio
import json
import logging
import platform
import socket
from typing import Any

from local_agent import monolith_agent

logger = logging.getLogger(__name__)


def local_host_metadata() -> dict[str, Any]:
    caps = monolith_agent.detect_capabilities()
    caps["mode"] = "local_host_bridge"
    caps["same_host"] = True
    return {
        "hostname": socket.gethostname(),
        "os_version": platform.platform(),
        "agent_version": monolith_agent.AGENT_VERSION,
        "capabilities": caps,
    }


class InProcessAgentWebSocket:
    """Async adapter bridging AgentConnectionHub RPC calls directly to monolith_agent.AgentRuntime."""

    def __init__(self, *, hub: Any, device_id: str, user_id: str) -> None:
        self._hub = hub
        self._device_id = device_id
        self._user_id = user_id
        self.session: Any = None
        self._tasks: set[asyncio.Task[Any]] = set()

        runtime = monolith_agent.AgentRuntime.__new__(monolith_agent.AgentRuntime)
        runtime.config_path = None  # type: ignore[assignment]
        runtime.config = {"device_id": device_id}
        runtime.allow_roots = []
        runtime.active_processes = {}
        runtime.cancelled_executions = set()
        self._runtime = runtime

    async def send(self, text_payload: str) -> None:
        msg = json.loads(text_payload)
        mtype = msg.get("type")
        if mtype == "rpc_result" and self.session is not None:
            self._hub.resolve_rpc_response(self.session, msg)
        elif mtype == "exec_output":
            await self._hub.publish_ui_event(
                self._user_id,
                "exec_output",
                {
                    "execution_id": msg.get("execution_id"),
                    "chunk": msg.get("chunk", ""),
                },
            )

    async def send_json(self, payload: dict[str, Any]) -> None:
        task = asyncio.create_task(self._runtime.handle_rpc(self, payload))
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)
