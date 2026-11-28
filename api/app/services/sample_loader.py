"""Loader for synthetic sample workflow fixtures (zero real PII)."""

from __future__ import annotations

import json
from pathlib import Path

from app.schemas import SampleWorkflowFixture, SampleWorkflowSummary

DEFAULT_SAMPLES_DIR = Path(__file__).resolve().parents[3] / "data" / "sample_workflows"


class SampleNotFoundError(FileNotFoundError):
    """Raised when a requested synthetic sample_id does not exist."""


def _resolve_samples_dir(samples_dir: Path | None = None) -> Path:
    return samples_dir if samples_dir is not None else DEFAULT_SAMPLES_DIR


def load_sample_workflow(
    sample_id: str,
    *,
    samples_dir: Path | None = None,
) -> SampleWorkflowFixture:
    """Load and validate a single synthetic sample workflow fixture by sample_id."""
    safe_id = sample_id.strip()
    if not safe_id or "/" in safe_id or "\\" in safe_id or ".." in safe_id:
        raise SampleNotFoundError(f"Invalid sample_id: {sample_id!r}")

    base_dir = _resolve_samples_dir(samples_dir)
    fixture_path = base_dir / f"{safe_id}.json"
    if not fixture_path.is_file():
        raise SampleNotFoundError(f"Sample workflow not found: {safe_id}")

    raw_data = json.loads(fixture_path.read_text(encoding="utf-8"))
    return SampleWorkflowFixture.model_validate(raw_data)


def list_sample_workflows(*, samples_dir: Path | None = None) -> list[SampleWorkflowSummary]:
    """Return sorted metadata summaries for all available synthetic sample workflows."""
    base_dir = _resolve_samples_dir(samples_dir)
    if not base_dir.is_dir():
        return []

    summaries: list[SampleWorkflowSummary] = []
    for path in sorted(base_dir.glob("*.json")):
        raw_data = json.loads(path.read_text(encoding="utf-8"))
        fixture = SampleWorkflowFixture.model_validate(raw_data)
        summaries.append(
            SampleWorkflowSummary(
                sample_id=fixture.sample_id,
                title=fixture.title,
                description=fixture.description,
                category=fixture.category,
                recommended_automation_mode=fixture.recommended_automation_mode,
                duration_sec=fixture.duration_sec,
                keyframe_count=fixture.keyframe_count,
            )
        )
    return summaries
