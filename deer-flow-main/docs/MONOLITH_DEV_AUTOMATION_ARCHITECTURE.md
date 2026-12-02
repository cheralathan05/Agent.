# MONOLITH — Developer Automation & Project Control Center Architecture

## 1. Repository Reuse & Integration Strategy

| Layer | Existing Component Reused | Extension / New Module |
| --- | --- | --- |
| **Auth & Sessions** | `AuthMiddleware`, `CSRFMiddleware`, `UserRow`, `AuthProvider`, cookie/JWT + PAT auth | Reuses existing user identity (`get_current_user_from_request` / `get_effective_user_id()`); adds dedicated device pairing + rotating `Device <token>` auth on `/api/dev-automation/agent/*` and `/api/dev-automation/ws/agent`. |
| **Database & Migrations** | SQLAlchemy 2.0 async engine (`deerflow.persistence.engine`) + Alembic (`migrations/versions/`) | Adds 13 `dev_*` tables in `deerflow.persistence.dev_automation` + Alembic revision `0065_monolith_dev_automation`, keeping existing `projects` and `scheduled_tasks` backward-compatible. |
| **Encryption & Secrets** | `CredentialsCipher` (`DEER_FLOW_CREDENTIALS_KEY` / `.credentials_key`) | Encrypts stored GitHub tokens at rest; redacts secret patterns in all execution logs and responses. |
| **AI Runtime** | `create_chat_model` + configured Ollama / cloud models in `config.yaml` | Powers project-aware AI Developer Assistant (`ai_service.py`) grounded in real Local Agent Git/project inspection and execution logs. |
| **Frontend Shell** | `WorkspaceLayout`, `WorkspaceContent`, `WorkspaceSidebar`, shadcn/Radix UI, OKLCH tokens, `src/core/api/fetcher.ts` | Adds **DEVELOPER AUTOMATION** section (13 routes under `/workspace/automation/*`) with shared shell header, breadcrumbs, project context, and live WebSocket updates. |

## 2. Database Tables (`0065_monolith_dev_automation`)

1. `dev_devices`: Registered Windows machines (`id`, `user_id`, `name`, `hostname`, `os_version`, `agent_version`, `token_hash`, `previous_token_hash`, `token_expires_at`, `status`, `capabilities_json`, `last_heartbeat_at`, timestamps).
2. `dev_device_pairings`: Single-use short-lived pairing codes (`id`, `user_id`, `pairing_code_hash`, `device_name`, `expires_at`, `consumed_at`, `device_id`, `created_at`).
3. `dev_projects`: Registered local codebases (`id`, `user_id`, `device_id`, `name`, `display_name`, `local_path`, `status`, `is_git_repo`, `default_branch`, `current_branch`, `git_remote_url`, `languages_json`, `frameworks_json`, `package_managers_json`, `scripts_json`, `dependencies_json`, `git_summary_json`, `last_inspected_at`, timestamps).
4. `dev_git_configs`: Per-project Git safety rules (`project_id`, `user_id`, `auto_commit_enabled`, `auto_push_enabled`, `require_approval_for_push`, `protected_branches_json`, `excluded_paths_json`, `commit_template`, `updated_at`).
5. `dev_github_connections`: Per-user GitHub credentials (`id`, `user_id`, `github_user_id`, `username`, `avatar_url`, `scopes_json`, `encrypted_access_token`, `token_type`, `status`, `last_error`, `last_verified_at`, timestamps).
6. `dev_github_repositories`: Synced & project-linked GitHub repos (`id`, `user_id`, `connection_id`, `project_id`, `github_repo_id`, `full_name`, `html_url`, `default_branch`, `private`, `open_prs_count`, `open_issues_count`, `last_synced_at`).
7. `dev_automations`: Persistent per-project schedules (`id`, `user_id`, `project_id`, `name`, `description`, `schedule_type`, `schedule_spec`, `timezone`, `commands_json`, `git_policy_json`, `enabled`, `paused`, `retry_max`, `missed_policy`, `next_run_at`, `last_run_at`, `last_status`, timestamps).
8. `dev_workflows`: Saved visual DAG workflows (`id`, `user_id`, `project_id`, `name`, `description`, `nodes_json`, `edges_json`, `is_valid`, `validation_errors_json`, `schedule_spec`, `enabled`, timestamps).
9. `dev_executions`: Persistent execution history across Git, commands, tests, builds, automations, workflows, and multi-project batches (`id`, `user_id`, `project_id`, `device_id`, `automation_id`, `workflow_id`, `batch_id`, `kind`, `trigger`, `title`, `command`, `status`, `exit_code`, `commit_hash`, `output`, `error`, `metadata_json`, `idempotency_key`, `started_at`, `finished_at`, `duration_ms`, `created_at`).
10. `dev_workflow_steps`: Per-node workflow execution trace (`id`, `execution_id`, `user_id`, `node_id`, `node_type`, `label`, `status`, `output`, `error`, `started_at`, `finished_at`, `duration_ms`).
11. `dev_approval_requests`: Human-in-the-loop approval gates (`id`, `user_id`, `execution_id`, `project_id`, `action_type`, `summary`, `command_preview`, `status`, `decided_at`, `created_at`).
12. `dev_notifications`: Persistent alerts (`id`, `user_id`, `project_id`, `execution_id`, `category`, `severity`, `title`, `message`, `read_at`, `created_at`).
13. `dev_audit_logs`: Security & action audit trail (`id`, `user_id`, `device_id`, `action`, `resource_type`, `resource_id`, `details_json`, `created_at`).

## 3. Windows Local Agent Protocol & Security

- **Outbound Connection**: Windows agent connects outbound to `/api/dev-automation/ws/agent` using a rotated SHA-256 hashed Bearer device token (`Authorization: Device <token>`).
- **Pairing Flow**: Browser generates a short-lived single-use pairing code -> user runs `monolith_agent.py pair --server ... --code ...` -> agent receives long random token, stores locally in `%LOCALAPPDATA%\MONOLITH\agent.json`, and connects immediately.
- **Safety Enforcement**:
  - Path restriction: commands only execute inside registered project directories; directory traversal (`..`) and arbitrary path execution are rejected on both Gateway and Agent.
  - Command allowlisting & injection prevention: `subprocess` executes with `shell=False` or validated executable allowlist (`git`, `npm`, `pnpm`, `yarn`, `python`, `pytest`, `uv`, `mvn`, `gradle`, `tsc`, `eslint`, `ruff`, `node`); dangerous/custom commands require an explicit `dev_approval_requests` approval before dispatch.
  - Secret redaction: output streams and stored logs pass through `redact_secrets()` before persistence and display.

## 4. Required Environment Variables & Credentials

- `DEER_FLOW_CREDENTIALS_KEY`: Optional Fernet key for encrypting stored GitHub credentials (auto-generated into `.credentials_key` in single-node dev if unset).
- `GITHUB_OAUTH_CLIENT_ID` / `GITHUB_OAUTH_CLIENT_SECRET`: Optional for GitHub OAuth web flow; users can also connect via encrypted GitHub Personal Access Token directly from the GitHub page.
- Local Ollama (`http://127.0.0.1:11434`) or configured LLM keys in `config.yaml` / `.env` for AI Developer Assistant synthesis.
