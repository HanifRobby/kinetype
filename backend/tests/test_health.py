from fastapi.testclient import TestClient

from kinetype.app import create_app
from kinetype.settings import Settings


def test_health_reports_database_available(client) -> None:
    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_health_does_not_hide_database_failure_details(client, monkeypatch) -> None:
    engine = client.app.state.engine

    def unavailable() -> None:
        raise RuntimeError("database password leaked")

    monkeypatch.setattr(engine, "connect", unavailable)

    response = client.get("/api/health")

    assert response.status_code == 503
    assert response.json() == {"detail": "Database unavailable"}
    assert "password" not in response.text


def test_frontend_deep_link_returns_the_app(tmp_path) -> None:
    dist = tmp_path / "dist"
    dist.mkdir()
    (dist / "index.html").write_text("<!doctype html><title>KineType</title>", encoding="utf-8")
    app = create_app(
        Settings(
            secret_key="k3Jq9vT2mX7pL4wZ8rN1bC6yH5dF0gSa",
            database_url="sqlite://",
            frontend_dist=dist,
            public=True,
            invite_code="friends-only",
        )
    )

    with TestClient(app) as test_client:
        response = test_client.get("/sign-in")

    assert response.status_code == 200
    assert "KineType" in response.text
