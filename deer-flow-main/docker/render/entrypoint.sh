#!/usr/bin/env sh
set -eu

export PORT="${PORT:-10000}"
export LUMINA_AI_PROJECT_ROOT="${LUMINA_AI_PROJECT_ROOT:-/app}"
export LUMINA_AI_HOME="${LUMINA_AI_HOME:-/app/backend/.lumina-ai}"
export LUMINA_AI_CONFIG_PATH="${LUMINA_AI_CONFIG_PATH:-/app/config.yaml}"
export LUMINA_AI_EXTENSIONS_CONFIG_PATH="${LUMINA_AI_EXTENSIONS_CONFIG_PATH:-/app/extensions_config.json}"
export LUMINA_AI_SKILLS_PATH="${LUMINA_AI_SKILLS_PATH:-/app/skills}"
export LUMINA_AI_INTERNAL_GATEWAY_BASE_URL="${LUMINA_AI_INTERNAL_GATEWAY_BASE_URL:-http://127.0.0.1:8001}"
export AUTH_TRUSTED_PROXIES="${AUTH_TRUSTED_PROXIES:-127.0.0.1}"

mkdir -p "$LUMINA_AI_HOME"

# Prefer Render Secret File at /etc/secrets/config.yaml if present and target does not exist.
if [ ! -f "$LUMINA_AI_CONFIG_PATH" ]; then
  if [ -f /etc/secrets/config.yaml ]; then
    cp /etc/secrets/config.yaml "$LUMINA_AI_CONFIG_PATH"
  elif [ -f /app/config.example.yaml ]; then
    cp /app/config.example.yaml "$LUMINA_AI_CONFIG_PATH"
    # Auto-wire database and optional LLM providers from environment variables if set.
    /app/backend/.venv/bin/python - <<'PY'
import os
from pathlib import Path
import yaml

cfg_path = Path(os.environ["LUMINA_AI_CONFIG_PATH"])
data = yaml.safe_load(cfg_path.read_text(encoding="utf-8")) or {}
updated = False

database_url = (os.environ.get("DATABASE_URL") or "").strip()
if database_url:
    db_cfg = dict(data.get("database") or {})
    db_cfg["backend"] = "postgres"
    db_cfg["postgres_url"] = "$DATABASE_URL"
    data["database"] = db_cfg
    updated = True

models = list(data.get("models") or [])

ollama_url = (os.environ.get("OLLAMA_BASE_URL") or "").strip()
ollama_model = (os.environ.get("OLLAMA_MODEL") or "qwen2.5:0.5b").strip()
if ollama_url:
    models.append({
        "name": "ollama-local",
        "display_name": f"{ollama_model} (Ollama Tunnel)",
        "use": "langchain_ollama:ChatOllama",
        "model": ollama_model,
        "base_url": ollama_url,
    })

if os.environ.get("GROQ_API_KEY"):
    models.append({
        "name": "groq-llama",
        "display_name": "Llama 3.3 70B (Groq)",
        "use": "langchain_openai:ChatOpenAI",
        "model": "llama-3.3-70b-versatile",
        "api_base": "https://api.groq.com/openai/v1",
        "api_key": "$GROQ_API_KEY",
    })

if os.environ.get("GEMINI_API_KEY"):
    models.append({
        "name": "gemini-flash",
        "display_name": "Gemini 2.5 Flash",
        "use": "langchain_google_genai:ChatGoogleGenerativeAI",
        "model": "gemini-2.5-flash",
        "google_api_key": "$GEMINI_API_KEY",
    })

if os.environ.get("OPENAI_API_KEY"):
    models.append({
        "name": "gpt-4o-mini",
        "display_name": "GPT-4o mini",
        "use": "langchain_openai:ChatOpenAI",
        "model": "gpt-4o-mini",
        "api_key": "$OPENAI_API_KEY",
    })

if models:
    data["models"] = models
    updated = True

if updated:
    cfg_path.write_text(yaml.safe_dump(data, sort_keys=False), encoding="utf-8")
PY
  fi
fi

if [ ! -f "$LUMINA_AI_EXTENSIONS_CONFIG_PATH" ]; then
  if [ -f /etc/secrets/extensions_config.json ]; then
    cp /etc/secrets/extensions_config.json "$LUMINA_AI_EXTENSIONS_CONFIG_PATH"
  elif [ -f /app/extensions_config.example.json ]; then
    cp /app/extensions_config.example.json "$LUMINA_AI_EXTENSIONS_CONFIG_PATH"
  else
    printf '{}\n' > "$LUMINA_AI_EXTENSIONS_CONFIG_PATH"
  fi
fi

# Render nginx configuration with Render's assigned $PORT.
envsubst '${PORT}' < /etc/nginx/nginx.render.conf.template > /etc/nginx/nginx.conf

GATEWAY_PID=""
FRONTEND_PID=""
NGINX_PID=""

cleanup() {
  trap - TERM INT
  if [ -n "$NGINX_PID" ]; then kill -TERM "$NGINX_PID" 2>/dev/null || true; fi
  if [ -n "$FRONTEND_PID" ]; then kill -TERM "$FRONTEND_PID" 2>/dev/null || true; fi
  if [ -n "$GATEWAY_PID" ]; then kill -TERM "$GATEWAY_PID" 2>/dev/null || true; fi
  wait || true
}
trap cleanup TERM INT

(
  cd /app/backend
  PYTHONPATH=. exec uv run --no-sync uvicorn app.gateway.app:app \
    --host 127.0.0.1 \
    --port 8001 \
    --workers 1 \
    --timeout-graceful-shutdown 10
) &
GATEWAY_PID=$!

(
  cd /app/frontend
  PORT=3000 HOSTNAME=127.0.0.1 exec pnpm exec next start -H 127.0.0.1 -p 3000
) &
FRONTEND_PID=$!

# Wait briefly for Gateway so /health checks succeed immediately when nginx opens $PORT.
i=0
while [ "$i" -lt 60 ]; do
  if curl -fsS http://127.0.0.1:8001/health >/dev/null 2>&1; then
    break
  fi
  if ! kill -0 "$GATEWAY_PID" 2>/dev/null; then
    echo "Gateway process exited unexpectedly during startup." >&2
    exit 1
  fi
  i=$((i + 1))
  sleep 1
done

nginx -g 'daemon off;' &
NGINX_PID=$!

# Exit if any core process stops so Render restarts the container cleanly.
while true; do
  for pid in "$GATEWAY_PID" "$FRONTEND_PID" "$NGINX_PID"; do
    if ! kill -0 "$pid" 2>/dev/null; then
      wait "$pid" || true
      cleanup
      exit 1
    fi
  done
  sleep 2
done
