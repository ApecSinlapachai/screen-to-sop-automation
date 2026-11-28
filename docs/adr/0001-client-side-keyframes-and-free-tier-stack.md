# ADR-0001: Client-Side Keyframe Extraction & `$0/mo` Free-Tier Stack

- **Status:** Accepted
- **Date:** 2026-11-28
- **Deciders:** Apec Sinlapachai

---

## 1. Context
This project must analyze screen recordings of repetitive workflows and generate both an SOP document and a verified automation script while running 100% on a `$0/mo` Free-Tier budget (Vercel Hobby + Render Free 512 MB RAM + Supabase Free + Gemini Free Tier). Uploading raw 30–60s MP4/WebM screen recordings directly to Render Free causes out-of-memory crashes, 30-second HTTP timeouts, and excessive multimodal token consumption.

## 2. Decision
> We will perform **screen capture (`MediaRecorder`) and pixel-diff keyframe extraction (`6–14` compressed frames) directly in the browser (`<canvas>`)** before sending sparse frames + timestamps to a stateless FastAPI SSE backend, and verify all generated scripts deterministically with a Python AST / JSON schema Verification Harness.

## 3. Alternatives Considered
| Option | Pros | Cons | Why Rejected / Chosen |
| :--- | :--- | :--- | :--- |
| **Client-Side Keyframe Diff + FastAPI SSE (Chosen)** | Zero server video RAM, ~90% fewer tokens, fast SSE UX, `$0/mo` | Slight browser CPU work on capture | Best fit for Render Free 512 MB RAM and Gemini Free Tier |
| **Upload Raw Video to FastAPI + FFmpeg** | Exact frame control on server | OOMs Render Free 512 MB RAM, hits 30s timeout | Rejected for Free-Tier reliability |
| **Paid Video Processing / Cloud Worker (AWS/GCP)** | Scales to long videos | Breaks `$0/mo` budget guardrail | Deferred to enterprise v2 |

## 4. Consequences
- **Positive:** Public live demo stays fast, cheap, and resilient under recruiter traffic; easy to test deterministically with static keyframe fixtures in CI.
- **Negative / Trade-offs:** Recordings are capped at `<= 90s` and `<= 14` keyframes per run.
- **Reversibility:** Medium — the backend API accepts a normalized list of `KeyframeInput` frames, so a server-side FFmpeg worker could be added later without changing downstream SOP/Codegen/Harness services.
