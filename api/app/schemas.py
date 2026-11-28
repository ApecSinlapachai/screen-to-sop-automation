"""Executable SSOT for Pydantic v2 API and pipeline data contracts."""

from typing import Any, Literal

from pydantic import BaseModel, Field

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
