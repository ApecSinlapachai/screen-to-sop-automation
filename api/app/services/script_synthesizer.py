"""Automation script synthesizer (Playwright Python & n8n JSON) with verification self-repair."""

from __future__ import annotations

import json
import re
from typing import Any

from app.schemas import (
    AutomationMode,
    ScriptSynthesisResult,
    WorkflowExtractionOutput,
    WorkflowStep,
)
from app.services.pii_sanitizer import (
    API_TOKEN_RE,
    EMAIL_RE,
    THAI_NATIONAL_ID_RE,
    THAI_PHONE_RE,
    sanitize_workflow,
)
from app.services.verification_harness import verify_script

_PLACEHOLDER_RE = re.compile(r"\{\{([A-Z0-9_]+)\}\}")


def _to_python_expr(value: str) -> str:
    """Convert a string containing {{ENV_VAR}} placeholders into safe Python os.environ code."""
    matches = list(_PLACEHOLDER_RE.finditer(value))
    if not matches:
        return repr(value)

    if len(matches) == 1 and matches[0].span() == (0, len(value)):
        var_name = matches[0].group(1)
        return f"os.environ[{var_name!r}]"

    parts: list[str] = []
    cursor = 0
    for match in matches:
        if match.start() > cursor:
            parts.append(repr(value[cursor : match.start()]))
        var_name = match.group(1)
        parts.append(f"os.environ[{var_name!r}]")
        cursor = match.end()
    if cursor < len(value):
        parts.append(repr(value[cursor:]))
    return " + ".join(parts)


def _to_n8n_expr(value: str) -> str:
    """Convert {{ENV_VAR}} placeholders to n8n expression syntax (={{ $env.VAR }})."""
    if not _PLACEHOLDER_RE.search(value):
        return value
    converted = _PLACEHOLDER_RE.sub(r"{{ $env.\1 }}", value)
    return f"={converted}" if not converted.startswith("=") else converted


def _default_selector(step: WorkflowStep) -> str:
    if step.selector_hint and not step.selector_hint.startswith(("http://", "https://", "POST ")):
        return step.selector_hint
    safe_target = re.sub(r"[^a-z0-9]+", "-", step.ui_target.lower()).strip("-") or "element"
    return f"[data-testid='{safe_target}']"


def render_playwright_python(workflow: WorkflowExtractionOutput) -> str:
    """Render a clean, AST-valid Playwright Python script with os.environ secret injection."""
    lines: list[str] = [
        f'"""Auto-generated Playwright workflow: {workflow.workflow_title}."""',
        "",
        "import os",
        "",
        "from playwright.sync_api import sync_playwright",
        "",
        "",
        "def run() -> None:",
        "    with sync_playwright() as playwright:",
        "        browser = playwright.chromium.launch(headless=True)",
        "        context = browser.new_context(accept_downloads=True)",
        "        page = context.new_page()",
        "",
    ]

    default_url = workflow.target_app_or_url or "https://app.example.internal"

    for step in workflow.steps:
        lines.append(f"        # Step {step.step_number}: {step.ui_target} ({step.action_type})")
        selector = _default_selector(step)

        if step.action_type == "navigate":
            target_url = step.input_value or step.selector_hint or default_url
            lines.append(f"        page.goto({_to_python_expr(target_url)})")
        elif step.action_type == "fill":
            value_expr = _to_python_expr(step.input_value or "")
            lines.append(f"        page.locator({selector!r}).fill({value_expr})")
        elif step.action_type == "select":
            value_expr = _to_python_expr(step.input_value or "")
            lines.append(f"        page.locator({selector!r}).select_option({value_expr})")
        elif step.action_type == "wait":
            lines.append(f"        page.locator({selector!r}).wait_for(state='visible')")
        elif step.action_type == "download":
            lines.append("        with page.expect_download() as download_info:")
            lines.append(f"            page.locator({selector!r}).click()")
            lines.append("        download = download_info.value")
            lines.append("        download.save_as(download.suggested_filename)")
        else:
            # click / submit
            lines.append(f"        page.locator({selector!r}).click()")

    lines.extend(
        [
            "",
            "        context.close()",
            "        browser.close()",
            "",
            "",
            'if __name__ == "__main__":',
            "    run()",
            "",
        ]
    )
    return "\n".join(lines)


def render_n8n_json(workflow: WorkflowExtractionOutput) -> str:
    """Render a schema-valid n8n workflow JSON with $env placeholders and zero hardcoded secrets."""
    nodes: list[dict[str, Any]] = []
    connections: dict[str, Any] = {}

    first_step = workflow.steps[0]
    is_webhook = "webhook" in first_step.ui_target.lower() or first_step.selector_hint.startswith(
        "POST /webhook"
    )

    trigger_name = "Webhook Trigger" if is_webhook else "Manual Trigger"
    trigger_type = "n8n-nodes-base.webhook" if is_webhook else "n8n-nodes-base.manualTrigger"
    trigger_params: dict[str, Any] = (
        {"httpMethod": "POST", "path": "workflow-intake"} if is_webhook else {}
    )

    nodes.append(
        {
            "name": trigger_name,
            "type": trigger_type,
            "position": [240, 300],
            "parameters": trigger_params,
        }
    )

    prev_node_name = trigger_name
    for idx, step in enumerate(workflow.steps, start=1):
        node_name = f"Step {step.step_number} - {step.ui_target}"
        is_http_step = step.action_type in {
            "navigate",
            "submit",
            "download",
        } or step.selector_hint.startswith(("http://", "https://", "POST ", "GET "))

        if is_http_step:
            raw_url = step.selector_hint or step.input_value or workflow.target_app_or_url
            method = (
                "POST" if step.action_type == "submit" or raw_url.startswith("POST ") else "GET"
            )
            cleaned_url = re.sub(r"^(?:GET|POST|PUT|PATCH|DELETE)\s+", "", raw_url).strip()
            params: dict[str, Any] = {
                "method": method,
                "url": _to_n8n_expr(cleaned_url or "https://api.example.internal"),
            }
            if step.input_value and step.input_value != cleaned_url:
                params["bodyParameters"] = {
                    "parameters": [
                        {
                            "name": "payload",
                            "value": _to_n8n_expr(step.input_value),
                        }
                    ]
                }
            node_type = "n8n-nodes-base.httpRequest"
        else:
            node_type = "n8n-nodes-base.set"
            params = {
                "values": {
                    "string": [
                        {
                            "name": re.sub(r"[^a-z0-9]+", "_", step.ui_target.lower()).strip("_")
                            or f"step_{step.step_number}",
                            "value": _to_n8n_expr(step.input_value or ""),
                        }
                    ]
                }
            }

        nodes.append(
            {
                "name": node_name,
                "type": node_type,
                "position": [240 + idx * 260, 300],
                "parameters": params,
            }
        )
        connections[prev_node_name] = {"main": [[{"node": node_name, "type": "main", "index": 0}]]}
        prev_node_name = node_name

    payload = {
        "name": workflow.workflow_title,
        "nodes": nodes,
        "connections": connections,
    }
    return json.dumps(payload, indent=2) + "\n"


def _scrub_inline_secrets(script_content: str, mode: AutomationMode) -> str:
    """Emergency scrubber used during self-repair if raw secrets appear in a candidate script."""
    replacement_map = (
        (API_TOKEN_RE, "WORKFLOW_API_TOKEN"),
        (EMAIL_RE, "WORKFLOW_USER_EMAIL"),
        (THAI_NATIONAL_ID_RE, "WORKFLOW_NATIONAL_ID"),
        (THAI_PHONE_RE, "WORKFLOW_PHONE_NUMBER"),
    )
    scrubbed = script_content
    for pattern, env_var in replacement_map:
        token = f"{{{{ $env.{env_var} }}}}" if mode == "n8n_json" else f"${{{env_var}}}"
        scrubbed = pattern.sub(token, scrubbed)
    return scrubbed


def _render_by_mode(workflow: WorkflowExtractionOutput, mode: AutomationMode) -> str:
    if mode == "playwright_python":
        return render_playwright_python(workflow)
    return render_n8n_json(workflow)


def synthesize_and_verify(
    workflow: WorkflowExtractionOutput,
    *,
    automation_mode: AutomationMode | None = None,
    initial_script: str | None = None,
    max_repairs: int = 2,
) -> ScriptSynthesisResult:
    """Synthesize automation script and run Verification Harness with deterministic self-repair."""
    mode: AutomationMode = automation_mode or workflow.recommended_automation_mode
    sanitized_workflow = sanitize_workflow(workflow).workflow
    filename = (
        "workflow_automation.py" if mode == "playwright_python" else "workflow_automation.n8n.json"
    )

    candidate = (
        initial_script if initial_script is not None else _render_by_mode(sanitized_workflow, mode)
    )
    report = verify_script(mode, candidate)
    repair_attempts = 0

    while not report.overall_passed and repair_attempts < max_repairs:
        repair_attempts += 1
        if report.syntax_valid and report.schema_valid and not report.forbidden_ops_detected:
            # Secret-only failure: try scrubbing first, otherwise regenerate cleanly
            candidate = _scrub_inline_secrets(candidate, mode)
        else:
            # Syntax, schema, or forbidden-op failure: regenerate deterministically from sanitized workflow
            candidate = _render_by_mode(sanitized_workflow, mode)
        report = verify_script(mode, candidate)

    return ScriptSynthesisResult(
        automation_mode=mode,
        script_content=candidate,
        filename=filename,
        verification=report,
        repair_attempts=repair_attempts,
    )
