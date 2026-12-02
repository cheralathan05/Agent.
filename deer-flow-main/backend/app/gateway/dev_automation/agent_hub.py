"""WebSocket hub managing paired Windows Local Agent connections and browser event streams."""

from __future__ import annotations

import asyncio
import logging
import uuid
from collections import defaultdict
from dataclasses import dataclass, field
from typing import Any

from fastapi import WebSocket

logger = logging.getLogger(__name__)


@dataclass
class AgentSession:
    device_id: str
    user_id: str
    websocket: WebSocket
    pending_rpcs: dict[str, asyncio.Future[dict[str, Any]]] = field(default_factory=dict)
    send_lock: asyncio.Lock = field(default_factory=asyncio.Lock)


class AgentConnectionHub:
    """In-memory connection router for active Local Agents and live UI event streams."""

    def __init__(self) -> None:
        self._agents: dict[str, AgentSession] = {}
        self._ui_subscribers: dict[str, set[asyncio.Queue[dict[str, Any]]]] = defaultdict(set)
        self._lock = asyncio.Lock()

    async def register_agent(self, *, device_id: str, user_id: str, websocket: WebSocket) -> AgentSession:
        session = AgentSession(device_id=device_id, user_id=user_id, websocket=websocket)
        async with self._lock:
            old = self._agents.pop(device_id, None)
            self._agents[device_id] = session
        if old is not None:
            for fut in old.pending_rpcs.values():
                if not fut.done():
                    fut.set_exception(ConnectionError("Agent reconnected on a new session"))
        await self.publish_ui_event(
            user_id,
            "device_status",
            {"device_id": device_id, "status": "online"},
        )
        return session

    async def unregister_agent(self, session: AgentSession) -> None:
        removed = False
        async with self._lock:
            current = self._agents.get(session.device_id)
            if current is session:
                self._agents.pop(session.device_id, None)
                removed = True
        for fut in session.pending_rpcs.values():
            if not fut.done():
                fut.set_exception(ConnectionError("Local Agent disconnected"))
        if removed:
            await self.publish_ui_event(
                session.user_id,
                "device_status",
                {"device_id": session.device_id, "status": "offline"},
            )

    def is_device_online(self, device_id: str | None) -> bool:
        return bool(device_id and device_id in self._agents)

    def list_online_device_ids(self, user_id: str) -> list[str]:
        return [s.device_id for s in self._agents.values() if s.user_id == user_id]

    async def send_rpc(
        self,
        *,
        device_id: str,
        user_id: str,
        method: str,
        params: dict[str, Any],
        timeout: float = 60.0,
    ) -> dict[str, Any]:
        session = self._agents.get(device_id)
        if session is None or session.user_id != user_id:
            raise ConnectionError("Local Agent is offline or not connected.")

        rpc_id = uuid.uuid4().hex
        loop = asyncio.get_running_loop()
        future: asyncio.Future[dict[str, Any]] = loop.create_future()
        session.pending_rpcs[rpc_id] = future

        payload = {
            "type": "rpc",
            "id": rpc_id,
            "method": method,
            "params": params,
        }
        try:
            async with session.send_lock:
                await session.websocket.send_json(payload)
            return await asyncio.wait_for(future, timeout=timeout)
        except TimeoutError as exc:
            raise TimeoutError(f"Local Agent RPC '{method}' timed out after {timeout:.0f}s") from exc
        finally:
            session.pending_rpcs.pop(rpc_id, None)

    def resolve_rpc_response(self, session: AgentSession, message: dict[str, Any]) -> None:
        rpc_id = message.get("id")
        if not isinstance(rpc_id, str):
            return
        fut = session.pending_rpcs.get(rpc_id)
        if fut is None or fut.done():
            return
        if message.get("error"):
            fut.set_exception(RuntimeError(str(message["error"])))
        else:
            fut.set_result(message.get("result") or {})

    async def subscribe_ui(self, user_id: str) -> asyncio.Queue[dict[str, Any]]:
        queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=200)
        self._ui_subscribers[user_id].add(queue)
        return queue

    def unsubscribe_ui(self, user_id: str, queue: asyncio.Queue[dict[str, Any]]) -> None:
        subs = self._ui_subscribers.get(user_id)
        if subs is not None:
            subs.discard(queue)
            if not subs:
                self._ui_subscribers.pop(user_id, None)

    async def publish_ui_event(self, user_id: str, event_type: str, payload: dict[str, Any]) -> None:
        subs = list(self._ui_subscribers.get(user_id, ()))
        if not subs:
            return
        event = {"type": event_type, "payload": payload}
        for q in subs:
            if q.full():
                try:
                    q.get_nowait()
                except asyncio.QueueEmpty:
                    pass
            try:
                q.put_nowait(event)
            except asyncio.QueueFull:
                pass
