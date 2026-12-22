def test_health_reports_database_available(client) -> None:
    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_health_does_not_show_database_failure_details(client, monkeypatch) -> None:
    def unavailable() -> None:
        raise RuntimeError("database password leaked")

    monkeypatch.setattr(client.app.state.engine, "connect", unavailable)

    response = client.get("/api/health")

    assert response.status_code == 503
    assert response.json() == {"detail": "Database unavailable"}
