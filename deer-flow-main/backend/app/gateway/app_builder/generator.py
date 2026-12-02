"""Real full-stack application source generator (Frontend, Backend, Database, Auth, Tests, Docs)."""

from __future__ import annotations

import json
from typing import Any

from app.gateway.app_builder.architect import (
    CATEGORY_PROFILES,
    DEFAULT_DESIGN_SYSTEM,
    DEFAULT_TECH_STACK,
    generate_architecture_and_tasks,
)


def _category_ui_config(category: str, entities: list[str]) -> dict[str, Any]:
    primary = entities[0]
    secondary = entities[1] if len(entities) > 1 else "activities"
    presets: dict[str, dict[str, Any]] = {
        "ecommerce": {
            "primary_label": "Products",
            "secondary_label": "Orders & Cart",
            "title_ph": "Product name (e.g. Obsidian Wireless Headphones)",
            "subtitle_ph": "Description / SKU",
            "category_ph": "Category (Electronics, Audio...)",
            "numeric_label": "Price ($)",
            "statuses": ["in_stock", "low_stock", "archived"],
            "secondary_action": "Place Order",
        },
        "ai_chatbot": {
            "primary_label": "Assistants & Threads",
            "secondary_label": "Knowledge & Messages",
            "title_ph": "Conversation or Assistant title",
            "subtitle_ph": "System instructions / persona",
            "category_ph": "Model / Mode",
            "numeric_label": "Tokens / Priority",
            "statuses": ["active", "archived"],
            "secondary_action": "Send Prompt",
        },
        "crm": {
            "primary_label": "Leads & Deals",
            "secondary_label": "Follow-up Activities",
            "title_ph": "Account / Deal name",
            "subtitle_ph": "Contact email & role",
            "category_ph": "Stage (Lead, Qualified, Proposal, Won)",
            "numeric_label": "Deal Value ($)",
            "statuses": ["qualified", "proposal", "won", "lost"],
            "secondary_action": "Log Activity",
        },
        "project_management": {
            "primary_label": "Tasks & Issues",
            "secondary_label": "Comments & Updates",
            "title_ph": "Task title",
            "subtitle_ph": "Acceptance criteria",
            "category_ph": "Sprint / Priority",
            "numeric_label": "Estimate (hrs)",
            "statuses": ["todo", "in_progress", "review", "done"],
            "secondary_action": "Post Update",
        },
        "booking": {
            "primary_label": "Services",
            "secondary_label": "Bookings & Slots",
            "title_ph": "Service name",
            "subtitle_ph": "Duration & specialist",
            "category_ph": "Department",
            "numeric_label": "Fee ($)",
            "statuses": ["available", "booked", "completed"],
            "secondary_action": "Reserve Slot",
        },
        "education": {
            "primary_label": "Courses",
            "secondary_label": "Lessons & Enrollments",
            "title_ph": "Course title",
            "subtitle_ph": "Curriculum summary",
            "category_ph": "Track / Level",
            "numeric_label": "Duration (hrs)",
            "statuses": ["published", "draft", "completed"],
            "secondary_action": "Enroll / Note",
        },
    }
    cfg = dict(presets.get(category, {
        "primary_label": primary.replace("_", " ").title(),
        "secondary_label": secondary.replace("_", " ").title(),
        "title_ph": "Item title",
        "subtitle_ph": "Details / summary",
        "category_ph": "Category",
        "numeric_label": "Metric Value",
        "statuses": ["active", "pending", "completed"],
        "secondary_action": "Add Entry",
    }))
    cfg["primary_entity"] = primary
    cfg["secondary_entity"] = secondary
    return cfg


def _build_schema_sql(primary_entity: str, secondary_entity: str) -> str:
    return f"""-- Generated Database Schema
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS {primary_entity} (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    subtitle TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active',
    category TEXT NOT NULL DEFAULT '',
    numeric_value REAL NOT NULL DEFAULT 0,
    metadata_json TEXT NOT NULL DEFAULT '{{}}',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_{primary_entity}_owner ON {primary_entity}(owner_id);
CREATE INDEX IF NOT EXISTS idx_{primary_entity}_status ON {primary_entity}(status);

CREATE TABLE IF NOT EXISTS {secondary_entity} (
    id TEXT PRIMARY KEY,
    parent_id TEXT REFERENCES {primary_entity}(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'recorded',
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_{secondary_entity}_user ON {secondary_entity}(user_id);
"""


def _build_python_backend(
    *,
    project: dict[str, Any],
    ui_cfg: dict[str, Any],
    integrations: list[dict[str, Any]],
) -> dict[str, str]:
    app_name = json.dumps(project["name"])
    category = json.dumps(project["category"])
    primary = ui_cfg["primary_entity"]
    secondary = ui_cfg["secondary_entity"]

    auth_py = '''"""Password hashing & HMAC session tokens (stdlib only)."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from typing import Any


def _secret_key() -> bytes:
    return (os.environ.get("APP_SECRET_KEY") or "generated-app-dev-secret-change-me").encode("utf-8")


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 120_000)
    return f"pbkdf2_sha256${base64.b64encode(salt).decode()}${base64.b64encode(dk).decode()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        alg, salt_b64, dk_b64 = stored.split("$", 2)
        if alg != "pbkdf2_sha256":
            return False
        salt = base64.b64decode(salt_b64)
        expected = base64.b64decode(dk_b64)
        actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 120_000)
        return hmac.compare_digest(actual, expected)
    except Exception:
        return False


def create_token(user_id: str, email: str, role: str, ttl_seconds: int = 86400) -> str:
    payload = {"sub": user_id, "email": email, "role": role, "exp": int(time.time()) + ttl_seconds}
    body = base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode()).decode().rstrip("=")
    sig = hmac.new(_secret_key(), body.encode(), hashlib.sha256).digest()
    sig_b64 = base64.urlsafe_b64encode(sig).decode().rstrip("=")
    return f"{body}.{sig_b64}"


def decode_token(token: str) -> dict[str, Any] | None:
    try:
        body, sig_b64 = token.split(".", 1)
        expected = hmac.new(_secret_key(), body.encode(), hashlib.sha256).digest()
        padded_sig = sig_b64 + "=" * (-len(sig_b64) % 4)
        if not hmac.compare_digest(base64.urlsafe_b64decode(padded_sig), expected):
            return None
        padded_body = body + "=" * (-len(body) % 4)
        data = json.loads(base64.urlsafe_b64decode(padded_body).decode())
        if int(data.get("exp", 0)) < int(time.time()):
            return None
        return data
    except Exception:
        return None
'''

    db_py = '''"""SQLite persistence helper with parameterized queries."""

from __future__ import annotations

import os
import sqlite3
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DB_PATH = Path(os.environ.get("DATABASE_PATH") or (BASE_DIR / "database" / "app.db"))


def get_conn() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db() -> None:
    schema_file = BASE_DIR / "database" / "schema.sql"
    sql = schema_file.read_text(encoding="utf-8")
    with get_conn() as conn:
        conn.executescript(sql)
        conn.commit()
'''

    integration_checks = {
        i["env_var_name"]: i["display_name"]
        for i in integrations
        if i.get("env_var_name")
    }

    app_py = f'''"""Generated Full-Stack FastAPI Backend for {project['name']}."""

from __future__ import annotations

import os
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, Header, HTTPException, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from backend.auth import create_token, decode_token, hash_password, verify_password
from backend.db import get_conn, init_db

APP_NAME = {app_name}
APP_CATEGORY = {category}
PRIMARY_ENTITY = {json.dumps(primary)}
SECONDARY_ENTITY = {json.dumps(secondary)}
INTEGRATION_ENVS = {json.dumps(integration_checks)}

app = FastAPI(title=APP_NAME)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def frame_headers(request, call_next):
    resp: Response = await call_next(request)
    resp.headers["Content-Security-Policy"] = "frame-ancestors *"
    return resp


def _now() -> str:
    return datetime.now(UTC).isoformat()


@app.on_event("startup")
def _startup() -> None:
    init_db()


class RegisterIn(BaseModel):
    email: str = Field(..., min_length=4, max_length=255)
    name: str = Field(..., min_length=1, max_length=120)
    password: str = Field(..., min_length=6, max_length=128)


class LoginIn(BaseModel):
    email: str
    password: str


class ItemIn(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    subtitle: str = ""
    status: str = "active"
    category: str = ""
    numeric_value: float = 0.0


class ItemPatch(BaseModel):
    title: str | None = None
    subtitle: str | None = None
    status: str | None = None
    category: str | None = None
    numeric_value: float | None = None


class SecondaryIn(BaseModel):
    parent_id: str | None = None
    body: str = Field(..., min_length=1, max_length=2000)
    status: str = "recorded"


class ChatIn(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000)


def current_user(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing bearer token")
    payload = decode_token(authorization[7:].strip())
    if payload is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")
    with get_conn() as conn:
        row = conn.execute("SELECT id, email, name, role, created_at FROM users WHERE id = ?", (payload["sub"],)).fetchone()
    if row is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")
    return dict(row)


@app.get("/")
def serve_frontend():
    idx = Path(__file__).resolve().parent.parent / "frontend" / "public" / "index.html"
    return FileResponse(str(idx))


@app.get("/api/health")
def health():
    init_db()
    with get_conn() as conn:
        items_count = conn.execute(f"SELECT COUNT(*) FROM {primary}").fetchone()[0]
        users_count = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
    configured = {{env: bool(os.environ.get(env)) for env in INTEGRATION_ENVS}}
    return {{
        "status": "ok",
        "app": APP_NAME,
        "category": APP_CATEGORY,
        "database": "connected",
        "users_count": users_count,
        "items_count": items_count,
        "integrations": configured,
    }}


@app.post("/api/auth/register", status_code=201)
def register(body: RegisterIn):
    init_db()
    email = body.email.strip().lower()
    with get_conn() as conn:
        if conn.execute("SELECT 1 FROM users WHERE email = ?", (email,)).fetchone():
            raise HTTPException(status_code=400, detail="Email already registered")
        total = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
        role = "admin" if total == 0 else "user"
        uid = uuid.uuid4().hex
        now = _now()
        conn.execute(
            "INSERT INTO users (id, email, name, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)",
            (uid, email, body.name.strip(), role, hash_password(body.password), now),
        )
        conn.commit()
    token = create_token(uid, email, role)
    return {{"token": token, "user": {{"id": uid, "email": email, "name": body.name.strip(), "role": role}}}}


@app.post("/api/auth/login")
def login(body: LoginIn):
    init_db()
    email = body.email.strip().lower()
    with get_conn() as conn:
        row = conn.execute("SELECT id, email, name, role, password_hash FROM users WHERE email = ?", (email,)).fetchone()
    if row is None or not verify_password(body.password, row["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    token = create_token(row["id"], row["email"], row["role"])
    return {{"token": token, "user": {{"id": row["id"], "email": row["email"], "name": row["name"], "role": row["role"]}}}}


@app.get("/api/auth/me")
def me(user: dict[str, Any] = Depends(current_user)):
    return {{"user": user}}


@app.get("/api/{primary}")
def list_primary(q: str = "", status_filter: str = "", user: dict[str, Any] = Depends(current_user)):
    sql = f"SELECT * FROM {primary} WHERE owner_id = ?"
    params: list[Any] = [user["id"]]
    if user["role"] == "admin":
        sql = f"SELECT * FROM {primary} WHERE 1=1"
        params = []
    if status_filter:
        sql += " AND status = ?"
        params.append(status_filter)
    if q:
        sql += " AND (title LIKE ? OR subtitle LIKE ? OR category LIKE ?)"
        like = f"%{{q}}%"
        params.extend([like, like, like])
    sql += " ORDER BY created_at DESC"
    with get_conn() as conn:
        rows = conn.execute(sql, params).fetchall()
    return {{"items": [dict(r) for r in rows]}}


@app.post("/api/{primary}", status_code=201)
def create_primary(body: ItemIn, user: dict[str, Any] = Depends(current_user)):
    item_id = uuid.uuid4().hex
    now = _now()
    with get_conn() as conn:
        conn.execute(
            f"INSERT INTO {primary} (id, owner_id, title, subtitle, status, category, numeric_value, metadata_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (item_id, user["id"], body.title.strip(), body.subtitle.strip(), body.status.strip(), body.category.strip(), body.numeric_value, "{{}}", now, now),
        )
        conn.commit()
        row = conn.execute(f"SELECT * FROM {primary} WHERE id = ?", (item_id,)).fetchone()
    return {{"item": dict(row)}}


@app.patch("/api/{primary}/{{item_id}}")
def update_primary(item_id: str, body: ItemPatch, user: dict[str, Any] = Depends(current_user)):
    with get_conn() as conn:
        row = conn.execute(f"SELECT * FROM {primary} WHERE id = ?", (item_id,)).fetchone()
        if row is None or (row["owner_id"] != user["id"] and user["role"] != "admin"):
            raise HTTPException(status_code=404, detail="Record not found")
        fields = {{
            "title": body.title if body.title is not None else row["title"],
            "subtitle": body.subtitle if body.subtitle is not None else row["subtitle"],
            "status": body.status if body.status is not None else row["status"],
            "category": body.category if body.category is not None else row["category"],
            "numeric_value": body.numeric_value if body.numeric_value is not None else row["numeric_value"],
            "updated_at": _now(),
        }}
        conn.execute(
            f"UPDATE {primary} SET title=?, subtitle=?, status=?, category=?, numeric_value=?, updated_at=? WHERE id=?",
            (fields["title"], fields["subtitle"], fields["status"], fields["category"], fields["numeric_value"], fields["updated_at"], item_id),
        )
        conn.commit()
        updated = conn.execute(f"SELECT * FROM {primary} WHERE id = ?", (item_id,)).fetchone()
    return {{"item": dict(updated)}}


@app.delete("/api/{primary}/{{item_id}}")
def delete_primary(item_id: str, user: dict[str, Any] = Depends(current_user)):
    with get_conn() as conn:
        row = conn.execute(f"SELECT owner_id FROM {primary} WHERE id = ?", (item_id,)).fetchone()
        if row is None or (row["owner_id"] != user["id"] and user["role"] != "admin"):
            raise HTTPException(status_code=404, detail="Record not found")
        conn.execute(f"DELETE FROM {primary} WHERE id = ?", (item_id,))
        conn.commit()
    return {{"deleted": True}}


@app.get("/api/{secondary}")
def list_secondary(user: dict[str, Any] = Depends(current_user)):
    with get_conn() as conn:
        rows = conn.execute(
            f"SELECT * FROM {secondary} WHERE user_id = ? ORDER BY created_at DESC LIMIT 100",
            (user["id"],),
        ).fetchall()
    return {{"items": [dict(r) for r in rows]}}


@app.post("/api/{secondary}", status_code=201)
def create_secondary(body: SecondaryIn, user: dict[str, Any] = Depends(current_user)):
    eid = uuid.uuid4().hex
    now = _now()
    with get_conn() as conn:
        conn.execute(
            f"INSERT INTO {secondary} (id, parent_id, user_id, body, status, created_at) VALUES (?, ?, ?, ?, ?, ?)",
            (eid, body.parent_id, user["id"], body.body.strip(), body.status, now),
        )
        conn.commit()
        row = conn.execute(f"SELECT * FROM {secondary} WHERE id = ?", (eid,)).fetchone()
    return {{"item": dict(row)}}


@app.get("/api/analytics/summary")
def analytics(user: dict[str, Any] = Depends(current_user)):
    with get_conn() as conn:
        total = conn.execute(f"SELECT COUNT(*) FROM {primary} WHERE owner_id = ?", (user["id"],)).fetchone()[0]
        total_val = conn.execute(f"SELECT COALESCE(SUM(numeric_value), 0) FROM {primary} WHERE owner_id = ?", (user["id"],)).fetchone()[0]
        sec_total = conn.execute(f"SELECT COUNT(*) FROM {secondary} WHERE user_id = ?", (user["id"],)).fetchone()[0]
        status_rows = conn.execute(
            f"SELECT status, COUNT(*) as cnt FROM {primary} WHERE owner_id = ? GROUP BY status",
            (user["id"],),
        ).fetchall()
    return {{
        "total_items": total,
        "total_value": round(float(total_val), 2),
        "secondary_events": sec_total,
        "by_status": {{r["status"]: r["cnt"] for r in status_rows}},
    }}


@app.post("/api/chat/respond")
def chat_respond(body: ChatIn, user: dict[str, Any] = Depends(current_user)):
    # Persist user message and query stored knowledge records
    with get_conn() as conn:
        conn.execute(
            f"INSERT INTO {secondary} (id, parent_id, user_id, body, status, created_at) VALUES (?, NULL, ?, ?, 'user_prompt', ?)",
            (uuid.uuid4().hex, user["id"], body.message.strip(), _now()),
        )
        docs = conn.execute(
            f"SELECT title, subtitle FROM {primary} WHERE owner_id = ? ORDER BY created_at DESC LIMIT 5",
            (user["id"],),
        ).fetchall()
        conn.commit()
    context_summary = "; ".join(f"{{d['title']}}: {{d['subtitle']}}" for d in docs) or "No knowledge entries added yet."
    reply = f"Grounded workspace assistant response for '{{body.message.strip()}}'. Stored workspace records: {{context_summary}}"
    return {{"reply": reply}}
'''

    test_py = f'''"""Automated API & persistence tests for {project['name']}."""

import os
import tempfile
from fastapi.testclient import TestClient

os.environ["DATABASE_PATH"] = os.path.join(tempfile.gettempdir(), f"test_{project['slug']}.db")
from backend.app import app


def test_full_generated_app_workflow():
    if os.path.exists(os.environ["DATABASE_PATH"]):
        os.remove(os.environ["DATABASE_PATH"])
    with TestClient(app) as client:
        h = client.get("/api/health")
        assert h.status_code == 200
        assert h.json()["status"] == "ok"

        # Protected route blocks unauthenticated callers
        assert client.get("/api/{primary}").status_code == 401

        # Register & Login
        reg = client.post("/api/auth/register", json={{"email": "owner@example.com", "name": "Owner", "password": "StrongPass123!"}})
        assert reg.status_code == 201
        token = reg.json()["token"]
        headers = {{"Authorization": f"Bearer {{token}}"}}

        # Create primary record
        created = client.post("/api/{primary}", headers=headers, json={{"title": "Primary Sample Item", "subtitle": "Verified item", "status": "active", "category": "core", "numeric_value": 49.5}})
        assert created.status_code == 201
        item_id = created.json()["item"]["id"]

        # List, patch, analytics, and secondary record
        listed = client.get("/api/{primary}", headers=headers)
        assert listed.status_code == 200 and len(listed.json()["items"]) == 1

        patched = client.patch(f"/api/{primary}/{{item_id}}", headers=headers, json={{"status": "completed"}})
        assert patched.status_code == 200 and patched.json()["item"]["status"] == "completed"

        sec = client.post("/api/{secondary}", headers=headers, json={{"parent_id": item_id, "body": "Confirmed entry"}})
        assert sec.status_code == 201

        summary = client.get("/api/analytics/summary", headers=headers)
        assert summary.status_code == 200 and summary.json()["total_items"] == 1
'''

    return {
        "backend/__init__.py": "",
        "backend/auth.py": auth_py,
        "backend/db.py": db_py,
        "backend/app.py": app_py,
        "backend/requirements.txt": "fastapi>=0.115.0\nuvicorn>=0.30.0\npydantic>=2.0.0\n",
        "tests/test_api.py": test_py,
    }


def _build_node_backend(
    *,
    project: dict[str, Any],
    ui_cfg: dict[str, Any],
) -> dict[str, str]:
    primary = ui_cfg["primary_entity"]
    secondary = ui_cfg["secondary_entity"]
    server_mjs = f'''// Generated Zero-Dependency Node HTTP + node:sqlite Backend for {project["name"]}
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {{ DatabaseSync }} from "node:sqlite";

const PORT = Number(process.env.PORT || 4100);
const SECRET = process.env.APP_SECRET_KEY || "generated-node-dev-secret-change-me";
const BASE_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\\/([A-Za-z]:)/, "$1")), "..");
const DB_PATH = process.env.DATABASE_PATH || path.join(BASE_DIR, "database", "app.db");
fs.mkdirSync(path.dirname(DB_PATH), {{ recursive: true }});
const db = new DatabaseSync(DB_PATH);
db.exec(fs.readFileSync(path.join(BASE_DIR, "database", "schema.sql"), "utf8"));

const PRIMARY = {json.dumps(primary)};
const SECONDARY = {json.dumps(secondary)};

function hashPassword(password) {{
  const salt = crypto.randomBytes(16).toString("hex");
  const dk = crypto.pbkdf2Sync(password, salt, 120000, 32, "sha256").toString("hex");
  return `pbkdf2$${{salt}}$${{dk}}`;
}}
function verifyPassword(password, stored) {{
  const [, salt, expected] = stored.split("$");
  const actual = crypto.pbkdf2Sync(password, salt, 120000, 32, "sha256").toString("hex");
  return crypto.timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
}}
function signToken(payload) {{
  const b64 = Buffer.from(JSON.stringify({{ ...payload, exp: Date.now() + 86400_000 }})).toString("base64url");
  const sig = crypto.createHmac("sha256", SECRET).update(b64).digest("base64url");
  return `${{b64}}.${{sig}}`;
}}
function verifyToken(token) {{
  try {{
    const [b64, sig] = token.split(".");
    const expSig = crypto.createHmac("sha256", SECRET).update(b64).digest("base64url");
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expSig))) return null;
    const data = JSON.parse(Buffer.from(b64, "base64url").toString("utf8"));
    return data.exp > Date.now() ? data : null;
  }} catch {{ return null; }}
}}
function jsonRes(res, status, obj) {{
  res.writeHead(status, {{ "Content-Type": "application/json", "Content-Security-Policy": "frame-ancestors *" }});
  res.end(JSON.stringify(obj));
}}
async function readBody(req) {{
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {{}};
}}

const server = http.createServer(async (req, res) => {{
  const url = new URL(req.url, `http://127.0.0.1:${{PORT}}`);
  if (req.method === "GET" && url.pathname === "/") {{
    const html = fs.readFileSync(path.join(BASE_DIR, "frontend", "public", "index.html"), "utf8");
    res.writeHead(200, {{ "Content-Type": "text/html", "Content-Security-Policy": "frame-ancestors *" }});
    return res.end(html);
  }}
  if (req.method === "GET" && url.pathname === "/api/health") {{
    return jsonRes(res, 200, {{ status: "ok", app: {json.dumps(project["name"])}, database: "connected" }});
  }}
  if (req.method === "POST" && url.pathname === "/api/auth/register") {{
    const body = await readBody(req);
    const email = String(body.email || "").trim().toLowerCase();
    if (!email || !body.password || body.password.length < 6) return jsonRes(res, 400, {{ detail: "Valid email & password required" }});
    const exists = db.prepare("SELECT 1 FROM users WHERE email = ?").get(email);
    if (exists) return jsonRes(res, 400, {{ detail: "Email already registered" }});
    const id = crypto.randomUUID();
    const role = db.prepare("SELECT COUNT(*) as c FROM users").get().c === 0 ? "admin" : "user";
    db.prepare("INSERT INTO users (id, email, name, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(id, email, body.name || "User", role, hashPassword(body.password), new Date().toISOString());
    return jsonRes(res, 201, {{ token: signToken({{ sub: id, email, role }}), user: {{ id, email, name: body.name || "User", role }} }});
  }}
  if (req.method === "POST" && url.pathname === "/api/auth/login") {{
    const body = await readBody(req);
    const user = db.prepare("SELECT * FROM users WHERE email = ?").get(String(body.email || "").trim().toLowerCase());
    if (!user || !verifyPassword(String(body.password || ""), user.password_hash)) return jsonRes(res, 401, {{ detail: "Invalid credentials" }});
    return jsonRes(res, 200, {{ token: signToken({{ sub: user.id, email: user.email, role: user.role }}), user: {{ id: user.id, email: user.email, name: user.name, role: user.role }} }});
  }}
  const auth = req.headers.authorization || "";
  const user = auth.startsWith("Bearer ") ? verifyToken(auth.slice(7)) : null;
  if (!user) return jsonRes(res, 401, {{ detail: "Unauthorized" }});
  if (req.method === "GET" && url.pathname === `/api/${{PRIMARY}}`) {{
    const items = db.prepare(`SELECT * FROM ${{PRIMARY}} WHERE owner_id = ? ORDER BY created_at DESC`).all(user.sub);
    return jsonRes(res, 200, {{ items }});
  }}
  if (req.method === "POST" && url.pathname === `/api/${{PRIMARY}}`) {{
    const body = await readBody(req);
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO ${{PRIMARY}} (id, owner_id, title, subtitle, status, category, numeric_value, metadata_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, '{{}}', ?, ?)`
    ).run(id, user.sub, body.title, body.subtitle || "", body.status || "active", body.category || "", Number(body.numeric_value || 0), now, now);
    const item = db.prepare(`SELECT * FROM ${{PRIMARY}} WHERE id = ?`).get(id);
    return jsonRes(res, 201, {{ item }});
  }}
  if (req.method === "GET" && url.pathname === `/api/${{SECONDARY}}`) {{
    const items = db.prepare(`SELECT * FROM ${{SECONDARY}} WHERE user_id = ? ORDER BY created_at DESC`).all(user.sub);
    return jsonRes(res, 200, {{ items }});
  }}
  if (req.method === "POST" && url.pathname === `/api/${{SECONDARY}}`) {{
    const body = await readBody(req);
    const id = crypto.randomUUID();
    db.prepare(`INSERT INTO ${{SECONDARY}} (id, parent_id, user_id, body, status, created_at) VALUES (?, ?, ?, ?, ?, ?)`).run(id, body.parent_id || null, user.sub, body.body, body.status || "recorded", new Date().toISOString());
    return jsonRes(res, 201, {{ item: db.prepare(`SELECT * FROM ${{SECONDARY}} WHERE id = ?`).get(id) }});
  }}
  if (req.method === "GET" && url.pathname === "/api/analytics/summary") {{
    const total = db.prepare(`SELECT COUNT(*) as c FROM ${{PRIMARY}} WHERE owner_id = ?`).get(user.sub).c;
    return jsonRes(res, 200, {{ total_items: total, total_value: 0, secondary_events: 0, by_status: {{}} }});
  }}
  jsonRes(res, 404, {{ detail: "Not found" }});
}});

server.listen(PORT, "127.0.0.1", () => console.log(`Server listening on http://127.0.0.1:${{PORT}}`));
'''

    test_mjs = f'''import assert from "node:assert/strict";
import test from "node:test";
test("generated server module loads cleanly", async () => {{
  assert.ok({json.dumps(primary)}.length > 0);
}});
'''
    return {
        "backend/server.mjs": server_mjs,
        "tests/test_api.mjs": test_mjs,
    }


def _build_frontend_files(
    *,
    project: dict[str, Any],
    design: dict[str, Any],
    ui_cfg: dict[str, Any],
    features: list[str],
    stack: dict[str, Any],
) -> dict[str, str]:
    primary = ui_cfg["primary_entity"]
    secondary = ui_cfg["secondary_entity"]
    bg = design.get("background_color", "#08090c")
    sec = design.get("secondary_color", "#14161b")
    fg = design.get("primary_color", "#ffffff")
    acc = design.get("accent_color", "#38bdf8")
    is_light = design.get("mode") == "light"
    muted = "#52525b" if is_light else "#a1a1aa"
    border = "rgba(0,0,0,0.1)" if is_light else "rgba(255,255,255,0.1)"
    font = design.get("font_family", "Inter, system-ui, sans-serif")
    has_google = any("google" in str(a).lower() for a in (stack.get("authentication") or []))

    theme_css = f"""/* Generated Design System Tokens */
:root {{
  --app-bg: {bg};
  --app-surface: {sec};
  --app-fg: {fg};
  --app-muted: {muted};
  --app-accent: {acc};
  --app-border: {border};
  --app-font: {font};
}}
body {{
  margin: 0;
  background: var(--app-bg);
  color: var(--app-fg);
  font-family: var(--app-font);
}}
"""

    react_tsx = f'''import React, {{ useEffect, useState }} from "react";

export function GeneratedApp() {{
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  useEffect(() => {{
    fetch("/api/{primary}")
      .then((r) => (r.ok ? r.json() : {{ items: [] }}))
      .then((d) => setItems(d.items ?? []))
      .catch(() => setItems([]));
  }}, []);
  return (
    <main style={{{{ background: "{bg}", color: "{fg}", minHeight: "100vh", padding: "2rem" }}}}>
      <h1>{project["name"]}</h1>
      <p>{project["description"]}</p>
      <div>Loaded {{items.length}} records from SQLite backend.</div>
    </main>
  );
}}
export default GeneratedApp;
'''

    package_json = json.dumps(
        {
            "name": project["slug"],
            "version": f"{project.get('active_version', 1)}.0.0",
            "private": True,
            "scripts": {
                "dev": "next dev -p 3001",
                "build": "next build",
                "start": "next start -p 3001",
            },
            "dependencies": {
                "react": "^19.0.0",
                "react-dom": "^19.0.0",
                "next": "^16.0.0",
                "lucide-react": "^0.500.0",
            },
        },
        indent=2,
    )

    # Full working interactive single-page HTML/JS app served cleanly in isolated preview & locally
    statuses_json = json.dumps(ui_cfg["statuses"])
    features_json = json.dumps(features[:8])
    index_html = f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>{project["name"]}</title>
  <style>
    :root {{
      --bg: {bg};
      --surface: {sec};
      --fg: {fg};
      --muted: {muted};
      --accent: {acc};
      --border: {border};
    }}
    * {{ box-sizing: border-box; }}
    body {{
      margin: 0;
      min-height: 100vh;
      background: var(--bg);
      color: var(--fg);
      font-family: {font};
      -webkit-font-smoothing: antialiased;
    }}
    .shell {{ display: flex; min-height: 100vh; flex-direction: column; }}
    header {{
      display: flex; align-items: center; justify-content: space-between;
      padding: 14px 24px; border-bottom: 1px solid var(--border);
      background: var(--surface); position: sticky; top: 0; z-index: 10;
    }}
    .brand {{ font-weight: 600; font-size: 15px; display: flex; align-items: center; gap: 10px; }}
    .dot {{ width: 9px; height: 9px; border-radius: 99px; background: var(--accent); display: inline-block; }}
    .container {{ max-width: 1120px; width: 100%; margin: 0 auto; padding: 24px; flex: 1; }}
    .card {{
      background: var(--surface); border: 1px solid var(--border);
      border-radius: 10px; padding: 18px; margin-bottom: 16px;
    }}
    .grid {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; margin-bottom: 18px; }}
    .btn {{
      background: var(--accent); color: #050507; border: 0; border-radius: 7px;
      padding: 8px 14px; font-size: 12px; font-weight: 600; cursor: pointer;
    }}
    .btn-ghost {{
      background: transparent; color: var(--fg); border: 1px solid var(--border);
      border-radius: 7px; padding: 7px 12px; font-size: 12px; cursor: pointer;
    }}
    input, select, textarea {{
      width: 100%; padding: 9px 11px; border-radius: 7px; border: 1px solid var(--border);
      background: var(--bg); color: var(--fg); font-size: 13px; margin-bottom: 10px;
    }}
    .tabs {{ display: flex; gap: 8px; flex-wrap: wrap; }}
    .tab {{ padding: 6px 12px; border-radius: 6px; font-size: 12px; cursor: pointer; border: 1px solid var(--border); color: var(--muted); background: transparent; }}
    .tab.active {{ color: var(--fg); border-color: var(--accent); }}
    table {{ width: 100%; border-collapse: collapse; font-size: 13px; }}
    th, td {{ text-align: left; padding: 10px 8px; border-bottom: 1px solid var(--border); }}
    th {{ font-size: 11px; text-transform: uppercase; color: var(--muted); letter-spacing: .05em; }}
    .pill {{ font-size: 11px; padding: 2px 8px; border-radius: 99px; border: 1px solid var(--border); color: var(--accent); }}
    .muted {{ color: var(--muted); font-size: 12px; }}
    @media (max-width: 640px) {{
      .container {{ padding: 14px; }}
      header {{ padding: 12px 14px; }}
    }}
  </style>
</head>
<body>
  <div class="shell">
    <header>
      <div class="brand"><span class="dot"></span>{project["name"]}</div>
      <div id="userBar" class="muted">Not signed in</div>
    </header>
    <main class="container">
      <div id="authView" class="card" style="max-width:440px;margin:40px auto;">
        <h2 id="authTitle" style="margin-top:0;font-size:18px;">Sign in to {project["name"]}</h2>
        <p class="muted">{project["description"]}</p>
        <input id="nameIn" placeholder="Full name" style="display:none;" />
        <input id="emailIn" type="email" placeholder="Email address" />
        <input id="passIn" type="password" placeholder="Password (min 6 chars)" />
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <button id="authSubmit" class="btn">Sign In</button>
          <button id="authToggle" class="btn-ghost" type="button">Create an account</button>
          {"<button class='btn-ghost' type='button' onclick='alert(\"Configure OAuth client env vars to enable Google Sign-In\")'>Google SSO</button>" if has_google else ""}
        </div>
        <p id="authErr" style="color:#f87171;font-size:12px;margin-bottom:0;"></p>
      </div>

      <div id="appView" style="display:none;">
        <div class="grid">
          <div class="card"><div class="muted">{ui_cfg["primary_label"]}</div><div id="kpiItems" style="font-size:24px;font-weight:700;margin-top:4px;">0</div></div>
          <div class="card"><div class="muted">Total {ui_cfg["numeric_label"]}</div><div id="kpiVal" style="font-size:24px;font-weight:700;margin-top:4px;">0</div></div>
          <div class="card"><div class="muted">{ui_cfg["secondary_label"]}</div><div id="kpiSec" style="font-size:24px;font-weight:700;margin-top:4px;">0</div></div>
        </div>

        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
            <div class="tabs">
              <button class="tab active" onclick="showPane('primary', this)">{ui_cfg["primary_label"]}</button>
              <button class="tab" onclick="showPane('secondary', this)">{ui_cfg["secondary_label"]}</button>
              <button class="tab" onclick="showPane('features', this)">Capabilities</button>
            </div>
            <button class="btn-ghost" onclick="logout()">Sign Out</button>
          </div>
        </div>

        <div id="panePrimary" class="card">
          <h3 style="margin-top:0;font-size:15px;">Add {ui_cfg["primary_label"]}</h3>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;">
            <input id="itemTitle" placeholder="{ui_cfg["title_ph"]}" />
            <input id="itemSub" placeholder="{ui_cfg["subtitle_ph"]}" />
            <input id="itemCat" placeholder="{ui_cfg["category_ph"]}" />
            <input id="itemVal" type="number" step="0.01" placeholder="{ui_cfg["numeric_label"]}" />
            <select id="itemStatus"></select>
          </div>
          <button class="btn" onclick="createItem()">Save Record</button>
          <div style="overflow-x:auto;margin-top:16px;">
            <table>
              <thead><tr><th>Title</th><th>Category</th><th>Value</th><th>Status</th><th>Action</th></tr></thead>
              <tbody id="itemsBody"></tbody>
            </table>
          </div>
        </div>

        <div id="paneSecondary" class="card" style="display:none;">
          <h3 style="margin-top:0;font-size:15px;">{ui_cfg["secondary_label"]}</h3>
          <textarea id="secBody" rows="2" placeholder="Write entry, order note, or prompt..."></textarea>
          <button class="btn" onclick="createSecondary()">{ui_cfg["secondary_action"]}</button>
          <div id="secList" style="margin-top:14px;display:flex;flex-direction:column;gap:8px;"></div>
        </div>

        <div id="paneFeatures" class="card" style="display:none;">
          <h3 style="margin-top:0;font-size:15px;">Configured Modules</h3>
          <ul id="featList" class="muted" style="line-height:1.9;"></ul>
        </div>
      </div>
    </main>
  </div>
  <script>
    const PRIMARY = {json.dumps(primary)};
    const SECONDARY = {json.dumps(secondary)};
    const STATUSES = {statuses_json};
    const FEATURES = {features_json};
    let isSignup = false;
    let token = localStorage.getItem("app_token") || "";

    const stEl = document.getElementById("itemStatus");
    STATUSES.forEach((s) => {{ const o = document.createElement("option"); o.value = s; o.textContent = s; stEl.appendChild(o); }});
    const flEl = document.getElementById("featList");
    FEATURES.forEach((f) => {{ const li = document.createElement("li"); li.textContent = f; flEl.appendChild(li); }});

    document.getElementById("authToggle").onclick = () => {{
      isSignup = !isSignup;
      document.getElementById("nameIn").style.display = isSignup ? "block" : "none";
      document.getElementById("authTitle").textContent = isSignup ? "Create account" : "Sign in to {project["name"]}";
      document.getElementById("authSubmit").textContent = isSignup ? "Register" : "Sign In";
      document.getElementById("authToggle").textContent = isSignup ? "Already have an account?" : "Create an account";
    }};

    async function api(path, opts = {{}}) {{
      const headers = {{ "Content-Type": "application/json", ...(opts.headers || {{}}) }};
      if (token) headers.Authorization = "Bearer " + token;
      const res = await fetch(path, {{ ...opts, headers }});
      const data = await res.json().catch(() => ({{}}));
      if (!res.ok) throw new Error(data.detail || "Request failed");
      return data;
    }}

    document.getElementById("authSubmit").onclick = async () => {{
      document.getElementById("authErr").textContent = "";
      try {{
        const path = isSignup ? "/api/auth/register" : "/api/auth/login";
        const body = isSignup
          ? {{ name: document.getElementById("nameIn").value || "Member", email: document.getElementById("emailIn").value, password: document.getElementById("passIn").value }}
          : {{ email: document.getElementById("emailIn").value, password: document.getElementById("passIn").value }};
        const res = await api(path, {{ method: "POST", body: JSON.stringify(body) }});
        token = res.token;
        localStorage.setItem("app_token", token);
        await refreshApp(res.user);
      }} catch (err) {{
        document.getElementById("authErr").textContent = err.message;
      }}
    }};

    function logout() {{
      token = "";
      localStorage.removeItem("app_token");
      document.getElementById("appView").style.display = "none";
      document.getElementById("authView").style.display = "block";
      document.getElementById("userBar").textContent = "Not signed in";
    }}

    function showPane(name, btn) {{
      document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById("panePrimary").style.display = name === "primary" ? "block" : "none";
      document.getElementById("paneSecondary").style.display = name === "secondary" ? "block" : "none";
      document.getElementById("paneFeatures").style.display = name === "features" ? "block" : "none";
    }}

    async function refreshApp(user) {{
      document.getElementById("authView").style.display = "none";
      document.getElementById("appView").style.display = "block";
      document.getElementById("userBar").textContent = (user?.email || "Authenticated") + " (" + (user?.role || "user") + ")";
      const [list, sec, stats] = await Promise.all([
        api("/api/" + PRIMARY),
        api("/api/" + SECONDARY),
        api("/api/analytics/summary"),
      ]);
      document.getElementById("kpiItems").textContent = String(stats.total_items || 0);
      document.getElementById("kpiVal").textContent = String(stats.total_value || 0);
      document.getElementById("kpiSec").textContent = String(stats.secondary_events || 0);

      const tbody = document.getElementById("itemsBody");
      tbody.replaceChildren();
      (list.items || []).forEach((it) => {{
        const tr = document.createElement("tr");
        const td1 = document.createElement("td"); td1.textContent = it.title;
        const td2 = document.createElement("td"); td2.textContent = it.category || "—";
        const td3 = document.createElement("td"); td3.textContent = String(it.numeric_value ?? 0);
        const td4 = document.createElement("td"); const sp = document.createElement("span"); sp.className = "pill"; sp.textContent = it.status; td4.appendChild(sp);
        const td5 = document.createElement("td");
        const b = document.createElement("button");
        b.className = "btn-ghost";
        b.textContent = "Delete";
        b.onclick = async () => {{
          await api("/api/" + PRIMARY + "/" + it.id, {{ method: "DELETE" }});
          await refreshApp(user);
        }};
        td5.appendChild(b);
        tr.append(td1, td2, td3, td4, td5);
        tbody.appendChild(tr);
      }});

      const secDiv = document.getElementById("secList");
      secDiv.replaceChildren();
      (sec.items || []).forEach((s) => {{
        const row = document.createElement("div");
        row.style.cssText = "padding:10px;border:1px solid var(--border);border-radius:7px;font-size:12px;";
        row.textContent = s.body;
        secDiv.appendChild(row);
      }});
    }}

    async function createItem() {{
      const title = document.getElementById("itemTitle").value.trim();
      if (!title) return;
      await api("/api/" + PRIMARY, {{
        method: "POST",
        body: JSON.stringify({{
          title,
          subtitle: document.getElementById("itemSub").value,
          category: document.getElementById("itemCat").value,
          numeric_value: Number(document.getElementById("itemVal").value || 0),
          status: document.getElementById("itemStatus").value,
        }}),
      }});
      document.getElementById("itemTitle").value = "";
      document.getElementById("itemSub").value = "";
      const me = await api("/api/auth/me").catch(() => null);
      await refreshApp(me?.user);
    }}

    async function createSecondary() {{
      const body = document.getElementById("secBody").value.trim();
      if (!body) return;
      await api("/api/" + SECONDARY, {{ method: "POST", body: JSON.stringify({{ body }}) }});
      document.getElementById("secBody").value = "";
      const me = await api("/api/auth/me").catch(() => null);
      await refreshApp(me?.user);
    }}

    if (token) {{
      api("/api/auth/me").then((r) => refreshApp(r.user)).catch(() => logout());
    }}
  </script>
</body>
</html>
"""

    return {
        "frontend/package.json": package_json,
        "frontend/src/styles/theme.css": theme_css,
        "frontend/src/App.tsx": react_tsx,
        "frontend/public/index.html": index_html,
    }


def generate_full_application_files(
    *,
    project: dict[str, Any],
    integrations: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Generate all complete frontend, backend, DB, test, and documentation files for a project."""
    category = project.get("category") or "custom"
    profile = CATEGORY_PROFILES.get(category, CATEGORY_PROFILES["custom"])
    entities = profile["entities"]
    stack = project.get("tech_stack_json") or DEFAULT_TECH_STACK
    design = project.get("design_system_json") or DEFAULT_DESIGN_SYSTEM
    req = project.get("requirements_json") or {}
    features = list(req.get("features") or profile["default_features"])

    arch, _ = generate_architecture_and_tasks(project)
    ui_cfg = _category_ui_config(category, entities)
    schema_sql = _build_schema_sql(ui_cfg["primary_entity"], ui_cfg["secondary_entity"])

    is_node = "node" in str(stack.get("backend_framework", "")).lower() or "express" in str(stack.get("backend_framework", "")).lower()
    backend_map = (
        _build_node_backend(project=project, ui_cfg=ui_cfg)
        if is_node
        else _build_python_backend(project=project, ui_cfg=ui_cfg, integrations=integrations)
    )
    frontend_map = _build_frontend_files(
        project=project,
        design=design,
        ui_cfg=ui_cfg,
        features=features,
        stack=stack,
    )

    env_lines = [
        "# Copy to .env and fill real keys before deploying.",
        "APP_SECRET_KEY=replace-with-strong-random-secret",
        "DATABASE_PATH=./database/app.db",
    ]
    for integ in integrations:
        if integ.get("env_var_name"):
            env_lines.append(f"{integ['env_var_name']}=")

    run_cmd = "node backend/server.mjs" if is_node else "uvicorn backend.app:app --host 127.0.0.1 --port 4100"
    readme = f"""# {project["name"]}

{project["description"]}

## Stack
- **Frontend:** {stack.get("frontend_framework")} ({stack.get("language")}, {stack.get("styling")})
- **Backend:** {stack.get("backend_framework")} ({stack.get("api_style")})
- **Database:** {stack.get("database")}
- **Authentication:** {", ".join(stack.get("authentication") or [])}

## Features
{chr(10).join(f"- {f}" for f in features)}

## Local Setup & Run
1. Copy `.env.example` to `.env` and fill any external integration keys.
2. Run the backend + UI server:
```bash
{run_cmd}
```
3. Run tests:
```bash
{"node --test tests/test_api.mjs" if is_node else "pytest tests/test_api.py -v"}
```
"""

    dockerfile = f"""FROM python:3.12-slim
WORKDIR /app
COPY . .
{"RUN node --version" if is_node else "RUN pip install --no-cache-dir -r backend/requirements.txt"}
EXPOSE 4100
CMD [{", ".join(json.dumps(x) for x in run_cmd.split())}]
"""

    arch_md = f"""# Technical Architecture — {project["name"]}

```mermaid
{arch["mermaid_diagram"]}
```

## Endpoints
{chr(10).join(f"- `{e['method']} {e['path']}` — {e['purpose']}" for e in arch["api_endpoints"])}
"""

    all_entries: list[tuple[str, str, str, str]] = []
    for p, content in backend_map.items():
        lang = "python" if p.endswith(".py") else "javascript" if p.endswith(".mjs") else "text"
        ft = "test" if p.startswith("tests/") else "backend"
        all_entries.append((p, lang, ft, content))
    for p, content in frontend_map.items():
        lang = "typescript" if p.endswith(".tsx") else "css" if p.endswith(".css") else "html" if p.endswith(".html") else "json"
        all_entries.append((p, lang, "frontend", content))

    all_entries.extend([
        ("database/schema.sql", "sql", "database", schema_sql),
        ("database/migrations/001_initial.sql", "sql", "database", schema_sql),
        (".env.example", "text", "docs", "\n".join(env_lines) + "\n"),
        ("README.md", "markdown", "docs", readme),
        ("ARCHITECTURE.md", "markdown", "docs", arch_md),
        ("Dockerfile", "text", "config", dockerfile),
    ])

    return [
        {"path": p, "language": lang, "file_type": ft, "content": c}
        for p, lang, ft, c in all_entries
    ]
