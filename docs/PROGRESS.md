# PROGRESS — `screen-to-sop-automation`

- **Last Updated:** 2026-11-28
- **Last Commit:** `feat(web): refine workbench UX/UI, fix Mermaid flowchart layout, unify Record & Upload, and add Light/Dark mode`
- **Current Phase:** Live Cloud Deploy Complete & Frontend UX/UI Overhaul Verified → Remaining: 60s Demo GIF + Redeploy Vercel (`web/`)

> **Handoff Rule:** Keep this file crisp and factual. Update it immediately after every completed task (alongside `git commit`) so any new model or chat session can resume in < 10 seconds.

---

## ✅ Completed
- [x] Bootstrapped AI-Native 6-layer SSOT repo structure (`AGENTS.md`, `CLAUDE.md`, `README.md`, `docs/SPEC.md`, `docs/PROGRESS.md`, `docs/adr/0001-client-side-keyframes-and-free-tier-stack.md`, `.env.example`, `docker-compose.yml`, `sql/001_schema.sql`).
- [x] Implemented Day 1–2 FastAPI foundation, Pydantic v2 contracts, Secret/PII-to-`.env` sanitizer, and Playwright/n8n Verification Harness (`api/app/schemas.py`, `api/app/services/pii_sanitizer.py`, `api/app/services/verification_harness.py`, `api/app/main.py`).
- [x] Created 3 synthetic sample workflow fixtures under `data/sample_workflows/` (`sample_01_order_export.json`, `sample_02_ticket_status.json`, `sample_03_vendor_intake.json`) with zero real PII.
- [x] Implemented sample loader (`api/app/services/sample_loader.py`) and tiered Gemini multimodal vision extractor (`api/app/services/vision_extractor.py`) with deterministic fallback when `GEMINI_API_KEY` is unset/placeholder or Gemini returns `429`/errors.
- [x] Implemented Day 5–6 SOP Composer (`api/app/services/sop_composer.py` — Markdown + Mermaid flowchart), Script Synthesizer with Verification Harness self-repair loop (`api/app/services/script_synthesizer.py` — `playwright_python` & `n8n_json`), and FastAPI `GET /api/v1/samples` + `POST /api/v1/analyze/stream` SSE endpoints (`api/app/main.py`).
- [x] Implemented Day 7–8 12-case Golden Eval Set (`api/evals/golden_cases.json`), automated eval runner (`api/evals/run_evals.py`), pytest gate (`api/tests/test_golden_evals.py`), and GitHub Actions CI (`.github/workflows/ci.yml`).
- [x] Implemented Day 9–10 Next.js 15 Live Workbench (`web/`) with same-origin `/backend/[...path]` SSE proxy, client-side `<canvas>` pixel-diff keyframe extractor (`6–14` frames, `<= 300 KB`/frame), live 4-stage SSE stepper, Markdown + Mermaid SOP preview, verified script viewer/downloader, `.env.example` copy panel, and `frontend-quality-gate` CI job.
- [x] Implemented Day 11–12 production hardening & `$0/mo` cloud deploy readiness:
  - SHA-256 IP-hashed sliding-window rate limiter (`RATE_LIMIT_PER_MIN`, `RATE_LIMIT_PER_DAY`, `IP_HASH_SALT`), optional `AUTH_MODE=token` constant-time Bearer guard, and server-side `MAX_FRAME_BYTES` / `MAX_KEYFRAMES_PER_RUN` enforcement (`api/app/services/security.py`).
  - Optional PostgreSQL 16 persistence via `psycopg3` (`api/app/services/persistence.py`, `GET /api/v1/runs`, `ENABLE_DB_PERSISTENCE`) storing strictly redacted steps matching `sql/001_schema.sql` with graceful offline fallback.
  - Deploy configs: `api/Dockerfile`, `render.yaml` (Render Free), `web/vercel.json` (Vercel Hobby), updated `docker-compose.yml`, and full `README.md` deploy + 60s Demo GIF guide.
- [x] Isolated PostgreSQL 16 schema into `screen_to_sop` (`sql/001_schema.sql`, `api/app/services/persistence.py`, `docs/adr/0002-shared-supabase-schema-isolation.md`) for safe shared Supabase Free deployment alongside existing projects:
  - `CREATE SCHEMA IF NOT EXISTS screen_to_sop;` + `REVOKE ALL` from `PUBLIC`, `anon`, and `authenticated` (`0` Supabase Security Linter warnings, local Docker PG16 compatible).
  - Explicit `screen_to_sop.*` prefixes on all DDL & SQL queries (zero reliance on session `search_path`).
  - Bounded PgBouncer-safe `psycopg_pool.ConnectionPool` (`min_size=0`, `max_size=3`, `prepare_threshold=None`) wired with FastAPI `lifespan` shutdown cleanup.
- [x] Verified full quality gates: `ruff check .`, `ruff format --check .`, `pytest -q` (40 passed), `python -m evals.run_evals` (`12/12 passed`, `100%` syntax valid, `100%` zero secret leaks), and `web/` `npm run typecheck`, `npm run lint`, `npm run build`.

- [x] Deployed live end-to-end on `$0/mo` stack: Shared Supabase Free (`screen_to_sop.*` schema verified with live runs), Render Free (`screen-to-sop-api`, `ENABLE_DB_PERSISTENCE=true`, Transaction Pooler `port 6543`), and Vercel Hobby (`web/`).
- [x] Refined frontend UX/UI (`web/`):
  - Replaced Mermaid v11 runtime SVG inflation bug (`2140x15520`) with a crisp native parsed flowchart viewer (`MermaidDiagram.tsx`) supporting Zoom (`60%–160%`), Copy, `View source` toggle, and `ENV` badges, plus stripped duplicate ` ```mermaid ` fences from Markdown preview while keeping `Copy Markdown` / `Download .md` intact.
  - Unified `Record` & `Upload` into a single `Record & Upload` tab (`CapturePanel.tsx`) with live screen recording plus real drag-and-drop (`onDragEnter`/`onDragOver`/`onDragLeave`/`onDrop`) and explicit `Browse file` button.
  - Added Light / Dark mode toggle (`ThemeToggle.tsx`, `@custom-variant dark`, FOUC-free init script in `layout.tsx`, accessible `.dark .sop-markdown` typography).
  - Fixed SOP/Steps horizontal table overflow (`overflow-x-auto` wrappers + `overflow-x-clip`), replaced initial `API offline` flash with `Connecting...`, clarified `.env vars` vs `redacted` pills, compacted mobile header, and added mobile auto-scroll on run.
  - Verified `npm run typecheck`, `npm run lint`, `npm run build`, and live browser checks (`1440x900` Light/Dark + `375x812` mobile, `0` console/network errors).

## 🔄 Remaining Manual Launch Steps (Human Actions)
1. **Demo GIF (separate):** Record the 60-second Demo GIF (`docs/assets/demo.gif`) following `README.md` and uncomment the image link in `README.md`.

## 🚧 Blockers / Gotchas for Next Agent
- Local virtualenv lives at `api/.venv` (managed by `uv`; use `uv pip install --python .\.venv\Scripts\python.exe -e ".[dev]"`).
- On Windows PowerShell 5.1, use `;` instead of `&&` when chaining commands.
- `ENABLE_DB_PERSISTENCE` defaults to `false` so local dev and CI run stateless with zero DB latency; `docker-compose.yml` sets `ENABLE_DB_PERSISTENCE=true`.

## 🧪 Last Verified Commands
```powershell
# Backend
Set-Location api
.\.venv\Scripts\python -m ruff check .
.\.venv\Scripts\python -m ruff format --check .
.\.venv\Scripts\python -m pytest -q
.\.venv\Scripts\python -m evals.run_evals

# Frontend
Set-Location web
npm run typecheck
npm run lint
npm run build
```
