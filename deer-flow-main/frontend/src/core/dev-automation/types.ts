export interface DevDevice {
  id: string;
  user_id: string;
  name: string;
  hostname: string;
  os_version: string;
  agent_version: string;
  status: string;
  connected?: boolean;
  capabilities_json: {
    platform?: string;
    machine?: string;
    python_version?: string;
    tools?: Record<string, boolean>;
  };
  last_heartbeat_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DevPairingResult {
  id: string;
  device_name: string;
  pairing_code: string;
  expires_at: string;
  expires_in_seconds: number;
}

export interface DevProject {
  id: string;
  user_id: string;
  device_id: string | null;
  name: string;
  display_name: string;
  local_path: string;
  status: "active" | "archived";
  is_git_repo: boolean;
  default_branch: string | null;
  current_branch: string | null;
  git_remote_url: string | null;
  languages_json: string[];
  frameworks_json: string[];
  package_managers_json: string[];
  scripts_json: Record<string, string>;
  dependencies_json: Array<{ name: string; version: string } | string>;
  git_summary_json: {
    branch?: string;
    ahead?: number;
    behind?: number;
    dirty_count?: number;
    has_conflicts?: boolean;
  };
  last_inspected_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DevGitConfig {
  project_id: string;
  user_id: string;
  auto_commit_enabled: boolean;
  auto_push_enabled: boolean;
  require_approval_for_push: boolean;
  protected_branches_json: string[];
  excluded_paths_json: string[];
  commit_template: string;
  updated_at: string;
}

export interface GitFileStatus {
  path: string;
  index_status: string;
  worktree_status: string;
  staged: boolean;
  unstaged: boolean;
  untracked: boolean;
  conflicted: boolean;
}

export interface GitStatusResponse {
  branch: string;
  ahead: number;
  behind: number;
  files: GitFileStatus[];
  conflicts: string[];
}

export interface GitBranchInfo {
  current: boolean;
  name: string;
  commit: string;
  upstream: string;
}

export interface GitCommitItem {
  hash: string;
  short_hash: string;
  author_name: string;
  author_email: string;
  date: string;
  subject: string;
}

export interface DevGitHubConnection {
  id: string;
  user_id: string;
  github_user_id: string;
  username: string;
  avatar_url: string | null;
  scopes_json: string[];
  token_type: string;
  status: string;
  last_error: string | null;
  last_verified_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DevGitHubRepository {
  id: string;
  user_id: string;
  connection_id: string;
  project_id: string | null;
  github_repo_id: string;
  full_name: string;
  html_url: string;
  default_branch: string;
  private: boolean;
  open_prs_count: number;
  open_issues_count: number;
  last_synced_at: string;
}

export interface DevAutomation {
  id: string;
  user_id: string;
  project_id: string;
  name: string;
  description: string;
  schedule_type: "daily" | "weekly" | "monthly" | "once";
  schedule_spec: string;
  timezone: string;
  commands_json: string[];
  git_policy_json: {
    git_sync_enabled?: boolean;
    push_enabled?: boolean;
    commit_message?: string;
  };
  enabled: boolean;
  paused: boolean;
  retry_max: number;
  missed_policy: "run_once" | "skip";
  next_run_at: string | null;
  last_run_at: string | null;
  last_status: string | null;
  created_at: string;
  updated_at: string;
}

export type WorkflowNodeType =
  | "start"
  | "git_status"
  | "git_fetch"
  | "git_pull"
  | "git_add"
  | "git_commit"
  | "git_push"
  | "run_command"
  | "run_tests"
  | "build"
  | "ai_analysis"
  | "condition"
  | "approval"
  | "notification"
  | "delay"
  | "end";

export interface WorkflowNode {
  id: string;
  type: WorkflowNodeType;
  label: string;
  x: number;
  y: number;
  config: Record<string, unknown>;
}

export interface WorkflowEdge {
  id: string;
  source: string;
  target: string;
  condition?: string | null;
}

export interface DevWorkflow {
  id: string;
  user_id: string;
  project_id: string | null;
  name: string;
  description: string;
  nodes_json: WorkflowNode[];
  edges_json: WorkflowEdge[];
  is_valid: boolean;
  validation_errors_json: string[];
  schedule_spec: string | null;
  enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface DevExecution {
  id: string;
  user_id: string;
  project_id: string | null;
  device_id: string | null;
  automation_id: string | null;
  workflow_id: string | null;
  batch_id: string | null;
  kind: string;
  trigger: string;
  title: string;
  command: string;
  status: string;
  exit_code: number | null;
  commit_hash: string | null;
  output: string;
  error: string | null;
  metadata_json: Record<string, unknown>;
  started_at: string | null;
  finished_at: string | null;
  duration_ms: number | null;
  created_at: string;
}

export interface DevWorkflowStep {
  id: string;
  execution_id: string;
  node_id: string;
  node_type: string;
  label: string;
  status: string;
  output: string;
  error: string | null;
  started_at: string | null;
  finished_at: string | null;
  duration_ms: number | null;
}

export interface DevApprovalRequest {
  id: string;
  user_id: string;
  execution_id: string;
  project_id: string | null;
  action_type: string;
  summary: string;
  command_preview: string;
  status: "pending" | "approved" | "rejected";
  decided_at: string | null;
  created_at: string;
}

export interface DevNotification {
  id: string;
  user_id: string;
  project_id: string | null;
  execution_id: string | null;
  category: string;
  severity: "info" | "success" | "warning" | "error";
  title: string;
  message: string;
  read_at: string | null;
  created_at: string;
}

export interface DevAuditLog {
  id: string;
  user_id: string;
  device_id: string | null;
  action: string;
  resource_type: string;
  resource_id: string;
  details_json: Record<string, unknown>;
  created_at: string;
}

export interface OverviewResponse {
  counts: {
    projects_active: number;
    devices_total: number;
    devices_online: number;
    automations_enabled: number;
    workflows_total: number;
    executions_total: number;
    pending_approvals: number;
    unread_notifications: number;
  };
  github: {
    connected: boolean;
    username: string | null;
    oauth_configured: boolean;
  };
  devices: DevDevice[];
  projects: DevProject[];
  recent_executions: DevExecution[];
  pending_approvals: DevApprovalRequest[];
  recent_notifications: DevNotification[];
}
