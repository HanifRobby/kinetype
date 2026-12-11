from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

from kinetype.app import create_app
from kinetype.settings import Settings


@pytest.fixture
def client() -> Iterator[TestClient]:
    app = create_app(Settings(secret_key="test", database_url="sqlite://"))
    with TestClient(app) as test_client:
        yield test_client
