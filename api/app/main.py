"""FastAPI application entrypoint for screen-to-sop-automation."""

from __future__ import annotations

import json
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

from app.config import get_settings
from app.schemas import (
    AnalyzeWorkflowRequest,
    AnalyzeWorkflowResponse,
    HealthResponse,
    SampleWorkflowSummary,
    VerificationReport,
    VerifyScriptRequest,
    WorkflowRunSummary,
)
from app.services.persistence import WorkflowRepository
from app.services.pii_sanitizer import sanitize_workflow
from app.services.sample_loader import (
    SampleNotFoundError,
    list_sample_workflows,
    load_sample_workflow,
)
from app.services.script_synthesizer import synthesize_and_verify
from app.services.security import (
    SlidingWindowRateLimiter,
    enforce_auth_mode,
    extract_client_ip,
    validate_keyframe_payload_limits,
)
from app.services.sop_composer import compose_sop
from app.services.verification_harness import verify_script
from app.services.vision_extractor import extract_workflow

settings = get_settings()
rate_limiter = SlidingWindowRateLimiter(
    per_minute=settings.rate_limit_per_min,
    per_day=settings.rate_limit_per_day,
    salt=settings.ip_hash_salt,
)
repository = WorkflowRepository(
    settings.database_url if settings.enable_db_persistence else "",
    max_size=settings.db_pool_max_size,
)


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    yield
    repository.close()


app = FastAPI(
    title="screen-to-sop-automation API",
    version="0.1.0",
    description="Multimodal screen-to-SOP and verified automation script backend.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)


def _format_sse(
    event: str,
    *,
    stage: str,
    message: str,
    payload: dict[str, Any] | None = None,
) -> str:
    body = {
        "stage": stage,
        "message": message,
        "payload": payload or {},
    }
    return f"event: {event}\ndata: {json.dumps(body)}\n\n"


def _enforce_rate_limit(request: Request) -> None:
    decision = rate_limiter.check_and_record(extract_client_ip(request))
    if not decision.allowed:
        raise HTTPException(
            status_code=429,
            detail=decision.reason or "Rate limit exceeded.",
            headers={"Retry-After": str(decision.retry_after_sec)},
        )


@app.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(status="ok", auth_mode=settings.auth_mode)


@app.get("/api/v1/samples", response_model=list[SampleWorkflowSummary])
def get_samples() -> list[SampleWorkflowSummary]:
    return list_sample_workflows()


@app.get("/api/v1/runs", response_model=list[WorkflowRunSummary])
def get_recent_runs(limit: int = 10) -> list[WorkflowRunSummary]:
    return repository.list_recent_runs(limit=limit)


@app.post("/api/v1/verify", response_model=VerificationReport)
def verify_artifact(
    payload: VerifyScriptRequest,
    http_request: Request,
) -> VerificationReport:
    enforce_auth_mode(http_request, settings)
    return verify_script(payload.automation_mode, payload.script_content)


@app.post("/api/v1/analyze/stream")
async def analyze_workflow_stream(
    request: AnalyzeWorkflowRequest,
    http_request: Request,
) -> StreamingResponse:
    enforce_auth_mode(http_request, settings)
    _enforce_rate_limit(http_request)
    validate_keyframe_payload_limits(request.keyframes, settings)

    sample_frame_count = 1
    if request.sample_id is not None:
        try:
            fixture = load_sample_workflow(request.sample_id)
            sample_frame_count = len(fixture.keyframes)
        except SampleNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

    started_at = time.perf_counter()

    async def event_generator() -> AsyncIterator[str]:
        yield _format_sse(
            "progress",
            stage="extracting",
            message="Extracting structured workflow steps from keyframes...",
        )
        extraction = await extract_workflow(
            keyframes=request.keyframes,
            sample_id=request.sample_id,
            preferred_mode=request.target_mode,
            prefer_complex=request.prefer_complex,
            settings=settings,
        )

        yield _format_sse(
            "progress",
            stage="sanitizing",
            message="Scanning and redacting secrets & PDPA PII to environment placeholders...",
            payload={
                "model_used": extraction.model_used,
                "used_fallback": extraction.used_fallback,
                "step_count": len(extraction.workflow.steps),
            },
        )
        sanitization = sanitize_workflow(extraction.workflow)

        yield _format_sse(
            "progress",
            stage="composing_sop",
            message="Composing Markdown SOP document and Mermaid flowchart...",
            payload={
                "redaction_count": sanitization.redaction_count,
                "env_vars": sanitization.env_vars,
            },
        )
        sop = compose_sop(sanitization)

        target_mode = request.target_mode or sanitization.workflow.recommended_automation_mode
        yield _format_sse(
            "progress",
            stage="synthesizing_script",
            message=f"Synthesizing and verifying {target_mode} automation artifact...",
            payload={"automation_mode": target_mode},
        )
        script = synthesize_and_verify(
            sanitization.workflow,
            automation_mode=target_mode,
        )

        final_response = AnalyzeWorkflowResponse(
            workflow=sanitization.workflow,
            sanitization=sanitization,
            sop=sop,
            script=script,
            model_used=extraction.model_used,
            used_fallback=extraction.used_fallback,
            fallback_reason=extraction.fallback_reason,
        )

        latency_ms = int((time.perf_counter() - started_at) * 1000)
        source_type = "sample" if request.sample_id else "upload"
        frame_count = len(request.keyframes) if request.keyframes else sample_frame_count
        run_id = repository.save_workflow_run(
            source_type=source_type,
            sample_id=request.sample_id,
            frame_count=frame_count,
            response=final_response,
            latency_ms=latency_ms,
        )
        if run_id is not None:
            final_response = final_response.model_copy(
                update={"run_id": run_id, "persisted": True},
            )

        yield _format_sse(
            "complete",
            stage="complete",
            message="SOP and verified automation script ready.",
            payload=final_response.model_dump(mode="json"),
        )

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
