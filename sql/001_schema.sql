-- 001_schema.sql — Executable SSOT for screen-to-sop-automation (PostgreSQL 16 / Shared Supabase Free)
-- Isolated in dedicated `screen_to_sop` schema so multiple projects safely share one Supabase instance
-- with zero table collisions and zero Supabase Security Linter warnings.
-- Zero real PII stored: all workflow_steps store redacted inputs and env var names only.
-- Note: Any future SQL/PLpgSQL functions created in `screen_to_sop` MUST declare `SET search_path = ''`.

CREATE SCHEMA IF NOT EXISTS screen_to_sop;

-- Lock down schema from PostgREST / public roles (FastAPI connects directly via DATABASE_URL).
REVOKE ALL ON SCHEMA screen_to_sop FROM PUBLIC;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON SCHEMA screen_to_sop FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON SCHEMA screen_to_sop FROM authenticated;
    END IF;
END
$$;

CREATE TABLE IF NOT EXISTS screen_to_sop.workflow_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_type TEXT NOT NULL CHECK (source_type IN ('sample', 'upload', 'screen_record')),
    sample_id TEXT,
    workflow_title TEXT NOT NULL,
    goal_summary TEXT NOT NULL,
    target_app_or_url TEXT NOT NULL DEFAULT '',
    automation_mode TEXT NOT NULL CHECK (automation_mode IN ('playwright_python', 'n8n_json')),
    frame_count INTEGER NOT NULL CHECK (frame_count >= 1 AND frame_count <= 14),
    sop_markdown TEXT NOT NULL,
    mermaid_flowchart TEXT NOT NULL,
    script_artifact TEXT NOT NULL,
    env_example TEXT NOT NULL DEFAULT '',
    detected_env_vars JSONB NOT NULL DEFAULT '[]'::jsonb,
    redaction_count INTEGER NOT NULL DEFAULT 0,
    verification_passed BOOLEAN NOT NULL DEFAULT FALSE,
    verification_report JSONB NOT NULL DEFAULT '{}'::jsonb,
    model_used TEXT NOT NULL DEFAULT 'deterministic_fallback',
    latency_ms INTEGER NOT NULL DEFAULT 0,
    estimated_cost_usd NUMERIC(10, 6) NOT NULL DEFAULT 0.000000,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS screen_to_sop.workflow_steps (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    run_id UUID NOT NULL REFERENCES screen_to_sop.workflow_runs(id) ON DELETE CASCADE,
    step_number INTEGER NOT NULL CHECK (step_number >= 1),
    timestamp_sec NUMERIC(8, 2) NOT NULL DEFAULT 0.00,
    action_type TEXT NOT NULL CHECK (action_type IN ('navigate', 'click', 'fill', 'select', 'wait', 'download', 'submit')),
    ui_target TEXT NOT NULL,
    selector_hint TEXT NOT NULL DEFAULT '',
    input_value_redacted TEXT,
    expected_result TEXT NOT NULL,
    contains_sensitive_data BOOLEAN NOT NULL DEFAULT FALSE,
    risk_level TEXT NOT NULL CHECK (risk_level IN ('low', 'medium', 'high')),
    UNIQUE (run_id, step_number)
);

CREATE TABLE IF NOT EXISTS screen_to_sop.eval_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    run_label TEXT NOT NULL,
    mode TEXT NOT NULL CHECK (mode IN ('ci_mock', 'live_gemini')),
    total_cases INTEGER NOT NULL,
    step_recall NUMERIC(5, 4) NOT NULL,
    sop_completeness NUMERIC(5, 4) NOT NULL,
    syntax_pass_rate NUMERIC(5, 4) NOT NULL,
    secret_leak_rate NUMERIC(5, 4) NOT NULL,
    avg_latency_ms INTEGER NOT NULL DEFAULT 0,
    ci_gates_passed BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_workflow_runs_created_at ON screen_to_sop.workflow_runs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_workflow_steps_run_id ON screen_to_sop.workflow_steps (run_id, step_number);
CREATE INDEX IF NOT EXISTS idx_eval_runs_created_at ON screen_to_sop.eval_runs (created_at DESC);
