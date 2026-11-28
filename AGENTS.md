# AGENTS.md — screen-to-sop-automation

> **Role:** Entrypoint & working rules for AI coding agents in this repository.
> **Rule:** Keep this file short (< 150 lines). Do NOT duplicate schemas, specs, or linter rules here — point to their SSOT instead.

## 1. Project Snapshot
- **Purpose:** Record a repetitive workflow once (or run a 1-click sample) and turn it into both a team-ready SOP document (Markdown + Mermaid) and a verified automation script (`Playwright Python` or `n8n JSON`) with real-time SSE streaming and zero hardcoded secrets.
- **Tech Stack:** Python 3.12+, FastAPI, Pydantic v2, SSE (`StreamingResponse`), PostgreSQL 16 (`psycopg3` / Supabase Free), Gemini Multimodal API, Next.js 15 (Vercel Free), Docker.
- **Primary Language:** Code, docs, commit messages, and UI in English (with Thai-friendly input/SOP support).

## 2. Single Sources of Truth (SSOT Map)
Read these on-demand before making architectural or scope changes:
- **Live Task State & Handoff:** `docs/PROGRESS.md` *(Read at start of every session)*
- **Feature Scope & Requirements:** `docs/SPEC.md`
- **Architecture Decisions (Why):** `docs/adr/`
- **Environment Variables:** `.env.example`
- **Database Schema (Executable SSOT):** `sql/001_schema.sql`
- **Data & API Contracts (Executable SSOT):** `api/app/schemas.py`
- **Linter & Test Rules (Automated Guardrails):** `api/pyproject.toml`

## 3. Standard Commands
Always run verification commands before reporting a task as done:
```bash
# Backend lint, format check & tests (from repo root)
cd api
.venv/Scripts/python -m ruff check .
.venv/Scripts/python -m ruff format --check .
.venv/Scripts/python -m pytest -q
```

## 4. Repository Map
```text
screen-to-sop-automation/
├── AGENTS.md           # AI entrypoint (this file)
├── README.md           # Human onboarding & quickstart
├── .env.example        # Environment variables SSOT
├── docker-compose.yml  # Local PG16 + API stack
├── sql/                # PostgreSQL 16 migrations (Executable SSOT)
├── docs/               # SPEC.md, PROGRESS.md, and ADRs
├── data/               # Synthetic sample workflows (zero real PII)
├── api/                # FastAPI backend, Pydantic schemas, harness, evals, tests
└── web/                # Next.js 15 frontend (Phase 2 / Day 9-10)
```

## 5. Hard Guardrails (Non-Negotiable)
- **Zero-Cost Free-Tier Budget:** Keep architecture runnable on `$0/mo` (Vercel Hobby + Render Free + Supabase Free + Gemini Free Tier). Never upload raw multi-MB videos into Render RAM — extract sparse keyframes client-side.
- **Secrets & PDPA:** Never hardcode API keys, tokens, or real user PII anywhere in code, tests, samples, or generated scripts. Generated automation scripts MUST replace detected secrets/PII with `os.environ[...]` / `$env` placeholders.
- **Verification Harness Mandatory:** Every generated Playwright script must pass `ast.parse()` + forbidden-op scan + secret scan before returning to the user; every n8n JSON must pass schema validation.
- **No Unapproved Stack Changes:** Check `docs/adr/` first before changing core libraries, DB, or LLM providers, and record major trade-offs in a new ADR.
- **No Scope Creep:** Implement only what is in `docs/SPEC.md` or explicitly requested.

## 6. Session Continuity & Git Conventions (Resume / Handoff)
- **Start of every session:** Read `docs/PROGRESS.md` and run `git status && git log -n 5 --oneline` before editing code.
- **After completing each task:** Run lint + tests → `git commit` → update `docs/PROGRESS.md` (check off `[x]`, write the exact next step and any gotchas).
- **Commits:** Use Conventional Commits (`feat:`, `fix:`, `refactor:`, `docs:`, `test:`, `chore:`).
