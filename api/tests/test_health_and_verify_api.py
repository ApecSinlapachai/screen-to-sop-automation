"""API tests for /health and /api/v1/verify endpoints."""

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_endpoint() -> None:
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["auth_mode"] == "demo_sandbox"


def test_verify_endpoint_accepts_clean_playwright_script() -> None:
    res = client.post(
        "/api/v1/verify",
        json={
            "automation_mode": "playwright_python",
            "script_content": "import os\nprint(os.environ.get('TARGET_URL'))\n",
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["overall_passed"] is True
    assert body["syntax_valid"] is True
    assert body["hardcoded_secret_count"] == 0
