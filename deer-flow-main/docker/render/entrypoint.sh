#!/usr/bin/env sh
set -eu

export PORT="${PORT:-10000}"
export DEER_FLOW_PROJECT_ROOT="${DEER_FLOW_PROJECT_ROOT:-/app}"
export DEER_FLOW_HOME="${DEER_FLOW_HOME:-/app/backend/.deer-flow}"
export DEER_FLOW_CONFIG_PATH="${DEER_FLOW_CONFIG_PATH:-/app/config.yaml}"
export DEER_FLOW_EXTENSIONS_CONFIG_PATH="${DEER_FLOW_EXTENSIONS_CONFIG_PATH:-/app/extensions_config.json}"
export DEER_FLOW_SKILLS_PATH="${DEER_FLOW_SKILLS_PATH:-/app/skills}"
export DEER_FLOW_INTERNAL_GATEWAY_BASE_URL="${DEER_FLOW_INTERNAL_GATEWAY_BASE_URL:-http://127.0.0.1:8001}"
export AUTH_TRUSTED_PROXIES="${AUTH_TRUSTED_PROXIES:-127.0.0.1}"

mkdir -p "$DEER_FLOW_HOME"

# Prefer Render Secret File at /etc/secrets/config.yaml if present and target does not exist.
if [ ! -f "$DEER_FLOW_CONFIG_PATH" ]; then
  if [ -f /etc/secrets/config.yaml ]; then
    cp /etc/secrets/config.yaml "$DEER_FLOW_CONFIG_PATH"
  elif [ -f /app/config.example.yaml ]; then
    cp /app/config.example.yaml "$DEER_FLOW_CONFIG_PATH"
  fi
fi

if [ ! -f "$DEER_FLOW_EXTENSIONS_CONFIG_PATH" ]; then
  if [ -f /etc/secrets/extensions_config.json ]; then
    cp /etc/secrets/extensions_config.json "$DEER_FLOW_EXTENSIONS_CONFIG_PATH"
  elif [ -f /app/extensions_config.example.json ]; then
    cp /app/extensions_config.example.json "$DEER_FLOW_EXTENSIONS_CONFIG_PATH"
  else
    printf '{}\n' > "$DEER_FLOW_EXTENSIONS_CONFIG_PATH"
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
