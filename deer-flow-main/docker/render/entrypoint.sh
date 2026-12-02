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
  fi
fi

# Auto-wire database and optional LLM providers from environment variables when
# config.yaml exists (even if seeded from example or a secrets file with no models).
if [ -f "$LUMINA_AI_CONFIG_PATH" ]; then
  /app/backend/.venv/bin/python - <<'PY'
import os
import sys
from pathlib import Path
import yaml

cfg_path = Path(os.environ["LUMINA_AI_CONFIG_PATH"])
data = yaml.safe_load(cfg_path.read_text(encoding="utf-8")) or {}
updated = False

database_url = (os.environ.get("DATABASE_URL") or "").strip()
if database_url and (data.get("database") or {}).get("backend") != "postgres":
    db_cfg = dict(data.get("database") or {})
    db_cfg["backend"] = "postgres"
    db_cfg["postgres_url"] = "$DATABASE_URL"
    data["database"] = db_cfg
    updated = True

models = list(data.get("models") or [])
if not models:
    def _has_env(name: str) -> bool:
        return bool((os.environ.get(name) or "").strip())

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

    if _has_env("GROQ_API_KEY"):
        groq_model = (os.environ.get("GROQ_MODEL") or "llama-3.3-70b-versatile").strip()
        models.append({
            "name": "groq-llama",
            "display_name": f"{groq_model} (Groq)",
            "use": "langchain_openai:ChatOpenAI",
            "model": groq_model,
            "base_url": "https://api.groq.com/openai/v1",
            "api_key": "$GROQ_API_KEY",
        })

    gemini_env = "GEMINI_API_KEY" if _has_env("GEMINI_API_KEY") else ("GOOGLE_API_KEY" if _has_env("GOOGLE_API_KEY") else "")
    if gemini_env:
        gemini_model = (os.environ.get("GEMINI_MODEL") or "gemini-2.5-flash").strip()
        models.append({
            "name": "gemini-flash",
            "display_name": f"{gemini_model} (Gemini)",
            "use": "langchain_google_genai:ChatGoogleGenerativeAI",
            "model": gemini_model,
            "google_api_key": f"${gemini_env}",
        })

    if _has_env("OPENAI_API_KEY"):
        openai_model = (os.environ.get("OPENAI_MODEL") or "gpt-4o-mini").strip()
        openai_entry = {
            "name": "gpt-4o-mini",
            "display_name": f"{openai_model} (OpenAI)",
            "use": "langchain_openai:ChatOpenAI",
            "model": openai_model,
            "api_key": "$OPENAI_API_KEY",
        }
        openai_base = (os.environ.get("OPENAI_BASE_URL") or os.environ.get("OPENAI_API_BASE") or "").strip()
        if openai_base:
            openai_entry["base_url"] = openai_base
        models.append(openai_entry)

    if _has_env("ANTHROPIC_API_KEY"):
        anthropic_model = (os.environ.get("ANTHROPIC_MODEL") or "claude-sonnet-4-20250514").strip()
        models.append({
            "name": "claude-sonnet",
            "display_name": f"{anthropic_model} (Anthropic)",
            "use": "langchain_anthropic:ChatAnthropic",
            "model": anthropic_model,
            "api_key": "$ANTHROPIC_API_KEY",
            "max_tokens": 4096,
        })

    if _has_env("DEEPSEEK_API_KEY"):
        deepseek_model = (os.environ.get("DEEPSEEK_MODEL") or "deepseek-chat").strip()
        models.append({
            "name": "deepseek-chat",
            "display_name": f"{deepseek_model} (DeepSeek)",
            "use": "luminaai.models.patched_deepseek:PatchedChatDeepSeek",
            "model": deepseek_model,
            "api_base": "https://api.deepseek.com",
            "api_key": "$DEEPSEEK_API_KEY",
        })

    if _has_env("OPENROUTER_API_KEY"):
        openrouter_model = (os.environ.get("OPENROUTER_MODEL") or "openai/gpt-4o-mini").strip()
        models.append({
            "name": "openrouter-default",
            "display_name": f"{openrouter_model} (OpenRouter)",
            "use": "langchain_openai:ChatOpenAI",
            "model": openrouter_model,
            "base_url": "https://openrouter.ai/api/v1",
            "api_key": "$OPENROUTER_API_KEY",
        })

    if models:
        data["models"] = models
        updated = True
        print(f"[render-entrypoint] Auto-configured {len(models)} chat model(s) from environment variables.", file=sys.stderr)
    else:
        print(
            "[render-entrypoint] WARNING: No models configured in config.yaml and no LLM API key env var "
            "(GEMINI_API_KEY, GOOGLE_API_KEY, GROQ_API_KEY, OPENAI_API_KEY, ANTHROPIC_API_KEY, DEEPSEEK_API_KEY, "
            "OPENROUTER_API_KEY, OLLAMA_BASE_URL) is set. Add a model in Settings -> Models or set an env var.",
            file=sys.stderr,
        )

if updated:
    cfg_path.write_text(yaml.safe_dump(data, sort_keys=False), encoding="utf-8")
PY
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

# Pre-warm auth/Postgres connection pool before nginx accepts public traffic.
curl -fsS --max-time 20 http://127.0.0.1:8001/api/v1/auth/setup-status >/dev/null 2>&1 || true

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
