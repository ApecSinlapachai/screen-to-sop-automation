"""Unit tests for Secret & PDPA PII sanitizer."""

from app.schemas import WorkflowExtractionOutput, WorkflowStep
from app.services.pii_sanitizer import sanitize_workflow


def _sample_workflow(steps: list[WorkflowStep]) -> WorkflowExtractionOutput:
    return WorkflowExtractionOutput(
        workflow_title="Update Refund Ticket",
        goal_summary="Locate ticket and send customer confirmation.",
        target_app_or_url="https://ops.example.internal",
        recommended_automation_mode="playwright_python",
        steps=steps,
    )


def test_redacts_email_phone_national_id_and_password_fields() -> None:
    wf = _sample_workflow(
        [
            WorkflowStep(
                step_number=1,
                action_type="fill",
                ui_target="Password input",
                selector_hint='input[type="password"]',
                input_value="SuperSecret123!",
                expected_result="Password field populated",
            ),
            WorkflowStep(
                step_number=2,
                action_type="fill",
                ui_target="Customer contact note",
                input_value="Email somchai@example.com phone 081-234-5678 ID 1-2345-67890-12-3",
                expected_result="Contact details entered",
            ),
        ]
    )

    result = sanitize_workflow(wf)

    assert result.redaction_count == 4
    assert result.workflow.steps[0].input_value == "{{STEP_1_SECRET}}"
    assert result.workflow.steps[0].risk_level == "high"
    assert "somchai@example.com" not in (result.workflow.steps[1].input_value or "")
    assert "081-234-5678" not in (result.workflow.steps[1].input_value or "")
    assert "1-2345-67890-12-3" not in (result.workflow.steps[1].input_value or "")
    assert "WORKFLOW_USER_EMAIL=replace-me" in result.env_example
    assert "STEP_1_SECRET=replace-me" in result.env_example


def test_preserves_clean_non_sensitive_steps() -> None:
    wf = _sample_workflow(
        [
            WorkflowStep(
                step_number=1,
                action_type="click",
                ui_target="Export CSV button",
                input_value=None,
                expected_result="CSV file downloads",
            ),
            WorkflowStep(
                step_number=2,
                action_type="fill",
                ui_target="Order status filter",
                input_value="DELAYED",
                expected_result="Table filters to delayed orders",
            ),
        ]
    )

    result = sanitize_workflow(wf)

    assert result.redaction_count == 0
    assert result.env_vars == []
    assert result.workflow.steps[1].input_value == "DELAYED"
    assert result.workflow.steps[1].contains_sensitive_data is False
