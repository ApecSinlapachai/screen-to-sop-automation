"""Security utilities: SHA-256 IP-hashed sliding-window rate limiter & bearer token guard."""

from __future__ import annotations

import base64
import hashlib
import hmac
import math
import time
from collections import deque
from dataclasses import dataclass

from fastapi import HTTPException, Request

from app.config import Settings
from app.schemas import KeyframeInput


def hash_client_ip(client_ip: str, salt: str) -> str:
    """Hash client IP with SHA-256 + salt so raw IPs are never stored in memory or logs."""
    digest = hashlib.sha256(f"{salt}:{client_ip}".encode()).hexdigest()
    return digest


def extract_client_ip(request: Request) -> str:
    """Extract client IP from proxy headers or socket address without persisting it."""
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        first_ip = forwarded.split(",")[0].strip()
        if first_ip:
            return first_ip
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


@dataclass(frozen=True)
class RateLimitDecision:
    allowed: bool
    retry_after_sec: int
    remaining_per_min: int
    remaining_per_day: int
    reason: str | None = None


class SlidingWindowRateLimiter:
    """In-memory sliding-window rate limiter keyed strictly by SHA-256 hashed IP."""

    def __init__(self, *, per_minute: int, per_day: int, salt: str) -> None:
        self._per_minute = max(1, per_minute)
        self._per_day = max(1, per_day)
        self._salt = salt
        self._minute_buckets: dict[str, deque[float]] = {}
        self._day_buckets: dict[str, deque[float]] = {}

    def check_and_record(
        self,
        client_ip: str,
        *,
        now: float | None = None,
    ) -> RateLimitDecision:
        ts = time.monotonic() if now is None else now
        ip_hash = hash_client_ip(client_ip, self._salt)

        min_bucket = self._minute_buckets.setdefault(ip_hash, deque())
        day_bucket = self._day_buckets.setdefault(ip_hash, deque())

        min_cutoff = ts - 60.0
        while min_bucket and min_bucket[0] <= min_cutoff:
            min_bucket.popleft()

        day_cutoff = ts - 86_400.0
        while day_bucket and day_bucket[0] <= day_cutoff:
            day_bucket.popleft()

        if len(min_bucket) >= self._per_minute:
            retry_after = max(1, math.ceil(60.0 - (ts - min_bucket[0])))
            return RateLimitDecision(
                allowed=False,
                retry_after_sec=retry_after,
                remaining_per_min=0,
                remaining_per_day=max(0, self._per_day - len(day_bucket)),
                reason="Per-minute rate limit exceeded. Please wait before retrying.",
            )

        if len(day_bucket) >= self._per_day:
            retry_after = max(1, math.ceil(86_400.0 - (ts - day_bucket[0])))
            return RateLimitDecision(
                allowed=False,
                retry_after_sec=retry_after,
                remaining_per_min=max(0, self._per_minute - len(min_bucket)),
                remaining_per_day=0,
                reason="Daily demo quota exceeded. Please try again tomorrow.",
            )

        min_bucket.append(ts)
        day_bucket.append(ts)

        return RateLimitDecision(
            allowed=True,
            retry_after_sec=0,
            remaining_per_min=max(0, self._per_minute - len(min_bucket)),
            remaining_per_day=max(0, self._per_day - len(day_bucket)),
        )

    def reset(self) -> None:
        self._minute_buckets.clear()
        self._day_buckets.clear()

    @property
    def tracked_keys(self) -> list[str]:
        return list(self._day_buckets.keys())


def enforce_auth_mode(request: Request, settings: Settings) -> None:
    """Enforce Bearer token auth when AUTH_MODE=token; no-op in demo_sandbox mode."""
    if settings.auth_mode != "token":
        return

    expected = settings.api_auth_token.strip()
    if not expected:
        raise HTTPException(
            status_code=500,
            detail="Server misconfiguration: AUTH_MODE=token requires API_AUTH_TOKEN.",
        )

    auth_header = request.headers.get("authorization", "")
    prefix = "Bearer "
    if not auth_header.startswith(prefix):
        raise HTTPException(
            status_code=401,
            detail="Missing or invalid Authorization Bearer token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    provided = auth_header[len(prefix) :].strip()
    if not hmac.compare_digest(provided, expected):
        raise HTTPException(
            status_code=401,
            detail="Invalid API bearer token.",
            headers={"WWW-Authenticate": "Bearer"},
        )


def validate_keyframe_payload_limits(
    keyframes: list[KeyframeInput] | None,
    settings: Settings,
) -> None:
    """Enforce MAX_KEYFRAMES_PER_RUN and MAX_FRAME_BYTES guardrails server-side."""
    if not keyframes:
        return

    if len(keyframes) > settings.max_keyframes_per_run:
        raise HTTPException(
            status_code=413,
            detail=(
                f"Too many keyframes ({len(keyframes)}). "
                f"Maximum allowed per run is {settings.max_keyframes_per_run}."
            ),
        )

    for idx, frame in enumerate(keyframes, start=1):
        raw_b64 = frame.data_base64.split(",", 1)[-1].strip()
        try:
            decoded_len = len(base64.b64decode(raw_b64, validate=False))
        except Exception:
            decoded_len = int(len(raw_b64) * 0.75)

        if decoded_len > settings.max_frame_bytes:
            raise HTTPException(
                status_code=413,
                detail=(
                    f"Keyframe #{idx} exceeds the {settings.max_frame_bytes} byte "
                    f"limit ({decoded_len} bytes). Compress frames client-side first."
                ),
            )
