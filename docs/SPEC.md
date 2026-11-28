# SPEC — `screen-to-sop-automation`

- **Status:** Approved (Day 1–2 Foundation)
- **Owner:** Apec Sinlapachai
- **Last Updated:** 2026-11-28

---

## 1. Problem & Goal
- **Problem:** Operations and support teams repeatedly perform browser/back-office workflows by hand, rarely maintain up-to-date SOPs, and lack safe, ready-to-run automation scripts. Existing AI demos either blow up free-tier memory with raw video uploads or emit broken/insecure scripts with hardcoded credentials.
- **Goal:** Let a user record a repetitive workflow once (or click 1 of 3 synthetic sample workflows) and automatically produce:
  1. A structured **SOP Document** (Markdown + Mermaid flowchart).
  2. A **Verified Automation Script** (`Playwright Python` or `n8n Workflow JSON`) with `100%` syntax/schema validity and `0.00` hardcoded secret leaks, running on `$0/mo` infrastructure.

## 2. Scope Guardrails (Anti-Scope Creep)
### ✅ In-Scope (Must Build)
- [ ] Client-side screen capture (`MediaRecorder`) / short video upload (<= 90s) + Canvas pixel-diff keyframe extraction (`6–14` frames).
- [ ] 3 pre-recorded synthetic sample workflows for 15-second no-login HR testing.
- [ ] FastAPI SSE pipeline: Multimodal extraction → Secret/PII-to-`.env` Sanitizer → SOP Composer → Playwright/n8n Script Synthesizer → Verification Harness (`ast.parse`, forbidden-op scan, secret scan, n8n schema check).
- [x] PostgreSQL 16 persistence isolated in `screen_to_sop` schema (`screen_to_sop.workflow_runs`, `screen_to_sop.workflow_steps`, `screen_to_sop.eval_runs`) for safe shared Supabase Free deployment (`psycopg_pool`, `prepare_threshold=None`, `max_size=3`).
- [ ] 12-case Golden Eval Set + GitHub Actions CI + `60-Second Demo GIF`.

### 🚫 Out-of-Scope (Explicitly Not Building Now)
- Server-side remote browser execution / headless Playwright runner on Render Free (security + RAM risk).
- User accounts, OAuth login, or multi-tenant billing.
- Long-form video editing (> 90s) or audio dubbing.

## 3. Architecture & Data Flow
```mermaid
flowchart LR
    Input["Browser Keyframes (6-14)<br/>or 1-Click Sample"] --> Vision["Gemini Multimodal<br/>WorkflowStep[]"]
    Vision --> PII["Secret & PII Sanitizer<br/>(-> ENV_VAR)"]
    PII --> SOP["SOP Composer<br/>(MD + Mermaid)"]
    PII --> Code["Script Synthesizer<br/>(Playwright / n8n)"]
    Code --> Harness["Verification Harness<br/>(AST + Secret + Schema)"]
    SOP --> SSE["SSE Stream + PG16"]
    Harness --> SSE
```
- **Inputs:** `1–14` compressed keyframes (`<= 300 KB`/frame) + timestamps + target mode (`playwright_python` | `n8n_json`) OR `sample_id`.
- **Outputs:** SSE progress events (`stage`, `message`, `payload`), SOP Markdown, Mermaid Flowchart, verified script artifact, `.env.example`, and `VerificationReport`.

## 4. Acceptance Criteria (Definition of Done)
1. **Given** any extracted step containing an email, Thai phone, Thai National ID, bearer token, or password, **when** sanitized, **then** raw values are replaced with `{{ENV_VAR}}` / `os.environ[...]` and `hardcoded_secret_count == 0`.
2. **Given** a generated Playwright Python script, **when** verified by `verification_harness.py`, **then** `ast.parse()` succeeds, zero forbidden calls (`eval`, `exec`, `os.system`, `subprocess` with `shell=True`) exist, and zero secrets appear in string literals.
3. **Given** a generated n8n Workflow JSON, **when** verified, **then** `name`, `nodes[]`, and `connections{}` validate cleanly with zero hardcoded credentials.
4. **Given** Gemini API returns `429` or is unconfigured, **when** analyzing a sample workflow, **then** the backend falls back deterministically without crashing.
5. Automated tests (`ruff check .`, `ruff format --check .`, `pytest -q`) pass with zero errors.

## 5. Non-Functional Requirements & Guardrails
- **Cost / Quota Cap:** `$0/mo` (Vercel Hobby, Render Free, Supabase Free, Gemini Free Tier + deterministic fallback).
- **Latency:** SSE first event `< 800 ms`; full sample run `< 8 s`.
- **Security & PDPA:** No raw PII persisted to PostgreSQL; SHA-256 IP-hashed sliding-window rate limiter; Same-Origin `/backend` proxy.

## 6. Implementation Phases
- **Day 1–2 (Current):** Repo SSOT bootstrap, PostgreSQL DDL, Pydantic v2 schemas, PII sanitizer, Verification Harness, unit tests.
- **Day 3–4:** 3 synthetic sample workflows + Gemini Multimodal extractor + fallback chain.
- **Day 5–6:** SOP composer, Playwright/n8n synthesizer + self-repair loop, FastAPI SSE endpoint.
- **Day 7–8:** 12-case Golden Eval Set + GitHub Actions CI.
- **Day 9–12:** Next.js 15 live workbench + client-side keyframe extractor + Cloud deploy + `60s Demo GIF`.
