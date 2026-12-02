"""Persistent Automation Scheduler & Safe Daily Git Automation Engine."""

from __future__ import annotations

import asyncio
import logging
from contextlib import suppress
from datetime import UTC, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from app.gateway.dev_automation.agent_hub import AgentConnectionHub
from app.gateway.dev_automation.execution_service import ExecutionService
from app.gateway.dev_automation.git_service import GitService
from app.gateway.dev_automation.security import redact_secrets
from deerflow.persistence.dev_automation import DevAutomationRepository

logger = logging.getLogger(__name__)


def compute_next_run_at(
    *,
    schedule_type: str,
    schedule_spec: str,
    timezone_name: str,
    from_dt: datetime | None = None,
) -> datetime | None:
    """Compute the next UTC run timestamp for daily/weekly/monthly/once schedules."""
    try:
        tz = ZoneInfo(timezone_name or "UTC")
    except ZoneInfoNotFoundError as exc:
        raise ValueError(f"Unknown timezone '{timezone_name}'") from exc

    now_local = (from_dt or datetime.now(UTC)).astimezone(tz)

    if schedule_type == "once":
        try:
            target = datetime.fromisoformat(schedule_spec.strip())
        except ValueError as exc:
            raise ValueError("One-time schedule must be an ISO timestamp (YYYY-MM-DDTHH:MM).") from exc
        if target.tzinfo is None:
            target = target.replace(tzinfo=tz)
        return target.astimezone(UTC)

    # Parse HH:MM (for daily) or DAY:HH:MM (for weekly/monthly)
    spec = schedule_spec.strip()
    if schedule_type == "daily":
        hour, minute = _parse_hh_mm(spec)
        candidate = now_local.replace(hour=hour, minute=minute, second=0, microsecond=0)
        if candidate <= now_local:
            candidate = candidate + timedelta(days=1)
        return candidate.astimezone(UTC)

    if schedule_type == "weekly":
        # Format: "MON,WED,FRI@20:00" or "0,2,4@20:00" or "20:00" (defaults to Monday)
        days_part, _, time_part = spec.partition("@")
        if not time_part:
            days = {0}
            time_part = days_part
        else:
            days = _parse_weekdays(days_part)
        hour, minute = _parse_hh_mm(time_part)
        for offset in range(0, 8):
            candidate = (now_local + timedelta(days=offset)).replace(hour=hour, minute=minute, second=0, microsecond=0)
            if candidate.weekday() in days and candidate > now_local:
                return candidate.astimezone(UTC)
        return (now_local + timedelta(days=7)).astimezone(UTC)

    if schedule_type == "monthly":
        # Format: "15@20:00" or "20:00" (day 1)
        day_part, _, time_part = spec.partition("@")
        if not time_part:
            day_num = 1
            time_part = day_part
        else:
            try:
                day_num = max(1, min(28, int(day_part.strip())))
            except ValueError as exc:
                raise ValueError("Monthly schedule day must be 1-28 (e.g. '15@20:00').") from exc
        hour, minute = _parse_hh_mm(time_part)
        candidate = now_local.replace(day=day_num, hour=hour, minute=minute, second=0, microsecond=0)
        if candidate <= now_local:
            year = candidate.year + (1 if candidate.month == 12 else 0)
            month = 1 if candidate.month == 12 else candidate.month + 1
            candidate = candidate.replace(year=year, month=month, day=day_num)
        return candidate.astimezone(UTC)

    raise ValueError(f"Unsupported schedule_type '{schedule_type}'.")


def _parse_hh_mm(raw: str) -> tuple[int, int]:
    parts = raw.strip().split(":")
    if len(parts) != 2:
        raise ValueError(f"Invalid time '{raw}'. Expected HH:MM (24-hour format).")
    try:
        hour = int(parts[0])
        minute = int(parts[1])
    except ValueError as exc:
        raise ValueError(f"Invalid time '{raw}'. Expected HH:MM.") from exc
    if not (0 <= hour <= 23 and 0 <= minute <= 59):
        raise ValueError(f"Time '{raw}' out of range (00:00 - 23:59).")
    return hour, minute


_WEEKDAY_MAP = {
    "mon": 0,
    "monday": 0,
    "tue": 1,
    "tuesday": 1,
    "wed": 2,
    "wednesday": 2,
    "thu": 3,
    "thursday": 3,
    "fri": 4,
    "friday": 4,
    "sat": 5,
    "saturday": 5,
    "sun": 6,
    "sunday": 6,
}


def _parse_weekdays(raw: str) -> set[int]:
    days: set[int] = set()
    for token in raw.split(","):
        t = token.strip().lower()
        if not t:
            continue
        if t in _WEEKDAY_MAP:
            days.add(_WEEKDAY_MAP[t])
        elif t.isdigit() and 0 <= int(t) <= 6:
            days.add(int(t))
        else:
            raise ValueError(f"Invalid weekday '{token}'. Use MON..SUN.")
    if not days:
        raise ValueError("Specify at least one weekday.")
    return days


class AutomationSchedulerService:
    """Runs scheduled per-project automations with locks, idempotency, and safe Git rules."""

    def __init__(
        self,
        repo: DevAutomationRepository,
        hub: AgentConnectionHub,
        git_service: GitService,
        execution_service: ExecutionService,
    ) -> None:
        self._repo = repo
        self._hub = hub
        self._git = git_service
        self._exec = execution_service
        self._running_locks: set[str] = set()
        self._task: asyncio.Task[None] | None = None
        self._stop_event = asyncio.Event()

    async def start(self) -> None:
        if self._task is not None:
            return
        self._stop_event.clear()
        self._task = asyncio.create_task(self._poll_loop(), name="monolith-dev-automation-scheduler")

    async def stop(self) -> None:
        self._stop_event.set()
        if self._task is not None:
            self._task.cancel()
            with suppress(asyncio.CancelledError):
                await self._task
            self._task = None

    async def _poll_loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                await self.tick()
            except Exception:
                logger.exception("Error during MONOLITH automation scheduler tick")
            try:
                await asyncio.wait_for(self._stop_event.wait(), timeout=20.0)
            except TimeoutError:
                continue

    async def tick(self) -> None:
        now = datetime.now(UTC)
        due = await self._repo.list_due_automations(now)
        for automation in due:
            auto_id = automation["id"]
            if auto_id in self._running_locks:
                continue
            await self.run_automation(automation=automation, trigger="schedule", now=now)

    async def run_automation(
        self,
        *,
        automation: dict[str, Any],
        trigger: str = "manual",
        now: datetime | None = None,
    ) -> dict[str, Any]:
        auto_id = automation["id"]
        user_id = automation["user_id"]
        project_id = automation["project_id"]
        now = now or datetime.now(UTC)

        if auto_id in self._running_locks:
            raise RuntimeError("Automation is already running.")

        self._running_locks.add(auto_id)
        try:
            scheduled_slot = automation.get("next_run_at") or now.isoformat()
            idempotency_key = f"auto:{auto_id}:{scheduled_slot}" if trigger == "schedule" else None
            if idempotency_key:
                existing = await self._repo.find_execution_by_idempotency(user_id, idempotency_key)
                if existing is not None:
                    return existing

            project = await self._repo.get_project(project_id, user_id)
            if project is None:
                raise KeyError("Project not found")

            # Advance schedule first so missed/overlapping ticks do not fire twice
            if trigger == "schedule":
                next_at = (
                    None
                    if automation["schedule_type"] == "once"
                    else compute_next_run_at(
                        schedule_type=automation["schedule_type"],
                        schedule_spec=automation["schedule_spec"],
                        timezone_name=automation["timezone"],
                        from_dt=now,
                    )
                )
                await self._repo.update_automation(
                    auto_id,
                    user_id,
                    {
                        "next_run_at": next_at,
                        "enabled": False if automation["schedule_type"] == "once" else automation["enabled"],
                    },
                )

            # Check if missed by > 10 minutes and configured to skip
            if trigger == "schedule" and automation.get("missed_policy") == "skip" and automation.get("next_run_at"):
                scheduled_dt = datetime.fromisoformat(str(automation["next_run_at"]))
                if scheduled_dt.tzinfo is None:
                    scheduled_dt = scheduled_dt.replace(tzinfo=UTC)
                if (now - scheduled_dt) > timedelta(minutes=10):
                    missed_exec = await self._repo.create_execution(
                        user_id=user_id,
                        data={
                            "project_id": project_id,
                            "automation_id": auto_id,
                            "kind": "automation",
                            "trigger": "schedule",
                            "title": f"Missed: {automation['name']}",
                            "status": "missed",
                            "error": "Skipped because scheduled window passed while backend/agent was offline.",
                            "idempotency_key": idempotency_key,
                            "finished_at": now,
                        },
                    )
                    await self._repo.create_notification(
                        user_id=user_id,
                        project_id=project_id,
                        execution_id=missed_exec["id"],
                        category="missed_schedule",
                        severity="warning",
                        title=f"Missed scheduled automation: {automation['name']}",
                        message=f"Missed window at {scheduled_slot}; missed_policy='skip'.",
                    )
                    await self._repo.update_automation(auto_id, user_id, {"last_run_at": now, "last_status": "missed"})
                    return missed_exec

            device_id = project.get("device_id")
            if not self._hub.is_device_online(device_id):
                try:
                    resolved = await self._git._devices.resolve_online_device(user_id, device_id)
                    device_id = resolved["id"]
                except (ConnectionError, ValueError):
                    offline_exec = await self._repo.create_execution(
                        user_id=user_id,
                        data={
                            "project_id": project_id,
                            "device_id": device_id,
                            "automation_id": auto_id,
                            "kind": "automation",
                            "trigger": trigger,
                            "title": f"{automation['name']} ({project['display_name']})",
                            "status": "failed",
                            "error": "Windows Local Agent was offline when automation was triggered.",
                            "idempotency_key": idempotency_key,
                            "finished_at": now,
                        },
                    )
                    await self._repo.create_notification(
                        user_id=user_id,
                        project_id=project_id,
                        execution_id=offline_exec["id"],
                        category="agent_offline",
                        severity="warning",
                        title=f"Agent offline during '{automation['name']}'",
                        message=f"Could not run automation on {project['display_name']} because the Windows Local Agent is offline.",
                    )
                    await self._repo.update_automation(auto_id, user_id, {"last_run_at": now, "last_status": "failed"})
                    return offline_exec

            execution = await self._repo.create_execution(
                user_id=user_id,
                data={
                    "project_id": project_id,
                    "device_id": device_id,
                    "automation_id": auto_id,
                    "kind": "automation",
                    "trigger": trigger,
                    "title": f"{automation['name']} ({project['display_name']})",
                    "command": " && ".join(automation.get("commands_json") or ["git-safe-sync"]),
                    "status": "running",
                    "idempotency_key": idempotency_key,
                    "started_at": now,
                },
            )

            logs: list[str] = []
            commit_hash: str | None = None
            overall_ok = True
            error_msg: str | None = None

            try:
                # Step 1: Run configured commands first (with retry_max)
                for cmd in automation.get("commands_json") or []:
                    cmd_str = str(cmd).strip()
                    if not cmd_str:
                        continue
                    attempts = 1 + max(0, int(automation.get("retry_max", 0)))
                    cmd_res: dict[str, Any] | None = None
                    for attempt in range(attempts):
                        res = await self._exec.run_command(
                            user_id=user_id,
                            project_id=project_id,
                            command=cmd_str,
                            kind="command",
                            trigger=trigger,
                            automation_id=auto_id,
                        )
                        cmd_res = res["execution"]
                        logs.append(f"$ {cmd_str} (attempt {attempt + 1}) -> {cmd_res['status']}\n{cmd_res.get('output', '')}")
                        if cmd_res["status"] == "succeeded":
                            break
                    if cmd_res and cmd_res["status"] != "succeeded":
                        overall_ok = False
                        error_msg = cmd_res.get("error") or f"Command '{cmd_str}' failed."
                        break

                # Step 2: Safe Git automation sequence if enabled in git_policy_json
                git_policy = automation.get("git_policy_json") or {}
                if overall_ok and git_policy.get("git_sync_enabled"):
                    safe_res = await self._git.safe_commit_changes(
                        project_id=project_id,
                        user_id=user_id,
                        message=git_policy.get("commit_message"),
                        trigger=trigger,
                        auto_stage=True,
                        stage_all_safe=True,
                        default_template="chore(auto): daily sync for {project}",
                    )
                    if safe_res.get("skipped_clean"):
                        logs.append("Git safe sync: no non-sensitive changes to commit (skipping empty commit).")
                    else:
                        commit_hash = safe_res.get("commit_hash")
                        commit_status = (safe_res.get("execution") or {}).get("status") or ("succeeded" if safe_res.get("ok") else "failed")
                        logs.append(f"Git commit -> {commit_status} ({commit_hash or 'no hash'})")
                        if not safe_res.get("ok"):
                            overall_ok = False
                            error_msg = safe_res.get("error") or "Git commit failed."
                        elif git_policy.get("push_enabled"):
                            push_res = await self._git.mutate_git(
                                project_id=project_id,
                                user_id=user_id,
                                op="push",
                                params={},
                                trigger=trigger,
                            )
                            push_exec = push_res.get("execution") or {}
                            logs.append(f"Git push -> {push_exec.get('status')}")
                            if push_exec.get("status") == "failed":
                                overall_ok = False
                                error_msg = push_exec.get("error") or "Git push failed."

            except Exception as exc:
                overall_ok = False
                error_msg = redact_secrets(str(exc))

            finished = datetime.now(UTC)
            duration_ms = int((finished - now).total_seconds() * 1000)
            final_status = "succeeded" if overall_ok else "failed"
            updated = await self._repo.update_execution(
                execution["id"],
                user_id,
                {
                    "status": final_status,
                    "exit_code": 0 if overall_ok else 1,
                    "commit_hash": commit_hash,
                    "output": redact_secrets("\n".join(logs)),
                    "error": error_msg,
                    "finished_at": finished,
                    "duration_ms": duration_ms,
                },
            )
            await self._repo.update_automation(auto_id, user_id, {"last_run_at": finished, "last_status": final_status})
            await self._repo.create_notification(
                user_id=user_id,
                project_id=project_id,
                execution_id=execution["id"],
                category=f"automation_{final_status}",
                severity="success" if overall_ok else "error",
                title=f"Automation '{automation['name']}' {final_status}",
                message=error_msg or f"Completed on {project['display_name']} in {duration_ms}ms.",
            )
            assert updated is not None
            return updated
        finally:
            self._running_locks.discard(auto_id)
