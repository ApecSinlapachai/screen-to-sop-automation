# Screen-to-SOP & Automation Script Generator (`screen-to-sop-automation`)

![Pytest](https://img.shields.io/badge/Pytest-40%2F40_Passing-22c55e?style=flat-square)
![Golden Evals](https://img.shields.io/badge/Golden_Eval-12%2F12_(100%25)-22c55e?style=flat-square)
![Secret Leak](https://img.shields.io/badge/Secret_Leak_Rate-0.00%25-0ea5e9?style=flat-square)
![Stack](https://img.shields.io/badge/Cloud_Stack-%240%2Fmo_Free_Tier-6366f1?style=flat-square)

> Record a repetitive workflow **once** (or click 1 of 3 synthetic samples) and turn it into both a **team-ready SOP document** (Markdown + Flowchart) and a **verified automation script** (`Playwright Python` or `n8n JSON`) — engineered to run on a **`$0/mo` Free-Tier stack**.

🔗 **[Try Live Workbench (Portfolio Hub)](https://apec-ai-portfolio.vercel.app/demos/screen-to-sop)** · 🌐 **[Standalone App](https://screen-to-sop-automation.vercel.app)** · 💬 **[Ask AI Copilot](https://apec-ai-portfolio.vercel.app/chat?scope=screen-to-sop-automation)** · 📘 **[Swagger API Docs](https://screen-to-sop-api.onrender.com/docs)**

<p align="center">
  <a href="https://apec-ai-portfolio.vercel.app/demos/screen-to-sop">
    <img src="docs/assets/demo-60s.gif" alt="Screen-to-SOP & Verified Automation Generator 60-Second Demo" width="100%" />
  </a>
  <br />
  <sub><em>Click preview to open Live Workbench — Browser Keyframe Extraction, 4-Stage SSE Pipeline, Secret-to-.env Sanitizer &amp; AST-Verified Playwright/n8n Scripts</em></sub>
</p>

## Why This Project Exists
Manual operations and support teams spend hours writing step-by-step SOPs and still have to hand-code browser or webhook automations. Naive video-to-LLM demos fail in production because raw videos blow up server memory/tokens, leak credentials into generated scripts, and output syntactically broken code.

**`screen-to-sop-automation`** solves this with production AI engineering guardrails:
1. **Client-Side Keyframe Extraction (`0` Server Video RAM):** Browser `MediaRecorder` / video upload + `<canvas>` pixel-diff extracts `6–14` compressed JPEG keyframes (`<= 300 KB`/frame) before upload (~90% token reduction).
2. **Real-Time SSE Pipeline (`FastAPI` + `Pydantic v2`):** Streams live progress (`Extracting` → `Sanitizing PII` → `Composing SOP` → `Verifying Script` → `Complete`) through a same-origin Next.js `/backend` proxy.
3. **Secret & PDPA PII-to-`.env` Sanitizer (`0.00` Leak Rate):** Detects emails, Thai phone numbers, Thai National IDs, bearer/API tokens, and password fields, replacing them with `{{ENV_VAR}}` / `os.environ[...]` placeholders + a ready-to-copy `.env.example`.
4. **Verification Harness + Self-Repair Loop (`100%` Valid Output):** Gates every Playwright Python script with `ast.parse()` + forbidden-op AST scan (`eval`, `exec`, `os.system`, shell `subprocess`) + secret scan, and validates every n8n JSON against required workflow schema.
5. **15-Second No-Login HR Demo Mode:** Ships with 3 synthetic sample workflows (`sample_01_order_export`, `sample_02_ticket_status`, `sample_03_vendor_intake`) with deterministic fallback when `GEMINI_API_KEY` is unconfigured or rate-limited (`429`).

## Architecture
```mermaid
flowchart LR
    Browser["Next.js 15 Workbench<br/>MediaRecorder / Upload<br/>Canvas Keyframes (6-14)"] --> Proxy["Same-Origin /backend Proxy"]
    Proxy --> API["FastAPI SSE Pipeline<br/>Rate Limiter + Auth Guard"]
    API --> Vision["Gemini Multimodal<br/>(Tiered + Fallback)"]
    Vision --> PII["Secret & PDPA Sanitizer<br/>(-> ENV_VAR)"]
    PII --> SOP["SOP Composer<br/>(Markdown + Mermaid)"]
    PII --> Code["Script Synthesizer<br/>(Playwright / n8n)"]
    Code --> Harness["Verification Harness<br/>(AST + Secret + Schema)"]
    SOP --> Stream["SSE Stream + Optional PG16"]
    Harness --> Stream
```

## Golden Evaluation Metrics (CI Gate)
| Metric | CI Gate | Current Result |
| :--- | :---: | :---: |
| Golden Cases Passed | `12 / 12` | **`12 / 12` (100%)** |
| Syntax / Schema Valid Rate | `100%` | **`100%`** |
| Hardcoded Secret Leak Rate | `0.00%` | **`0.00%`** |
| Step Recall & SOP Completeness | `>= 90%` | **`100%`** |

## Quickstart (Local Development)

### 1. Backend (FastAPI + Python 3.12+)
```bash
cp .env.example .env
cd api
python -m venv .venv
.venv/Scripts/activate   # Windows (or: source .venv/bin/activate on macOS/Linux)
pip install -e ".[dev]"
ruff check .
pytest -q
python -m evals.run_evals
uvicorn app.main:app --reload --port 8000
```

### 2. Frontend (Next.js 15 Workbench)
```bash
cd web
cp .env.local.example .env.local
npm install
npm run dev
```
Open `http://localhost:3000` and click any sample workflow to test the live SSE pipeline immediately.

### 3. Full Local Stack with PostgreSQL 16 (Docker Compose)
```bash
docker compose up --build
```
This boots PostgreSQL 16 (auto-initialized from `sql/001_schema.sql`) and the FastAPI API on `http://localhost:8000` with `ENABLE_DB_PERSISTENCE=true`.

## `$0/mo` Cloud Deployment Guide
1. **Database (Optional — Shared Supabase Free):** In your existing Supabase Free project's SQL Editor, run [`sql/001_schema.sql`](sql/001_schema.sql). All tables are isolated in the `screen_to_sop` schema (`REVOKE ALL` from `PUBLIC`/`anon`/`authenticated` for `0` Security Linter warnings) and the API uses a PgBouncer-safe pool (`prepare_threshold=None`, `max_size=3`) compatible with Transaction Pooler (`port 6543`).
2. **Backend (Render Free):** Connect this repo to Render using [`render.yaml`](render.yaml). Set `GEMINI_API_KEY`, `ALLOWED_ORIGINS` (your Vercel URL), and optionally `DATABASE_URL` (Supabase Transaction Pooler `port 6543`) + `ENABLE_DB_PERSISTENCE=true`.
   > **Note (`render.yaml` Blueprint Sync):** `render.yaml` defaults `ENABLE_DB_PERSISTENCE` to `"false"` so stateless deploys work out of the box. If you enable Supabase persistence (`true`) in the Render Dashboard and later run **Manual Sync** on the Blueprint, double-check that `ENABLE_DB_PERSISTENCE` was not reset back to `false`.
3. **Frontend (Vercel Hobby):** Import the repo in Vercel with Root Directory set to `web/`, and configure one server-side environment variable:
   ```text
   BACKEND_API_URL=https://<your-render-service>.onrender.com
   ```

## Recording the 60-Second Demo GIF
1. Start the backend (`uvicorn app.main:app --port 8000`) and frontend (`npm run dev` in `web/`).
2. Capture a 1280×720 screen recording showing:
   - `0–15s`: Click **Monthly Order Export (Playwright)** sample → watch live 4-stage SSE stepper complete.
   - `15–35s`: Inspect the rendered Markdown SOP + Mermaid flowchart and switch to **Playwright Script** to show `Verification passed`, `0 hardcoded secrets`, and `0 forbidden ops`.
   - `35–50s`: Open **Secrets & `.env`** tab showing redacted PII mapped to `.env.example`.
   - `50–60s`: Switch to **Upload** / **Record** tab to show client-side `<canvas>` keyframe extraction under 300 KB/frame.
3. Save as `docs/assets/demo.gif` and uncomment the image link at the top of this README.

## Documentation (SSOT)
- **Scope & Acceptance Criteria:** [`docs/SPEC.md`](docs/SPEC.md)
- **Live Progress & Handoff:** [`docs/PROGRESS.md`](docs/PROGRESS.md)
- **Architecture Decisions:** [`docs/adr/0001-client-side-keyframes-and-free-tier-stack.md`](docs/adr/0001-client-side-keyframes-and-free-tier-stack.md), [`docs/adr/0002-shared-supabase-schema-isolation.md`](docs/adr/0002-shared-supabase-schema-isolation.md)
- **Database Schema:** [`sql/001_schema.sql`](sql/001_schema.sql)
