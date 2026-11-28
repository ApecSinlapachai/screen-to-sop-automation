"""Tests for SHA-256 IP-hashed rate limiting, bearer auth guard, payload caps, and PG16 repository."""

from __future__ import annotations

import base64
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

from app import main
from app.config import Settings
from app.schemas import AnalyzeWorkflowResponse
from app.services import persistence
from app.services.persistence import WorkflowRepository
from app.services.pii_sanitizer import sanitize_workflow
from app.services.sample_loader import load_sample_workflow
from app.services.script_synthesizer import synthesize_and_verify
from app.services.security import (
    SlidingWindowRateLimiter,
    hash_client_ip,
)
from app.services.sop_composer import compose_sop


def test_rate_limiter_hashes_ip_and_enforces_minute_and_day_caps() -> None:
    limiter = SlidingWindowRateLimiter(per_minute=2, per_day=3, salt="unit-test-salt")
    raw_ip = "203.0.113.42"

    d1 = limiter.check_and_record(raw_ip, now=100.0)
    d2 = limiter.check_and_record(raw_ip, now=110.0)
    d3 = limiter.check_and_record(raw_ip, now=120.0)

    assert d1.allowed is True
    assert d2.allowed is True
    assert d3.allowed is False
    assert d3.retry_after_sec >= 1

    # Raw IP must never appear in tracked keys
    expected_hash = hash_client_ip(raw_ip, "unit-test-salt")
    assert limiter.tracked_keys == [expected_hash]
    assert raw_ip not in limiter.tracked_keys

    # After 60s window expires, 3rd daily request is allowed; 4th hits daily cap
    d4 = limiter.check_and_record(raw_ip, now=170.0)
    d5 = limiter.check_and_record(raw_ip, now=240.0)
    assert d4.allowed is True
    assert d5.allowed is False
    assert d5.remaining_per_day == 0


def test_analyze_stream_returns_429_when_rate_limit_exceeded(monkeypatch: Any) -> None:
    strict_limiter = SlidingWindowRateLimiter(per_minute=1, per_day=5, salt="test-salt")
    monkeypatch.setattr(main, "rate_limiter", strict_limiter)
    client = TestClient(main.app)

    first = client.post(
        "/api/v1/analyze/stream",
        json={"sample_id": "sample_01_order_export"},
    )
    second = client.post(
        "/api/v1/analyze/stream",
        json={"sample_id": "sample_01_order_export"},
    )

    assert first.status_code == 200
    assert second.status_code == 429
    assert "Retry-After" in second.headers


def test_token_auth_mode_blocks_unauthenticated_and_allows_valid_bearer(
    monkeypatch: Any,
) -> None:
    token_settings = Settings(
        auth_mode="token",
        api_auth_token="super-secret-demo-token",
    )
    monkeypatch.setattr(main, "settings", token_settings)
    client = TestClient(main.app)

    missing = client.post(
        "/api/v1/verify",
        json={"automation_mode": "playwright_python", "script_content": "x = 1\n"},
    )
    wrong = client.post(
        "/api/v1/verify",
        headers={"Authorization": "Bearer wrong-token"},
        json={"automation_mode": "playwright_python", "script_content": "x = 1\n"},
    )
    valid = client.post(
        "/api/v1/verify",
        headers={"Authorization": "Bearer super-secret-demo-token"},
        json={"automation_mode": "playwright_python", "script_content": "x = 1\n"},
    )

    assert missing.status_code == 401
    assert wrong.status_code == 401
    assert valid.status_code == 200


def test_oversized_keyframe_is_rejected_with_413(monkeypatch: Any) -> None:
    monkeypatch.setattr(
        main,
        "rate_limiter",
        SlidingWindowRateLimiter(per_minute=20, per_day=100, salt="size-test"),
    )
    client = TestClient(main.app)

    oversized_b64 = base64.b64encode(b"x" * 350_000).decode("ascii")
    response = client.post(
        "/api/v1/analyze/stream",
        json={
            "keyframes": [
                {
                    "timestamp_sec": 0.5,
                    "mime_type": "image/jpeg",
                    "data_base64": oversized_b64,
                }
            ]
        },
    )
    assert response.status_code == 413


def test_repository_gracefully_skips_when_unconfigured() -> None:
    repo = WorkflowRepository("")
    assert repo.is_configured is False
    assert repo.list_recent_runs() == []


def test_repository_saves_sanitized_run_and_steps_via_transaction() -> None:
    fixture = load_sample_workflow("sample_01_order_export")
    sanitization = sanitize_workflow(fixture.workflow)
    sop = compose_sop(sanitization)
    script = synthesize_and_verify(
        sanitization.workflow,
        automation_mode="playwright_python",
    )
    response = AnalyzeWorkflowResponse(
        workflow=sanitization.workflow,
        sanitization=sanitization,
        sop=sop,
        script=script,
        model_used="deterministic_sample_fallback",
        used_fallback=True,
    )

    executed: list[tuple[str, tuple[Any, ...]]] = []

    class FakeCursor:
        def __enter__(self) -> FakeCursor:
            return self

        def __exit__(self, *args: object) -> None:
            return None

        def execute(self, sql: str, params: tuple[Any, ...]) -> None:
            executed.append((sql.strip(), params))

        def fetchone(self) -> dict[str, str]:
            return {"run_id": "11111111-2222-3333-4444-555555555555"}

    class FakeConn:
        committed = False

        def __enter__(self) -> FakeConn:
            return self

        def __exit__(self, *args: object) -> None:
            return None

        def cursor(self) -> FakeCursor:
            return FakeCursor()

        def commit(self) -> None:
            self.committed = True

    fake_conn = FakeConn()
    repo = WorkflowRepository("postgresql://fake/db")
    repo._connect = lambda: fake_conn  # type: ignore[method-assign]

    run_id = repo.save_workflow_run(
        source_type="sample",
        sample_id="sample_01_order_export",
        frame_count=len(fixture.keyframes),
        response=response,
        latency_ms=125,
    )

    assert run_id == "11111111-2222-3333-4444-555555555555"
    assert fake_conn.committed is True
    assert len(executed) == 1 + len(sanitization.workflow.steps)
    assert "INSERT INTO screen_to_sop.workflow_runs" in executed[0][0]
    assert "INSERT INTO screen_to_sop.workflow_steps" in executed[1][0]


def test_repository_lists_runs_from_isolated_schema() -> None:
    executed_queries: list[tuple[str, tuple[Any, ...]]] = []

    class FakeCursor:
        def __enter__(self) -> FakeCursor:
            return self

        def __exit__(self, *args: object) -> None:
            return None

        def execute(self, sql: str, params: tuple[Any, ...]) -> None:
            executed_queries.append((sql.strip(), params))

        def fetchall(self) -> list[dict[str, Any]]:
            return [
                {
                    "id": "11111111-2222-3333-4444-555555555555",
                    "source_type": "sample",
                    "sample_id": "sample_01_order_export",
                    "workflow_title": "Order Export",
                    "automation_mode": "playwright_python",
                    "frame_count": 6,
                    "redaction_count": 2,
                    "verification_passed": True,
                    "model_used": "deterministic_sample_fallback",
                    "latency_ms": 120,
                    "created_at": "2026-11-28T00:00:00+00:00",
                }
            ]

    class FakeConn:
        def __enter__(self) -> FakeConn:
            return self

        def __exit__(self, *args: object) -> None:
            return None

        def cursor(self) -> FakeCursor:
            return FakeCursor()

    repo = WorkflowRepository("postgresql://fake/db")
    repo._connect = lambda: FakeConn()  # type: ignore[method-assign]

    runs = repo.list_recent_runs(limit=5)
    assert len(runs) == 1
    assert runs[0].workflow_title == "Order Export"
    assert "FROM screen_to_sop.workflow_runs" in executed_queries[0][0]
    assert executed_queries[0][1] == (5,)


def test_repository_configures_pgbouncer_safe_pool(monkeypatch: Any) -> None:
    captured: dict[str, Any] = {}

    class FakePool:
        closed = False

        def __init__(self, **kwargs: Any) -> None:
            captured.update(kwargs)

        def close(self) -> None:
            self.closed = True

    monkeypatch.setattr(persistence, "ConnectionPool", FakePool)

    repo = WorkflowRepository("postgresql://fake:6543/postgres", max_size=10)
    pool = repo._get_pool()

    assert isinstance(pool, FakePool)
    assert repo.max_size == 4
    assert captured["min_size"] == 0
    assert captured["max_size"] == 4
    assert captured["kwargs"]["prepare_threshold"] is None

    default_repo = WorkflowRepository("postgresql://fake:6543/postgres")
    assert default_repo.max_size == 3

    repo.close()
    assert pool.closed is True


def test_sql_schema_uses_screen_to_sop_isolation_and_revokes_public_roles() -> None:
    schema_path = Path(__file__).resolve().parents[2] / "sql" / "001_schema.sql"
    sql_text = schema_path.read_text(encoding="utf-8")

    assert "CREATE SCHEMA IF NOT EXISTS screen_to_sop;" in sql_text
    assert "REVOKE ALL ON SCHEMA screen_to_sop FROM PUBLIC;" in sql_text
    assert "REVOKE ALL ON SCHEMA screen_to_sop FROM anon;" in sql_text
    assert "REVOKE ALL ON SCHEMA screen_to_sop FROM authenticated;" in sql_text
    assert "CREATE TABLE IF NOT EXISTS screen_to_sop.workflow_runs" in sql_text
    assert "CREATE TABLE IF NOT EXISTS screen_to_sop.workflow_steps" in sql_text
    assert "CREATE TABLE IF NOT EXISTS screen_to_sop.eval_runs" in sql_text
    assert "REFERENCES screen_to_sop.workflow_runs(id)" in sql_text
    assert "CREATE TABLE IF NOT EXISTS workflow_" not in sql_text
    assert "CREATE TABLE IF NOT EXISTS eval_runs" not in sql_text


def test_runs_endpoint_returns_empty_list_when_persistence_disabled() -> None:
    client = TestClient(main.app)
    resp = client.get("/api/v1/runs")
    assert resp.status_code == 200
    assert resp.json() == []
