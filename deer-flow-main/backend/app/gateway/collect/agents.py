"""Multi-agent intelligence modules for Collect (Intent, Planning, Discovery, Extraction, Verification, Analysis, Reporting)."""

from __future__ import annotations

import re
from datetime import UTC, datetime
from typing import Any
from urllib.parse import urlparse

from app.gateway.collect.llm_client import chat_completion, structured_json_completion

_ORDINAL_WORDS = {
    "first": 1,
    "1st": 1,
    "second": 2,
    "2nd": 2,
    "third": 3,
    "3rd": 3,
    "fourth": 4,
    "4th": 4,
    "fifth": 5,
    "5th": 5,
    "sixth": 6,
    "6th": 6,
    "seventh": 7,
    "7th": 7,
    "eighth": 8,
    "8th": 8,
    "ninth": 9,
    "9th": 9,
    "tenth": 10,
    "10th": 10,
}

_COMMON_FIELD_CATALOG: dict[str, dict[str, Any]] = {
    "name": {"name": "name", "label": "Name", "description": "Primary entity or company name", "required": True},
    "website": {"name": "website", "label": "Official Website", "description": "Primary official website URL", "required": True},
    "location": {"name": "location", "label": "Location", "description": "Headquarters or operating city/region", "required": True},
    "founders": {"name": "founders", "label": "Founders", "description": "Founders or leadership team", "required": False},
    "products": {"name": "products", "label": "Products & Services", "description": "Core products, platforms, or offerings", "required": True},
    "ai_technologies": {"name": "ai_technologies", "label": "AI Technologies", "description": "AI/ML models, frameworks, or capabilities", "required": False},
    "contact_details": {"name": "contact_details", "label": "Public Contact Details", "description": "Public email addresses or contact pages", "required": False},
    "linkedin_page": {"name": "linkedin_page", "label": "Official LinkedIn Page", "description": "Publicly available LinkedIn company profile URL", "required": False},
    "fresher_jobs": {"name": "fresher_jobs", "label": "Fresher Job Opportunities", "description": "Public fresher/entry-level hiring status and job links", "required": False},
    "funding": {"name": "funding", "label": "Funding & Investors", "description": "Public funding rounds, valuation, or investors", "required": False},
    "pricing": {"name": "pricing", "label": "Pricing", "description": "Public pricing tiers or plans", "required": False},
    "summary": {"name": "summary", "label": "Summary", "description": "Concise factual summary", "required": True},
}


def _slug_field(text: str) -> str:
    clean = re.sub(r"[^a-z0-9]+", "_", text.strip().lower()).strip("_")
    return clean[:64] or "custom_field"


def default_fields_for_objective(objective: str) -> list[dict[str, Any]]:
    low = objective.lower()
    if any(k in low for k in ("startup", "company", "companies", "firm", "vendor")):
        keys = ["name", "website", "location", "founders", "products", "contact_details"]
        if "ai" in low or "artificial intelligence" in low or "ml" in low:
            keys.insert(5, "ai_technologies")
        if "linkedin" in low:
            keys.append("linkedin_page")
        if "fresher" in low or "hiring" in low or "job" in low:
            keys.append("fresher_jobs")
        if "funding" in low or "investor" in low:
            keys.append("funding")
        return [dict(_COMMON_FIELD_CATALOG[k]) for k in keys if k in _COMMON_FIELD_CATALOG]
    if any(k in low for k in ("crm", "platform", "software", "tool", "competitor", "compare")):
        return [dict(_COMMON_FIELD_CATALOG[k]) for k in ("name", "website", "products", "pricing", "summary")]
    if any(k in low for k in ("paper", "academic", "arxiv", "research")):
        return [
            {"name": "name", "label": "Paper Title", "description": "Title of paper or study", "required": True},
            {"name": "website", "label": "Source URL", "description": "Direct paper or repository link", "required": True},
            {"name": "founders", "label": "Authors", "description": "Paper authors", "required": False},
            {"name": "summary", "label": "Key Findings", "description": "Core contribution and findings", "required": True},
        ]
    return [dict(_COMMON_FIELD_CATALOG[k]) for k in ("name", "website", "location", "products", "summary")]


def build_research_plan(
    *,
    objective: str,
    target_count: int = 20,
    scope: dict[str, Any] | None = None,
    fields: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Planning Agent: construct a validated structured research plan with sensible defaults."""
    resolved_scope = {
        "region": "",
        "official_only": False,
        "recent_only": False,
        "exclude_without_website": False,
        **(scope or {}),
    }
    low = objective.lower()
    if not resolved_scope.get("region"):
        for place in ("india", "chennai", "bangalore", "bengaluru", "hyderabad", "mumbai", "delhi", "pune", "usa", "europe"):
            if place in low:
                resolved_scope["region"] = place.title()
                break
    resolved_fields = list(fields) if fields else default_fields_for_objective(objective)
    # Sync explicit mentions inside objective into fields
    if "linkedin" in low and not any(f["name"] == "linkedin_page" for f in resolved_fields):
        resolved_fields.append(dict(_COMMON_FIELD_CATALOG["linkedin_page"]))
    if ("fresher" in low or "hiring" in low) and not any(f["name"] == "fresher_jobs" for f in resolved_fields):
        resolved_fields.append(dict(_COMMON_FIELD_CATALOG["fresher_jobs"]))
    if "funding" in low and not any(f["name"] == "funding" for f in resolved_fields):
        resolved_fields.append(dict(_COMMON_FIELD_CATALOG["funding"]))

    target = max(1, min(500, int(target_count)))
    source_strategy = {
        "prioritize_official_websites": True,
        "official_only": bool(resolved_scope.get("official_only")),
        "include_linkedin_discovery": any(f["name"] == "linkedin_page" for f in resolved_fields),
        "include_careers_discovery": any(f["name"] == "fresher_jobs" for f in resolved_fields),
        "include_uploaded_attachments": True,
    }
    verification_strategy = (
        "Cross-check primary entities and fields across official company websites and independent sources; "
        "flag single-source items as partially verified and surface conflicting values with source URLs."
    )
    est_queries = max(3, min(18, (target // 6) + 3))
    estimated_scope = f"~{est_queries} search queries, up to {min(60, target + 12)} web sources, target {target} records"
    return {
        "objective": objective.strip(),
        "target_count": target,
        "scope_json": resolved_scope,
        "fields_json": resolved_fields,
        "source_strategy_json": source_strategy,
        "verification_strategy": verification_strategy,
        "output_format": "structured_table",
        "estimated_scope": estimated_scope,
    }


def _extract_field_mentions(text: str) -> tuple[list[str], list[str]]:
    low = text.lower()
    add: list[str] = []
    remove: list[str] = []
    field_aliases = {
        "linkedin": "linkedin_page",
        "fresher": "fresher_jobs",
        "hiring": "fresher_jobs",
        "job": "fresher_jobs",
        "founder": "founders",
        "funding": "funding",
        "investor": "funding",
        "contact": "contact_details",
        "email": "contact_details",
        "product": "products",
        "service": "products",
        "ai tech": "ai_technologies",
        "technology": "ai_technologies",
        "technologies": "ai_technologies",
        "pricing": "pricing",
        "location": "location",
        "website": "website",
    }
    is_remove = bool(re.search(r"\b(remove|drop|exclude|omit|without)\b", low))
    for alias, canon in field_aliases.items():
        if alias in low:
            if is_remove and re.search(rf"\b(remove|drop|omit)\b[^\n]*\b{re.escape(alias)}", low):
                remove.append(canon)
            else:
                add.append(canon)
    return list(dict.fromkeys(add)), list(dict.fromkeys(remove))


async def run_intent_agent(
    *,
    message: str,
    collection: dict[str, Any],
    plan: dict[str, Any] | None,
    job: dict[str, Any] | None,
    records_count: int,
    history: list[dict[str, str]],
    model_name: str,
) -> dict[str, Any]:
    """Intent Agent: classify user utterance in full context using deterministic rules + local qwen3:8b."""
    msg = message.strip()
    low = msg.lower()
    is_job_running = bool(job and job.get("status") in {"running", "paused"})

    # 1. Explicit job control / exports / report commands
    if re.search(r"\b(cancel|stop|abort)\b.*\b(research|job|collection|run|this)\b", low) or low in {"cancel", "stop research"}:
        return {"intent": "cancel_job"}
    if re.search(r"\bpause\b", low) and is_job_running:
        return {"intent": "pause_job"}
    if re.search(r"\bresume\b", low) and job and job.get("status") == "paused":
        return {"intent": "resume_job"}
    if re.search(r"\bretry\b.*\b(failed|source|sources)\b", low):
        return {"intent": "retry_failed"}
    if re.search(r"\b(continue|find more|collect more|more results)\b", low) and (plan is not None or records_count > 0):
        return {"intent": "find_more"}

    if re.search(r"\b(export|download|generate)\b", low) and any(k in low for k in ("excel", "xlsx", "spreadsheet")):
        return {"intent": "export_data", "export_format": "xlsx"}
    if re.search(r"\b(export|download|generate)\b", low) and "pdf" in low:
        return {"intent": "export_data", "export_format": "pdf"}
    if re.search(r"\b(export|download|generate)\b", low) and "docx" in low:
        return {"intent": "export_data", "export_format": "docx"}
    if re.search(r"\b(export|download|generate)\b", low) and "csv" in low:
        return {"intent": "export_data", "export_format": "csv"}
    if re.search(r"\b(export|download|generate)\b", low) and "json" in low:
        return {"intent": "export_data", "export_format": "json"}

    if any(k in low for k in ("make the summary shorter", "add a comparison table", "include all sources", "highlight the top", "include limitations")) and (records_count > 0 or plan is not None):
        return {"intent": "refine_report"}
    if re.search(r"\b(generate|create|build)\b.*\breport\b", low):
        return {"intent": "generate_report"}

    # 2. Conversational confirmation to start research
    if re.fullmatch(r"(yes|yep|yeah|ok|okay|sure|go ahead|start|start it|start the research|proceed|run it|do it)[.! ]*", low) and plan is not None:
        return {"intent": "start_research"}

    # 3. Live interaction while a job is actively running
    if is_job_running:
        add_f, rem_f = _extract_field_mentions(msg)
        return {
            "intent": "live_instruction",
            "add_fields": add_f,
            "remove_fields": rem_f,
            "official_only": True if "official" in low else None,
            "location_focus": _extract_location(msg),
        }

    # 4. Results Q&A when records exist
    if records_count > 0 and (
        re.search(r"\b(which|compare|summarize|summary|show only|only show|explain|source for|verified|unverified|missing|most products|second one|first one|third one|fresher|findings)\b", low)
        or "?" in msg
    ):
        if any(k in low for k in ("verified", "verify", "source for")):
            return {"intent": "explain_verification", "target_record_hint": msg}
        if any(k in low for k in ("explain the", "second one", "first one", "third one")):
            return {"intent": "explain_record", "target_record_hint": msg}
        return {"intent": "analyze_results", "location_focus": _extract_location(msg)}

    # 5. Follow-up modification to an active plan
    if plan is not None:
        m_count = re.search(r"\b(\d{1,3})\b", msg)
        add_f, rem_f = _extract_field_mentions(msg)
        loc = _extract_location(msg)
        yes_and_start = bool(re.match(r"^(yes|yeah|ok|sure)\b", low)) and bool(add_f or rem_f or loc or m_count or "official" in low or "recent" in low)
        is_mod = bool(
            re.search(r"\b(add|include|also|remove|drop|focus on|only use|increase|make it|change|update|recent|official)\b", low)
            or yes_and_start
        )
        if is_mod:
            return {
                "intent": "modify_plan",
                "target_count": int(m_count.group(1)) if m_count else None,
                "add_fields": add_f,
                "remove_fields": rem_f,
                "location_focus": loc,
                "official_only": True if "only official" in low or "only use official" in low else None,
                "recent_only": True if "recent" in low else None,
                "start_too": bool(re.search(r"\band start\b", low)),
            }

    # 6. Ambiguous underspecified research request -> single crisp clarification
    if re.fullmatch(r"(research|collect|find|analyze)\s+(companies|startups|data|information|sources|things)[.!? ]*", low):
        return {
            "intent": "clarify_needed",
            "clarification_question": "What type of companies or topic should I focus on? For example, AI startups in India, cybersecurity vendors, or software companies hiring Java developers.",
        }

    # 7. New research instruction (with optional qwen3:8b semantic parse for rich objectives)
    m_num = re.search(r"\b(\d{1,3})\b", msg)
    target_num = int(m_num.group(1)) if m_num else 20
    if any(k in low for k in ("research", "collect", "find", "compare", "analyze", "company", "companies", "startup", "paper", "crm", "developer", "competitor")):
        return {
            "intent": "new_research",
            "objective": msg,
            "target_count": max(1, min(200, target_num)),
            "location_focus": _extract_location(msg),
        }

    # 8. Fall back to qwen3:8b classification + natural response
    parsed, _ = await structured_json_completion(
        system_prompt=(
            "You are Collect's Intent Agent. Classify the user message into JSON: "
            "{intent: one of [new_research, clarify_needed, modify_plan, start_research, analyze_results, general_chat], "
            "objective: string|null, target_count: int|null, clarification_question: string|null}."
        ),
        user_prompt=f"Active plan objective: {(plan or {}).get('objective', '')}\nUser message: {msg}",
        model_name=model_name,
        timeout=20.0,
    )
    if parsed and parsed.get("intent"):
        return parsed
    return {"intent": "new_research" if len(msg.split()) >= 4 else "general_chat", "objective": msg, "target_count": target_num}


def _extract_location(text: str) -> str | None:
    for city in ("Chennai", "Bangalore", "Bengaluru", "Hyderabad", "Mumbai", "Delhi", "Pune", "Kolkata", "Noida", "Gurugram", "India"):
        if re.search(rf"\b{re.escape(city)}\b", text, re.IGNORECASE):
            return city
    return None


def build_discovery_queries(plan: dict[str, Any]) -> list[str]:
    """Discovery Agent: synthesize high-signal web queries from objective, region, and fields."""
    objective = str(plan.get("objective") or "").strip()
    scope = plan.get("scope_json") or {}
    region = str(scope.get("region") or "").strip()
    fields = {f.get("name") for f in (plan.get("fields_json") or [])}
    target = int(plan.get("target_count") or 20)

    clean_obj = re.sub(r"^(collect information about|research|find|collect)\s+(\d+\s+)?", "", objective, flags=re.IGNORECASE).strip()
    base = f"{clean_obj} {region}".strip() if region and region.lower() not in clean_obj.lower() else (clean_obj or objective)
    queries = [
        base,
        f"{base} official website founders products",
        f"top {base} list directory",
    ]
    if "linkedin_page" in fields:
        queries.append(f"{base} site:linkedin.com/company")
    if "fresher_jobs" in fields:
        queries.append(f"{base} careers fresher jobs hiring")
    if "funding" in fields:
        queries.append(f"{base} funding investors")
    if target >= 30:
        queries.append(f"{base} startup directory 2025 2026")
    return list(dict.fromkeys(queries))[:7]


async def extract_records_from_source(
    *,
    source: dict[str, Any],
    fetched: dict[str, Any],
    plan: dict[str, Any],
    model_name: str,
    use_llm: bool = True,
) -> list[dict[str, Any]]:
    """Extraction Agent: extract structured entity records grounded strictly in fetched page content."""
    text = str(fetched.get("text") or source.get("content_excerpt") or "").strip()
    title = str(fetched.get("title") or source.get("title") or "").strip()
    url = str(fetched.get("url") or source.get("url") or "").strip()
    if not text and not title:
        return []

    fields = plan.get("fields_json") or []
    field_names = [f["name"] for f in fields]
    scope = plan.get("scope_json") or {}
    objective = str(plan.get("objective") or "")

    # Try local Ollama qwen3:8b structured extraction grounded in real source excerpt
    prompt_fields = ", ".join(f"{f['name']} ({f['label']})" for f in fields)
    llm_out: dict[str, Any] | None = None
    if use_llm and len(text) >= 120:
        llm_out, _ = await structured_json_completion(
            system_prompt=(
                "You are Collect's Extraction Agent. Extract ONLY factual entities and fields directly observed in the SOURCE TEXT below. "
                "Do NOT invent companies, founders, LinkedIn URLs, jobs, or emails that are not present in the source text or metadata. "
                "If a field is missing in the source text, return null or empty string for it. "
                "Return JSON: {\"records\": [{\"primary_name\": str, \"category\": str, \"location\": str, \"website_url\": str, "
                "\"fields\": {<field_name>: {\"value\": str|list|null, \"evidence\": str}}}]}"
            ),
            user_prompt=(
                f"OBJECTIVE: {objective}\nSCOPE: {scope}\nREQUIRED FIELDS: {prompt_fields}\n"
                f"SOURCE URL: {url}\nSOURCE TITLE: {title}\n"
                f"DETECTED LINKS: linkedin={fetched.get('linkedin_url') or 'none'}, careers={fetched.get('careers_url') or 'none'}, emails={fetched.get('emails') or []}\n"
                f"SOURCE TEXT:\n{text[:1200]}"
            ),
            model_name=model_name,
            timeout=10.0,
        )

    extracted_items: list[dict[str, Any]] = []
    if llm_out and isinstance(llm_out.get("records"), list):
        for item in llm_out["records"][:8]:
            if not isinstance(item, dict):
                continue
            pname = str(item.get("primary_name") or "").strip()
            if not pname or len(pname) < 2:
                continue
            raw_fields = item.get("fields") if isinstance(item.get("fields"), dict) else {}
            item_website = str(item.get("website_url") or (url if source.get("is_official") else "")).strip()
            normalized_fields: list[dict[str, Any]] = []
            for fspec in fields:
                fname = fspec["name"]
                fentry = raw_fields.get(fname)
                val = fentry.get("value") if isinstance(fentry, dict) else fentry
                ev = fentry.get("evidence") if isinstance(fentry, dict) else ""
                if fname == "linkedin_page" and not val and fetched.get("linkedin_url"):
                    val = fetched["linkedin_url"]
                    ev = f"Linked directly on {url}"
                if fname == "fresher_jobs" and not val and fetched.get("careers_url"):
                    val = f"Careers page found: {fetched['careers_url']}"
                    ev = f"Careers link extracted from {url}"
                if fname == "contact_details" and not val and fetched.get("emails"):
                    val = ", ".join(fetched["emails"])
                    ev = f"Public email extracted from {url}"
                if fname == "website" and not val and item_website:
                    val = item_website
                    ev = f"Discovered source URL {url}"
                normalized_fields.append(
                    {
                        "field_name": fname,
                        "field_label": fspec.get("label") or fname,
                        "value": val,
                        "evidence_excerpt": str(ev or text[:240]),
                        "source_id": source.get("id"),
                        "source_url": url,
                        "source_title": title,
                        "verification_status": "verified" if (source.get("is_official") and val not in (None, "", [])) else ("partially_verified" if val not in (None, "", []) else "unverified"),
                    }
                )
            extracted_items.append(
                {
                    "primary_name": pname,
                    "category": str(item.get("category") or "Entity"),
                    "location": str(item.get("location") or scope.get("region") or ""),
                    "website_url": item_website,
                    "fields": normalized_fields,
                }
            )

    if extracted_items:
        return extracted_items

    # Deterministic grounded fallback if Ollama is unreachable or returned non-JSON:
    # extract factual entity directly from official/fetched webpage metadata rather than dropping real data.
    host = (urlparse(url).hostname or "").replace("www.", "")
    clean_title = re.split(r"\s[-|–—:]\s", title)[0].strip() if title else host
    if not clean_title or len(clean_title) < 2:
        return []
    fallback_fields: list[dict[str, Any]] = []
    for fspec in fields:
        fname = fspec["name"]
        val: Any = None
        ev = ""
        if fname == "name":
            val = clean_title
            ev = f"Page title: {title}"
        elif fname == "website":
            val = url if source.get("is_official") else ""
            ev = f"Source URL: {url}"
        elif fname == "linkedin_page" and fetched.get("linkedin_url"):
            val = fetched["linkedin_url"]
            ev = f"LinkedIn URL discovered on {url}"
        elif fname == "fresher_jobs" and fetched.get("careers_url"):
            val = f"Careers page: {fetched['careers_url']}"
            ev = f"Careers link discovered on {url}"
        elif fname == "contact_details" and fetched.get("emails"):
            val = ", ".join(fetched["emails"])
            ev = f"Public email found on {url}"
        elif fname == "summary":
            val = str(fetched.get("meta_desc") or text[:240]).strip()
            ev = f"Meta/excerpt from {url}"
        elif fname == "location" and scope.get("region") and scope["region"].lower() in text.lower():
            val = scope["region"]
            ev = f"Mentioned in source text at {url}"
        fallback_fields.append(
            {
                "field_name": fname,
                "field_label": fspec.get("label") or fname,
                "value": val,
                "evidence_excerpt": ev or text[:200],
                "source_id": source.get("id"),
                "source_url": url,
                "source_title": title,
                "verification_status": "verified" if (source.get("is_official") and val not in (None, "", [])) else "unverified",
            }
        )
    if "name" not in field_names and not any(f.get("value") for f in fallback_fields):
        return []
    return [
        {
            "primary_name": clean_title,
            "category": "Research Entity",
            "location": str(scope.get("region") or ""),
            "website_url": url if source.get("is_official") else "",
            "fields": fallback_fields,
        }
    ]


def verify_record_payload(record: dict[str, Any], *, is_official_source: bool) -> tuple[str, str, float, list[str], dict[str, Any]]:
    """Verification Agent: evaluate evidence coverage, missing fields, and explain verification status."""
    fields = record.get("fields") or []
    total = len(fields)
    populated = [f for f in fields if f.get("value") not in (None, "", [])]
    missing = [f["field_name"] for f in fields if f.get("value") in (None, "", [])]
    verified_count = sum(1 for f in populated if f.get("verification_status") == "verified" or is_official_source)
    conflicts = [f["field_name"] for f in fields if f.get("conflicting_values_json")]

    if conflicts:
        status = "conflicting"
    elif total > 0 and verified_count >= max(1, (len(populated) + 1) // 2) and is_official_source:
        status = "verified"
    elif populated:
        status = "partially_verified"
    else:
        status = "unverified"

    confidence = round(len(populated) / max(1, total) * (0.95 if is_official_source else 0.72), 2)
    source_note = "official website/primary source" if is_official_source else "secondary/discovery source"
    explanation = (
        f"Marked '{status}' ({verified_count}/{total} fields corroborated from {source_note}; "
        f"{len(missing)} missing field(s): {', '.join(missing) if missing else 'none'})."
    )
    return status, explanation, confidence, missing, {
        "verified_fields_count": verified_count,
        "total_fields_count": total,
        "conflicts": conflicts,
        "explanation": explanation,
    }


def _find_ordinal_index(text: str) -> int | None:
    low = text.lower()
    for word, idx in _ORDINAL_WORDS.items():
        if re.search(rf"\b{re.escape(word)}\b", low):
            return idx - 1
    return None


async def answer_results_query(
    *,
    question: str,
    collection: dict[str, Any],
    records: list[dict[str, Any]],
    sources: list[dict[str, Any]],
    model_name: str,
) -> tuple[str, list[dict[str, Any]], dict[str, Any]]:
    """Analysis Agent: answer natural-language analytical queries strictly from stored records."""
    if not records:
        return "No records have been collected yet for this research collection. Start research first so I can analyze real records.", [], {}

    low = question.lower()
    citations: list[dict[str, Any]] = []
    ui_action: dict[str, Any] = {}

    # Ordinal reference ("Explain the second one", "source for founder information")
    ord_idx = _find_ordinal_index(low)
    if ord_idx is not None and 0 <= ord_idx < len(records):
        rec = records[ord_idx]
        lines = [f"**Record #{ord_idx + 1}: {rec['primary_name']}** ({rec['verification_status']})"]
        for f in rec.get("fields") or []:
            val = f.get("value")
            src = f.get("source_url") or ""
            if val not in (None, "", []):
                lines.append(f"- **{f['field_label']}**: {val} *(source: {src or 'N/A'})*")
                if src:
                    citations.append({"record_id": rec["id"], "name": rec["primary_name"], "url": src})
            else:
                lines.append(f"- **{f['field_label']}**: Missing / not verified in discovered sources")
        lines.append(f"\nVerification reasoning: {rec.get('verification_summary') or 'Checked against fetched sources.'}")
        ui_action = {"type": "open_record", "record_id": rec["id"]}
        return "\n".join(lines), citations[:8], ui_action

    # Filter query ("Show only Chennai companies")
    loc = _extract_location(question)
    if loc and any(k in low for k in ("show only", "only show", "filter", "companies in", "records in")):
        matched = [r for r in records if loc.lower() in (r.get("location") or "").lower() or loc.lower() in str(r.get("field_map") or {}).lower()]
        ui_action = {"type": "apply_filter", "filters": {"location": loc}}
        if not matched:
            return f"Filtered the table to **{loc}**. 0 collected records currently match '{loc}'.", [], ui_action
        bullets = [f"- **{r['primary_name']}** — {r.get('website_url') or 'No URL'} ({r['verification_status']})" for r in matched[:15]]
        return f"Found **{len(matched)}** record(s) matching **{loc}** (table filter applied):\n" + "\n".join(bullets), [{"record_id": r["id"], "name": r["primary_name"], "url": r.get("website_url")} for r in matched[:5]], ui_action

    # Missing fields / unverified query
    if "missing" in low or "could not be verified" in low or "unverified" in low:
        target_field = None
        for f_alias in ("founder", "linkedin", "fresher", "website", "contact", "funding"):
            if f_alias in low:
                target_field = f_alias
                break
        matched = []
        for r in records:
            missing_list = [str(x).lower() for x in (r.get("missing_fields_json") or [])]
            if target_field:
                if any(target_field in m for m in missing_list):
                    matched.append(r)
            elif missing_list or r.get("verification_status") in {"unverified", "partially_verified"}:
                matched.append(r)
        lines = [f"Found **{len(matched)}** record(s) with missing or unverified details:"]
        for r in matched[:15]:
            lines.append(f"- **{r['primary_name']}**: missing `{', '.join(r.get('missing_fields_json') or ['none'])}` (status: {r['verification_status']})")
        return "\n".join(lines), [], {"type": "apply_filter", "filters": {"verification": "partially_verified"} if not target_field else {}}

    # Fresher hiring query
    if "fresher" in low or "hiring" in low:
        matched = [r for r in records if (r.get("field_map") or {}).get("fresher_jobs") not in (None, "", [])]
        ui_action = {"type": "apply_filter", "filters": {"has_field": "fresher_jobs"}}
        if not matched:
            return "None of the currently verified records explicitly listed fresher job openings in their fetched pages.", [], ui_action
        lines = [f"**{len(matched)}** record(s) have fresher/careers job information:"]
        for r in matched[:15]:
            lines.append(f"- **{r['primary_name']}**: {(r.get('field_map') or {}).get('fresher_jobs')}")
            if r.get("website_url"):
                citations.append({"record_id": r["id"], "name": r["primary_name"], "url": r["website_url"]})
        return "\n".join(lines), citations[:8], ui_action

    # Verification / founder source explanation
    if "source for" in low or "how you verified" in low or "verified" in low:
        mentioned = next((r for r in records if r["primary_name"].lower() in low), records[0])
        lines = [f"**Verification & Source Trace for {mentioned['primary_name']}:**", f"{mentioned.get('verification_summary') or ''}"]
        for f in mentioned.get("fields") or []:
            if f.get("source_url"):
                lines.append(f"- **{f['field_label']}**: `{f.get('value') or 'Missing'}` — Source: {f['source_url']} (Evidence: \"{str(f.get('evidence_excerpt') or '')[:140]}\")")
                citations.append({"record_id": mentioned["id"], "name": mentioned["primary_name"], "url": f["source_url"]})
        return "\n".join(lines), citations[:8], {"type": "open_record", "record_id": mentioned["id"]}

    # Most products / compare / summarize -> Grounded LLM synthesis over real records
    compact_records = [
        {
            "name": r["primary_name"],
            "location": r.get("location"),
            "website": r.get("website_url"),
            "verification": r.get("verification_status"),
            "fields": r.get("field_map") or {},
        }
        for r in records[:25]
    ]
    llm_reply, err = await chat_completion(
        system_prompt=(
            "You are Collect's Analysis Agent. Answer strictly using the JSON records below from the database. "
            "Never invent companies, metrics, or facts not present in the dataset."
        ),
        user_prompt=f"QUESTION: {question}\nTOTAL RECORDS: {len(records)} | TOTAL SOURCES: {len(sources)}\nRECORDS JSON:\n{compact_records}",
        model_name=model_name,
        timeout=30.0,
    )
    if llm_reply and not err:
        return llm_reply, [{"record_id": r["id"], "name": r["primary_name"], "url": r.get("website_url")} for r in records[:5] if r.get("website_url")], {}

    # Deterministic fallback summary
    verified = sum(1 for r in records if r.get("verification_status") == "verified")
    partial = sum(1 for r in records if r.get("verification_status") == "partially_verified")
    summary_lines = [
        f"Summary of **{collection['title']}** ({len(records)} records collected from {len(sources)} sources):",
        f"- Verified: **{verified}** | Partially verified: **{partial}**",
        "- Top records:",
        *[f"  - **{r['primary_name']}** ({r.get('location') or 'Unspecified'}) — {r.get('website_url') or 'No URL'}" for r in records[:10]],
    ]
    return "\n".join(summary_lines), [], {}


def build_structured_report(
    *,
    collection: dict[str, Any],
    plan: dict[str, Any] | None,
    records: list[dict[str, Any]],
    sources: list[dict[str, Any]],
    config: dict[str, Any],
) -> tuple[dict[str, Any], str]:
    """Reporting Agent: assemble the complete 12-section report strictly from real stored data."""
    total_rec = len(records)
    verified = [r for r in records if r.get("verification_status") == "verified"]
    partial = [r for r in records if r.get("verification_status") == "partially_verified"]
    conflicting = [r for r in records if r.get("verification_status") == "conflicting"]
    failed_sources = [s for s in sources if s.get("status") == "failed"]
    official_sources = [s for s in sources if s.get("is_official")]

    missing_counter: dict[str, int] = {}
    for r in records:
        for m in r.get("missing_fields_json") or []:
            missing_counter[m] = missing_counter.get(m, 0) + 1

    limit_findings = int(config.get("top_findings_limit") or 5)
    findings = [
        f"Collected {total_rec} unique structured record(s) from {len(sources)} discovered source(s) ({len(official_sources)} official).",
        f"Verification coverage: {len(verified)} fully verified, {len(partial)} partially verified, {len(conflicting)} with source conflicts.",
    ]
    if missing_counter:
        top_missing = ", ".join(f"{k} ({v})" for k, v in sorted(missing_counter.items(), key=lambda x: -x[1])[:4])
        findings.append(f"Most frequently unavailable public fields: {top_missing}.")
    if failed_sources:
        findings.append(f"{len(failed_sources)} source(s) failed or blocked automated retrieval and were recorded under Failed Sources.")
    if records:
        locs = [r.get("location") for r in records if r.get("location")]
        if locs:
            findings.append(f"Primary geographic mentions observed: {', '.join(list(dict.fromkeys(locs))[:6])}.")
    findings = findings[:limit_findings]

    summary_mode = str(config.get("summary_length") or "standard")
    if summary_mode == "short":
        exec_summary = f"Research on '{collection['title']}' yielded {total_rec} records ({len(verified)} verified) across {len(sources)} real sources."
    else:
        exec_summary = (
            f"This report presents structured intelligence collected for '{collection['title']}'. "
            f"Collect discovered {len(sources)} real sources ({len(official_sources)} official sites), extracted {total_rec} "
            f"deduplicated records, verified {len(verified)} fully and {len(partial)} partially, and logged {len(failed_sources)} failed fetches."
        )

    comparisons = []
    if config.get("include_comparison", True):
        for r in records[:15]:
            fmap = r.get("field_map") or {}
            comparisons.append(
                {
                    "name": r.get("primary_name"),
                    "location": r.get("location") or "—",
                    "website": r.get("website_url") or "—",
                    "verification": r.get("verification_status"),
                    "products": fmap.get("products") or "—",
                    "fresher_jobs": fmap.get("fresher_jobs") or "—",
                }
            )

    sources_block = (
        [{"title": s.get("title"), "url": s.get("url"), "type": s.get("source_type"), "official": s.get("is_official"), "status": s.get("status")} for s in sources[:80]]
        if config.get("include_sources", True)
        else []
    )
    limitations = (
        [
            "Only publicly accessible webpages retrieved during execution are reflected; login-walled portals (such as authenticated LinkedIn pages) cannot be scraped directly.",
            f"{len(failed_sources)} URL(s) timed out, blocked requests, or returned HTTP errors.",
            "Missing fields indicate information not published on the fetched pages rather than guessed data.",
        ]
        if config.get("include_limitations", True)
        else []
    )

    report_json = {
        "objective": (plan or {}).get("objective") or collection.get("objective") or collection.get("title"),
        "scope": (plan or {}).get("scope_json") or {},
        "methodology": (
            "Multi-agent workflow (Intent -> Planning -> Discovery -> Extraction -> Verification -> "
            "Organization -> Analysis -> Reporting) backed by real web search, HTTP extraction, "
            "and cross-source corroboration via local qwen3:8b."
        ),
        "sources": sources_block,
        "executive_summary": exec_summary,
        "main_findings": findings,
        "detailed_results": [
            {
                "name": r["primary_name"],
                "location": r.get("location"),
                "website": r.get("website_url"),
                "verification_status": r.get("verification_status"),
                "fields": r.get("field_map") or {},
            }
            for r in records
        ],
        "comparisons": comparisons,
        "verification_results": {
            "total": total_rec,
            "verified": len(verified),
            "partially_verified": len(partial),
            "conflicting": len(conflicting),
            "failed_sources": len(failed_sources),
        },
        "missing_information": missing_counter,
        "limitations": limitations,
        "references": [s.get("url") for s in sources if s.get("status") == "fetched"][:50],
        "generated_at": datetime.now(UTC).isoformat(),
    }

    md_parts = [
        f"# {collection.get('title')}",
        f"## 1. Research Objective\n{report_json['objective']}",
        f"## 2. Scope\n```json\n{report_json['scope']}\n```",
        f"## 3. Methodology\n{report_json['methodology']}",
        f"## 4. Sources Overview\nTotal discovered: {len(sources)} | Official: {len(official_sources)} | Failed: {len(failed_sources)}",
        f"## 5. Executive Summary\n{exec_summary}",
        "## 6. Main Findings\n" + "\n".join(f"- {f}" for f in findings),
        "## 7. Detailed Results\n"
        + ("\n".join(f"- **{r['primary_name']}** ({r.get('verification_status')}) — {r.get('website_url') or 'No URL'}" for r in records[:40]) or "No records collected yet."),
        "## 8. Comparisons\n"
        + (
            "| Name | Location | Verification | Website |\n|---|---|---|---|\n"
            + "\n".join(f"| {c['name']} | {c['location']} | {c['verification']} | {c['website']} |" for c in comparisons)
            if comparisons
            else "Comparison omitted by report configuration."
        ),
        f"## 9. Verification Results\nVerified: {len(verified)} | Partially Verified: {len(partial)} | Conflicting: {len(conflicting)}",
        f"## 10. Missing Information\n{missing_counter or 'None'}",
        "## 11. Limitations\n" + ("\n".join(f"- {lim}" for lim in limitations) if limitations else "None listed."),
        "## 12. References\n" + ("\n".join(f"- {u}" for u in report_json["references"][:30]) or "No fetched references yet."),
    ]
    return report_json, "\n\n".join(md_parts)
