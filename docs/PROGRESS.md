# PROGRESS — `screen-to-sop-automation`

- **Last Updated:** 2026-11-28
- **Last Commit:** `b0d1459` (`feat: add synthetic sample workflows and tiered Gemini vision extractor`)
- **Current Phase:** Day 3–4 Complete → Ready for Day 5–6 (SOP Composer, Script Synthesizer & SSE Pipeline)

> **Handoff Rule:** Keep this file crisp and factual. Update it immediately after every completed task (alongside `git commit`) so any new model or chat session can resume in < 10 seconds.

---

## ✅ Completed
- [x] Bootstrapped AI-Native 6-layer SSOT repo structure (`AGENTS.md`, `CLAUDE.md`, `README.md`, `docs/SPEC.md`, `docs/PROGRESS.md`, `docs/adr/0001-client-side-keyframes-and-free-tier-stack.md`, `.env.example`, `docker-compose.yml`, `sql/001_schema.sql`).
- [x] Implemented Day 1–2 FastAPI foundation, Pydantic v2 contracts, Secret/PII-to-`.env` sanitizer, and Playwright/n8n Verification Harness (`api/app/schemas.py`, `api/app/services/pii_sanitizer.py`, `api/app/services/verification_harness.py`, `api/app/main.py`).
- [x] Created 3 synthetic sample workflow fixtures under `data/sample_workflows/` (`sample_01_order_export.json`, `sample_02_ticket_status.json` with synthetic PII to prove PDPA/secret redaction, `sample_03_vendor_intake.json` targeting `n8n_json`) with zero real PII.
- [x] Implemented sample loader (`api/app/services/sample_loader.py`) and tiered Gemini multimodal vision extractor (`api/app/services/vision_extractor.py`) with deterministic fallback when `GEMINI_API_KEY` is unset/placeholder or Gemini returns `429`/errors.
- [x] Added unit tests (`api/tests/test_sample_loader.py`, `api/tests/test_vision_extractor.py`) and verified `ruff check`, `ruff format --check`, and `pytest -q` (20 passed).

## 🔄 In Progress / Next Up (Resume Here Immediately)
1. **Day 5–6: SOP Composer** — Implement `api/app/services/sop_composer.py` to generate Markdown SOP + Mermaid flowchart from sanitized `WorkflowExtractionOutput`.
2. **Day 5–6: Script Synthesizer + Self-Repair Loop** — Implement `api/app/services/script_synthesizer.py` for `playwright_python` and `n8n_json`, verified via `verification_harness.py`.
3. **Day 5–6: FastAPI SSE & Samples Endpoints** — Add `GET /api/v1/samples` and `POST /api/v1/analyze/stream` (`StreamingResponse` SSE) in `api/app/main.py` plus unit/integration tests.

## 🚧 Blockers / Gotchas for Next Agent
- Local virtualenv lives at `api/.venv`. On Windows PowerShell, run `.\.venv\Scripts\python -m ruff` and `.\.venv\Scripts\python -m pytest` inside `api/` (use `;` instead of `&&` in Windows PowerShell 5.1).
- Never upload raw multi-MB videos to FastAPI/Render Free; keep keyframe extraction strictly on the browser `<canvas>` side (see `docs/adr/0001-client-side-keyframes-and-free-tier-stack.md`).
- `vision_extractor.extract_workflow` is `async` and accepts an injectable `httpx.AsyncClient` for deterministic offline unit tests with `httpx.MockTransport`.

## 🧪 Last Verified Commands
```powershell
Set-Location api
.\.venv\Scripts\python -m ruff check .
.\.venv\Scripts\python -m ruff format --check .
.\.venv\Scripts\python -m pytest -q
```
