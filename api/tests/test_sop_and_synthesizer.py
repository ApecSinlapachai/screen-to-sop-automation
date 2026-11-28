"""Unit tests for SOP Composer and Script Synthesizer (with Verification Harness self-repair)."""

import json

from app.services.pii_sanitizer import sanitize_workflow
from app.services.sample_loader import load_sample_workflow
from app.services.script_synthesizer import synthesize_and_verify
from app.services.sop_composer import compose_sop


def test_compose_sop_generates_markdown_and_mermaid_with_redacted_placeholders() -> None:
    fixture = load_sample_workflow("sample_02_ticket_status")
    sanitization = sanitize_workflow(fixture.workflow)
    sop = compose_sop(sanitization)

    assert sop.step_count == len(fixture.workflow.steps)
    assert sop.mermaid_flowchart.startswith("flowchart TD")
    assert "Start --> S1" in sop.mermaid_flowchart
    assert "--> Done" in sop.mermaid_flowchart
    assert "# SOP: Support Refund Ticket Status Update" in sop.markdown
    assert "```mermaid" in sop.markdown
    assert "STEP_2_SECRET=replace-me" in sop.markdown
    assert "DemoPass!2026" not in sop.markdown
    assert "somchai.demo@example.com" not in sop.markdown


def test_synthesize_playwright_python_passes_verification_with_env_vars() -> None:
    fixture = load_sample_workflow("sample_02_ticket_status")
    sanitization = sanitize_workflow(fixture.workflow)
    result = synthesize_and_verify(sanitization.workflow, automation_mode="playwright_python")

    assert result.automation_mode == "playwright_python"
    assert result.filename == "workflow_automation.py"
    assert result.repair_attempts == 0
    assert result.verification.overall_passed is True
    assert result.verification.syntax_valid is True
    assert result.verification.hardcoded_secret_count == 0
    assert result.verification.forbidden_ops_detected == []
    assert "os.environ['STEP_2_SECRET']" in result.script_content
    assert "os.environ['WORKFLOW_USER_EMAIL']" in result.script_content
    assert "DemoPass!2026" not in result.script_content


def test_synthesize_n8n_json_passes_verification_with_env_expressions() -> None:
    fixture = load_sample_workflow("sample_03_vendor_intake")
    sanitization = sanitize_workflow(fixture.workflow)
    result = synthesize_and_verify(sanitization.workflow, automation_mode="n8n_json")

    assert result.automation_mode == "n8n_json"
    assert result.filename == "workflow_automation.n8n.json"
    assert result.repair_attempts == 0
    assert result.verification.overall_passed is True
    assert result.verification.schema_valid is True
    assert result.verification.hardcoded_secret_count == 0

    parsed = json.loads(result.script_content)
    assert parsed["name"] == fixture.workflow.workflow_title
    assert parsed["nodes"][0]["type"] == "n8n-nodes-base.webhook"
    assert "{{ $env.ERP_API_KEY }}" in result.script_content
    assert "{{ $env.SLACK_WEBHOOK_URL }}" in result.script_content


def test_self_repair_loop_recovers_from_forbidden_ops_and_broken_syntax() -> None:
    fixture = load_sample_workflow("sample_01_order_export")
    bad_script = "import os\nos.system('rm -rf /')\neval('1+1')\n"

    result = synthesize_and_verify(
        fixture.workflow,
        automation_mode="playwright_python",
        initial_script=bad_script,
    )

    assert result.repair_attempts == 1
    assert result.verification.overall_passed is True
    assert result.verification.forbidden_ops_detected == []
    assert "os.system" not in result.script_content


def test_self_repair_loop_scrubs_hardcoded_secret_from_candidate_n8n_json() -> None:
    fixture = load_sample_workflow("sample_03_vendor_intake")
    leaked_n8n = json.dumps(
        {
            "name": "Leaked Workflow",
            "nodes": [
                {
                    "name": "Webhook",
                    "type": "n8n-nodes-base.webhook",
                    "position": [240, 300],
                    "parameters": {"contact": "leaked.user@example.com"},
                }
            ],
            "connections": {},
        }
    )

    result = synthesize_and_verify(
        fixture.workflow,
        automation_mode="n8n_json",
        initial_script=leaked_n8n,
    )

    assert result.repair_attempts == 1
    assert result.verification.overall_passed is True
    assert result.verification.hardcoded_secret_count == 0
    assert "leaked.user@example.com" not in result.script_content
    assert "$env.WORKFLOW_USER_EMAIL" in result.script_content
