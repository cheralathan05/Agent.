export interface BuilderAttachment {
  name: string;
  mime_type: string;
  size_bytes: number;
  content_excerpt?: string;
  is_image?: boolean;
}

export interface BuilderDesignSystem {
  primary_color: string;
  secondary_color: string;
  accent_color: string;
  background_color: string;
  mode: "dark" | "light" | string;
  font_family: string;
  border_style: string;
  layout: string;
  navigation_style: string;
  animation_style: string;
}

export interface BuilderProject {
  id: string;
  user_id: string;
  name: string;
  slug: string;
  prompt: string;
  description: string;
  category: string;
  status: string;
  build_mode: string;
  model_name: string;
  active_version: number;
  requirements_json: {
    overview?: string;
    purpose?: string;
    target_audience?: string;
    features?: string[];
    recommended_missing?: string[];
    custom_features?: string[];
    skip_optional_integrations?: boolean;
  };
  tech_stack_json: {
    frontend_framework?: string;
    language?: string;
    styling?: string;
    component_library?: string;
    backend_framework?: string;
    api_style?: string;
    realtime?: string;
    database?: string;
    orm?: string;
    authentication?: string[];
    deployment?: string;
  };
  design_system_json: Partial<BuilderDesignSystem>;
  architecture_json: {
    folder_structure?: string[];
    database_schema?: Array<{
      table: string;
      columns: Array<{ name: string; type: string }>;
      relationships: string[];
    }>;
    api_endpoints?: Array<{
      method: string;
      path: string;
      auth: boolean;
      purpose: string;
      feature: string;
    }>;
    authentication_flow?: string;
    frontend_components?: string[];
    backend_services?: string[];
    testing_strategy?: string;
    mermaid_diagram?: string;
  };
  attachments_json: BuilderAttachment[];
  preview_url: string;
  preview_port: number | null;
  preview_status: string;
  workspace_path: string;
  created_at: string;
  updated_at: string;
  files_count?: number;
}

export interface BuilderQuestionOption {
  value: string;
  label: string;
  recommended?: boolean;
}

export interface BuilderQuestionCard {
  key: string;
  title: string;
  explanation: string;
  multi_select?: boolean;
  allow_decide?: boolean;
  allow_skip?: boolean;
  allow_custom?: boolean;
  type?: string;
  options: BuilderQuestionOption[];
}

export interface BuilderMessage {
  id: string;
  project_id: string;
  user_id: string;
  role: "user" | "assistant" | string;
  content: string;
  attachments_json: BuilderAttachment[];
  question_card_json: BuilderQuestionCard | null;
  action_json: Record<string, unknown>;
  created_at: string;
}

export interface BuilderAnswer {
  id: string;
  project_id: string;
  user_id: string;
  question_key: string;
  question_text: string;
  category: string;
  answer_json: { values?: string[]; mode?: string };
  is_skipped: boolean;
  is_ai_recommended: boolean;
  created_at: string;
  updated_at: string;
}

export interface BuilderIntegration {
  id: string;
  project_id: string;
  user_id: string;
  provider: string;
  display_name: string;
  reason: string;
  docs_url: string;
  key_portal_url: string;
  env_var_name: string;
  required: boolean;
  status: "needed" | "validated" | "skipped" | "invalid" | "blocked" | string;
  masked_key: string;
  error_message: string | null;
  last_checked_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface BuilderFile {
  id: string;
  project_id: string;
  user_id: string;
  version: number;
  path: string;
  language: string;
  file_type: string;
  content: string;
  size_bytes: number;
  updated_at: string;
}

export interface BuilderTask {
  id: string;
  project_id: string;
  user_id: string;
  version: number;
  stage_key: string;
  title: string;
  description: string;
  depends_on_json: string[];
  status: string;
  output_summary: string;
  error_message: string | null;
  order_index: number;
  started_at: string | null;
  finished_at: string | null;
}

export interface BuilderBuildStage {
  key: string;
  label: string;
  status: string;
  detail: string;
}

export interface BuilderBuild {
  id: string;
  project_id: string;
  user_id: string;
  version: number;
  status: string;
  current_stage: string;
  stages_json: BuilderBuildStage[];
  estimated_seconds: number;
  logs_text: string;
  error_summary: string | null;
  started_at: string;
  finished_at: string | null;
}

export interface BuilderVersion {
  id: string;
  project_id: string;
  user_id: string;
  version_number: number;
  summary: string;
  prompt_instruction: string;
  snapshot_meta_json: Record<string, unknown>;
  created_at: string;
}

export interface BuilderTestReport {
  id: string;
  project_id: string;
  build_id: string | null;
  user_id: string;
  version: number;
  passed_count: number;
  failed_count: number;
  skipped_count: number;
  lint_passed: boolean;
  typecheck_passed: boolean;
  security_findings_json: Array<{
    severity: string;
    file: string;
    issue: string;
  }>;
  checks_json: Array<{ name: string; passed: boolean; output: string }>;
  summary: string;
  created_at: string;
}

export interface BuilderWorkspaceBundle {
  project: BuilderProject;
  messages: BuilderMessage[];
  answers: BuilderAnswer[];
  integrations: BuilderIntegration[];
  files: BuilderFile[];
  tasks: BuilderTask[];
  builds: BuilderBuild[];
  versions: BuilderVersion[];
  test_reports: BuilderTestReport[];
  preview_logs: string[];
}

export interface BuilderHealthSummary {
  ollama: {
    available: boolean;
    ollama_reachable: boolean;
    model_tag: string;
    model_digest: string;
    models?: string[];
  };
  projects_count: number;
  running_previews: number;
}

export type ZipExportScope =
  | "full"
  | "frontend"
  | "backend"
  | "database"
  | "docs";
