"""Automated 12-case Golden Eval Runner for CI and portfolio quality gates."""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
import time
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

from app.config import Settings
from app.schemas import AutomationMode, KeyframeInput, WorkflowExtractionOutput
from app.services.pii_sanitizer import sanitize_workflow
from app.services.sample_loader import load_sample_workflow
from app.services.script_synthesizer import synthesize_and_verify
from app.services.sop_composer import compose_sop
from app.services.vision_extractor import extract_workflow

DEFAULT_CASES_PATH = Path(__file__).resolve().parent / "golden_cases.json"
TINY_PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="


@dataclass
class EvalCaseOutcome:
    case_id: str
    passed: bool
    automation_mode: str
    syntax_valid: bool
    schema_valid: bool
    hardcoded_secret_count: int
    redaction_count: int
    repair_attempts: int
    latency_ms: float
    failures: list[str]


@dataclass
class EvalSummary:
    total_cases: int
    passed_cases: int
    pass_rate: float
    syntax_valid_rate: float
    zero_secret_leak_rate: float
    avg_latency_ms: float
    outcomes: list[EvalCaseOutcome]


def _make_keyframes(count: int) -> list[KeyframeInput]:
    return [
        KeyframeInput(
            timestamp_sec=float(idx * 5),
            mime_type="image/png",
            data_base64=TINY_PNG_B64,
        )
        for idx in range(count)
    ]


def _evaluate_case(case: dict[str, Any], offline_settings: Settings) -> EvalCaseOutcome:
    started = time.perf_counter()
    case_id: str = case["case_id"]
    kind: str = case["kind"]
    expected_mode: AutomationMode = case["expected_mode"]
    min_redactions: int = case.get("min_redactions", 0)
    expect_repair: bool = case.get("expect_repair", False)
    forbidden_substrings: list[str] = case.get("forbidden_substrings", [])

    if kind == "sample":
        extraction = asyncio.run(
            extract_workflow(
                sample_id=case["sample_id"],
                preferred_mode=expected_mode,
                settings=offline_settings,
            )
        )
        raw_workflow = extraction.workflow
    elif kind == "keyframes":
        extraction = asyncio.run(
            extract_workflow(
                keyframes=_make_keyframes(case["keyframe_count"]),
                preferred_mode=expected_mode,
                settings=offline_settings,
            )
        )
        raw_workflow = extraction.workflow
    elif kind == "workflow":
        raw_workflow = WorkflowExtractionOutput.model_validate(case["workflow"])
    elif kind == "repair":
        raw_workflow = load_sample_workflow(case["sample_id"]).workflow
    else:
        raise ValueError(f"Unsupported eval case kind: {kind}")

    sanitization = sanitize_workflow(raw_workflow)
    sop = compose_sop(sanitization)
    synthesis = synthesize_and_verify(
        sanitization.workflow,
        automation_mode=expected_mode,
        initial_script=case.get("initial_script"),
    )

    elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)
    failures: list[str] = []

    if synthesis.automation_mode != expected_mode:
        failures.append(f"mode mismatch: got {synthesis.automation_mode}, expected {expected_mode}")
    if not synthesis.verification.overall_passed:
        failures.append(f"verification failed: {synthesis.verification.warnings}")
    if not synthesis.verification.syntax_valid:
        failures.append("syntax_valid is False")
    if not synthesis.verification.schema_valid:
        failures.append("schema_valid is False")
    if synthesis.verification.hardcoded_secret_count != 0:
        failures.append(
            f"hardcoded_secret_count={synthesis.verification.hardcoded_secret_count} (expected 0)"
        )
    if synthesis.verification.forbidden_ops_detected:
        failures.append(f"forbidden_ops={synthesis.verification.forbidden_ops_detected}")
    if sanitization.redaction_count < min_redactions:
        failures.append(
            f"redaction_count={sanitization.redaction_count} < min_redactions={min_redactions}"
        )
    if expect_repair and synthesis.repair_attempts < 1:
        failures.append("expected self-repair to trigger, but repair_attempts=0")
    if not expect_repair and synthesis.repair_attempts != 0:
        failures.append(f"unexpected repair_attempts={synthesis.repair_attempts}")
    if "flowchart TD" not in sop.mermaid_flowchart:
        failures.append("missing Mermaid flowchart TD")

    combined_output = sop.markdown + "\n" + synthesis.script_content
    for forbidden in forbidden_substrings:
        if forbidden in combined_output:
            failures.append(f"forbidden substring leaked: {forbidden!r}")

    return EvalCaseOutcome(
        case_id=case_id,
        passed=len(failures) == 0,
        automation_mode=synthesis.automation_mode,
        syntax_valid=synthesis.verification.syntax_valid,
        schema_valid=synthesis.verification.schema_valid,
        hardcoded_secret_count=synthesis.verification.hardcoded_secret_count,
        redaction_count=sanitization.redaction_count,
        repair_attempts=synthesis.repair_attempts,
        latency_ms=elapsed_ms,
        failures=failures,
    )


def run_golden_evals(cases_path: Path = DEFAULT_CASES_PATH) -> EvalSummary:
    """Execute all golden eval cases offline and return aggregate pass-rate metrics."""
    cases = json.loads(cases_path.read_text(encoding="utf-8"))
    offline_settings = Settings(gemini_api_key="")
    outcomes = [_evaluate_case(case, offline_settings) for case in cases]

    total = len(outcomes)
    passed = sum(1 for item in outcomes if item.passed)
    syntax_ok = sum(1 for item in outcomes if item.syntax_valid and item.schema_valid)
    zero_leaks = sum(1 for item in outcomes if item.hardcoded_secret_count == 0)
    avg_latency = round(sum(item.latency_ms for item in outcomes) / total, 2) if total else 0.0

    return EvalSummary(
        total_cases=total,
        passed_cases=passed,
        pass_rate=round(passed / total, 4) if total else 0.0,
        syntax_valid_rate=round(syntax_ok / total, 4) if total else 0.0,
        zero_secret_leak_rate=round(zero_leaks / total, 4) if total else 0.0,
        avg_latency_ms=avg_latency,
        outcomes=outcomes,
    )


def main() -> int:
    parser = argparse.ArgumentParser(description="Run 12-case Golden Eval Set.")
    parser.add_argument(
        "--json-out",
        type=Path,
        default=None,
        help="Optional path to write machine-readable JSON summary.",
    )
    args = parser.parse_args()

    summary = run_golden_evals()
    print(
        f"Golden Eval Summary: {summary.passed_cases}/{summary.total_cases} passed "
        f"(pass_rate={summary.pass_rate:.0%}, syntax_valid={summary.syntax_valid_rate:.0%}, "
        f"zero_secret_leak={summary.zero_secret_leak_rate:.0%}, avg_latency={summary.avg_latency_ms}ms)"
    )
    for outcome in summary.outcomes:
        status = "PASS" if outcome.passed else "FAIL"
        print(
            f"  [{status}] {outcome.case_id} | mode={outcome.automation_mode} "
            f"| redactions={outcome.redaction_count} | repairs={outcome.repair_attempts} "
            f"| {outcome.latency_ms}ms"
        )
        for reason in outcome.failures:
            print(f"         -> {reason}")

    if args.json_out is not None:
        args.json_out.parent.mkdir(parents=True, exist_ok=True)
        args.json_out.write_text(json.dumps(asdict(summary), indent=2) + "\n", encoding="utf-8")

    return 0 if summary.passed_cases == summary.total_cases else 1


if __name__ == "__main__":
    sys.exit(main())
