"""Unit tests for synthetic sample workflow fixtures and loader."""

import pytest

from app.services.pii_sanitizer import sanitize_workflow
from app.services.sample_loader import (
    SampleNotFoundError,
    list_sample_workflows,
    load_sample_workflow,
)


def test_list_sample_workflows_returns_three_synthetic_fixtures() -> None:
    summaries = list_sample_workflows()
    ids = [item.sample_id for item in summaries]

    assert ids == [
        "sample_01_order_export",
        "sample_02_ticket_status",
        "sample_03_vendor_intake",
    ]
    assert all(1 <= item.keyframe_count <= 14 for item in summaries)


def test_sample_01_order_export_loads_cleanly() -> None:
    fixture = load_sample_workflow("sample_01_order_export")

    assert fixture.recommended_automation_mode == "playwright_python"
    assert len(fixture.keyframes) == fixture.keyframe_count
    assert len(fixture.workflow.steps) >= 5
    sanitized = sanitize_workflow(fixture.workflow)
    assert sanitized.redaction_count == 0


def test_sample_02_ticket_status_proves_pdpa_and_secret_redaction() -> None:
    fixture = load_sample_workflow("sample_02_ticket_status")
    sanitized = sanitize_workflow(fixture.workflow)

    categories = {finding.category for finding in sanitized.findings}
    assert {"password_field", "email", "thai_phone", "thai_national_id"} <= categories
    assert sanitized.redaction_count >= 4

    serialized_steps = " ".join(step.input_value or "" for step in sanitized.workflow.steps)
    assert "DemoPass!2026" not in serialized_steps
    assert "somchai.demo@example.com" not in serialized_steps
    assert "081-000-0000" not in serialized_steps
    assert "1-1000-00000-00-0" not in serialized_steps
    assert "WORKFLOW_USER_EMAIL=replace-me" in sanitized.env_example
    assert "WORKFLOW_NATIONAL_ID=replace-me" in sanitized.env_example


def test_sample_03_vendor_intake_targets_n8n_json() -> None:
    fixture = load_sample_workflow("sample_03_vendor_intake")

    assert fixture.recommended_automation_mode == "n8n_json"
    assert fixture.workflow.recommended_automation_mode == "n8n_json"
    assert "ERP_API_KEY" in fixture.workflow.detected_env_vars
    assert "SLACK_WEBHOOK_URL" in fixture.workflow.detected_env_vars


def test_load_sample_workflow_rejects_missing_or_path_traversal() -> None:
    with pytest.raises(SampleNotFoundError):
        load_sample_workflow("sample_99_does_not_exist")

    with pytest.raises(SampleNotFoundError):
        load_sample_workflow("../secret")
