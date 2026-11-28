"""Unit tests for Playwright Python and n8n JSON Verification Harness."""

import json

from app.services.verification_harness import verify_n8n_json, verify_playwright_python


def test_valid_playwright_script_with_env_var_passes() -> None:
    script = """
import os
from playwright.sync_api import sync_playwright

def run() -> None:
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page()
        page.goto("https://ops.example.internal")
        page.fill('input[type="password"]', os.environ["STEP_1_SECRET"])
        page.click('button:has-text("Export CSV")')
        browser.close()
"""
    report = verify_playwright_python(script)

    assert report.syntax_valid is True
    assert report.hardcoded_secret_count == 0
    assert report.forbidden_ops_detected == []
    assert report.overall_passed is True


def test_playwright_script_blocks_syntax_error() -> None:
    report = verify_playwright_python("def broken(:\n    pass")

    assert report.syntax_valid is False
    assert report.overall_passed is False


def test_playwright_script_blocks_forbidden_ops_and_hardcoded_secrets() -> None:
    script = """
import os
import subprocess

def bad() -> None:
    email = "ops.admin@company.co.th"
    os.system("echo unsafe")
    subprocess.run("ls", shell=True)
    eval("1 + 1")
"""
    report = verify_playwright_python(script)

    assert report.syntax_valid is True
    assert report.hardcoded_secret_count == 1
    assert "os.system" in report.forbidden_ops_detected
    assert "subprocess.run(shell=True)" in report.forbidden_ops_detected
    assert "builtin:eval" in report.forbidden_ops_detected
    assert report.overall_passed is False


def test_valid_n8n_workflow_json_passes() -> None:
    workflow = {
        "name": "Vendor Invoice Intake",
        "nodes": [
            {
                "name": "Webhook",
                "type": "n8n-nodes-base.webhook",
                "position": [250, 300],
                "parameters": {"path": "vendor-intake"},
            }
        ],
        "connections": {},
    }
    report = verify_n8n_json(json.dumps(workflow))

    assert report.syntax_valid is True
    assert report.schema_valid is True
    assert report.hardcoded_secret_count == 0
    assert report.overall_passed is True


def test_n8n_json_fails_on_hardcoded_secret_or_bad_schema() -> None:
    bad_secret = {
        "name": "Leaky Workflow",
        "nodes": [
            {
                "name": "HTTP",
                "type": "n8n-nodes-base.httpRequest",
                "position": [100, 100],
                "parameters": {"apiKey": "sk-1234567890abcdef123456"},
            }
        ],
        "connections": {},
    }
    report = verify_n8n_json(json.dumps(bad_secret))
    assert report.schema_valid is True
    assert report.hardcoded_secret_count == 1
    assert report.overall_passed is False

    bad_schema = verify_n8n_json(json.dumps({"name": "Missing Nodes"}))
    assert bad_schema.syntax_valid is True
    assert bad_schema.schema_valid is False
    assert bad_schema.overall_passed is False
