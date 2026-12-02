// Render Free Tier cold starts + Free Postgres wake-up can exceed 5s on the
// initial setup-status/session check; allow enough headroom before failing over.
export const AUTH_REQUEST_TIMEOUT_MS = 25_000;
