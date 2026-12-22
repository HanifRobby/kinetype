from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

from kinetype.app import create_app
from kinetype.settings import Settings

PAGE = "<!doctype html><title>KineType</title>"
NAVIGATION = {"Accept": "text/html,application/xhtml+xml,*/*;q=0.8"}


@pytest.fixture
def built_client(database_url, tmp_path) -> Iterator[TestClient]:
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text(PAGE, encoding="utf-8")
    (tmp_path / "favicon.svg").write_text("<svg/>", encoding="utf-8")
    (tmp_path / "assets" / "index-abc123.js").write_text("start()", encoding="utf-8")
    app = create_app(
        Settings(
            secret_key="k3Jq9vT2mX7pL4wZ8rN1bC6yH5dF0gSa",
            database_url=database_url,
            frontend_dist=tmp_path,
            public=True,
            invite_code="friends-only",
        )
    )
    with TestClient(app) as test_client:
        yield test_client


@pytest.mark.parametrize(
    ("path", "content"),
    [("/", PAGE), ("/assets/index-abc123.js", "start()"), ("/favicon.svg", "<svg/>")],
)
def test_built_files_are_served(built_client, path, content):
    response = built_client.get(path)

    assert response.status_code == 200
    assert response.text == content


def test_opening_a_deep_link_gives_the_app(built_client):
    response = built_client.get("/sign-in", headers=NAVIGATION)

    assert response.status_code == 200
    assert response.text == PAGE


@pytest.mark.parametrize("path", ["/assets/old.js", "/docs", "/openapi.json", "/api/unknown"])
def test_missing_file_is_not_the_app(built_client, path):
    assert built_client.get(path).status_code == 404
