# Screen-to-SOP & Automation Script Generator (`screen-to-sop-automation`)

> Record a repetitive workflow **once** (or run a 1-click sample) and turn it into both a **clear SOP document** (Markdown + Mermaid flowchart) and a **verified, ready-to-use automation script** (`Playwright Python` or `n8n JSON`) — running on a `$0/mo` Free-Tier architecture.

## Why This Project Exists
Manual operations teams waste hours writing step-by-step SOPs and still have to hand-code browser or webhook automations. Naive video-to-LLM demos fail in production because raw videos blow up server memory/tokens, leak credentials into generated scripts, and output syntactically broken code.

**`screen-to-sop-automation`** solves this with production AI engineering guardrails:
1. **Client-Side Keyframe Extraction (`0` Server RAM):** Browser `MediaRecorder` + Canvas pixel-diff extracts `6–14` sparse scene-change keyframes + timestamps before upload (~90% token reduction).
2. **Real-Time SSE Pipeline (`FastAPI` + `Pydantic v2`):** Streams step-by-step progress (`Extracting` → `Sanitizing` → `Composing SOP` → `Synthesizing Script` → `Verifying`).
3. **Secret & PII-to-`.env` Sanitizer (`0.00` Leak Target):** Detects emails, Thai phones, Thai National IDs, API tokens, and passwords in extracted steps and replaces them with `os.environ[...]` / `$env` placeholders + `.env.example`.
4. **Verification Harness (`100%` Valid Syntax):** Validates every generated Playwright script with Python `ast.parse()` + forbidden-op AST scan (`eval`, `exec`, `os.system`, shell `subprocess`) and validates every n8n JSON against required workflow schema.
5. **No-Login HR Demo Mode:** Ships with 3 synthetic 1-click sample workflows so reviewers can test the full pipeline in 15 seconds without recording their own screen.

## Quickstart (Local Backend)
```bash
cp .env.example .env
cd api
python -m venv .venv
.venv/Scripts/activate   # Windows (or: source .venv/bin/activate on macOS/Linux)
pip install -e ".[dev]"
ruff check .
pytest -q
uvicorn app.main:app --reload
```

## Documentation (SSOT)
- **Scope & Acceptance Criteria:** [`docs/SPEC.md`](docs/SPEC.md)
- **Live Progress & Handoff:** [`docs/PROGRESS.md`](docs/PROGRESS.md)
- **Architecture Decisions:** [`docs/adr/`](docs/adr/)
- **Database Schema:** [`sql/001_schema.sql`](sql/001_schema.sql)
