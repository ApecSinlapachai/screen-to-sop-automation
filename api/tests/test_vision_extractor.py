"""Unit tests for tiered Gemini multimodal vision extractor and deterministic fallback."""

import asyncio
import json

import httpx
import pytest

from app.config import Settings
from app.schemas import KeyframeInput
from app.services.vision_extractor import extract_workflow, select_model_chain

TINY_PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="


def _make_keyframes(count: int) -> list[KeyframeInput]:
    return [
        KeyframeInput(
            timestamp_sec=float(idx * 5),
            mime_type="image/png",
            data_base64=TINY_PNG_B64,
        )
        for idx in range(count)
    ]


def _mock_gemini_workflow_json() -> str:
    return json.dumps(
        {
            "workflow_title": "Export Daily Invoices",
            "goal_summary": "Navigate to invoices and download the daily CSV.",
            "target_app_or_url": "https://billing-demo.example.internal/invoices",
            "recommended_automation_mode": "playwright_python",
            "rationale": "UI download flow fits Playwright Python.",
            "steps": [
                {
                    "step_number": 1,
                    "timestamp_sec": 0.0,
                    "action_type": "navigate",
                    "ui_target": "Invoices page",
                    "selector_hint": "https://billing-demo.example.internal/invoices",
                    "input_value": "https://billing-demo.example.internal/invoices",
                    "expected_result": "Invoices list is displayed",
                    "contains_sensitive_data": False,
                    "risk_level": "low",
                },
                {
                    "step_number": 2,
                    "timestamp_sec": 5.0,
                    "action_type": "download",
                    "ui_target": "Export CSV button",
                    "selector_hint": "button[data-testid='export-csv']",
                    "input_value": None,
                    "expected_result": "CSV downloads",
                    "contains_sensitive_data": False,
                    "risk_level": "low",
                },
            ],
            "detected_env_vars": [],
        }
    )


def test_select_model_chain_routes_fast_vs_complex_tiers() -> None:
    settings = Settings(
        gemini_fast_model="gemini-2.5-flash-lite",
        gemini_complex_model="gemini-2.5-flash",
        gemini_fallback_model="gemini-2.0-flash-lite",
    )

    fast_chain = select_model_chain(_make_keyframes(4), settings)
    complex_chain = select_model_chain(_make_keyframes(8), settings)

    assert fast_chain == [
        "gemini-2.5-flash-lite",
        "gemini-2.0-flash-lite",
        "gemini-2.5-flash",
    ]
    assert complex_chain == [
        "gemini-2.5-flash",
        "gemini-2.5-flash-lite",
        "gemini-2.0-flash-lite",
    ]


def test_extract_workflow_falls_back_deterministically_when_api_key_unset() -> None:
    settings = Settings(gemini_api_key="")

    result = asyncio.run(
        extract_workflow(
            sample_id="sample_01_order_export",
            settings=settings,
        )
    )

    assert result.used_fallback is True
    assert result.model_used == "deterministic_fallback"
    assert result.attempted_models == []
    assert "not configured" in (result.fallback_reason or "")
    assert result.workflow.workflow_title == "Daily Delayed Order CSV Export"
    assert len(result.workflow.steps) == 6


def test_extract_workflow_falls_back_on_placeholder_api_key_for_raw_keyframes() -> None:
    settings = Settings(gemini_api_key="replace-with-your-gemini-api-key")

    result = asyncio.run(
        extract_workflow(
            keyframes=_make_keyframes(3),
            preferred_mode="n8n_json",
            settings=settings,
        )
    )

    assert result.used_fallback is True
    assert result.model_used == "deterministic_fallback"
    assert result.workflow.recommended_automation_mode == "n8n_json"
    assert len(result.workflow.steps) == 3
    assert result.workflow.steps[0].action_type == "navigate"
    assert result.workflow.steps[-1].action_type == "submit"


def test_extract_workflow_tiers_through_429_and_succeeds_on_fallback_model() -> None:
    called_models: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        model_segment = request.url.path.split("/models/")[-1].split(":")[0]
        called_models.append(model_segment)
        if model_segment == "gemini-2.5-flash-lite":
            return httpx.Response(429, json={"error": {"message": "Quota exceeded"}})
        return httpx.Response(
            200,
            json={
                "candidates": [
                    {
                        "content": {
                            "parts": [{"text": f"```json\n{_mock_gemini_workflow_json()}\n```"}]
                        }
                    }
                ]
            },
        )

    settings = Settings(
        gemini_api_key="test-key-123456",
        gemini_fast_model="gemini-2.5-flash-lite",
        gemini_fallback_model="gemini-2.0-flash-lite",
        gemini_complex_model="gemini-2.5-flash",
    )

    async def _run() -> None:
        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as client:
            result = await extract_workflow(
                keyframes=_make_keyframes(2),
                settings=settings,
                http_client=client,
            )
            assert result.used_fallback is False
            assert result.model_used == "gemini-2.0-flash-lite"
            assert result.attempted_models == ["gemini-2.5-flash-lite", "gemini-2.0-flash-lite"]
            assert result.workflow.workflow_title == "Export Daily Invoices"

    asyncio.run(_run())
    assert called_models == ["gemini-2.5-flash-lite", "gemini-2.0-flash-lite"]


def test_extract_workflow_falls_back_to_sample_when_all_gemini_models_return_429() -> None:
    def always_429(request: httpx.Request) -> httpx.Response:
        return httpx.Response(429, json={"error": {"message": "Too Many Requests"}})

    settings = Settings(
        gemini_api_key="test-key-123456",
        gemini_fast_model="gemini-2.5-flash-lite",
        gemini_fallback_model="gemini-2.0-flash-lite",
        gemini_complex_model="gemini-2.5-flash",
    )

    async def _run() -> None:
        transport = httpx.MockTransport(always_429)
        async with httpx.AsyncClient(transport=transport) as client:
            result = await extract_workflow(
                sample_id="sample_03_vendor_intake",
                settings=settings,
                http_client=client,
            )
            assert result.used_fallback is True
            assert result.model_used == "deterministic_fallback"
            assert result.attempted_models == [
                "gemini-2.5-flash-lite",
                "gemini-2.0-flash-lite",
                "gemini-2.5-flash",
            ]
            assert "429" in (result.fallback_reason or "")
            assert result.workflow.recommended_automation_mode == "n8n_json"
            assert result.workflow.workflow_title == "Vendor Onboarding Intake to ERP & Slack"

    asyncio.run(_run())


def test_extract_workflow_rejects_empty_input_and_excess_keyframes() -> None:
    settings = Settings(gemini_api_key="", max_keyframes_per_run=14)

    with pytest.raises(ValueError, match="Either sample_id or at least one keyframe"):
        asyncio.run(extract_workflow(settings=settings))

    with pytest.raises(ValueError, match="Too many keyframes"):
        asyncio.run(extract_workflow(keyframes=_make_keyframes(15), settings=settings))
