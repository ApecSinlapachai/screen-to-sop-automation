"""Optional PostgreSQL 16 persistence repository matching sql/001_schema.sql.

All tables live in the isolated `screen_to_sop` schema and are queried with explicit
`screen_to_sop.*` prefixes (never relying on session `search_path`) so the service
is 100% safe on Supabase PgBouncer Transaction Pooler (port 6543).

Degrades gracefully when PostgreSQL is unavailable so stateless free-tier & CI runs
never crash. Zero raw PII is persisted: only sanitized WorkflowSteps are stored.
"""

from __future__ import annotations

import json
import logging
import threading
from contextlib import AbstractContextManager, contextmanager
from typing import Any

from app.schemas import (
    AnalyzeWorkflowResponse,
    WorkflowRunSummary,
)

logger = logging.getLogger(__name__)

SCHEMA_NAME = "screen_to_sop"
DEFAULT_POOL_MAX_SIZE = 3
MAX_ALLOWED_POOL_SIZE = 4

try:
    import psycopg
    from psycopg.rows import dict_row
except ImportError:  # pragma: no cover - optional runtime fallback
    psycopg = None  # type: ignore[assignment]
    dict_row = None  # type: ignore[assignment]

try:
    from psycopg_pool import ConnectionPool
except ImportError:  # pragma: no cover - optional runtime fallback
    ConnectionPool = None  # type: ignore[assignment,misc]


class WorkflowRepository:
    """PostgreSQL 16 persistence adapter for `screen_to_sop.*` tables.

    Uses a bounded `psycopg_pool.ConnectionPool` (`min_size=0`, `max_size=3`) with
    `prepare_threshold=None` so it safely shares a Supabase Free PgBouncer Transaction
    Pooler (port 6543) alongside other portfolio projects.
    """

    def __init__(
        self,
        database_url: str,
        *,
        connect_timeout_sec: int = 2,
        max_size: int = DEFAULT_POOL_MAX_SIZE,
    ) -> None:
        self._database_url = database_url.strip()
        self._connect_timeout_sec = connect_timeout_sec
        self._max_size = max(1, min(MAX_ALLOWED_POOL_SIZE, max_size))
        self._pool: Any = None
        self._pool_lock = threading.Lock()

    @property
    def is_configured(self) -> bool:
        return bool(self._database_url and psycopg is not None)

    @property
    def max_size(self) -> int:
        return self._max_size

    def _pool_kwargs(self) -> dict[str, Any]:
        return {
            "prepare_threshold": None,
            "row_factory": dict_row,
            "connect_timeout": self._connect_timeout_sec,
        }

    def _get_pool(self) -> Any:
        if not self.is_configured:
            raise RuntimeError("PostgreSQL persistence is not configured.")
        if ConnectionPool is None:
            return None
        if self._pool is None:
            with self._pool_lock:
                if self._pool is None:
                    self._pool = ConnectionPool(
                        conninfo=self._database_url,
                        min_size=0,
                        max_size=self._max_size,
                        timeout=self._connect_timeout_sec,
                        open=True,
                        kwargs=self._pool_kwargs(),
                    )
        return self._pool

    def close(self) -> None:
        """Close the connection pool if initialized."""
        with self._pool_lock:
            if self._pool is not None:
                self._pool.close()
                self._pool = None

    @contextmanager
    def _connect(self) -> Any:
        """Yield a pooled PgBouncer-safe PostgreSQL connection."""
        if not self.is_configured:
            raise RuntimeError("PostgreSQL persistence is not configured.")
        pool = self._get_pool()
        if pool is not None:
            with pool.connection(timeout=self._connect_timeout_sec) as conn:
                yield conn
            return

        with psycopg.connect(
            self._database_url,
            **self._pool_kwargs(),
        ) as conn:
            yield conn

    def _acquire_connection(self) -> AbstractContextManager[Any]:
        return self._connect()

    def save_workflow_run(
        self,
        *,
        source_type: str,
        sample_id: str | None,
        frame_count: int,
        response: AnalyzeWorkflowResponse,
        latency_ms: int,
        estimated_cost_usd: float = 0.0,
    ) -> str | None:
        """Persist a sanitized workflow run and its steps. Returns run UUID or None if DB offline."""
        if not self.is_configured:
            return None

        workflow = response.sanitization.workflow
        clamped_frames = max(1, min(14, frame_count))

        insert_run_sql = """
            INSERT INTO screen_to_sop.workflow_runs (
                source_type,
                sample_id,
                workflow_title,
                goal_summary,
                target_app_or_url,
                automation_mode,
                frame_count,
                sop_markdown,
                mermaid_flowchart,
                script_artifact,
                env_example,
                detected_env_vars,
                redaction_count,
                verification_passed,
                verification_report,
                model_used,
                latency_ms,
                estimated_cost_usd
            )
            VALUES (
                %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                %s::jsonb, %s, %s, %s::jsonb, %s, %s, %s
            )
            RETURNING id::text AS run_id
        """

        insert_step_sql = """
            INSERT INTO screen_to_sop.workflow_steps (
                run_id,
                step_number,
                timestamp_sec,
                action_type,
                ui_target,
                selector_hint,
                input_value_redacted,
                expected_result,
                contains_sensitive_data,
                risk_level
            )
            VALUES (%s::uuid, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        """

        try:
            with self._acquire_connection() as conn, conn.cursor() as cur:
                cur.execute(
                    insert_run_sql,
                    (
                        source_type,
                        sample_id,
                        workflow.workflow_title,
                        workflow.goal_summary,
                        workflow.target_app_or_url,
                        response.script.automation_mode,
                        clamped_frames,
                        response.sop.markdown,
                        response.sop.mermaid_flowchart,
                        response.script.script_content,
                        response.sanitization.env_example,
                        json.dumps(response.sanitization.env_vars),
                        response.sanitization.redaction_count,
                        response.script.verification.overall_passed,
                        json.dumps(response.script.verification.model_dump(mode="json")),
                        response.model_used,
                        max(0, latency_ms),
                        estimated_cost_usd,
                    ),
                )
                row = cur.fetchone()
                run_id = str(row["run_id"])

                for step in workflow.steps:
                    cur.execute(
                        insert_step_sql,
                        (
                            run_id,
                            step.step_number,
                            step.timestamp_sec,
                            step.action_type,
                            step.ui_target,
                            step.selector_hint,
                            step.input_value,
                            step.expected_result,
                            step.contains_sensitive_data,
                            step.risk_level,
                        ),
                    )
                conn.commit()
                return run_id
        except Exception as exc:
            logger.warning(
                "Skipping screen_to_sop.workflow_runs persistence (DB unreachable): %s", exc
            )
            return None

    def list_recent_runs(self, *, limit: int = 10) -> list[WorkflowRunSummary]:
        """Return recent sanitized workflow runs, or [] if PostgreSQL is unavailable."""
        if not self.is_configured:
            return []

        safe_limit = max(1, min(50, limit))
        query = """
            SELECT
                id::text AS id,
                source_type,
                sample_id,
                workflow_title,
                automation_mode,
                frame_count,
                redaction_count,
                verification_passed,
                model_used,
                latency_ms,
                created_at::text AS created_at
            FROM screen_to_sop.workflow_runs
            ORDER BY created_at DESC
            LIMIT %s
        """
        try:
            with self._acquire_connection() as conn, conn.cursor() as cur:
                cur.execute(query, (safe_limit,))
                rows = cur.fetchall()
                return [WorkflowRunSummary.model_validate(row) for row in rows]
        except Exception as exc:
            logger.warning("Could not query screen_to_sop.workflow_runs (DB unreachable): %s", exc)
            return []
