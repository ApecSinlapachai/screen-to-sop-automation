"""Pytest gate ensuring all 12 Golden Eval cases pass with zero secret leaks."""

from evals.run_evals import run_golden_evals


def test_golden_eval_set_passes_all_12_cases() -> None:
    summary = run_golden_evals()

    assert summary.total_cases == 12
    assert summary.passed_cases == 12, [
        (item.case_id, item.failures) for item in summary.outcomes if not item.passed
    ]
    assert summary.pass_rate == 1.0
    assert summary.syntax_valid_rate == 1.0
    assert summary.zero_secret_leak_rate == 1.0
