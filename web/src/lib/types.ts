export type ActionType =
  | "navigate"
  | "click"
  | "fill"
  | "select"
  | "wait"
  | "download"
  | "submit";

export type RiskLevel = "low" | "medium" | "high";

export type AutomationMode = "playwright_python" | "n8n_json";

export type PipelineStage =
  | "extracting"
  | "sanitizing"
  | "composing_sop"
  | "synthesizing_script"
  | "complete";

export interface KeyframeInput {
  timestamp_sec: number;
  mime_type: "image/jpeg" | "image/webp" | "image/png";
  data_base64: string;
}

export interface ExtractedKeyframe extends KeyframeInput {
  previewUrl: string;
  sizeBytes: number;
}

export interface WorkflowStep {
  step_number: number;
  timestamp_sec: number;
  action_type: ActionType;
  ui_target: string;
  selector_hint: string;
  input_value: string | null;
  expected_result: string;
  contains_sensitive_data: boolean;
  risk_level: RiskLevel;
}

export interface WorkflowExtractionOutput {
  workflow_title: string;
  goal_summary: string;
  target_app_or_url: string;
  recommended_automation_mode: AutomationMode;
  rationale: string;
  steps: WorkflowStep[];
  detected_env_vars: string[];
}

export interface RedactionFinding {
  step_number: number;
  category:
    | "email"
    | "thai_phone"
    | "thai_national_id"
    | "api_token"
    | "password_field";
  env_var_name: string;
}

export interface SanitizationResult {
  workflow: WorkflowExtractionOutput;
  findings: RedactionFinding[];
  env_vars: string[];
  env_example: string;
}

export interface VerificationReport {
  automation_mode: AutomationMode;
  syntax_valid: boolean;
  schema_valid: boolean;
  hardcoded_secret_count: number;
  forbidden_ops_detected: string[];
  warnings: string[];
  overall_passed: boolean;
}

export interface SopDocument {
  markdown: string;
  mermaid_flowchart: string;
  step_count: number;
}

export interface ScriptSynthesisResult {
  automation_mode: AutomationMode;
  script_content: string;
  filename: string;
  verification: VerificationReport;
  repair_attempts: number;
}

export interface HealthResponse {
  status: "ok";
  auth_mode: "demo_sandbox" | "token";
  version: string;
}

export interface SampleWorkflowSummary {
  sample_id: string;
  title: string;
  description: string;
  category: string;
  recommended_automation_mode: AutomationMode;
  duration_sec: number;
  keyframe_count: number;
}

export interface AnalyzeWorkflowRequest {
  sample_id?: string | null;
  keyframes?: KeyframeInput[] | null;
  target_mode?: AutomationMode | null;
  prefer_complex?: boolean;
}

export interface AnalyzeWorkflowResponse {
  workflow: WorkflowExtractionOutput;
  sanitization: SanitizationResult;
  sop: SopDocument;
  script: ScriptSynthesisResult;
  model_used: string;
  used_fallback: boolean;
  fallback_reason: string | null;
}

export interface SseProgressEvent {
  event: "progress" | "complete";
  stage: PipelineStage;
  message: string;
  payload: Record<string, unknown>;
}
