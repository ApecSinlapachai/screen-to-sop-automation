"""SOP Composer that renders a team-ready Markdown SOP and Mermaid flowchart."""

from __future__ import annotations

from app.schemas import SanitizationResult, SopDocument, WorkflowExtractionOutput


def _escape_mermaid_label(text: str) -> str:
    cleaned = " ".join(text.replace('"', "'").replace("[", "(").replace("]", ")").split())
    return cleaned[:90] + ("..." if len(cleaned) > 90 else "")


def build_mermaid_flowchart(workflow: WorkflowExtractionOutput) -> str:
    """Build a Mermaid flowchart TD diagram from ordered workflow steps."""
    lines: list[str] = [
        "flowchart TD",
        f'    Start(["Start: {_escape_mermaid_label(workflow.workflow_title)}"])',
    ]

    prev_node = "Start"
    for step in workflow.steps:
        node_id = f"S{step.step_number}"
        badge = " [ENV]" if step.contains_sensitive_data else ""
        label = _escape_mermaid_label(
            f"{step.step_number}. {step.action_type.upper()}: {step.ui_target}{badge}"
        )
        lines.append(f'    {node_id}["{label}"]')
        lines.append(f"    {prev_node} --> {node_id}")
        prev_node = node_id

    lines.append('    Done(["Completed"])')
    lines.append(f"    {prev_node} --> Done")
    return "\n".join(lines)


def compose_sop(sanitization: SanitizationResult) -> SopDocument:
    """Compose a structured Markdown SOP and Mermaid flowchart from sanitized workflow output."""
    workflow = sanitization.workflow
    mermaid = build_mermaid_flowchart(workflow)

    env_list = sanitization.env_vars or workflow.detected_env_vars
    env_summary = ", ".join(f"`{var}`" for var in env_list) if env_list else "None required"
    target_app = workflow.target_app_or_url or "Internal Web Application"

    lines: list[str] = [
        f"# SOP: {workflow.workflow_title}",
        "",
        "## Overview",
        f"- **Goal:** {workflow.goal_summary}",
        f"- **Target App / URL:** `{target_app}`",
        f"- **Recommended Automation Mode:** `{workflow.recommended_automation_mode}`",
        f"- **Total Steps:** {len(workflow.steps)}",
        f"- **Required Environment Variables:** {env_summary}",
    ]

    if workflow.rationale:
        lines.append(f"- **Automation Rationale:** {workflow.rationale}")

    lines.extend(
        [
            "",
            "## Workflow Flowchart",
            "```mermaid",
            mermaid,
            "```",
            "",
        ]
    )

    if env_list:
        lines.extend(
            [
                "## Prerequisites & Secret Configuration",
                "Set the following environment variables before running the automation script (never hardcode secrets or PII):",
                "",
                "```env",
                *(f"{var}=replace-me" for var in env_list),
                "```",
                "",
            ]
        )

    lines.extend(
        [
            "## Step-by-Step Procedure",
            "",
            "| Step | Timestamp | Action | UI Target | Input / Placeholder | Expected Result | Risk |",
            "| :---: | :---: | :--- | :--- | :--- | :--- | :---: |",
        ]
    )

    for step in workflow.steps:
        input_display = f"`{step.input_value}`" if step.input_value else "—"
        ui_target = step.ui_target.replace("|", "\\|")
        expected = step.expected_result.replace("|", "\\|")
        lines.append(
            f"| {step.step_number} | {step.timestamp_sec:.1f}s | `{step.action_type}` "
            f"| {ui_target} | {input_display} | {expected} | `{step.risk_level}` |"
        )

    lines.extend(
        [
            "",
            "## Security & PDPA Notes",
            f"- **Automated Redactions Applied:** {sanitization.redaction_count}",
            "- All detected credentials and personal data fields have been parameterized as environment placeholders.",
        ]
    )

    markdown = "\n".join(lines).strip() + "\n"
    return SopDocument(
        markdown=markdown,
        mermaid_flowchart=mermaid,
        step_count=len(workflow.steps),
    )
