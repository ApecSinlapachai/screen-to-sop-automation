# PROGRESS — `screen-to-sop-automation`

- **Last Updated:** 2026-11-28
- **Last Commit:** `pending initial commit`
- **Current Phase:** Day 1–2 — Repo SSOT Bootstrap, Schemas & Verification Harness

> **Handoff Rule:** Keep this file crisp and factual. Update it immediately after every completed task (alongside `git commit`) so any new model or chat session can resume in < 10 seconds.

---

## ✅ Completed
- [x] Bootstrapped AI-Native 6-layer SSOT repo structure (`AGENTS.md`, `CLAUDE.md`, `README.md`, `docs/SPEC.md`, `docs/PROGRESS.md`, `docs/adr/0001-client-side-keyframes-and-free-tier-stack.md`, `.env.example`, `docker-compose.yml`, `sql/001_schema.sql`).
- [x] Implemented Day 1–2 FastAPI foundation, Pydantic v2 contracts, Secret/PII-to-`.env` sanitizer, and Playwright/n8n Verification Harness (`api/app/schemas.py`, `api/app/services/pii_sanitizer.py`, `api/app/services/verification_harness.py`, `api/app/main.py`).
- [x] Verified `ruff check`, `ruff format --check`, and `pytest` unit tests passing cleanly.

## 🔄 In Progress / Next Up (Resume Here Immediately)
1. **Day 3–4: Synthetic Sample Workflows** — Create 3 synthetic sample workflow fixtures under `data/sample_workflows/` (`sample_01_order_export`, `sample_02_ticket_status`, `sample_03_vendor_intake`) with zero real PII.
2. **Day 3–4: Multimodal Vision Extractor** — Implement `api/app/services/vision_extractor.py` with tiered Gemini routing and deterministic `429` fallback.

## 🚧 Blockers / Gotchas for Next Agent
- Local virtualenv lives at `api/.venv`. Use `.venv/Scripts/python -m ruff` and `.venv/Scripts/python -m pytest` inside `api/`.
- Never upload raw multi-MB videos to FastAPI/Render Free; keep keyframe extraction strictly on the browser `<canvas>` side (see `docs/adr/0001-client-side-keyframes-and-free-tier-stack.md`).

## 🧪 Last Verified Commands
```bash
cd api && .venv/Scripts/python -m ruff check . && .venv/Scripts/python -m ruff format --check . && .venv/Scripts/python -m pytest -q
```
