# PROGRESS — `screen-to-sop-automation`

- **Last Updated:** 2026-11-28
- **Last Commit:** `3a87cfb` (`feat: add Next.js 15 live workbench, canvas keyframe extractor, and SSE proxy`)
- **Current Phase:** Day 9–10 Complete → Ready for Day 11–12 (Persistence, Rate Limiter, Cloud Deploy & 60s Demo GIF)

> **Handoff Rule:** Keep this file crisp and factual. Update it immediately after every completed task (alongside `git commit`) so any new model or chat session can resume in < 10 seconds.

---

## ✅ Completed
- [x] Bootstrapped AI-Native 6-layer SSOT repo structure (`AGENTS.md`, `CLAUDE.md`, `README.md`, `docs/SPEC.md`, `docs/PROGRESS.md`, `docs/adr/0001-client-side-keyframes-and-free-tier-stack.md`, `.env.example`, `docker-compose.yml`, `sql/001_schema.sql`).
- [x] Implemented Day 1–2 FastAPI foundation, Pydantic v2 contracts, Secret/PII-to-`.env` sanitizer, and Playwright/n8n Verification Harness (`api/app/schemas.py`, `api/app/services/pii_sanitizer.py`, `api/app/services/verification_harness.py`, `api/app/main.py`).
- [x] Created 3 synthetic sample workflow fixtures under `data/sample_workflows/` (`sample_01_order_export.json`, `sample_02_ticket_status.json`, `sample_03_vendor_intake.json`) with zero real PII.
- [x] Implemented sample loader (`api/app/services/sample_loader.py`) and tiered Gemini multimodal vision extractor (`api/app/services/vision_extractor.py`) with deterministic fallback when `GEMINI_API_KEY` is unset/placeholder or Gemini returns `429`/errors.
- [x] Implemented Day 5–6 SOP Composer (`api/app/services/sop_composer.py` — Markdown + Mermaid flowchart), Script Synthesizer with Verification Harness self-repair loop (`api/app/services/script_synthesizer.py` — `playwright_python` & `n8n_json`), and FastAPI `GET /api/v1/samples` + `POST /api/v1/analyze/stream` SSE endpoints (`api/app/main.py`).
- [x] Implemented Day 7–8 12-case Golden Eval Set (`api/evals/golden_cases.json`), automated eval runner (`api/evals/run_evals.py`), pytest gate (`api/tests/test_golden_evals.py`), and GitHub Actions CI (`.github/workflows/ci.yml`).
- [x] Implemented Day 9–10 Next.js 15 Live Workbench (`web/`):
  - Same-origin streaming `/backend/[...path]` proxy (`web/src/app/backend/[...path]/route.ts`) reading `BACKEND_API_URL` at runtime.
  - Client-side `<canvas>` pixel-diff keyframe extractor (`web/src/lib/keyframe-extractor.ts`) extracting `6–14` compressed JPEG frames (`<= 300 KB`/frame) from `MediaRecorder` screen recordings or uploaded videos (`<= 90s`).
  - Live SSE consumer (`web/src/lib/api.ts`) driving the 4-stage `PipelineStepper` (`extracting` → `sanitizing` → `composing_sop` → `synthesizing_script` → `complete`).
  - `OutputInspector` with rendered Markdown SOP (English + Thai `Noto Sans Thai` support) + Mermaid flowchart viewer, verified `Playwright Python` / `n8n JSON` code viewer with `VerificationReport` badges & download, Secrets & `.env.example` copy/download panel, and structured `WorkflowStep[]` audit table.
  - Added `frontend-quality-gate` job (`npm ci`, `typecheck`, `lint`, `build`) to `.github/workflows/ci.yml`.
- [x] Verified backend (`ruff check`, `ruff format --check`, `pytest -q` — 30 passed), frontend (`npm run typecheck`, `npm run lint`, `npm run build`), and live E2E smoke test through Next.js `/backend` proxy (`GET /backend/health`, `GET /backend/api/v1/samples` -> 3 samples, `POST /backend/api/v1/analyze/stream` -> 200 SSE `extracting` + `complete`).

## 🔄 In Progress / Next Up (Resume Here Immediately)
1. **Day 11–12: Persistence, Rate Limiter, Cloud Deploy & 60s Demo GIF**
   - Wire optional PostgreSQL 16 persistence (`sql/001_schema.sql`) for `workflow_runs`, `workflow_steps`, and `eval_runs` (zero raw PII stored).
   - Add SHA-256 IP-hashed sliding-window rate limiter (`RATE_LIMIT_PER_MIN`, `RATE_LIMIT_PER_DAY`, `IP_HASH_SALT`) and optional `AUTH_MODE=token` guard.
   - Add Render (`render.yaml` / `api/Dockerfile`) + Vercel Hobby deployment config (`BACKEND_API_URL` env var) and update `README.md` with live deploy & demo instructions.
   - Record the 60-second Demo GIF showcasing 1-click sample -> live SSE -> SOP + Mermaid -> Verified script.

## 🚧 Blockers / Gotchas for Next Agent
- Local virtualenv lives at `api/.venv`. On Windows PowerShell, run `.\.venv\Scripts\python -m ruff`, `.\.venv\Scripts\python -m pytest`, and `.\.venv\Scripts\python -m evals.run_evals` inside `api/` (use `;` instead of `&&` in Windows PowerShell 5.1).
- Never upload raw multi-MB videos to FastAPI/Render Free; keep keyframe extraction strictly on the browser `<canvas>` side (see `docs/adr/0001-client-side-keyframes-and-free-tier-stack.md`).
- Frontend routes all API calls through `/backend/*` (`web/src/app/backend/[...path]/route.ts`), configured via `BACKEND_API_URL` (defaults to `http://127.0.0.1:8000`).

## 🧪 Last Verified Commands
```powershell
# Backend
Set-Location api
.\.venv\Scripts\python -m ruff check .
.\.venv\Scripts\python -m ruff format --check .
.\.venv\Scripts\python -m pytest -q

# Frontend
Set-Location web
npm run typecheck
npm run lint
npm run build
```
