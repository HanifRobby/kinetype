from sqlalchemy import text
from sqlmodel import Session

from kinetype.database import build_engine
from kinetype.modules.demo import service as demo_service
from kinetype.modules.identity import service as identity_service
from kinetype.seed import main
from kinetype.settings import get_settings


def demo_user_exists(url: str) -> bool:
    with Session(build_engine(url)) as db:
        return identity_service.find_user_by_username(db, demo_service.DEMO_USERNAME) is not None


def test_creates_demo_user_in_configured_database(command_database_url, capsys):
    assert main([]) == 0

    assert demo_user_exists(command_database_url)
    assert demo_service.DEMO_USERNAME in capsys.readouterr().out


def test_refuses_second_run_and_allows_reset(command_database_url, capsys):
    main([])

    assert main([]) == 1
    assert "--reset" in capsys.readouterr().err
    assert main(["--reset"]) == 0


def test_refuses_to_run_in_public_mode(command_database_url, monkeypatch, capsys):
    monkeypatch.setenv("KINETYPE_PUBLIC", "true")
    monkeypatch.setenv("KINETYPE_SECRET_KEY", "k3Jq9vT2mX7pL4wZ8rN1bC6yH5dF0gSa")
    monkeypatch.setenv("KINETYPE_INVITE_CODE", "friends-only")
    get_settings.cache_clear()

    assert main([]) == 1
    assert "KINETYPE_PUBLIC" in capsys.readouterr().err


def test_refuses_to_run_on_a_newer_database(command_database_url, capsys):
    assert main([]) == 0
    engine = build_engine(command_database_url)
    with engine.begin() as connection:
        connection.execute(text("UPDATE alembic_version SET version_num = '9999_newer_app'"))

    engine.dispose()

    assert main(["--reset"]) == 1
    assert "newer" in capsys.readouterr().err
