"""API tests for /api/v1/samples and /api/v1/analyze/stream SSE pipeline."""

import json
from typing import Any

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def _parse_sse_events(raw_body: str) -> list[tuple[str, dict[str, Any]]]:
    events: list[tuple[str, dict[str, Any]]] = []
    for block in raw_body.strip().split("\n\n"):
        if not block.strip():
            continue
        event_name = "message"
        data_lines: list[str] = []
        for line in block.splitlines():
            if line.startswith("event:"):
                event_name = line.split(":", 1)[1].strip()
            elif line.startswith("data:"):
                data_lines.append(line.split(":", 1)[1].strip())
        events.append((event_name, json.loads("\n".join(data_lines))))
    return events


def test_get_samples_endpoint_returns_three_samples() -> None:
    res = client.get("/api/v1/samples")
    assert res.status_code == 200
    items = res.json()
    assert len(items) == 3
    assert [item["sample_id"] for item in items] == [
        "sample_01_order_export",
        "sample_02_ticket_status",
        "sample_03_vendor_intake",
    ]


def test_analyze_stream_sample_02_redacts_pii_and_passes_verification() -> None:
    res = client.post(
        "/api/v1/analyze/stream",
        json={"sample_id": "sample_02_ticket_status"},
    )
    assert res.status_code == 200
    assert res.headers["content-type"].startswith("text/event-stream")

    events = _parse_sse_events(res.text)
    stages = [data["stage"] for _, data in events]
    assert stages == [
        "extracting",
        "sanitizing",
        "composing_sop",
        "synthesizing_script",
        "complete",
    ]

    final_event_name, final_data = events[-1]
    assert final_event_name == "complete"
    payload = final_data["payload"]
    assert payload["script"]["verification"]["overall_passed"] is True
    assert payload["script"]["verification"]["hardcoded_secret_count"] == 0
    assert payload["sanitization"]["findings"]
    assert "DemoPass!2026" not in payload["script"]["script_content"]
    assert "somchai.demo@example.com" not in payload["sop"]["markdown"]
    assert "flowchart TD" in payload["sop"]["mermaid_flowchart"]


def test_analyze_stream_sample_03_generates_verified_n8n_json() -> None:
    res = client.post(
        "/api/v1/analyze/stream",
        json={"sample_id": "sample_03_vendor_intake"},
    )
    assert res.status_code == 200

    events = _parse_sse_events(res.text)
    payload = events[-1][1]["payload"]
    assert payload["script"]["automation_mode"] == "n8n_json"
    assert payload["script"]["verification"]["overall_passed"] is True
    assert payload["script"]["verification"]["schema_valid"] is True


def test_analyze_stream_returns_404_for_unknown_sample_and_422_for_empty_request() -> None:
    missing = client.post("/api/v1/analyze/stream", json={"sample_id": "sample_99_missing"})
    assert missing.status_code == 404

    empty = client.post("/api/v1/analyze/stream", json={})
    assert empty.status_code == 422
