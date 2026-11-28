"""FastAPI application entrypoint for screen-to-sop-automation."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.schemas import HealthResponse, VerificationReport, VerifyScriptRequest
from app.services.verification_harness import verify_script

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


@app.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(status="ok", auth_mode=settings.auth_mode)


@app.post("/api/v1/verify", response_model=VerificationReport)
def verify_artifact(payload: VerifyScriptRequest) -> VerificationReport:
    return verify_script(payload.automation_mode, payload.script_content)
