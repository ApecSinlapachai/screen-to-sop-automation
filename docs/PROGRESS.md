# PROGRESS — `screen-to-sop-automation`

- **Last Updated:** 2026-11-28
- **Last Commit:** `b52ad0f` (`feat: add 12-case golden eval suite, runner, and GitHub Actions CI`)
- **Current Phase:** Day 7–8 Complete → Ready for Day 9–12 (Next.js 15 Live Workbench, Client-Side Keyframe Extractor & Cloud Deploy)

> **Handoff Rule:** Keep this file crisp and factual. Update it immediately after every completed task (alongside `git commit`) so any new model or chat session can resume in < 10 seconds.

---

## ✅ Completed
- [x] Bootstrapped AI-Native 6-layer SSOT repo structure (`AGENTS.md`, `CLAUDE.md`, `README.md`, `docs/SPEC.md`, `docs/PROGRESS.md`, `docs/adr/0001-client-side-keyframes-and-free-tier-stack.md`, `.env.example`, `docker-compose.yml`, `sql/001_schema.sql`).
- [x] Implemented Day 1–2 FastAPI foundation, Pydantic v2 contracts, Secret/PII-to-`.env` sanitizer, and Playwright/n8n Verification Harness (`api/app/schemas.py`, `api/app/services/pii_sanitizer.py`, `api/app/services/verification_harness.py`, `api/app/main.py`).
- [x] Created 3 synthetic sample workflow fixtures under `data/sample_workflows/` (`sample_01_order_export.json`, `sample_02_ticket_status.json`, `sample_03_vendor_intake.json`) with zero real PII.
- [x] Implemented sample loader (`api/app/services/sample_loader.py`) and tiered Gemini multimodal vision extractor (`api/app/services/vision_extractor.py`) with deterministic fallback when `GEMINI_API_KEY` is unset/placeholder or Gemini returns `429`/errors.
- [x] Implemented Day 5–6 SOP Composer (`api/app/services/sop_composer.py` — Markdown + Mermaid flowchart), Script Synthesizer with Verification Harness self-repair loop (`api/app/services/script_synthesizer.py` — `playwright_python` & `n8n_json`), and FastAPI `GET /api/v1/samples` + `POST /api/v1/analyze/stream` SSE endpoints (`api/app/main.py`).
- [x] Implemented Day 7–8 12-case Golden Eval Set (`api/evals/golden_cases.json`), automated eval runner (`api/evals/run_evals.py`), pytest gate (`api/tests/test_golden_evals.py`), and GitHub Actions CI (`.github/workflows/ci.yml`).
- [x] Verified `ruff check`, `ruff format --check`, `pytest -q` (30 passed), and `python -m evals.run_evals` (`12/12 passed`, `100%` syntax valid, `100%` zero secret leaks).

## 🔄 In Progress / Next Up (Resume Here Immediately)
1. **Day 9–10: Next.js 15 Live Workbench (`web/`)** — Build the frontend with 1-click sample launcher, browser `MediaRecorder` / short video upload + `<canvas>` pixel-diff keyframe extractor (`6–14` frames), real-time SSE stage progress, Markdown + Mermaid SOP preview, verified script viewer/downloader, and `.env.example` copy panel.
2. **Day 11–12: Persistence, Rate Limiter, Cloud Deploy & 60s Demo GIF** — Wire optional PostgreSQL 16 persistence (`sql/001_schema.sql`), SHA-256 IP-hashed sliding-window rate limiter, deploy Vercel Hobby + Render Free + Supabase Free, and record the 60-second Demo GIF.

## 🚧 Blockers / Gotchas for Next Agent
- Local virtualenv lives at `api/.venv`. On Windows PowerShell, run `.\.venv\Scripts\python -m ruff`, `.\.venv\Scripts\python -m pytest`, and `.\.venv\Scripts\python -m evals.run_evals` inside `api/` (use `;` instead of `&&` in Windows PowerShell 5.1).
- Never upload raw multi-MB videos to FastAPI/Render Free; keep keyframe extraction strictly on the browser `<canvas>` side (see `docs/adr/0001-client-side-keyframes-and-free-tier-stack.md`).
- `POST /api/v1/analyze/stream` emits SSE events with `event: progress` (`extracting`, `sanitizing`, `composing_sop`, `synthesizing_script`) followed by `event: complete` containing the full `AnalyzeWorkflowResponse`.

## 🧪 Last Verified Commands
```powershell
Set-Location api
.\.venv\Scripts\python -m ruff check .
.\.venv\Scripts\python -m ruff format --check .
.\.venv\Scripts\python -m pytest -q
.\.venv\Scripts\python -m evals.run_evals
```
