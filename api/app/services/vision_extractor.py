"""Multimodal vision workflow extractor with tiered Gemini routing and deterministic fallback."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import httpx

from app.config import Settings, get_settings
from app.schemas import (
    AutomationMode,
    KeyframeInput,
    SampleWorkflowFixture,
    VisionExtractionResult,
    WorkflowExtractionOutput,
    WorkflowStep,
)
from app.services.sample_loader import load_sample_workflow

GEMINI_API_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models"
COMPLEX_KEYFRAME_THRESHOLD = 6

_PLACEHOLDER_PREFIXES = ("replace-with", "your-", "changeme", "placeholder")
_CODE_FENCE_RE = re.compile(r"^```(?:json)?\s*|\s*```$", re.IGNORECASE)

EXTRACTION_PROMPT = """You are an expert operations analyst and automation engineer.
Analyze the ordered sequence of screen recording keyframes and return ONLY a valid JSON object matching this exact schema:
{
  "workflow_title": "Short descriptive title",
  "goal_summary": "1-2 sentence summary of what the workflow accomplishes",
  "target_app_or_url": "Target web app URL or application name",
  "recommended_automation_mode": "playwright_python" or "n8n_json",
  "rationale": "Why this automation mode fits best",
  "steps": [
    {
      "step_number": 1,
      "timestamp_sec": 0.0,
      "action_type": "navigate" | "click" | "fill" | "select" | "wait" | "download" | "submit",
      "ui_target": "Human-readable UI element name",
      "selector_hint": "CSS selector, URL, or API endpoint hint",
      "input_value": "Typed text or null",
      "expected_result": "Observable post-condition",
      "contains_sensitive_data": false,
      "risk_level": "low" | "medium" | "high"
    }
  ],
  "detected_env_vars": []
}
Rules:
- Emit steps in strict chronological order matching the keyframe timestamps.
- Mark contains_sensitive_data=true for passwords, tokens, emails, phone numbers, or national IDs.
- Choose "n8n_json" for webhook/API/notification integrations and "playwright_python" for browser UI interactions.
- Return raw JSON only without markdown commentary.
"""


def _is_api_key_configured(api_key: str) -> bool:
    cleaned = api_key.strip()
    if not cleaned:
        return False
    lowered = cleaned.lower()
    return not any(lowered.startswith(prefix) for prefix in _PLACEHOLDER_PREFIXES)


def select_model_chain(
    keyframes: list[KeyframeInput],
    settings: Settings,
    *,
    prefer_complex: bool = False,
) -> list[str]:
    """Choose tiered Gemini models based on keyframe count / complexity, deduplicated in order."""
    if prefer_complex or len(keyframes) > COMPLEX_KEYFRAME_THRESHOLD:
        candidates = [
            settings.gemini_complex_model,
            settings.gemini_fast_model,
            settings.gemini_fallback_model,
        ]
    else:
        candidates = [
            settings.gemini_fast_model,
            settings.gemini_fallback_model,
            settings.gemini_complex_model,
        ]

    ordered: list[str] = []
    for model in candidates:
        name = model.strip()
        if name and name not in ordered:
            ordered.append(name)
    return ordered


def _build_gemini_payload(
    keyframes: list[KeyframeInput],
    *,
    preferred_mode: AutomationMode | None = None,
) -> dict[str, Any]:
    prompt_parts: list[dict[str, Any]] = [{"text": EXTRACTION_PROMPT}]
    if preferred_mode is not None:
        prompt_parts.append(
            {
                "text": (
                    f"User requested automation mode preference: {preferred_mode}. "
                    "Honor it unless technically incompatible."
                )
            }
        )

    for idx, frame in enumerate(keyframes, start=1):
        prompt_parts.append({"text": f"Keyframe {idx} at {frame.timestamp_sec:.1f}s:"})
        prompt_parts.append(
            {
                "inline_data": {
                    "mime_type": frame.mime_type,
                    "data": frame.data_base64,
                }
            }
        )

    return {
        "contents": [{"role": "user", "parts": prompt_parts}],
        "generationConfig": {
            "temperature": 0.1,
            "responseMimeType": "application/json",
        },
    }


def _parse_gemini_response(payload: dict[str, Any]) -> WorkflowExtractionOutput:
    candidates = payload.get("candidates")
    if not isinstance(candidates, list) or not candidates:
        raise ValueError("Gemini response contained no candidates")

    parts = candidates[0].get("content", {}).get("parts", [])
    text_chunks = [part.get("text", "") for part in parts if isinstance(part, dict)]
    raw_text = "\n".join(chunk for chunk in text_chunks if chunk).strip()
    if not raw_text:
        raise ValueError("Gemini response contained empty text content")

    cleaned = _CODE_FENCE_RE.sub("", raw_text).strip()
    parsed = json.loads(cleaned)
    return WorkflowExtractionOutput.model_validate(parsed)


def _build_generic_fallback_workflow(
    keyframes: list[KeyframeInput],
    *,
    preferred_mode: AutomationMode = "playwright_python",
) -> WorkflowExtractionOutput:
    steps: list[WorkflowStep] = []
    total = len(keyframes)
    for idx, frame in enumerate(keyframes, start=1):
        if idx == 1:
            action_type = "navigate"
            ui_target = "Initial Application Screen"
            expected_result = "Target application view loads cleanly"
        elif idx == total and total > 1:
            action_type = "submit"
            ui_target = f"Final Action at {frame.timestamp_sec:.1f}s"
            expected_result = "Workflow completes and displays confirmation state"
        else:
            action_type = "click"
            ui_target = f"Captured UI Element (Frame {idx})"
            expected_result = f"Screen transitions to state observed at {frame.timestamp_sec:.1f}s"

        steps.append(
            WorkflowStep(
                step_number=idx,
                timestamp_sec=frame.timestamp_sec,
                action_type=action_type,
                ui_target=ui_target,
                selector_hint=f"[data-frame-step='{idx}']",
                input_value=None,
                expected_result=expected_result,
                contains_sensitive_data=False,
                risk_level="low",
            )
        )

    return WorkflowExtractionOutput(
        workflow_title="Recorded Screen Workflow (Deterministic Fallback)",
        goal_summary=(
            f"Synthesized {len(steps)} chronological steps from uploaded keyframes "
            "while live multimodal extraction was unavailable."
        ),
        target_app_or_url="https://app.example.internal",
        recommended_automation_mode=preferred_mode,
        rationale=(
            "Generated via deterministic keyframe fallback because Gemini API was "
            "unconfigured or rate-limited (HTTP 429)."
        ),
        steps=steps,
        detected_env_vars=[],
    )


async def extract_workflow(
    *,
    keyframes: list[KeyframeInput] | None = None,
    sample_id: str | None = None,
    preferred_mode: AutomationMode | None = None,
    prefer_complex: bool = False,
    settings: Settings | None = None,
    http_client: httpx.AsyncClient | None = None,
    samples_dir: Path | None = None,
    timeout_sec: float = 20.0,
) -> VisionExtractionResult:
    """Extract structured workflow steps via tiered Gemini models with deterministic fallback."""
    runtime_settings = settings or get_settings()
    fixture: SampleWorkflowFixture | None = None

    if sample_id is not None:
        fixture = load_sample_workflow(sample_id, samples_dir=samples_dir)
        active_keyframes = keyframes if keyframes else fixture.keyframes
    else:
        active_keyframes = keyframes or []

    if not active_keyframes:
        raise ValueError("Either sample_id or at least one keyframe must be provided")

    if len(active_keyframes) > runtime_settings.max_keyframes_per_run:
        raise ValueError(
            f"Too many keyframes: {len(active_keyframes)} exceeds limit "
            f"{runtime_settings.max_keyframes_per_run}"
        )

    def _fallback(reason: str, attempted: list[str]) -> VisionExtractionResult:
        if fixture is not None:
            workflow = fixture.workflow.model_copy(deep=True)
            if preferred_mode is not None:
                workflow.recommended_automation_mode = preferred_mode
        else:
            workflow = _build_generic_fallback_workflow(
                active_keyframes,
                preferred_mode=preferred_mode or "playwright_python",
            )
        return VisionExtractionResult(
            workflow=workflow,
            model_used="deterministic_fallback",
            used_fallback=True,
            fallback_reason=reason,
            attempted_models=attempted,
        )

    if not _is_api_key_configured(runtime_settings.gemini_api_key):
        return _fallback("GEMINI_API_KEY is not configured", [])

    model_chain = select_model_chain(
        active_keyframes,
        runtime_settings,
        prefer_complex=prefer_complex,
    )
    payload = _build_gemini_payload(active_keyframes, preferred_mode=preferred_mode)
    errors: list[str] = []
    attempted: list[str] = []

    owns_client = http_client is None
    client = http_client or httpx.AsyncClient(timeout=timeout_sec)

    try:
        for model in model_chain:
            attempted.append(model)
            url = f"{GEMINI_API_BASE_URL}/{model}:generateContent"
            try:
                response = await client.post(
                    url,
                    params={"key": runtime_settings.gemini_api_key},
                    json=payload,
                )
            except httpx.HTTPError as exc:
                errors.append(f"{model}: network error ({exc.__class__.__name__})")
                continue

            if response.status_code == 429:
                errors.append(f"{model}: HTTP 429 rate limited")
                continue
            if response.status_code >= 500:
                errors.append(f"{model}: HTTP {response.status_code} server error")
                continue
            if response.status_code >= 400:
                errors.append(f"{model}: HTTP {response.status_code} client error")
                continue

            try:
                workflow = _parse_gemini_response(response.json())
            except (ValueError, KeyError, TypeError) as exc:
                errors.append(f"{model}: invalid extraction payload ({exc})")
                continue

            return VisionExtractionResult(
                workflow=workflow,
                model_used=model,
                used_fallback=False,
                fallback_reason=None,
                attempted_models=attempted,
            )
    finally:
        if owns_client:
            await client.aclose()

    reason = "; ".join(errors) if errors else "All Gemini models failed"
    return _fallback(reason, attempted)
