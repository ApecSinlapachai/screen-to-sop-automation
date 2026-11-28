"""Executable SSOT for Pydantic v2 API and pipeline data contracts."""

from typing import Any, Literal

from pydantic import BaseModel, Field, model_validator

ActionType = Literal["navigate", "click", "fill", "select", "wait", "download", "submit"]
RiskLevel = Literal["low", "medium", "high"]
AutomationMode = Literal["playwright_python", "n8n_json"]


class KeyframeInput(BaseModel):
    timestamp_sec: float = Field(ge=0.0, le=90.0)
    mime_type: Literal["image/jpeg", "image/webp", "image/png"] = "image/jpeg"
    data_base64: str = Field(min_length=1)


class WorkflowStep(BaseModel):
    step_number: int = Field(ge=1)
    timestamp_sec: float = Field(ge=0.0, default=0.0)
    action_type: ActionType
    ui_target: str = Field(min_length=1, max_length=200)
    selector_hint: str = Field(default="", max_length=300)
    input_value: str | None = Field(default=None, max_length=500)
    expected_result: str = Field(min_length=1, max_length=300)
    contains_sensitive_data: bool = False
    risk_level: RiskLevel = "low"


class WorkflowExtractionOutput(BaseModel):
    workflow_title: str = Field(min_length=1, max_length=200)
    goal_summary: str = Field(min_length=1, max_length=500)
    target_app_or_url: str = Field(default="", max_length=300)
    recommended_automation_mode: AutomationMode = "playwright_python"
    rationale: str = Field(default="", max_length=500)
    steps: list[WorkflowStep] = Field(min_length=1)
    detected_env_vars: list[str] = Field(default_factory=list)


class RedactionFinding(BaseModel):
    step_number: int = Field(ge=1)
    category: Literal["email", "thai_phone", "thai_national_id", "api_token", "password_field"]
    env_var_name: str = Field(min_length=1)


class SanitizationResult(BaseModel):
    workflow: WorkflowExtractionOutput
    findings: list[RedactionFinding] = Field(default_factory=list)
    env_vars: list[str] = Field(default_factory=list)
    env_example: str = ""

    @property
    def redaction_count(self) -> int:
        return len(self.findings)


class VerificationReport(BaseModel):
    automation_mode: AutomationMode
    syntax_valid: bool
    schema_valid: bool
    hardcoded_secret_count: int = Field(ge=0)
    forbidden_ops_detected: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    overall_passed: bool


class VerifyScriptRequest(BaseModel):
    automation_mode: AutomationMode
    script_content: str = Field(min_length=1, max_length=50_000)


class N8nNodeSchema(BaseModel):
    name: str = Field(min_length=1)
    type: str = Field(min_length=1)
    position: list[int | float] = Field(min_length=2, max_length=2)
    parameters: dict[str, Any] = Field(default_factory=dict)


class N8nWorkflowSchema(BaseModel):
    name: str = Field(min_length=1)
    nodes: list[N8nNodeSchema] = Field(min_length=1)
    connections: dict[str, Any] = Field(default_factory=dict)


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    auth_mode: Literal["demo_sandbox", "token"]
    version: str = "0.1.0"


class SampleWorkflowSummary(BaseModel):
    sample_id: str = Field(min_length=1, max_length=100)
    title: str = Field(min_length=1, max_length=200)
    description: str = Field(min_length=1, max_length=500)
    category: str = Field(min_length=1, max_length=100)
    recommended_automation_mode: AutomationMode
    duration_sec: float = Field(ge=0.0, le=90.0)
    keyframe_count: int = Field(ge=1, le=14)


class SampleWorkflowFixture(SampleWorkflowSummary):
    keyframes: list[KeyframeInput] = Field(min_length=1, max_length=14)
    workflow: WorkflowExtractionOutput


class VisionExtractionResult(BaseModel):
    workflow: WorkflowExtractionOutput
    model_used: str = Field(min_length=1)
    used_fallback: bool = False
    fallback_reason: str | None = None
    attempted_models: list[str] = Field(default_factory=list)


class SopDocument(BaseModel):
    markdown: str = Field(min_length=1)
    mermaid_flowchart: str = Field(min_length=1)
    step_count: int = Field(ge=1)


class ScriptSynthesisResult(BaseModel):
    automation_mode: AutomationMode
    script_content: str = Field(min_length=1)
    filename: str = Field(min_length=1)
    verification: VerificationReport
    repair_attempts: int = Field(ge=0, default=0)


class AnalyzeWorkflowRequest(BaseModel):
    sample_id: str | None = Field(default=None, min_length=1, max_length=100)
    keyframes: list[KeyframeInput] | None = Field(default=None, max_length=14)
    target_mode: AutomationMode | None = None
    prefer_complex: bool = False

    @model_validator(mode="after")
    def _require_sample_or_keyframes(self) -> "AnalyzeWorkflowRequest":
        if not self.sample_id and not self.keyframes:
            raise ValueError("Either sample_id or keyframes must be provided")
        return self


class AnalyzeWorkflowResponse(BaseModel):
    workflow: WorkflowExtractionOutput
    sanitization: SanitizationResult
    sop: SopDocument
    script: ScriptSynthesisResult
    model_used: str = Field(min_length=1)
    used_fallback: bool = False
    fallback_reason: str | None = None
    run_id: str | None = None
    persisted: bool = False


class WorkflowRunSummary(BaseModel):
    id: str = Field(min_length=1)
    source_type: Literal["sample", "upload", "screen_record"]
    sample_id: str | None = None
    workflow_title: str = Field(min_length=1)
    automation_mode: AutomationMode
    frame_count: int = Field(ge=1, le=14)
    redaction_count: int = Field(ge=0)
    verification_passed: bool
    model_used: str = Field(min_length=1)
    latency_ms: int = Field(ge=0)
    created_at: str = Field(min_length=1)
