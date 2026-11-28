"""Verification Harness for generated Playwright Python scripts and n8n Workflow JSON."""

from __future__ import annotations

import ast
import json
from typing import Any

from pydantic import ValidationError

from app.schemas import AutomationMode, N8nWorkflowSchema, VerificationReport
from app.services.pii_sanitizer import (
    API_TOKEN_RE,
    EMAIL_RE,
    THAI_NATIONAL_ID_RE,
    THAI_PHONE_RE,
)

FORBIDDEN_BUILTINS = {"eval", "exec", "__import__", "compile"}
FORBIDDEN_OS_CALLS = {"system", "popen", "remove", "unlink", "rmdir"}
SECRET_PATTERNS = (API_TOKEN_RE, EMAIL_RE, THAI_NATIONAL_ID_RE, THAI_PHONE_RE)


def _count_secrets_in_text(text: str) -> int:
    count = 0
    for pattern in SECRET_PATTERNS:
        count += len(pattern.findall(text))
    return count


def verify_playwright_python(script_content: str) -> VerificationReport:
    """Validate Python syntax via ast.parse, block unsafe ops, and scan literals for secrets."""
    forbidden_ops: list[str] = []
    warnings: list[str] = []
    secret_count = 0

    try:
        tree = ast.parse(script_content)
    except SyntaxError as exc:
        return VerificationReport(
            automation_mode="playwright_python",
            syntax_valid=False,
            schema_valid=False,
            hardcoded_secret_count=_count_secrets_in_text(script_content),
            forbidden_ops_detected=[],
            warnings=[f"SyntaxError at line {exc.lineno}: {exc.msg}"],
            overall_passed=False,
        )

    for node in ast.walk(tree):
        if isinstance(node, ast.Constant) and isinstance(node.value, str):
            secret_count += _count_secrets_in_text(node.value)

        if isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name) and node.func.id in FORBIDDEN_BUILTINS:
                forbidden_ops.append(f"builtin:{node.func.id}")

            if isinstance(node.func, ast.Attribute):
                attr = node.func.attr
                if (
                    isinstance(node.func.value, ast.Name)
                    and node.func.value.id == "os"
                    and attr in FORBIDDEN_OS_CALLS
                ):
                    forbidden_ops.append(f"os.{attr}")

                if isinstance(node.func.value, ast.Name) and node.func.value.id == "subprocess":
                    for kw in node.keywords:
                        if (
                            kw.arg == "shell"
                            and isinstance(kw.value, ast.Constant)
                            and kw.value.value is True
                        ):
                            forbidden_ops.append(f"subprocess.{attr}(shell=True)")

    if secret_count > 0:
        warnings.append(
            f"Detected {secret_count} potential hardcoded secret/PII literal(s); move to os.environ."
        )
    if forbidden_ops:
        warnings.append(f"Blocked forbidden operation(s): {', '.join(sorted(set(forbidden_ops)))}")

    passed = secret_count == 0 and len(forbidden_ops) == 0
    return VerificationReport(
        automation_mode="playwright_python",
        syntax_valid=True,
        schema_valid=True,
        hardcoded_secret_count=secret_count,
        forbidden_ops_detected=sorted(set(forbidden_ops)),
        warnings=warnings,
        overall_passed=passed,
    )


def _walk_json_strings(obj: Any) -> list[str]:
    strings: list[str] = []
    if isinstance(obj, str):
        strings.append(obj)
    elif isinstance(obj, dict):
        for value in obj.values():
            strings.extend(_walk_json_strings(value))
    elif isinstance(obj, list):
        for item in obj:
            strings.extend(_walk_json_strings(item))
    return strings


def verify_n8n_json(script_content: str) -> VerificationReport:
    """Validate n8n workflow JSON syntax, required schema, and absence of hardcoded secrets."""
    warnings: list[str] = []

    try:
        parsed = json.loads(script_content)
    except json.JSONDecodeError as exc:
        return VerificationReport(
            automation_mode="n8n_json",
            syntax_valid=False,
            schema_valid=False,
            hardcoded_secret_count=_count_secrets_in_text(script_content),
            forbidden_ops_detected=[],
            warnings=[f"Invalid JSON at line {exc.lineno}: {exc.msg}"],
            overall_passed=False,
        )

    schema_valid = True
    try:
        N8nWorkflowSchema.model_validate(parsed)
    except ValidationError as exc:
        schema_valid = False
        warnings.append(f"n8n schema validation failed: {exc.error_count()} issue(s)")

    secret_count = sum(_count_secrets_in_text(s) for s in _walk_json_strings(parsed))
    if secret_count > 0:
        warnings.append(
            f"Detected {secret_count} potential hardcoded secret/PII value(s); use =$env placeholders."
        )

    passed = schema_valid and secret_count == 0
    return VerificationReport(
        automation_mode="n8n_json",
        syntax_valid=True,
        schema_valid=schema_valid,
        hardcoded_secret_count=secret_count,
        forbidden_ops_detected=[],
        warnings=warnings,
        overall_passed=passed,
    )


def verify_script(automation_mode: AutomationMode, script_content: str) -> VerificationReport:
    """Dispatch verification by automation mode."""
    if automation_mode == "playwright_python":
        return verify_playwright_python(script_content)
    return verify_n8n_json(script_content)
