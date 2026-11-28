# PROGRESS — `screen-to-sop-automation`

- **Last Updated:** 2026-11-28
- **Last Commit:** `4178b28` (`feat: add SOP composer, script synthesizer with self-repair, and SSE analyze endpoint`)
- **Current Phase:** Day 5–6 Complete → Ready for Day 7–8 (12-Case Golden Eval Set & GitHub Actions CI)

> **Handoff Rule:** Keep this file crisp and factual. Update it immediately after every completed task (alongside `git commit`) so any new model or chat session can resume in < 10 seconds.

---

## ✅ Completed
- [x] Bootstrapped AI-Native 6-layer SSOT repo structure (`AGENTS.md`, `CLAUDE.md`, `README.md`, `docs/SPEC.md`, `docs/PROGRESS.md`, `docs/adr/0001-client-side-keyframes-and-free-tier-stack.md`, `.env.example`, `docker-compose.yml`, `sql/001_schema.sql`).
- [x] Implemented Day 1–2 FastAPI foundation, Pydantic v2 contracts, Secret/PII-to-`.env` sanitizer, and Playwright/n8n Verification Harness (`api/app/schemas.py`, `api/app/services/pii_sanitizer.py`, `api/app/services/verification_harness.py`, `api/app/main.py`).
- [x] Created 3 synthetic sample workflow fixtures under `data/sample_workflows/` (`sample_01_order_export.json`, `sample_02_ticket_status.json`, `sample_03_vendor_intake.json`) with zero real PII.
- [x] Implemented sample loader (`api/app/services/sample_loader.py`) and tiered Gemini multimodal vision extractor (`api/app/services/vision_extractor.py`) with deterministic fallback when `GEMINI_API_KEY` is unset/placeholder or Gemini returns `429`/errors.
- [x] Implemented Day 5–6 SOP Composer (`api/app/services/sop_composer.py` — Markdown + Mermaid flowchart), Script Synthesizer with Verification Harness self-repair loop (`api/app/services/script_synthesizer.py` — `playwright_python` & `n8n_json`), and FastAPI `GET /api/v1/samples` + `POST /api/v1/analyze/stream` SSE endpoints (`api/app/main.py`).
- [x] Added unit & API tests (`test_sop_and_synthesizer.py`, `test_analyze_stream_api.py`) and verified `ruff check`, `ruff format --check`, and `pytest -q` (29 passed).

## 🔄 In Progress / Next Up (Resume Here Immediately)
1. **Day 7–8: 12-Case Golden Eval Set & Runner** — Create `api/evals/` with 12 synthetic golden evaluation cases (covering Playwright Python, n8n JSON, Thai/English PII redaction, forbidden-op repair, and fallback resilience) and an automated eval runner producing pass-rate metrics.
2. **Day 7–8: GitHub Actions CI** — Add `.github/workflows/ci.yml` running `ruff check`, `ruff format --check`, `pytest -q`, and the Golden Eval runner on push/PR.

## 🚧 Blockers / Gotchas for Next Agent
- Local virtualenv lives at `api/.venv`. On Windows PowerShell, run `.\.venv\Scripts\python -m ruff` and `.\.venv\Scripts\python -m pytest` inside `api/` (use `;` instead of `&&` in Windows PowerShell 5.1).
- Never upload raw multi-MB videos to FastAPI/Render Free; keep keyframe extraction strictly on the browser `<canvas>` side (see `docs/adr/0001-client-side-keyframes-and-free-tier-stack.md`).
- `POST /api/v1/analyze/stream` emits SSE events with `event: progress` (`extracting`, `sanitizing`, `composing_sop`, `synthesizing_script`) followed by `event: complete` containing the full `AnalyzeWorkflowResponse`.

## 🧪 Last Verified Commands
```powershell
Set-Location api
.\.venv\Scripts\python -m ruff check .
.\.venv\Scripts\python -m ruff format --check .
.\.venv\Scripts\python -m pytest -q
```
