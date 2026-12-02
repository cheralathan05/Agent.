"""AI Software Architect, dynamic conversation engine, advisor, and planner."""

from __future__ import annotations

import re
from typing import Any

INTEGRATION_CATALOG: dict[str, dict[str, Any]] = {
    "ollama": {
        "display_name": "Ollama (Local LLM)",
        "reason": "Powers local private LLM chat, streaming responses, and autonomous text generation without cloud token fees.",
        "docs_url": "https://github.com/ollama/ollama/blob/main/docs/api.md",
        "key_portal_url": "http://127.0.0.1:11434",
        "env_var_name": "OLLAMA_BASE_URL",
    },
    "openai": {
        "display_name": "OpenAI API",
        "reason": "Provides GPT reasoning, embeddings, and multimodal completions for AI assistants and RAG pipelines.",
        "docs_url": "https://platform.openai.com/docs/api-reference",
        "key_portal_url": "https://platform.openai.com/api-keys",
        "env_var_name": "OPENAI_API_KEY",
    },
    "anthropic": {
        "display_name": "Anthropic Claude API",
        "reason": "Provides Claude models for high-accuracy writing, analysis, and assistant workflows.",
        "docs_url": "https://docs.anthropic.com/en/api/getting-started",
        "key_portal_url": "https://console.anthropic.com/settings/keys",
        "env_var_name": "ANTHROPIC_API_KEY",
    },
    "gemini": {
        "display_name": "Google Gemini API",
        "reason": "Enables Gemini multimodal generation and long-context document understanding.",
        "docs_url": "https://ai.google.dev/gemini-api/docs",
        "key_portal_url": "https://aistudio.google.com/apikey",
        "env_var_name": "GEMINI_API_KEY",
    },
    "stripe": {
        "display_name": "Stripe Payments",
        "reason": "Processes card payments, checkout sessions, and recurring SaaS subscriptions securely.",
        "docs_url": "https://stripe.com/docs/api",
        "key_portal_url": "https://dashboard.stripe.com/apikeys",
        "env_var_name": "STRIPE_SECRET_KEY",
    },
    "razorpay": {
        "display_name": "Razorpay Payments",
        "reason": "Processes UPI, cards, netbanking, and Indian INR checkouts and order webhooks.",
        "docs_url": "https://razorpay.com/docs/api/",
        "key_portal_url": "https://dashboard.razorpay.com/app/keys",
        "env_var_name": "RAZORPAY_KEY_ID",
    },
    "paypal": {
        "display_name": "PayPal Checkout",
        "reason": "Supports PayPal wallet checkout and international buyer protection.",
        "docs_url": "https://developer.paypal.com/api/rest/",
        "key_portal_url": "https://developer.paypal.com/dashboard/applications",
        "env_var_name": "PAYPAL_CLIENT_SECRET",
    },
    "resend": {
        "display_name": "Resend Email",
        "reason": "Delivers transactional emails such as account verification, password reset, and booking receipts.",
        "docs_url": "https://resend.com/docs/api-reference/introduction",
        "key_portal_url": "https://resend.com/api-keys",
        "env_var_name": "RESEND_API_KEY",
    },
    "sendgrid": {
        "display_name": "SendGrid Email",
        "reason": "Handles high-volume transactional notifications and email templates.",
        "docs_url": "https://www.twilio.com/docs/sendgrid/api-reference",
        "key_portal_url": "https://app.sendgrid.com/settings/api_keys",
        "env_var_name": "SENDGRID_API_KEY",
    },
    "cloudinary": {
        "display_name": "Cloudinary Media",
        "reason": "Hosts and transforms uploaded product images, avatars, and media assets.",
        "docs_url": "https://cloudinary.com/documentation/image_upload_api_reference",
        "key_portal_url": "https://console.cloudinary.com/settings/api-keys",
        "env_var_name": "CLOUDINARY_URL",
    },
    "aws": {
        "display_name": "AWS S3 Storage",
        "reason": "Stores uploaded documents, exports, and user attachments in cloud object storage.",
        "docs_url": "https://docs.aws.amazon.com/AmazonS3/latest/API/Welcome.html",
        "key_portal_url": "https://console.aws.amazon.com/iam/",
        "env_var_name": "AWS_ACCESS_KEY_ID",
    },
    "google_maps": {
        "display_name": "Google Maps Platform",
        "reason": "Powers interactive location search, store locators, and delivery address autocomplete.",
        "docs_url": "https://developers.google.com/maps/documentation",
        "key_portal_url": "https://console.cloud.google.com/google/maps-apis/credentials",
        "env_var_name": "GOOGLE_MAPS_API_KEY",
    },
}

CATEGORY_PROFILES: dict[str, dict[str, Any]] = {
    "ai_chatbot": {
        "label": "AI Chatbot & Knowledge Assistant",
        "summary": "Conversational AI workspace with persistent threads, model routing, document/knowledge upload, streaming replies, and session management.",
        "default_features": [
            "Multi-turn AI chat conversations & history",
            "Streaming token responses",
            "Document & knowledge base upload (RAG context)",
            "System persona & model selector",
            "User authentication & saved sessions",
        ],
        "recommended_features": [
            "Conversation export (Markdown / JSON)",
            "Prompt template library",
            "Voice input & response copy",
        ],
        "integrations": ["ollama", "openai"],
        "entities": ["conversations", "messages", "knowledge_documents"],
    },
    "ecommerce": {
        "label": "E-Commerce Storefront & Order Platform",
        "summary": "Full online store where customers browse products, filter categories, manage cart & wishlist, checkout, and track order statuses.",
        "default_features": [
            "Product catalog with search & category filters",
            "Shopping cart & persistent wishlist",
            "Checkout flow & order tracking",
            "Inventory management & admin product dashboard",
            "Customer accounts & order history",
        ],
        "recommended_features": [
            "Discount coupon codes",
            "Product reviews & ratings",
            "CSV/JSON order export",
        ],
        "integrations": ["stripe", "cloudinary", "resend"],
        "entities": ["products", "cart_items", "orders"],
    },
    "crm": {
        "label": "CRM & Sales Pipeline",
        "summary": "Customer relationship platform for managing leads, companies, visual deal pipeline stages, follow-up tasks, activities, and revenue analytics.",
        "default_features": [
            "Lead & customer directory with search",
            "Visual sales pipeline stages (New -> Qualified -> Won)",
            "Follow-up tasks & activity timeline",
            "Conversion & revenue analytics dashboard",
            "Role-based team access control",
        ],
        "recommended_features": [
            "CSV import/export of contacts",
            "Automated email follow-up reminders",
            "Custom deal tags & notes",
        ],
        "integrations": ["resend"],
        "entities": ["leads", "deals", "activities"],
    },
    "project_management": {
        "label": "Project Management & Issue Tracker",
        "summary": "Collaborative project workspace with boards, sprints/milestones, task priorities, assignees, status workflows, and team analytics.",
        "default_features": [
            "Projects & milestones management",
            "Interactive Kanban board & task statuses",
            "Priority levels, deadlines & assignments",
            "Activity comments & progress analytics",
            "Protected user workspaces",
        ],
        "recommended_features": [
            "Task time tracking logs",
            "Subtasks & checklists",
            "Export project summary report",
        ],
        "integrations": ["resend"],
        "entities": ["workspaces", "tasks", "comments"],
    },
    "social_media": {
        "label": "Social & Community Platform",
        "summary": "Community application featuring posts/feed, likes, comments, user profiles, follow relationships, and moderation controls.",
        "default_features": [
            "Interactive feed with create post & rich tags",
            "Likes, bookmarks & threaded comments",
            "User profiles & follow/following graph",
            "Search & trending topics",
            "Account authentication & role moderation",
        ],
        "recommended_features": [
            "Real-time notifications feed",
            "Image media uploads",
            "Content reporting queue",
        ],
        "integrations": ["cloudinary"],
        "entities": ["posts", "comments", "follows"],
    },
    "saas_dashboard": {
        "label": "SaaS Platform & Analytics Dashboard",
        "summary": "Multi-tenant SaaS portal with live KPI telemetry, usage billing plans, API key management, team workspace, and audit logs.",
        "default_features": [
            "Interactive metrics & KPI analytics overview",
            "Subscription plans & billing workspace",
            "User & API key management",
            "Audit event log & CSV export",
            "Role-based access (Admin / Member)",
        ],
        "recommended_features": [
            "Webhook endpoint tester",
            "Custom dashboard date filters",
            "Email alert thresholds",
        ],
        "integrations": ["stripe", "resend"],
        "entities": ["subscriptions", "api_keys", "metrics_events"],
    },
    "booking": {
        "label": "Appointment & Booking System",
        "summary": "Scheduling platform allowing clients to browse services/slots, reserve appointments, receive confirmations, and manage calendars.",
        "default_features": [
            "Service catalog with durations & pricing",
            "Interactive time-slot availability & booking",
            "Customer & provider appointment dashboard",
            "Booking status workflow (Confirmed / Cancelled)",
            "Email confirmation & reminder readiness",
        ],
        "recommended_features": [
            "Calendar iCal (.ics) download",
            "Buffer time & blackout dates",
            "Online prepayment support",
        ],
        "integrations": ["resend", "stripe", "google_maps"],
        "entities": ["services", "bookings", "availability_slots"],
    },
    "education": {
        "label": "Learning & Course Platform",
        "summary": "Online learning platform with structured courses, lessons, student enrollments, quizzes, progress tracking, and instructor management.",
        "default_features": [
            "Course catalog & curriculum lessons",
            "Student enrollment & lesson progress tracking",
            "Interactive module quizzes & scoring",
            "Instructor course creator dashboard",
            "Role-based Student / Instructor auth",
        ],
        "recommended_features": [
            "Completion certificates",
            "Lesson notes & Q&A discussions",
            "Resource file downloads",
        ],
        "integrations": ["cloudinary", "stripe"],
        "entities": ["courses", "lessons", "enrollments"],
    },
    "portfolio": {
        "label": "Portfolio & Studio Showcase",
        "summary": "Editorial portfolio site highlighting projects, case studies, skills, testimonials, and an authenticated CMS & contact inbox.",
        "default_features": [
            "Case study & project showcase gallery",
            "Skills, experience timeline & services",
            "Contact inquiry form backed by database inbox",
            "Admin CMS panel to add/edit projects",
            "SEO metadata & responsive editorial layout",
        ],
        "recommended_features": [
            "Blog / writing journal",
            "Resume PDF link",
            "Dark/light theme toggle",
        ],
        "integrations": ["resend"],
        "entities": ["showcase_items", "inquiries", "posts"],
    },
    "custom": {
        "label": "Custom Full-Stack Web Application",
        "summary": "Tailored full-stack application with custom domain records, interactive search/CRUD workflows, authentication, and analytics.",
        "default_features": [
            "Custom structured domain records & CRUD dashboard",
            "Real-time search, filtering & status workflow",
            "Authentication & role-based protection",
            "Analytics overview & CSV/JSON export",
            "Responsive navigation & settings portal",
        ],
        "recommended_features": [
            "Activity audit history",
            "External webhook / API key support",
        ],
        "integrations": [],
        "entities": ["items", "activities", "settings"],
    },
}

DEFAULT_DESIGN_SYSTEM: dict[str, Any] = {
    "primary_color": "#ffffff",
    "secondary_color": "#14161b",
    "accent_color": "#38bdf8",
    "background_color": "#08090c",
    "mode": "dark",
    "font_family": "Inter, system-ui, sans-serif",
    "border_style": "subtle",
    "layout": "sidebar",
    "navigation_style": "top_and_side",
    "animation_style": "crisp",
}

DEFAULT_TECH_STACK: dict[str, Any] = {
    "frontend_framework": "Next.js + React",
    "language": "TypeScript",
    "styling": "Tailwind CSS",
    "component_library": "Radix / Custom UI",
    "backend_framework": "FastAPI",
    "api_style": "REST API",
    "realtime": "Server-Sent Events (SSE)",
    "database": "SQLite",
    "orm": "SQLAlchemy / Native SQL",
    "authentication": ["Email & Password", "Role-based Permissions"],
    "deployment": "Docker + Local Isolated Preview",
}


def slugify_name(text: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return (slug or "generated-app")[:64]


def detect_category(prompt: str) -> str:
    low = prompt.lower()
    if any(k in low for k in ("chatbot", "chat bot", "rag", "ai assistant", "llm chat", "knowledge assistant")):
        return "ai_chatbot"
    if any(k in low for k in ("e-commerce", "ecommerce", "shop", "store", "cart", "checkout", "marketplace", "products")):
        return "ecommerce"
    if any(k in low for k in ("crm", "sales pipeline", "leads", "customer relationship", "deals")):
        return "crm"
    if any(k in low for k in ("project management", "kanban", "issue tracker", "sprint", "jira", "trello", "task board")):
        return "project_management"
    if any(k in low for k in ("social media", "community", "feed", "followers", "social network")):
        return "social_media"
    if any(k in low for k in ("saas", "analytics dashboard", "subscription", "billing", "multi-tenant")):
        return "saas_dashboard"
    if any(k in low for k in ("booking", "appointment", "reservation", "clinic", "salon", "calendar schedule")):
        return "booking"
    if any(k in low for k in ("course", "education", "lms", "learning", "students", "academy", "quiz")):
        return "education"
    if any(k in low for k in ("portfolio", "personal site", "agency showcase", "resume website")):
        return "portfolio"
    return "custom"


def detect_required_integrations(prompt: str, category: str, features: list[str] | None = None) -> list[dict[str, Any]]:
    combined = (prompt + " " + " ".join(features or [])).lower()
    chosen: list[str] = []
    for key in INTEGRATION_CATALOG:
        if key in combined or key.replace("_", " ") in combined:
            chosen.append(key)
    for prof_key in CATEGORY_PROFILES.get(category, CATEGORY_PROFILES["custom"])["integrations"]:
        if prof_key not in chosen:
            chosen.append(prof_key)
    if any(k in combined for k in ("payment", "stripe", "checkout", "subscription")) and "stripe" not in chosen:
        chosen.append("stripe")
    if any(k in combined for k in ("upi", "inr", "razorpay")) and "razorpay" not in chosen:
        chosen.append("razorpay")
    if any(k in combined for k in ("map", "location", "address", "delivery")) and "google_maps" not in chosen:
        chosen.append("google_maps")
    if any(k in combined for k in ("email", "otp", "password recovery", "notification")) and "resend" not in chosen:
        chosen.append("resend")

    out: list[dict[str, Any]] = []
    for idx, prov in enumerate(chosen[:6]):
        meta = INTEGRATION_CATALOG[prov]
        out.append({
            "provider": prov,
            "display_name": meta["display_name"],
            "reason": meta["reason"],
            "docs_url": meta["docs_url"],
            "key_portal_url": meta["key_portal_url"],
            "env_var_name": meta["env_var_name"],
            "required": prov in {"ollama", "openai"} and category == "ai_chatbot" and idx == 0,
        })
    return out


def derive_project_name(prompt: str, category: str) -> str:
    clean = re.sub(r"^(build|create|make|design|develop)\s+(me\s+)?(a|an|the)?\s*", "", prompt.strip(), flags=re.IGNORECASE)
    words = [w for w in re.split(r"\s+", clean) if w][:5]
    if words:
        candidate = " ".join(words).rstrip(".,!?:;")
        if len(candidate) >= 4:
            return candidate[:60].title()
    return CATEGORY_PROFILES.get(category, CATEGORY_PROFILES["custom"])["label"]


def initial_project_spec(prompt: str, name: str | None = None, model_name: str = "qwen3:8b") -> dict[str, Any]:
    category = detect_category(prompt)
    profile = CATEGORY_PROFILES.get(category, CATEGORY_PROFILES["custom"])
    proj_name = (name or "").strip() or derive_project_name(prompt, category)
    features = list(profile["default_features"])

    low = prompt.lower()
    tech_stack = dict(DEFAULT_TECH_STACK)
    if "node" in low or "express" in low:
        tech_stack["backend_framework"] = "Node.js + Express"
    elif "django" in low:
        tech_stack["backend_framework"] = "Django"
    elif "vue" in low:
        tech_stack["frontend_framework"] = "Vue"
    elif "svelte" in low:
        tech_stack["frontend_framework"] = "Svelte"
    elif "postgres" in low:
        tech_stack["database"] = "PostgreSQL"

    design = dict(DEFAULT_DESIGN_SYSTEM)
    if "light mode" in low or "white background" in low:
        design["mode"] = "light"
        design["background_color"] = "#fafafa"
        design["primary_color"] = "#111827"
        design["secondary_color"] = "#f3f4f6"
    if "purple" in low:
        design["accent_color"] = "#a855f7"
    elif "emerald" in low or "green" in low:
        design["accent_color"] = "#10b981"

    requirements = {
        "overview": profile["summary"],
        "purpose": prompt.strip(),
        "target_audience": "General end users and administrators",
        "features": features,
        "recommended_missing": list(profile["recommended_features"]),
        "custom_features": [],
    }
    integrations = detect_required_integrations(prompt, category, features)
    return {
        "name": proj_name,
        "slug": slugify_name(proj_name),
        "description": profile["summary"],
        "category": category,
        "model_name": model_name,
        "requirements_json": requirements,
        "tech_stack_json": tech_stack,
        "design_system_json": design,
        "integrations": integrations,
    }


def _next_unanswered_question(
    *,
    category: str,
    requirements: dict[str, Any],
    tech_stack: dict[str, Any],
    design_system: dict[str, Any],
    answered_keys: set[str],
    integrations: list[dict[str, Any]],
) -> tuple[str, dict[str, Any] | None]:
    """Select the next adaptive question group based on category & prior answers."""
    profile = CATEGORY_PROFILES.get(category, CATEGORY_PROFILES["custom"])

    if "audience_and_scope" not in answered_keys:
        card = {
            "key": "audience_and_scope",
            "title": "Core Audience & Must-Have Workflows",
            "explanation": "Confirm who will use this app and whether you want our recommended features plus any extra capabilities.",
            "multi_select": True,
            "allow_decide": True,
            "allow_skip": True,
            "allow_custom": True,
            "options": [
                {"value": f, "label": f, "recommended": idx < 2}
                for idx, f in enumerate(profile["recommended_features"])
            ]
            + [{"value": "Full recommended suite", "label": "Use full recommended feature suite", "recommended": True}],
        }
        msg = (
            f"I understand. We're building **{requirements.get('overview') or profile['summary']}**.\n\n"
            "I'd like to confirm a few tailored details before generating your architecture. "
            "First, which optional capabilities should I include alongside the core workflows?"
        )
        return msg, card

    if "auth_requirements" not in answered_keys:
        card = {
            "key": "auth_requirements",
            "title": "Authentication & Access Control",
            "explanation": "Choose how users sign in and whether admin/role permissions should be generated.",
            "multi_select": True,
            "allow_decide": True,
            "allow_skip": True,
            "allow_custom": True,
            "options": [
                {"value": "Email & Password + Role Permissions", "label": "Email & Password + Role Permissions", "recommended": True},
                {"value": "Password Recovery & Email Verification", "label": "Password Recovery & Reset Flow", "recommended": True},
                {"value": "Google OAuth Ready", "label": "Google Login Ready"},
                {"value": "Admin Portal Access", "label": "Dedicated Admin Account & Dashboard", "recommended": True},
            ],
        }
        msg = "How should users authenticate and manage permissions inside the application?"
        return msg, card

    if "tech_stack_choice" not in answered_keys:
        card = {
            "key": "tech_stack_choice",
            "title": "Technology Stack Recommendation",
            "explanation": (
                "FastAPI + SQLite + TypeScript React/Next.js gives you fast execution, typed validation, "
                "zero external DB setup for local preview, and straightforward production migration to PostgreSQL."
            ),
            "multi_select": False,
            "allow_decide": True,
            "allow_skip": True,
            "allow_custom": True,
            "options": [
                {
                    "value": "FastAPI + SQLite + Next.js React (TypeScript)",
                    "label": "FastAPI + SQLite + Next.js/React (Recommended — fastest preview & clean SQL)",
                    "recommended": True,
                },
                {
                    "value": "Node.js Express + SQLite + React (TypeScript)",
                    "label": "Node.js + Express + SQLite + React",
                    "recommended": False,
                },
                {
                    "value": "FastAPI + PostgreSQL + Next.js (TypeScript)",
                    "label": "FastAPI + PostgreSQL + Next.js",
                    "recommended": False,
                },
            ],
        }
        msg = (
            f"For the engineering stack, I recommend **{tech_stack.get('frontend_framework')}**, "
            f"**{tech_stack.get('backend_framework')}**, and **{tech_stack.get('database')}**. "
            "Would you like to use this stack or switch?"
        )
        return msg, card

    if "design_preferences" not in answered_keys:
        card = {
            "key": "design_preferences",
            "title": "Visual Design System",
            "explanation": "Pick a starting theme — you can fine-tune exact hex colors, fonts, and layout in the Design Configurator.",
            "multi_select": False,
            "allow_decide": True,
            "allow_skip": True,
            "allow_custom": True,
            "type": "design_system",
            "options": [
                {"value": "Monochrome Obsidian Dark", "label": "Monochrome Obsidian Dark (White & Slate)", "recommended": True},
                {"value": "Black & Violet Studio", "label": "Deep Black & Violet Accent", "recommended": False},
                {"value": "Crisp Minimal Light", "label": "Crisp Minimal Light Editorial", "recommended": False},
                {"value": "Midnight Emerald SaaS", "label": "Dark Slate & Emerald Accent", "recommended": False},
            ],
        }
        msg = (
            f"Currently configured as **{design_system.get('mode', 'dark')}** mode. "
            "Which aesthetic direction fits your product best (or customize colors directly)?"
        )
        return msg, card

    if integrations and "integrations_check" not in answered_keys:
        names = ", ".join(i["display_name"] for i in integrations)
        card = {
            "key": "integrations_check",
            "title": "External API Integrations",
            "explanation": f"Detected relevant services ({names}). You can connect keys in the Integrations tab or skip optional ones.",
            "multi_select": False,
            "allow_decide": True,
            "allow_skip": True,
            "allow_custom": False,
            "type": "integrations",
            "options": [
                {"value": "Configure keys in Integrations panel", "label": "Keep detected integrations (configure or skip anytime)", "recommended": True},
                {"value": "Skip external APIs for now", "label": "Skip optional external APIs and use local defaults", "recommended": False},
            ],
        }
        msg = f"I identified helpful integrations for your app: **{names}**. How would you like to handle external APIs?"
        return msg, card

    return (
        "I have everything needed for a complete full-stack specification. "
        "Review your **Requirements Specification** and **Architecture Plan**, adjust anything, and click **Confirm and Build** whenever you're ready.",
        None,
    )


async def build_initial_turn(project: dict[str, Any], integrations: list[dict[str, Any]]) -> tuple[str, dict[str, Any] | None]:
    """Generate the tailored opening architect response + first dynamic question group instantly."""
    req = project.get("requirements_json") or {}
    summary = str(req.get("summary") or f"{project['category'].replace('_', ' ').title()} web application").strip()
    msg, card = _next_unanswered_question(
        category=project["category"],
        requirements=req,
        tech_stack=project["tech_stack_json"],
        design_system=project["design_system_json"],
        answered_keys=set(),
        integrations=integrations,
    )
    intro = (
        f"Understood — I've mapped an initial blueprint for **{project['name']}** ({summary}). "
        "Let's confirm a few quick details before generating and verifying the codebase."
    )
    return f"{intro}\n\n{msg}", card


async def process_architect_turn(
    *,
    project: dict[str, Any],
    answers: list[dict[str, Any]],
    integrations: list[dict[str, Any]],
    message: str,
    question_key: str | None,
    selected_option: str | None,
    decision_mode: str,
    answer_payload: dict[str, Any],
) -> dict[str, Any]:
    """Process conversational answer, update specification, and pick next adaptive question."""
    req = dict(project.get("requirements_json") or {})
    stack = dict(project.get("tech_stack_json") or {})
    design = dict(project.get("design_system_json") or {})
    answered_keys = {a["question_key"] for a in answers}

    raw_text = (selected_option or message or "").strip()
    low = raw_text.lower()

    # Interpret natural-language meta directives
    effective_mode = decision_mode
    if any(k in low for k in ("you decide", "recommend", "best option", "i don't know", "idk", "up to you")):
        effective_mode = "recommend"
    elif low in {"skip", "skip this", "next", "pass"}:
        effective_mode = "skip"
    elif any(k in low for k in ("change my answer", "go back", "update answer")):
        effective_mode = "change"

    # Determine which question key this turn answers
    pending_msg, pending_card = _next_unanswered_question(
        category=project["category"],
        requirements=req,
        tech_stack=stack,
        design_system=design,
        answered_keys=answered_keys,
        integrations=integrations,
    )
    active_key = question_key or (pending_card["key"] if pending_card else None)

    recorded_answer: dict[str, Any] | None = None
    ack_prefix = ""

    if effective_mode == "change" and answers:
        last = answers[-1]
        active_key = last["question_key"]
        ack_prefix = f"Sure — updating your previous answer for **{active_key.replace('_', ' ')}**. "

    if active_key:
        chosen_values: list[str] = []
        if answer_payload.get("selected"):
            sel = answer_payload["selected"]
            chosen_values = sel if isinstance(sel, list) else [str(sel)]
        elif selected_option:
            chosen_values = [selected_option]
        elif raw_text:
            chosen_values = [raw_text]

        is_skipped = effective_mode == "skip"
        is_rec = effective_mode in {"decide", "recommend", "unknown"}

        if active_key == "audience_and_scope":
            feats = list(req.get("features") or [])
            if is_rec or any("full recommended" in v.lower() for v in chosen_values):
                for rf in req.get("recommended_missing") or []:
                    if rf not in feats:
                        feats.append(rf)
                ack_prefix = "Applied the full recommended feature suite for your application. "
            elif not is_skipped:
                for v in chosen_values:
                    if v and v not in feats:
                        feats.append(v)
                ack_prefix = f"Added **{', '.join(chosen_values)}** to the specification. "
            else:
                ack_prefix = "Kept the core feature set and skipped optional extras. "
            req["features"] = feats

        elif active_key == "auth_requirements":
            if is_rec:
                stack["authentication"] = ["Email & Password", "Password Recovery", "Role-based Permissions"]
                ack_prefix = "Configured secure Email/Password login, Password Recovery, and Role-based Permissions. "
            elif is_skipped:
                stack["authentication"] = ["Email & Password"]
                ack_prefix = "Defaulted to standard Email & Password authentication. "
            else:
                stack["authentication"] = chosen_values or ["Email & Password"]
                ack_prefix = f"Updated authentication to **{', '.join(stack['authentication'])}**. "

        elif active_key == "tech_stack_choice":
            val_low = " ".join(chosen_values).lower()
            if "node" in val_low or "express" in val_low:
                stack["backend_framework"] = "Node.js + Express"
                stack["database"] = "SQLite"
                stack["orm"] = "Native Node SQLite"
            elif "postgres" in val_low:
                stack["backend_framework"] = "FastAPI"
                stack["database"] = "PostgreSQL"
                stack["orm"] = "SQLAlchemy"
            else:
                stack["backend_framework"] = "FastAPI"
                stack["database"] = "SQLite"
                stack["orm"] = "SQLAlchemy / SQLite"
            ack_prefix = f"Selected **{stack['frontend_framework']} + {stack['backend_framework']} + {stack['database']}**. "

        elif active_key == "design_preferences":
            val_low = " ".join(chosen_values).lower()
            if "violet" in val_low or "purple" in val_low:
                design.update({"mode": "dark", "background_color": "#09080f", "accent_color": "#a855f7", "primary_color": "#ffffff"})
            elif "light" in val_low:
                design.update({"mode": "light", "background_color": "#fafafa", "secondary_color": "#f4f4f5", "primary_color": "#09090b", "accent_color": "#2563eb"})
            elif "emerald" in val_low:
                design.update({"mode": "dark", "background_color": "#070b0a", "accent_color": "#10b981", "primary_color": "#ffffff"})
            else:
                design.update(DEFAULT_DESIGN_SYSTEM)
            ack_prefix = f"Configured visual theme (**{design['mode']}** mode, accent `{design['accent_color']}`). "

        elif active_key == "integrations_check":
            val_low = " ".join(chosen_values).lower()
            if "skip" in val_low or is_skipped:
                req["skip_optional_integrations"] = True
                ack_prefix = "Optional external integrations marked skipped for initial build. "
            else:
                ack_prefix = "Detected integrations preserved for configuration in the Integrations panel. "

        answered_keys.add(active_key)
        recorded_answer = {
            "question_key": active_key,
            "question_text": (pending_card or {}).get("title") or active_key,
            "category": project["category"],
            "answer_json": {"values": chosen_values, "mode": effective_mode},
            "is_skipped": is_skipped,
            "is_ai_recommended": is_rec,
        }

    # Check if free-form conversational message requests build/spec adjustments directly
    if raw_text and any(k in low for k in ("confirm and build", "start building", "build now", "build it")):
        status_next = "review"
        next_msg = "Your specification is ready. Switching to **Requirements Review** — verify the architecture or click **Confirm & Build** to launch code generation."
        next_card = None
    else:
        next_msg, next_card = _next_unanswered_question(
            category=project["category"],
            requirements=req,
            tech_stack=stack,
            design_system=design,
            answered_keys=answered_keys,
            integrations=integrations,
        )
        status_next = "review" if next_card is None else "clarifying"
        if ack_prefix:
            next_msg = f"{ack_prefix}\n\n{next_msg}"

    return {
        "status": status_next,
        "requirements_json": req,
        "tech_stack_json": stack,
        "design_system_json": design,
        "recorded_answer": recorded_answer,
        "assistant_message": next_msg,
        "question_card": next_card,
    }


def improve_requirements_spec(project: dict[str, Any]) -> dict[str, Any]:
    """AI Requirements Improver: identify gaps and return actionable additions."""
    category = project.get("category") or "custom"
    profile = CATEGORY_PROFILES.get(category, CATEGORY_PROFILES["custom"])
    req = dict(project.get("requirements_json") or {})
    existing = set(req.get("features") or [])

    candidates = [
        *profile["recommended_features"],
        "Role-based permission checks & protected routes",
        "Automated input validation & structured error responses",
        "Search, sorting & CSV/JSON export",
        "Health check & readiness endpoint (/api/health)",
    ]
    missing = [c for c in candidates if c not in existing]
    return {
        "missing_features": missing[:6],
        "security_recommendations": [
            "PBKDF2/HMAC password hashing & constant-time verification",
            "Session token expiry & HTTP-only/secure header posture",
            "Parameterized SQL queries to prevent SQL injection",
        ],
        "ux_recommendations": [
            "Responsive mobile drawer navigation",
            "Inline form validation & clear empty/loading/error states",
        ],
    }


def advise_technology_stack(project: dict[str, Any]) -> dict[str, Any]:
    """AI Technology Advisor: evaluate app needs and explain optimal choices."""
    category = project.get("category") or "custom"
    stack = dict(project.get("tech_stack_json") or DEFAULT_TECH_STACK)
    return {
        "recommended": {
            "frontend": "Next.js + React (TypeScript, Tailwind CSS)",
            "backend": "FastAPI (Python) or Node.js + Express",
            "database": "SQLite (local preview) -> PostgreSQL (production)",
            "authentication": "Session Token + PBKDF2 Password Hashing + RBAC",
            "realtime": "Server-Sent Events (SSE)" if category in {"ai_chatbot", "project_management", "saas_dashboard"} else "REST JSON",
        },
        "current": stack,
        "reasoning": (
            f"For a **{CATEGORY_PROFILES.get(category, CATEGORY_PROFILES['custom'])['label']}**, "
            "TypeScript UI paired with FastAPI/Express and SQLite runs zero-dependency in isolated preview, "
            "passes automated integration tests cleanly, and migrates smoothly to PostgreSQL via standard SQL migrations."
        ),
    }


def generate_architecture_and_tasks(project: dict[str, Any]) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Software Architect & Planning Engine: produce full blueprint & dependency task graph."""
    category = project.get("category") or "custom"
    profile = CATEGORY_PROFILES.get(category, CATEGORY_PROFILES["custom"])
    req = project.get("requirements_json") or {}
    stack = project.get("tech_stack_json") or DEFAULT_TECH_STACK
    design = project.get("design_system_json") or DEFAULT_DESIGN_SYSTEM
    entities = profile["entities"]
    primary_entity = entities[0]
    secondary_entity = entities[1] if len(entities) > 1 else "activities"

    is_node = "node" in str(stack.get("backend_framework", "")).lower() or "express" in str(stack.get("backend_framework", "")).lower()
    backend_entry = "backend/server.mjs" if is_node else "backend/app.py"

    folder_tree = [
        "README.md",
        ".env.example",
        "Dockerfile",
        "database/schema.sql",
        "database/migrations/001_initial.sql",
        backend_entry,
        "backend/auth.py" if not is_node else "backend/auth.mjs",
        "backend/db.py" if not is_node else "backend/db.mjs",
        "frontend/package.json",
        "frontend/src/App.tsx",
        "frontend/src/styles/theme.css",
        "frontend/public/index.html",
        "tests/test_api.py" if not is_node else "tests/test_api.mjs",
    ]

    db_schema = [
        {
            "table": "users",
            "columns": [
                {"name": "id", "type": "TEXT PRIMARY KEY"},
                {"name": "email", "type": "TEXT UNIQUE NOT NULL"},
                {"name": "name", "type": "TEXT NOT NULL"},
                {"name": "role", "type": "TEXT NOT NULL DEFAULT 'user'"},
                {"name": "password_hash", "type": "TEXT NOT NULL"},
                {"name": "created_at", "type": "TEXT NOT NULL"},
            ],
            "relationships": [],
        },
        {
            "table": primary_entity,
            "columns": [
                {"name": "id", "type": "TEXT PRIMARY KEY"},
                {"name": "owner_id", "type": "TEXT REFERENCES users(id)"},
                {"name": "title", "type": "TEXT NOT NULL"},
                {"name": "subtitle", "type": "TEXT DEFAULT ''"},
                {"name": "status", "type": "TEXT NOT NULL DEFAULT 'active'"},
                {"name": "category", "type": "TEXT DEFAULT ''"},
                {"name": "numeric_value", "type": "REAL DEFAULT 0"},
                {"name": "metadata_json", "type": "TEXT DEFAULT '{}'"},
                {"name": "created_at", "type": "TEXT NOT NULL"},
                {"name": "updated_at", "type": "TEXT NOT NULL"},
            ],
            "relationships": [f"{primary_entity}.owner_id -> users.id"],
        },
        {
            "table": secondary_entity,
            "columns": [
                {"name": "id", "type": "TEXT PRIMARY KEY"},
                {"name": "parent_id", "type": f"TEXT REFERENCES {primary_entity}(id)"},
                {"name": "user_id", "type": "TEXT REFERENCES users(id)"},
                {"name": "body", "type": "TEXT NOT NULL"},
                {"name": "status", "type": "TEXT DEFAULT 'recorded'"},
                {"name": "created_at", "type": "TEXT NOT NULL"},
            ],
            "relationships": [f"{secondary_entity}.parent_id -> {primary_entity}.id", f"{secondary_entity}.user_id -> users.id"],
        },
    ]

    api_endpoints = [
        {"method": "GET", "path": "/api/health", "auth": False, "purpose": "Application & SQLite database health check", "feature": "Monitoring"},
        {"method": "POST", "path": "/api/auth/register", "auth": False, "purpose": "Register new user account with salted hash", "feature": "Authentication"},
        {"method": "POST", "path": "/api/auth/login", "auth": False, "purpose": "Verify credentials and return signed session token", "feature": "Authentication"},
        {"method": "GET", "path": "/api/auth/me", "auth": True, "purpose": "Return current authenticated user profile & role", "feature": "Authentication"},
        {"method": "GET", "path": f"/api/{primary_entity}", "auth": True, "purpose": f"List & search persisted {primary_entity}", "feature": req.get("features", ["Core CRUD"])[0]},
        {"method": "POST", "path": f"/api/{primary_entity}", "auth": True, "purpose": f"Create new {primary_entity} entry with validation", "feature": "Core Creation"},
        {"method": "PATCH", "path": f"/api/{primary_entity}/{{id}}", "auth": True, "purpose": f"Update status or details of {primary_entity}", "feature": "Workflow Management"},
        {"method": "DELETE", "path": f"/api/{primary_entity}/{{id}}", "auth": True, "purpose": f"Remove {primary_entity} owned by user/admin", "feature": "Lifecycle Control"},
        {"method": "GET", "path": f"/api/{secondary_entity}", "auth": True, "purpose": f"List {secondary_entity} events/items", "feature": "Secondary Workflow"},
        {"method": "POST", "path": f"/api/{secondary_entity}", "auth": True, "purpose": f"Append new {secondary_entity} linked to parent entity", "feature": "Secondary Workflow"},
        {"method": "GET", "path": "/api/analytics/summary", "auth": True, "purpose": "Aggregated counts, KPIs, and status breakdown", "feature": "Analytics"},
    ]
    if category == "ai_chatbot":
        api_endpoints.append({"method": "POST", "path": "/api/chat/respond", "auth": True, "purpose": "Process prompt via configured Ollama/OpenAI or local knowledge index", "feature": "AI Chat"})

    mermaid_diagram = "\n".join([
        "flowchart LR",
        f'  UI["Frontend UI ({stack.get("frontend_framework")})"] -->|"REST JSON + Bearer Token"| API["Backend Server ({stack.get("backend_framework")})"]',
        '  API -->|"PBKDF2 Auth + RBAC"| Auth["Auth & Session Service"]',
        f'  API -->|"SQL Queries"| DB[("Database ({stack.get("database")})")]',
        '  API -->|"Env Credentials"| Ext["External API Integrations"]',
    ])

    architecture = {
        "folder_structure": folder_tree,
        "database_schema": db_schema,
        "api_endpoints": api_endpoints,
        "authentication_flow": "Salted PBKDF2-HMAC-SHA256 password hashing, HMAC-SHA256 signed bearer session tokens, protected API routes, and Admin/User role checks.",
        "frontend_components": ["AppShell", "AuthPortal", "OverviewDashboard", "EntityManager", "DetailWorkspace", "DesignSystemTheme", "SettingsPanel"],
        "backend_services": ["AuthService", "DatabasePool", "DomainRouter", "AnalyticsAggregator", "IntegrationBridge"],
        "testing_strategy": "Syntax check, security static analyzer, automated API + DB CRUD + Auth integration tests, and live HTTP server smoke verification.",
        "mermaid_diagram": mermaid_diagram,
        "theme_tokens": design,
    }

    tasks = [
        {"id": "t1", "stage_key": "initialization", "title": "Initialize isolated project workspace", "description": "Create directory layout, environment template, and configuration.", "depends_on": []},
        {"id": "t2", "stage_key": "database", "title": f"Write SQL schema & migrations ({', '.join(entities)})", "description": "Generate database schema.sql and initial migration files.", "depends_on": ["t1"]},
        {"id": "t3", "stage_key": "authentication", "title": "Implement registration, login, hashing & RBAC", "description": "Create secure user auth & protected route middleware.", "depends_on": ["t2"]},
        {"id": "t4", "stage_key": "backend", "title": f"Implement {stack.get('backend_framework')} REST API endpoints", "description": "Build domain CRUD, validation, analytics, and health endpoints.", "depends_on": ["t3"]},
        {"id": "t5", "stage_key": "integrations", "title": "Wire external API integration adapters", "description": "Connect environment-driven integration clients safely.", "depends_on": ["t4"]},
        {"id": "t6", "stage_key": "frontend", "title": f"Generate {stack.get('frontend_framework')} UI & design system", "description": "Build responsive multi-view UI applying custom design tokens.", "depends_on": ["t1"]},
        {"id": "t7", "stage_key": "dependencies", "title": "Generate README, Docker & package manifests", "description": "Emit package.json, requirements.txt, Dockerfile, and documentation.", "depends_on": ["t4", "t6"]},
        {"id": "t8", "stage_key": "testing", "title": "Execute real unit, API & security tests", "description": "Run syntax verification, security scan, and automated tests.", "depends_on": ["t5", "t6"]},
        {"id": "t9", "stage_key": "fixing", "title": "Validate & resolve any detected build/test issues", "description": "Apply targeted error correction if any check fails.", "depends_on": ["t8"]},
        {"id": "t10", "stage_key": "preview", "title": "Launch isolated live preview & verify HTTP 200", "description": "Start isolated preview server on localhost and run smoke check.", "depends_on": ["t9"]},
    ]
    return architecture, tasks


async def apply_natural_language_modification(project: dict[str, Any], instruction: str) -> dict[str, Any]:
    """Translate post-build natural language edit instruction into concrete project updates."""
    low = instruction.lower()
    design = dict(project.get("design_system_json") or DEFAULT_DESIGN_SYSTEM)
    req = dict(project.get("requirements_json") or {})
    stack = dict(project.get("tech_stack_json") or DEFAULT_TECH_STACK)
    changes: list[str] = []

    if "purple" in low or "violet" in low:
        design["accent_color"] = "#a855f7"
        changes.append("Updated accent color to violet (#a855f7)")
    if "black" in low or "dark" in low:
        design["mode"] = "dark"
        design["background_color"] = "#070709"
        design["secondary_color"] = "#121217"
        design["primary_color"] = "#ffffff"
        changes.append("Applied deep black dark theme")
    if "light" in low:
        design["mode"] = "light"
        design["background_color"] = "#f8fafc"
        design["secondary_color"] = "#ffffff"
        design["primary_color"] = "#0f172a"
        changes.append("Switched to light mode surface palette")
    if "green" in low or "emerald" in low:
        design["accent_color"] = "#10b981"
        changes.append("Updated accent color to emerald (#10b981)")
    if "google" in low and "auth" in low:
        auth_list = list(stack.get("authentication") or [])
        if "Google OAuth Ready" not in auth_list:
            auth_list.append("Google OAuth Ready")
            stack["authentication"] = auth_list
        changes.append("Added Google OAuth login button & callback hook")
    if "dashboard" in low or "analytics" in low:
        feats = list(req.get("features") or [])
        if "Customer Analytics Dashboard" not in feats:
            feats.append("Customer Analytics Dashboard")
            req["features"] = feats
        changes.append("Enhanced interactive dashboard analytics view")
    if "mobile" in low or "responsive" in low:
        design["navigation_style"] = "responsive_drawer"
        changes.append("Upgraded mobile responsive drawer & touch spacing")
    if "premium" in low or "polish" in low:
        design["border_style"] = "hairline_glass"
        design["animation_style"] = "smooth_spring"
        changes.append("Refined hairline borders, typography rhythm, and motion transitions")

    if not changes:
        feats = list(req.get("features") or [])
        summary = instruction.strip()[:120]
        feats.append(summary)
        req["features"] = feats
        changes.append(f"Applied custom requirement: {summary}")

    return {
        "design_system_json": design,
        "requirements_json": req,
        "tech_stack_json": stack,
        "summary": "; ".join(changes),
    }
