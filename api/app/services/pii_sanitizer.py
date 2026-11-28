"""Secret and PDPA PII sanitizer that converts sensitive screen inputs to ENV placeholders."""

from __future__ import annotations

import re

from app.schemas import RedactionFinding, SanitizationResult, WorkflowExtractionOutput

EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
THAI_PHONE_RE = re.compile(r"(?<!\d)(?:\+66|0)[689]\d[- ]?\d{3}[- ]?\d{4}(?!\d)")
THAI_NATIONAL_ID_RE = re.compile(r"(?<!\d)\d{1}[- ]?\d{4}[- ]?\d{5}[- ]?\d{2}[- ]?\d{1}(?!\d)")
API_TOKEN_RE = re.compile(
    r"\b(?:sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{20,}|Bearer\s+[A-Za-z0-9._-]{16,})\b"
)
SENSITIVE_TARGET_RE = re.compile(
    r"(?:password|passwd|passcode|secret|otp|pin|api[_ -]?key|token|auth)",
    re.IGNORECASE,
)


def _is_already_placeholder(value: str) -> bool:
    stripped = value.strip()
    return stripped.startswith("{{") and stripped.endswith("}}")


def sanitize_workflow(workflow: WorkflowExtractionOutput) -> SanitizationResult:
    """Redact PII and secrets from workflow steps, replacing them with {{ENV_VAR}} tokens."""
    cloned = workflow.model_copy(deep=True)
    findings: list[RedactionFinding] = []
    env_vars: list[str] = list(cloned.detected_env_vars)

    def register_var(name: str) -> None:
        if name not in env_vars:
            env_vars.append(name)

    for step in cloned.steps:
        if not step.input_value or _is_already_placeholder(step.input_value):
            continue

        value = step.input_value
        step_had_sensitive = False

        if SENSITIVE_TARGET_RE.search(step.ui_target) or SENSITIVE_TARGET_RE.search(
            step.selector_hint
        ):
            env_name = f"STEP_{step.step_number}_SECRET"
            register_var(env_name)
            findings.append(
                RedactionFinding(
                    step_number=step.step_number,
                    category="password_field",
                    env_var_name=env_name,
                )
            )
            step.input_value = f"{{{{{env_name}}}}}"
            step.contains_sensitive_data = True
            step.risk_level = "high"
            continue

        if API_TOKEN_RE.search(value):
            env_name = "WORKFLOW_API_TOKEN"
            register_var(env_name)
            value = API_TOKEN_RE.sub(f"{{{{{env_name}}}}}", value)
            findings.append(
                RedactionFinding(
                    step_number=step.step_number,
                    category="api_token",
                    env_var_name=env_name,
                )
            )
            step_had_sensitive = True

        if EMAIL_RE.search(value):
            env_name = "WORKFLOW_USER_EMAIL"
            register_var(env_name)
            value = EMAIL_RE.sub(f"{{{{{env_name}}}}}", value)
            findings.append(
                RedactionFinding(
                    step_number=step.step_number,
                    category="email",
                    env_var_name=env_name,
                )
            )
            step_had_sensitive = True

        if THAI_NATIONAL_ID_RE.search(value):
            env_name = "WORKFLOW_NATIONAL_ID"
            register_var(env_name)
            value = THAI_NATIONAL_ID_RE.sub(f"{{{{{env_name}}}}}", value)
            findings.append(
                RedactionFinding(
                    step_number=step.step_number,
                    category="thai_national_id",
                    env_var_name=env_name,
                )
            )
            step_had_sensitive = True

        if THAI_PHONE_RE.search(value):
            env_name = "WORKFLOW_PHONE_NUMBER"
            register_var(env_name)
            value = THAI_PHONE_RE.sub(f"{{{{{env_name}}}}}", value)
            findings.append(
                RedactionFinding(
                    step_number=step.step_number,
                    category="thai_phone",
                    env_var_name=env_name,
                )
            )
            step_had_sensitive = True

        if step_had_sensitive:
            step.input_value = value
            step.contains_sensitive_data = True
            if step.risk_level == "low":
                step.risk_level = "medium"

    cloned.detected_env_vars = env_vars
    env_example = "\n".join(f"{var}=replace-me" for var in env_vars)
    return SanitizationResult(
        workflow=cloned,
        findings=findings,
        env_vars=env_vars,
        env_example=env_example,
    )
