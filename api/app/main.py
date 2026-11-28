"""FastAPI application entrypoint for screen-to-sop-automation."""

from __future__ import annotations

import json
from collections.abc import AsyncIterator
from typing import Any

from fastapi import FastAPI, HTTPException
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
)
from app.services.pii_sanitizer import sanitize_workflow
from app.services.sample_loader import (
    SampleNotFoundError,
    list_sample_workflows,
    load_sample_workflow,
)
from app.services.script_synthesizer import synthesize_and_verify
from app.services.sop_composer import compose_sop
from app.services.verification_harness import verify_script
from app.services.vision_extractor import extract_workflow

settings = get_settings()

app = FastAPI(
    title="screen-to-sop-automation API",
    version="0.1.0",
    description="Multimodal screen-to-SOP and verified automation script backend.",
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


@app.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(status="ok", auth_mode=settings.auth_mode)


@app.get("/api/v1/samples", response_model=list[SampleWorkflowSummary])
def get_samples() -> list[SampleWorkflowSummary]:
    return list_sample_workflows()


@app.post("/api/v1/verify", response_model=VerificationReport)
def verify_artifact(payload: VerifyScriptRequest) -> VerificationReport:
    return verify_script(payload.automation_mode, payload.script_content)


@app.post("/api/v1/analyze/stream")
async def analyze_workflow_stream(request: AnalyzeWorkflowRequest) -> StreamingResponse:
    if request.sample_id is not None:
        try:
            load_sample_workflow(request.sample_id)
        except SampleNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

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
