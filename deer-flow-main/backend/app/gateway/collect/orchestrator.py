"""Autonomous background orchestrator and conversational engine for COLLECT."""

from __future__ import annotations

import asyncio
import logging
from contextlib import suppress
from datetime import UTC, datetime
from typing import Any
from urllib.parse import urlparse

from app.gateway.collect.agents import (
    _COMMON_FIELD_CATALOG,
    _slug_field,
    answer_results_query,
    build_discovery_queries,
    build_research_plan,
    build_structured_report,
    extract_records_from_source,
    run_intent_agent,
    verify_record_payload,
)
from app.gateway.collect.exports import generate_export_file
from app.gateway.collect.llm_client import chat_completion, check_ollama_health
from app.gateway.collect.retrieval import classify_source, fetch_webpage_real, is_safe_public_url, parse_uploaded_file_bytes, search_web_real
from deerflow.persistence.collect import CollectRepository

logger = logging.getLogger(__name__)

STAGES = [
    ("understanding", "Understanding request", "Intent Agent"),
    ("planning", "Preparing research plan", "Planning Agent"),
    ("discovering", "Discovering sources", "Discovery Agent"),
    ("reading", "Reading source content", "Extraction Agent"),
    ("extracting", "Extracting information", "Extraction Agent"),
    ("verifying", "Verifying findings", "Verification Agent"),
    ("organizing", "Organizing records", "Organization Agent"),
    ("reporting", "Generating report", "Reporting Agent"),
]


def _initial_stages() -> list[dict[str, Any]]:
    return [{"key": k, "label": lbl, "agent": ag, "status": "pending", "detail": ""} for k, lbl, ag in STAGES]


class CollectService:
    """Stateful orchestrator unifying Collect conversation, 8-agent execution, SSE telemetry, reports, and exports."""

    def __init__(self, repo: CollectRepository) -> None:
        self._repo = repo
        self._tasks: dict[str, asyncio.Task[None]] = {}
        self._pause_flags: dict[str, asyncio.Event] = {}
        self._cancel_flags: set[str] = set()
        self._live_directives: dict[str, list[dict[str, Any]]] = {}
        self._subscribers: dict[str, set[asyncio.Queue[dict[str, Any]]]] = {}

    async def shutdown(self) -> None:
        for task in list(self._tasks.values()):
            task.cancel()
            with suppress(asyncio.CancelledError, Exception):
                await task
        self._tasks.clear()

    def subscribe(self, collection_id: str) -> asyncio.Queue[dict[str, Any]]:
        q: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=200)
        self._subscribers.setdefault(collection_id, set()).add(q)
        return q

    def unsubscribe(self, collection_id: str, q: asyncio.Queue[dict[str, Any]]) -> None:
        subs = self._subscribers.get(collection_id)
        if subs:
            subs.discard(q)
            if not subs:
                self._subscribers.pop(collection_id, None)

    async def _emit(
        self,
        *,
        collection_id: str,
        job_id: str | None,
        user_id: str,
        event_type: str,
        stage: str = "",
        agent_name: str = "",
        message: str = "",
        payload: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        ev = await self._repo.add_event(
            collection_id=collection_id,
            job_id=job_id,
            user_id=user_id,
            event_type=event_type,
            stage=stage,
            agent_name=agent_name,
            message=message,
            payload_json=payload or {},
        )
        for q in list(self._subscribers.get(collection_id) or []):
            with suppress(asyncio.QueueFull):
                q.put_nowait(ev)
        return ev

    async def get_workspace_bundle(self, collection_id: str, user_id: str) -> dict[str, Any]:
        col = await self._repo.get_collection(collection_id, user_id)
        if col is None:
            raise KeyError("Collection not found")
        conv = await self._repo.get_conversation_by_collection(collection_id, user_id)
        messages = await self._repo.list_messages(conv["id"], user_id) if conv else []
        plan = await self._repo.get_latest_plan(collection_id, user_id)
        job = await self._repo.get_latest_job(collection_id, user_id)
        agent_tasks = await self._repo.list_agent_tasks(job["id"], user_id) if job else []
        sources = await self._repo.list_sources(collection_id, user_id)
        records_page = await self._repo.list_records(collection_id, user_id, page=1, page_size=25)
        reports = await self._repo.list_reports(collection_id, user_id)
        exports = await self._repo.list_exports(collection_id, user_id)
        events = await self._repo.list_events(collection_id, user_id, limit=80)
        return {
            "collection": col,
            "conversation": conv,
            "messages": messages,
            "plan": plan,
            "job": job,
            "agent_tasks": agent_tasks,
            "sources": sources,
            "records": records_page,
            "reports": reports,
            "exports": exports,
            "events": events,
        }

    # ------------------------------------------------------------------
    # Conversational Orchestration
    # ------------------------------------------------------------------

    async def handle_chat_turn(
        self,
        *,
        collection_id: str,
        user_id: str,
        message: str,
        urls: list[str] | None = None,
        model_name: str | None = None,
    ) -> dict[str, Any]:
        col = await self._repo.get_collection(collection_id, user_id)
        if col is None:
            raise KeyError("Collection not found")
        conv = await self._repo.get_conversation_by_collection(collection_id, user_id)
        if conv is None:
            raise KeyError("Conversation not found")

        effective_model = model_name or col.get("model_name") or "qwen3-8b"
        if urls:
            await self.attach_urls(collection_id=collection_id, user_id=user_id, urls=urls)

        user_msg = await self._repo.add_message(
            conversation_id=conv["id"],
            user_id=user_id,
            role="user",
            content=message.strip(),
        )
        history_rows = await self._repo.list_messages(conv["id"], user_id)
        plan = await self._repo.get_latest_plan(collection_id, user_id)
        job = await self._repo.get_latest_job(collection_id, user_id)
        records_page = await self._repo.list_records(collection_id, user_id, page=1, page_size=100)
        records = records_page["items"]

        intent_data = await run_intent_agent(
            message=message,
            collection=col,
            plan=plan,
            job=job,
            records_count=records_page["total"],
            history=[{"role": m["role"], "content": m["content"]} for m in history_rows[:-1]],
            model_name=effective_model,
        )
        intent = str(intent_data.get("intent") or "general_chat")
        action_taken: dict[str, Any] = {"intent": intent}
        citations: list[dict[str, Any]] = []
        reply_text = ""

        if intent == "clarify_needed":
            reply_text = str(intent_data.get("clarification_question") or "Could you clarify the specific scope or entities you want me to collect?")
            await self._repo.update_conversation_state(conv["id"], user_id, {**(conv.get("state_json") or {}), "awaiting_clarification": True})

        elif intent == "new_research":
            obj = str(intent_data.get("objective") or message.strip())
            target = int(intent_data.get("target_count") or (col.get("config_json") or {}).get("default_target_count") or 20)
            scope = {}
            if intent_data.get("location_focus"):
                scope["region"] = intent_data["location_focus"]
            if (col.get("config_json") or {}).get("official_only"):
                scope["official_only"] = True
            plan_spec = build_research_plan(objective=obj, target_count=target, scope=scope)
            plan = await self._repo.create_or_update_plan(collection_id=collection_id, user_id=user_id, **plan_spec)
            title = obj[:80].strip()
            await self._repo.update_collection(collection_id, user_id, {"title": title, "objective": obj, "status": "planned", "model_name": effective_model})
            fields_list = "\n".join(f"- {f['label']}" for f in plan["fields_json"])
            loc_note = f" focused on **{scope['region']}**" if scope.get("region") else ""
            reply_text = (
                f"I can research that. I'll target **{plan['target_count']}** results for **{obj}**{loc_note}.\n\n"
                f"I'll collect:\n{fields_list}\n\n"
                f"I'll prioritize official websites and reliable sources ({plan['estimated_scope']}). Would you like me to start, or adjust any fields?"
            )
            action_taken = {"type": "plan_created", "plan_id": plan["id"], "target_count": plan["target_count"]}

        elif intent == "modify_plan" and plan is not None:
            plan = await self._apply_plan_modifications(collection_id=collection_id, user_id=user_id, plan=plan, mod=intent_data)
            added = intent_data.get("add_fields") or []
            removed = intent_data.get("remove_fields") or []
            parts = []
            if added:
                parts.append(f"added fields: {', '.join(added)}")
            if removed:
                parts.append(f"removed fields: {', '.join(removed)}")
            if intent_data.get("target_count"):
                parts.append(f"updated target to {plan['target_count']}")
            if intent_data.get("location_focus"):
                parts.append(f"focused scope on {intent_data['location_focus']}")
            if intent_data.get("official_only"):
                parts.append("restricted to official sources only")
            if intent_data.get("recent_only"):
                parts.append("prioritized recent sources")
            change_summary = "; ".join(parts) or "updated the research specification"
            action_taken = {"type": "plan_updated", "plan_id": plan["id"], "changes": parts}
            if intent_data.get("start_too"):
                job = await self.start_job(collection_id=collection_id, user_id=user_id)
                action_taken["job_id"] = job["id"]
                reply_text = f"Understood — I've {change_summary} and started the autonomous research job."
            else:
                reply_text = f"Understood. I've updated the active research plan ({change_summary}). Say **\"Yes\"** or click **Start Research** whenever you're ready."

        elif intent == "start_research":
            if plan is None:
                plan_spec = build_research_plan(objective=col.get("objective") or message, target_count=20)
                plan = await self._repo.create_or_update_plan(collection_id=collection_id, user_id=user_id, **plan_spec)
            await self._repo.approve_plan(collection_id, user_id)
            job = await self.start_job(collection_id=collection_id, user_id=user_id)
            action_taken = {"type": "job_started", "job_id": job["id"]}
            reply_text = f"Research started (Job `{job['id'][:8]}`). Live discovery, extraction, and verification updates are now streaming in the Live Execution workspace."

        elif intent == "live_instruction" and job is not None:
            directive = await self.apply_live_instruction(job_id=job["id"], user_id=user_id, instruction=message, confirmed=True)
            action_taken = {"type": "live_instruction", **directive}
            reply_text = directive["reply"]

        elif intent == "continue_research" or intent == "find_more":
            if plan is None:
                reply_text = "There is no active research plan yet. Tell me what you want to research first."
            else:
                new_target = max(int(plan["target_count"]) + 10, records_page["total"] + 10)
                plan = await self._repo.create_or_update_plan(
                    collection_id=collection_id,
                    user_id=user_id,
                    objective=plan["objective"],
                    target_count=new_target,
                    scope_json=plan["scope_json"],
                    fields_json=plan["fields_json"],
                    source_strategy_json=plan["source_strategy_json"],
                    verification_strategy=plan["verification_strategy"],
                    output_format=plan["output_format"],
                    estimated_scope=f"Extended target to {new_target} records",
                    approved_at=_utcnow(),
                )
                job = await self.start_job(collection_id=collection_id, user_id=user_id)
                action_taken = {"type": "job_continued", "job_id": job["id"], "target_count": new_target}
                reply_text = f"Continuing research to discover more sources and expand toward **{new_target}** records while preserving your {records_page['total']} existing valid records."

        elif intent == "retry_failed" and job is not None:
            retried = await self.retry_failed_sources(job_id=job["id"], user_id=user_id)
            action_taken = {"type": "retry_failed", **retried}
            reply_text = f"Retried {retried.get('retried_count', 0)} failed source(s) and updated records."

        elif intent == "pause_job" and job is not None:
            await self.pause_job(job["id"], user_id)
            action_taken = {"type": "job_paused", "job_id": job["id"]}
            reply_text = "Paused the active research job. Say **Resume** or click **Resume** to continue."

        elif intent == "resume_job" and job is not None:
            await self.resume_job(job["id"], user_id)
            action_taken = {"type": "job_resumed", "job_id": job["id"]}
            reply_text = "Resumed the research job."

        elif intent == "cancel_job" and job is not None:
            await self.cancel_job(job["id"], user_id)
            action_taken = {"type": "job_cancelled", "job_id": job["id"]}
            reply_text = "Cancelled the running research job while preserving all records already extracted."

        elif intent in {"analyze_results", "explain_record", "explain_verification"}:
            reply_text, citations, ui_action = await answer_results_query(
                question=message,
                collection=col,
                records=records,
                sources=await self._repo.list_sources(collection_id, user_id),
                model_name=effective_model,
            )
            action_taken = {"type": intent, **ui_action}

        elif intent == "generate_report":
            rep = await self.generate_report(collection_id=collection_id, user_id=user_id)
            action_taken = {"type": "report_generated", "report_id": rep["id"]}
            reply_text = f"Generated structured 12-section report **v{rep['version']}** from your {records_page['total']} collected record(s). Switched preview to the Report tab."

        elif intent == "refine_report":
            reports = await self._repo.list_reports(collection_id, user_id)
            target_rep = reports[0] if reports else await self.generate_report(collection_id=collection_id, user_id=user_id)
            refined = await self.refine_report(report_id=target_rep["id"], user_id=user_id, instruction=message)
            action_taken = {"type": "report_refined", "report_id": refined["id"]}
            reply_text = f"Updated report **v{refined['version']}** according to your request (`{message}`) while preserving all underlying research data."

        elif intent == "export_data":
            fmt = str(intent_data.get("export_format") or "xlsx")
            exp = await self.create_export(collection_id=collection_id, user_id=user_id, fmt=fmt)
            action_taken = {
                "type": "export_created",
                "export_id": exp["id"],
                "format": fmt,
                "filename": exp["filename"],
                "download_url": f"/api/collect/exports/{exp['id']}/download",
            }
            reply_text = f"Generated **{fmt.upper()}** export `{exp['filename']}` ({exp['record_count']} records, {exp['size_bytes']} bytes). Downloading now."

        else:
            llm_reply, llm_err = await chat_completion(
                system_prompt=(
                    "You are Collect, an intelligent conversational AI research assistant powered by local qwen3:8b. "
                    "Help the user frame research goals, clarify fields, or answer questions concisely and naturally."
                ),
                user_prompt=message,
                history=[{"role": m["role"], "content": m["content"]} for m in history_rows[:-1]],
                model_name=effective_model,
                timeout=30.0,
            )
            if llm_reply and not llm_err:
                reply_text = llm_reply
            else:
                reply_text = (
                    "I'm ready to research, verify, organize, and report on any topic. "
                    "For example: *\"Research 50 AI startups in India\"* — or tell me what you'd like to collect."
                )

        assistant_msg = await self._repo.add_message(
            conversation_id=conv["id"],
            user_id=user_id,
            role="assistant",
            content=reply_text,
            intent=intent,
            action_taken_json=action_taken,
            citations_json=citations,
        )
        return {
            "user_message": user_msg,
            "assistant_message": assistant_msg,
            "action_taken": action_taken,
            "bundle": await self.get_workspace_bundle(collection_id, user_id),
        }

    async def _apply_plan_modifications(
        self,
        *,
        collection_id: str,
        user_id: str,
        plan: dict[str, Any],
        mod: dict[str, Any],
    ) -> dict[str, Any]:
        fields = list(plan.get("fields_json") or [])
        scope = dict(plan.get("scope_json") or {})
        target_count = int(mod.get("target_count") or plan.get("target_count") or 20)

        for fname in mod.get("add_fields") or []:
            canon = _slug_field(fname)
            if not any(f.get("name") == canon for f in fields):
                spec = dict(_COMMON_FIELD_CATALOG.get(canon) or {"name": canon, "label": fname.replace("_", " ").title(), "description": f"Collected {fname}", "required": False})
                fields.append(spec)
        rem_set = {_slug_field(r) for r in (mod.get("remove_fields") or [])}
        if rem_set:
            fields = [f for f in fields if _slug_field(str(f.get("name") or "")) not in rem_set]

        if mod.get("location_focus"):
            scope["region"] = mod["location_focus"]
        if mod.get("official_only") is not None:
            scope["official_only"] = bool(mod["official_only"])
        if mod.get("recent_only") is not None:
            scope["recent_only"] = bool(mod["recent_only"])

        rebuilt = build_research_plan(
            objective=plan["objective"],
            target_count=target_count,
            scope=scope,
            fields=fields,
        )
        return await self._repo.create_or_update_plan(collection_id=collection_id, user_id=user_id, **rebuilt)

    # ------------------------------------------------------------------
    # Attachments (URLs & Uploaded Documents)
    # ------------------------------------------------------------------

    async def attach_urls(self, *, collection_id: str, user_id: str, urls: list[str]) -> list[dict[str, Any]]:
        col = await self._repo.get_collection(collection_id, user_id)
        if col is None:
            raise KeyError("Collection not found")
        attached: list[dict[str, Any]] = []
        for raw_url in urls:
            clean = raw_url.strip()
            safe, reason = is_safe_public_url(clean)
            host = (urlparse(clean).hostname or "").lower()
            stype, is_off = classify_source(clean)
            src, _ = await self._repo.upsert_source(
                collection_id=collection_id,
                job_id=col.get("active_job_id"),
                user_id=user_id,
                url=clean,
                domain=host,
                title=clean,
                source_type="user_url" if safe else stype,
                is_official=is_off,
                status="pending" if safe else "failed",
                error=None if safe else reason,
            )
            attached.append(src)
        return attached

    async def attach_file(self, *, collection_id: str, user_id: str, filename: str, content: bytes) -> dict[str, Any]:
        col = await self._repo.get_collection(collection_id, user_id)
        if col is None:
            raise KeyError("Collection not found")
        parsed = parse_uploaded_file_bytes(filename, content)
        src, _ = await self._repo.upsert_source(
            collection_id=collection_id,
            job_id=col.get("active_job_id"),
            user_id=user_id,
            url=f"upload://{filename}",
            domain="uploaded-document",
            title=filename,
            source_type="uploaded_file",
            is_official=True,
            status="fetched",
            http_status=200,
            content_excerpt=parsed["text"][:8000],
            content_hash=parsed["content_hash"],
        )
        if parsed["extracted_urls"]:
            await self.attach_urls(collection_id=collection_id, user_id=user_id, urls=parsed["extracted_urls"][:10])
        return src

    # ------------------------------------------------------------------
    # Autonomous Background Job Controls & 8-Agent Execution Loop
    # ------------------------------------------------------------------

    async def start_job(self, *, collection_id: str, user_id: str) -> dict[str, Any]:
        col = await self._repo.get_collection(collection_id, user_id)
        if col is None:
            raise KeyError("Collection not found")
        plan = await self._repo.get_latest_plan(collection_id, user_id)
        if plan is None:
            spec = build_research_plan(objective=col.get("objective") or col["title"], target_count=20)
            plan = await self._repo.create_or_update_plan(collection_id=collection_id, user_id=user_id, **spec)

        job = await self._repo.create_job(
            collection_id=collection_id,
            plan_id=plan["id"],
            user_id=user_id,
            stages_json=_initial_stages(),
        )
        await self._repo.update_collection(collection_id, user_id, {"status": "running", "active_job_id": job["id"]})
        pause_ev = asyncio.Event()
        pause_ev.set()
        self._pause_flags[job["id"]] = pause_ev
        self._cancel_flags.discard(job["id"])

        task = asyncio.create_task(self._run_job_pipeline(job_id=job["id"], collection_id=collection_id, user_id=user_id))
        self._tasks[job["id"]] = task
        return job

    async def pause_job(self, job_id: str, user_id: str) -> dict[str, Any]:
        job = await self._repo.get_job(job_id, user_id)
        if job is None:
            raise KeyError("Job not found")
        ev = self._pause_flags.get(job_id)
        if ev:
            ev.clear()
        updated = await self._repo.update_job(job_id, user_id, {"status": "paused", "current_activity": "Paused by user"})
        await self._emit(collection_id=job["collection_id"], job_id=job_id, user_id=user_id, event_type="job_paused", message="Research job paused.")
        return updated or job

    async def resume_job(self, job_id: str, user_id: str) -> dict[str, Any]:
        job = await self._repo.get_job(job_id, user_id)
        if job is None:
            raise KeyError("Job not found")
        ev = self._pause_flags.get(job_id)
        if ev:
            ev.set()
        updated = await self._repo.update_job(job_id, user_id, {"status": "running", "current_activity": "Resuming research"})
        await self._emit(collection_id=job["collection_id"], job_id=job_id, user_id=user_id, event_type="job_resumed", message="Research job resumed.")
        return updated or job

    async def cancel_job(self, job_id: str, user_id: str) -> dict[str, Any]:
        job = await self._repo.get_job(job_id, user_id)
        if job is None:
            raise KeyError("Job not found")
        self._cancel_flags.add(job_id)
        ev = self._pause_flags.get(job_id)
        if ev:
            ev.set()
        updated = await self._repo.update_job(
            job_id,
            user_id,
            {"status": "cancelled", "current_activity": "Cancelled by user", "finished_at": _utcnow()},
        )
        await self._repo.update_collection(job["collection_id"], user_id, {"status": "cancelled"})
        await self._emit(collection_id=job["collection_id"], job_id=job_id, user_id=user_id, event_type="job_cancelled", message="Research job cancelled; collected records preserved.")
        return updated or job

    async def apply_live_instruction(
        self,
        *,
        job_id: str,
        user_id: str,
        instruction: str,
        confirmed: bool = False,
    ) -> dict[str, Any]:
        job = await self._repo.get_job(job_id, user_id)
        if job is None:
            raise KeyError("Job not found")
        col_id = job["collection_id"]
        plan = await self._repo.get_latest_plan(col_id, user_id)
        low = instruction.lower()

        if any(k in low for k in ("restart", "start over", "from scratch")):
            if not confirmed:
                return {
                    "classification": "confirm_required",
                    "consequence": "Restarting clears pending queue and re-runs discovery from scratch (existing verified records will be kept unless deleted).",
                    "reply": "Restarting the full pipeline will re-run discovery and extraction. Confirm if you'd like me to proceed.",
                }
            new_job = await self.start_job(collection_id=col_id, user_id=user_id)
            return {"classification": "restart_completed_task", "new_job_id": new_job["id"], "reply": "Restarted research with existing records preserved."}

        if plan is not None:
            from app.gateway.collect.agents import _extract_field_mentions, _extract_location

            add_f, rem_f = _extract_field_mentions(instruction)
            loc = _extract_location(instruction)
            mod = {
                "add_fields": add_f,
                "remove_fields": rem_f,
                "location_focus": loc,
                "official_only": True if "prioritize official" in low or "only official" in low else None,
            }
            updated_plan = await self._apply_plan_modifications(collection_id=col_id, user_id=user_id, plan=plan, mod=mod)
            if "exclude" in low and "without website" in low:
                scope = dict(updated_plan["scope_json"])
                scope["exclude_without_website"] = True
                await self._repo.create_or_update_plan(
                    collection_id=col_id,
                    user_id=user_id,
                    objective=updated_plan["objective"],
                    target_count=updated_plan["target_count"],
                    scope_json=scope,
                    fields_json=updated_plan["fields_json"],
                    source_strategy_json=updated_plan["source_strategy_json"],
                    verification_strategy=updated_plan["verification_strategy"],
                )
            self._live_directives.setdefault(job_id, []).append({"instruction": instruction, "applied_at": _utcnow().isoformat()})
            await self._emit(
                collection_id=col_id,
                job_id=job_id,
                user_id=user_id,
                event_type="live_instruction_applied",
                agent_name="Planning Agent",
                message=f"Applied live instruction: {instruction}",
            )
            needs_replan = bool(add_f or loc)
            classification = "replan_needed" if needs_replan else "apply_immediately"
            reply = (
                f"Applied live update ({classification.replace('_', ' ')}): updated active plan and remaining extraction pipeline without discarding already verified records."
            )
            return {"classification": classification, "reply": reply}

        return {"classification": "unsupported", "reply": "No active plan attached to this job."}

    async def retry_failed_sources(self, *, job_id: str, user_id: str) -> dict[str, Any]:
        job = await self._repo.get_job(job_id, user_id)
        if job is None:
            raise KeyError("Job not found")
        col_id = job["collection_id"]
        col = await self._repo.get_collection(col_id, user_id)
        plan = await self._repo.get_latest_plan(col_id, user_id)
        failed = await self._repo.list_sources(col_id, user_id, status="failed")
        retried = 0
        succeeded = 0
        for src in failed[:15]:
            if src["url"].startswith("upload://"):
                continue
            retried += 1
            fetched = await fetch_webpage_real(src["url"])
            if fetched.get("ok"):
                succeeded += 1
                await self._repo.upsert_source(
                    collection_id=col_id,
                    job_id=job_id,
                    user_id=user_id,
                    url=src["url"],
                    domain=src["domain"],
                    title=fetched.get("title") or src["title"],
                    source_type=src["source_type"],
                    is_official=src["is_official"],
                    published_at=fetched.get("published_at"),
                    status="fetched",
                    http_status=fetched.get("status"),
                    content_excerpt=fetched.get("text", ""),
                    content_hash=fetched.get("content_hash"),
                )
                if plan:
                    recs = await extract_records_from_source(source=src, fetched=fetched, plan=plan, model_name=(col or {}).get("model_name") or "qwen3-8b")
                    for item in recs:
                        await self._persist_extracted_record(collection_id=col_id, user_id=user_id, job_id=job_id, src=src, item=item)
        return {"retried_count": retried, "succeeded_count": succeeded}

    async def _set_stage(
        self,
        *,
        job_id: str,
        collection_id: str,
        user_id: str,
        stages: list[dict[str, Any]],
        stage_key: str,
        status: str,
        detail: str = "",
    ) -> None:
        agent_name = ""
        for st in stages:
            if st["key"] == stage_key:
                st["status"] = status
                if detail:
                    st["detail"] = detail
                agent_name = st["agent"]
                break
        await self._repo.update_job(
            job_id,
            user_id,
            {"stages_json": stages, "current_agent": agent_name, "current_activity": detail or stage_key},
        )
        await self._emit(
            collection_id=collection_id,
            job_id=job_id,
            user_id=user_id,
            event_type="stage_update",
            stage=stage_key,
            agent_name=agent_name,
            message=detail or f"{stage_key} -> {status}",
            payload={"stages": stages},
        )

    async def _persist_extracted_record(
        self,
        *,
        collection_id: str,
        user_id: str,
        job_id: str,
        src: dict[str, Any],
        item: dict[str, Any],
    ) -> bool:
        pname = item["primary_name"]
        website = item.get("website_url") or ""
        dom = (urlparse(website).hostname or "").replace("www.", "").lower() if website.startswith("http") else ""
        rkey = dom or "".join(ch for ch in pname.lower() if ch.isalnum())[:120]
        if not rkey:
            return False
        v_status, v_expl, conf, missing, v_detail = verify_record_payload(item, is_official_source=bool(src.get("is_official")))
        _, dup = await self._repo.upsert_record_with_fields(
            collection_id=collection_id,
            user_id=user_id,
            job_id=job_id,
            record_key=rkey,
            primary_name=pname,
            category=item.get("category") or "Entity",
            location=item.get("location") or "",
            website_url=website,
            verification_status=v_status,
            verification_summary=v_expl,
            confidence_score=conf,
            missing_fields=missing,
            fields=item.get("fields") or [],
            verification_detail=v_detail,
        )
        return dup

    async def _run_job_pipeline(self, *, job_id: str, collection_id: str, user_id: str) -> None:
        stages = _initial_stages()
        counters = {
            "sources_discovered": 0,
            "sources_processed": 0,
            "records_extracted": 0,
            "records_verified": 0,
            "duplicates_detected": 0,
            "failed_operations": 0,
        }
        try:
            col = await self._repo.get_collection(collection_id, user_id)
            plan = await self._repo.get_latest_plan(collection_id, user_id)
            if col is None or plan is None:
                raise RuntimeError("Missing collection or plan")
            model_name = col.get("model_name") or "qwen3-8b"

            async def _check_controls() -> bool:
                ev = self._pause_flags.get(job_id)
                if ev:
                    await ev.wait()
                return job_id in self._cancel_flags

            # Stage 1: Understanding
            await self._repo.upsert_agent_task(job_id=job_id, collection_id=collection_id, user_id=user_id, agent_name="Intent Agent", status="running")
            await self._set_stage(job_id=job_id, collection_id=collection_id, user_id=user_id, stages=stages, stage_key="understanding", status="completed", detail="Parsed research objective & schema")
            await self._repo.upsert_agent_task(job_id=job_id, collection_id=collection_id, user_id=user_id, agent_name="Intent Agent", status="completed", output_json={"objective": plan["objective"]})

            # Stage 2: Planning
            await self._repo.upsert_agent_task(job_id=job_id, collection_id=collection_id, user_id=user_id, agent_name="Planning Agent", status="completed", output_json={"target_count": plan["target_count"]})
            await self._set_stage(job_id=job_id, collection_id=collection_id, user_id=user_id, stages=stages, stage_key="planning", status="completed", detail=f"Plan v{plan['version']} ({plan['target_count']} target)")

            if await _check_controls():
                return

            # Stage 3: Discovery
            await self._set_stage(job_id=job_id, collection_id=collection_id, user_id=user_id, stages=stages, stage_key="discovering", status="running", detail="Searching public web & attached sources")
            await self._repo.upsert_agent_task(job_id=job_id, collection_id=collection_id, user_id=user_id, agent_name="Discovery Agent", status="running")

            queries = build_discovery_queries(plan)
            scope = plan.get("scope_json") or {}
            existing_sources = await self._repo.list_sources(collection_id, user_id)
            counters["sources_discovered"] = len(existing_sources)

            search_limit_per_query = max(5, min(12, (int(plan.get("target_count") or 20) // max(1, len(queries))) + 4))
            prefetched_searches = await asyncio.gather(
                *(
                    search_web_real(
                        q,
                        max_results=search_limit_per_query,
                        recent_only=bool(scope.get("recent_only")),
                    )
                    for q in queries
                )
            )
            for q, (results, search_err) in zip(queries, prefetched_searches, strict=True):
                if await _check_controls():
                    return
                if search_err:
                    counters["failed_operations"] += 1
                    await self._emit(collection_id=collection_id, job_id=job_id, user_id=user_id, event_type="search_warning", agent_name="Discovery Agent", message=f"Search warning for '{q}': {search_err}")
                for row in results:
                    url = row["url"]
                    stype, is_off = classify_source(url)
                    if scope.get("official_only") and not is_off:
                        continue
                    safe, _ = is_safe_public_url(url)
                    if not safe:
                        continue
                    _, created = await self._repo.upsert_source(
                        collection_id=collection_id,
                        job_id=job_id,
                        user_id=user_id,
                        url=url,
                        domain=(urlparse(url).hostname or "").lower(),
                        title=row.get("title") or url,
                        source_type=stype,
                        is_official=is_off,
                        published_at=row.get("published_at"),
                        status="pending",
                        content_excerpt=row.get("snippet") or "",
                    )
                    if created:
                        counters["sources_discovered"] += 1
                await self._repo.update_job(job_id, user_id, counters)

            await self._set_stage(job_id=job_id, collection_id=collection_id, user_id=user_id, stages=stages, stage_key="discovering", status="completed", detail=f"Discovered {counters['sources_discovered']} source(s)")
            await self._repo.upsert_agent_task(job_id=job_id, collection_id=collection_id, user_id=user_id, agent_name="Discovery Agent", status="completed", output_json={"sources_discovered": counters["sources_discovered"]})

            # Stage 4 & 5: Reading & Extracting
            await self._set_stage(job_id=job_id, collection_id=collection_id, user_id=user_id, stages=stages, stage_key="reading", status="running", detail="Reading discovered pages & documents")
            await self._set_stage(job_id=job_id, collection_id=collection_id, user_id=user_id, stages=stages, stage_key="extracting", status="running", detail="Extracting structured entity records")
            await self._repo.upsert_agent_task(job_id=job_id, collection_id=collection_id, user_id=user_id, agent_name="Extraction Agent", status="running")

            all_sources = await self._repo.list_sources(collection_id, user_id)
            target_count = int(plan.get("target_count") or 20)
            max_sources_to_process = min(len(all_sources), max(12, target_count + 10))
            sources_slice = all_sources[:max_sources_to_process]
            _fetch_sem = asyncio.Semaphore(8)

            async def _fetch_one(src_item: dict[str, Any]) -> tuple[str, dict[str, Any]]:
                async with _fetch_sem:
                    return str(src_item["id"]), await fetch_webpage_real(src_item["url"])

            _prefetched_pages = dict(await asyncio.gather(*(_fetch_one(s) for s in sources_slice)))
            _llm_extract_used = 0
            for src in sources_slice:
                if await _check_controls():
                    return
                # Refresh plan dynamically if user gave live instructions!
                latest_plan = await self._repo.get_latest_plan(collection_id, user_id) or plan
                latest_scope = latest_plan.get("scope_json") or {}

                if src.get("source_type") == "uploaded_file":
                    fetched = {"ok": True, "url": src["url"], "title": src["title"], "text": src.get("content_excerpt", ""), "emails": [], "linkedin_url": "", "careers_url": ""}
                else:
                    fetched = _prefetched_pages.get(str(src["id"])) or await fetch_webpage_real(src["url"])
                    if fetched.get("ok"):
                        src, _ = await self._repo.upsert_source(
                            collection_id=collection_id,
                            job_id=job_id,
                            user_id=user_id,
                            url=src["url"],
                            domain=fetched.get("domain") or src["domain"],
                            title=fetched.get("title") or src["title"],
                            source_type=src["source_type"],
                            is_official=src["is_official"],
                            published_at=fetched.get("published_at"),
                            status="fetched",
                            http_status=fetched.get("status"),
                            content_excerpt=fetched.get("text", ""),
                            content_hash=fetched.get("content_hash"),
                        )
                    else:
                        counters["failed_operations"] += 1
                        await self._repo.upsert_source(
                            collection_id=collection_id,
                            job_id=job_id,
                            user_id=user_id,
                            url=src["url"],
                            domain=src["domain"],
                            title=src["title"],
                            source_type=src["source_type"],
                            is_official=src["is_official"],
                            status="failed",
                            http_status=fetched.get("status"),
                            error=str(fetched.get("error") or "Fetch failed"),
                        )
                        # Still try snippet-based extraction if search snippet exists
                        if not src.get("content_excerpt"):
                            counters["sources_processed"] += 1
                            await self._repo.update_job(job_id, user_id, counters)
                            continue
                        fetched = {"ok": True, "url": src["url"], "title": src["title"], "text": src.get("content_excerpt", ""), "emails": [], "linkedin_url": "", "careers_url": ""}

                counters["sources_processed"] += 1
                use_llm_for_src = _llm_extract_used < 2 and len(str(fetched.get("text") or "")) >= 200
                if use_llm_for_src:
                    _llm_extract_used += 1
                extracted = await extract_records_from_source(
                    source=src,
                    fetched=fetched,
                    plan=latest_plan,
                    model_name=model_name,
                    use_llm=use_llm_for_src,
                )
                for item in extracted:
                    if latest_scope.get("exclude_without_website") and not item.get("website_url"):
                        continue
                    dup = await self._persist_extracted_record(collection_id=collection_id, user_id=user_id, job_id=job_id, src=src, item=item)
                    if dup:
                        counters["duplicates_detected"] += 1
                    else:
                        counters["records_extracted"] += 1
                        if src.get("is_official"):
                            counters["records_verified"] += 1

                await self._repo.update_job(job_id, user_id, counters)
                await self._emit(
                    collection_id=collection_id,
                    job_id=job_id,
                    user_id=user_id,
                    event_type="source_processed",
                    stage="extracting",
                    agent_name="Extraction Agent",
                    message=f"Processed {src.get('domain') or src['url']} ({counters['records_extracted']} record(s) total)",
                    payload=counters,
                )
                if counters["records_extracted"] >= target_count:
                    break

            await self._set_stage(job_id=job_id, collection_id=collection_id, user_id=user_id, stages=stages, stage_key="reading", status="completed", detail=f"Read {counters['sources_processed']} source(s)")
            await self._set_stage(job_id=job_id, collection_id=collection_id, user_id=user_id, stages=stages, stage_key="extracting", status="completed", detail=f"Extracted {counters['records_extracted']} record(s)")
            await self._repo.upsert_agent_task(job_id=job_id, collection_id=collection_id, user_id=user_id, agent_name="Extraction Agent", status="completed", output_json={"records_extracted": counters["records_extracted"]})

            # Stage 6 & 7: Verification & Organization summary
            records_page = await self._repo.list_records(collection_id, user_id, page=1, page_size=500)
            verified_total = sum(1 for r in records_page["items"] if r.get("verification_status") == "verified")
            counters["records_verified"] = verified_total
            await self._set_stage(job_id=job_id, collection_id=collection_id, user_id=user_id, stages=stages, stage_key="verifying", status="completed", detail=f"{verified_total} verified, {records_page['total']} total")
            await self._repo.upsert_agent_task(job_id=job_id, collection_id=collection_id, user_id=user_id, agent_name="Verification Agent", status="completed", output_json={"records_verified": verified_total})

            await self._set_stage(job_id=job_id, collection_id=collection_id, user_id=user_id, stages=stages, stage_key="organizing", status="completed", detail=f"Deduplicated ({counters['duplicates_detected']} merged)")
            await self._repo.upsert_agent_task(job_id=job_id, collection_id=collection_id, user_id=user_id, agent_name="Organization Agent", status="completed", output_json={"duplicates_detected": counters["duplicates_detected"]})

            # Stage 8: Reporting
            await self._set_stage(job_id=job_id, collection_id=collection_id, user_id=user_id, stages=stages, stage_key="reporting", status="running", detail="Generating initial structured report")
            rep = await self.generate_report(collection_id=collection_id, user_id=user_id)
            await self._set_stage(job_id=job_id, collection_id=collection_id, user_id=user_id, stages=stages, stage_key="reporting", status="completed", detail=f"Report v{rep['version']} ready")
            await self._repo.upsert_agent_task(job_id=job_id, collection_id=collection_id, user_id=user_id, agent_name="Reporting Agent", status="completed", output_json={"report_id": rep["id"]})

            await self._repo.update_job(
                job_id,
                user_id,
                {
                    **counters,
                    "status": "completed",
                    "current_agent": "Reporting Agent",
                    "current_activity": "Completed",
                    "finished_at": _utcnow(),
                },
            )
            await self._repo.update_collection(collection_id, user_id, {"status": "completed"})
            await self._emit(
                collection_id=collection_id,
                job_id=job_id,
                user_id=user_id,
                event_type="job_completed",
                stage="reporting",
                agent_name="Reporting Agent",
                message=f"Collection completed: {records_page['total']} records, report v{rep['version']} generated.",
                payload=counters,
            )
        except asyncio.CancelledError:
            await self._repo.update_job(job_id, user_id, {"status": "cancelled", "finished_at": _utcnow()})
            raise
        except Exception as exc:
            logger.exception("Collect job %s failed", job_id)
            await self._repo.update_job(job_id, user_id, {"status": "failed", "error": str(exc), "finished_at": _utcnow()})
            await self._repo.update_collection(collection_id, user_id, {"status": "failed"})
            await self._emit(collection_id=collection_id, job_id=job_id, user_id=user_id, event_type="job_failed", message=f"Job failed: {exc}")
        finally:
            self._tasks.pop(job_id, None)
            self._pause_flags.pop(job_id, None)

    # ------------------------------------------------------------------
    # Reports & Exports
    # ------------------------------------------------------------------

    async def generate_report(
        self,
        *,
        collection_id: str,
        user_id: str,
        config: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        col = await self._repo.get_collection(collection_id, user_id)
        if col is None:
            raise KeyError("Collection not found")
        plan = await self._repo.get_latest_plan(collection_id, user_id)
        records_page = await self._repo.list_records(collection_id, user_id, page=1, page_size=500)
        sources = await self._repo.list_sources(collection_id, user_id)
        cfg = {
            "summary_length": "standard",
            "include_comparison": True,
            "include_sources": True,
            "include_limitations": True,
            "top_findings_limit": 5,
            **(config or {}),
        }
        report_json, md_body = build_structured_report(
            collection=col,
            plan=plan,
            records=records_page["items"],
            sources=sources,
            config=cfg,
        )
        return await self._repo.save_report(
            collection_id=collection_id,
            user_id=user_id,
            title=f"{col['title']} — Intelligence Report",
            report_json=report_json,
            markdown_body=md_body,
            config_json=cfg,
        )

    async def refine_report(self, *, report_id: str, user_id: str, instruction: str) -> dict[str, Any]:
        existing = await self._repo.get_report(report_id, user_id)
        if existing is None:
            raise KeyError("Report not found")
        cfg = dict(existing.get("config_json") or {})
        low = instruction.lower()
        if "shorter" in low or "brief" in low or "concise" in low:
            cfg["summary_length"] = "short"
        elif "longer" in low or "detailed" in low:
            cfg["summary_length"] = "detailed"
        if "comparison" in low:
            cfg["include_comparison"] = "remove" not in low
        if "all sources" in low or "include sources" in low:
            cfg["include_sources"] = True
        if "limitation" in low:
            cfg["include_limitations"] = "remove" not in low
        if "top five" in low or "top 5" in low:
            cfg["top_findings_limit"] = 5
        elif "top ten" in low or "top 10" in low:
            cfg["top_findings_limit"] = 10
        return await self.generate_report(collection_id=existing["collection_id"], user_id=user_id, config=cfg)

    async def create_export(
        self,
        *,
        collection_id: str,
        user_id: str,
        fmt: str,
        report_id: str | None = None,
        record_ids: list[str] | None = None,
    ) -> dict[str, Any]:
        col = await self._repo.get_collection(collection_id, user_id)
        if col is None:
            raise KeyError("Collection not found")
        records_page = await self._repo.list_records(collection_id, user_id, page=1, page_size=1000)
        records = records_page["items"]
        if record_ids:
            wanted = set(record_ids)
            records = [r for r in records if r["id"] in wanted]
        sources = await self._repo.list_sources(collection_id, user_id)
        reports = await self._repo.list_reports(collection_id, user_id)
        target_report = next((r for r in reports if r["id"] == report_id), None) if report_id else (reports[0] if reports else None)
        filename, path, size_bytes = generate_export_file(
            user_id=user_id,
            collection=col,
            records=records,
            sources=sources,
            report=target_report,
            fmt=fmt,
        )
        return await self._repo.create_export(
            collection_id=collection_id,
            user_id=user_id,
            report_id=target_report["id"] if target_report else None,
            fmt=fmt,
            filename=filename,
            file_path=str(path),
            record_count=len(records),
            size_bytes=size_bytes,
        )

    async def health_summary(self, user_id: str) -> dict[str, Any]:
        ollama = await check_ollama_health("qwen3-8b")
        collections = await self._repo.list_collections(user_id, limit=10)
        return {
            "ollama": ollama,
            "collections_count": len(collections),
            "recent_collections": collections,
        }


def _utcnow() -> datetime:
    return datetime.now(UTC)
