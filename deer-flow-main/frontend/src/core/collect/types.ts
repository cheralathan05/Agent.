export interface CollectPlanField {
  name: string;
  label: string;
  description?: string;
  required?: boolean;
}

export interface CollectCollection {
  id: string;
  user_id: string;
  title: string;
  objective: string;
  status: string;
  model_name: string;
  config_json: Record<string, unknown>;
  records_count?: number;
  sources_count?: number;
  created_at: string;
  updated_at: string;
}

export interface CollectConversation {
  id: string;
  collection_id: string;
  user_id: string;
  state_json: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface CollectActionTaken {
  intent?: string;
  type?: string;
  plan_id?: string;
  job_id?: string;
  report_id?: string;
  export_id?: string;
  format?: ExportFormat;
  download_url?: string;
  record_id?: string;
  target_count?: number;
  changes?: string[];
  filters?: Record<string, unknown>;
  classification?: string;
  confirm_required?: boolean;
  consequence?: string;
  reply?: string;
}

export interface CollectMessage {
  id: string;
  conversation_id: string;
  user_id: string;
  role: "user" | "assistant" | string;
  content: string;
  intent: string | null;
  action_taken_json: CollectActionTaken;
  citations_json: Array<Record<string, unknown>>;
  created_at: string;
}

export interface CollectPlan {
  id: string;
  collection_id: string;
  user_id: string;
  version: number;
  objective: string;
  target_count: number;
  scope_json: Record<string, unknown>;
  fields_json: CollectPlanField[];
  source_strategy_json: Record<string, unknown>;
  verification_strategy: string;
  output_format: string;
  estimated_scope: string;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CollectJobStage {
  key: string;
  label: string;
  agent: string;
  status: string;
  detail: string;
}

export interface CollectJob {
  id: string;
  collection_id: string;
  plan_id: string | null;
  user_id: string;
  status: string;
  current_agent: string;
  current_activity: string;
  sources_discovered: number;
  sources_processed: number;
  records_extracted: number;
  records_verified: number;
  duplicates_detected: number;
  failed_operations: number;
  stages_json: CollectJobStage[];
  error: string | null;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
}

export interface CollectAgentTask {
  id: string;
  job_id: string;
  collection_id: string;
  user_id: string;
  agent_name: string;
  status: string;
  input_json: Record<string, unknown>;
  output_json: Record<string, unknown>;
  error: string | null;
  started_at: string;
  finished_at: string | null;
}

export interface CollectSource {
  id: string;
  collection_id: string;
  job_id: string | null;
  user_id: string;
  url: string;
  domain: string;
  title: string;
  source_type: string;
  is_official: boolean;
  published_at: string | null;
  status: string;
  http_status: number | null;
  content_excerpt: string;
  content_hash: string | null;
  error: string | null;
  discovered_at: string;
  fetched_at: string | null;
}

export interface CollectRecordField {
  id: string;
  record_id: string;
  collection_id: string;
  user_id: string;
  field_name: string;
  field_label: string;
  field_value_json: { value?: unknown };
  value?: unknown;
  verification_status: string;
  source_id: string | null;
  source_url: string;
  source_title: string;
  evidence_excerpt: string;
  conflicting_values_json: Array<Record<string, unknown>>;
  collected_at: string;
}

export interface CollectVerificationDetail {
  id: string;
  record_id: string;
  collection_id: string;
  user_id: string;
  status: string;
  verified_fields_count: number;
  total_fields_count: number;
  conflicts_json: Array<Record<string, unknown>>;
  missing_fields_json: string[];
  explanation: string;
  checked_at: string;
}

export interface CollectRecord {
  id: string;
  collection_id: string;
  job_id: string | null;
  user_id: string;
  record_key: string;
  primary_name: string;
  category: string;
  location: string;
  website_url: string;
  verification_status:
    | "verified"
    | "partially_verified"
    | "unverified"
    | "conflicting"
    | string;
  confidence_score: number;
  missing_fields_json: string[];
  verification_summary: string;
  notes: string;
  fields: CollectRecordField[];
  field_map?: Record<string, unknown>;
  verification_detail?: CollectVerificationDetail | null;
  created_at: string;
  updated_at: string;
}

export interface CollectRecordsPage {
  items: CollectRecord[];
  total: number;
  page: number;
  page_size: number;
}

export interface CollectEvent {
  id: string;
  collection_id: string;
  job_id: string | null;
  user_id: string;
  event_type: string;
  stage: string;
  agent_name: string;
  message: string;
  payload_json: Record<string, unknown>;
  created_at: string;
}

export interface CollectReport {
  id: string;
  collection_id: string;
  user_id: string;
  version: number;
  title: string;
  report_json: Record<string, unknown>;
  markdown_body: string;
  config_json: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export type ExportFormat = "xlsx" | "pdf" | "docx" | "csv" | "json";

export interface CollectExport {
  id: string;
  collection_id: string;
  user_id: string;
  report_id: string | null;
  format: ExportFormat;
  filename: string;
  file_path: string;
  record_count: number;
  size_bytes: number;
  created_at: string;
}

export interface CollectWorkspaceBundle {
  collection: CollectCollection;
  conversation: CollectConversation | null;
  messages: CollectMessage[];
  plan: CollectPlan | null;
  job: CollectJob | null;
  agent_tasks: CollectAgentTask[];
  sources: CollectSource[];
  records: CollectRecordsPage;
  reports: CollectReport[];
  exports: CollectExport[];
  events: CollectEvent[];
}

export interface CollectHealthSummary {
  ollama: {
    available: boolean;
    ollama_reachable: boolean;
    model_tag: string;
    model_digest: string;
    models?: string[];
  };
  collections_count: number;
  recent_collections: CollectCollection[];
}

export interface CollectChatResponse {
  user_message: CollectMessage;
  assistant_message: CollectMessage;
  action_taken: CollectActionTaken;
  bundle: CollectWorkspaceBundle;
}
