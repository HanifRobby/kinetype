import pytest
from pydantic import ValidationError

from kinetype.settings import Settings


def write_env_file(directory, secret_key: str) -> None:
    (directory / ".env").write_text(f"KINETYPE_SECRET_KEY={secret_key}\n", encoding="utf-8")


def test_reads_values_from_env_file(tmp_path, monkeypatch):
    write_env_file(tmp_path, "from-file")
    monkeypatch.delenv("KINETYPE_SECRET_KEY", raising=False)
    monkeypatch.chdir(tmp_path)

    assert Settings().secret_key == "from-file"


def test_environment_wins_over_env_file(tmp_path, monkeypatch):
    write_env_file(tmp_path, "from-file")
    monkeypatch.setenv("KINETYPE_SECRET_KEY", "from-environment")
    monkeypatch.chdir(tmp_path)

    assert Settings().secret_key == "from-environment"


PUBLIC_KEY = "k3Jq9vT2mX7pL4wZ8rN1bC6yH5dF0gSa"


def test_public_mode_is_off_by_default(monkeypatch):
    monkeypatch.delenv("KINETYPE_PUBLIC", raising=False)

    assert Settings(secret_key="test").public is False


@pytest.mark.parametrize("secret_key", ["test", "change-me", "ci-only-not-secret", "x" * 31])
def test_public_mode_refuses_a_short_or_placeholder_key(secret_key):
    with pytest.raises(ValidationError):
        Settings(secret_key=secret_key, public=True, invite_code="friends-only")


def test_public_mode_accepts_a_long_own_key():
    assert Settings(secret_key=PUBLIC_KEY, public=True, invite_code="friends-only").public is True


def test_refused_settings_do_not_show_their_values():
    with pytest.raises(ValidationError) as error:
        Settings(
            secret_key="short-key",
            database_url="postgresql://ana:pw@db/app",
            public=True,
            invite_code="friends-only",
        )

    assert "KINETYPE_SECRET_KEY" in str(error.value)
    assert "short-key" not in str(error.value)
    assert "db/app" not in str(error.value)


def test_empty_invite_code_is_unset(monkeypatch):
    monkeypatch.setenv("KINETYPE_INVITE_CODE", "")

    assert Settings(secret_key="test").invite_code is None


def test_public_mode_requires_an_invite_code():
    with pytest.raises(ValidationError):
        Settings(secret_key=PUBLIC_KEY, public=True)


def test_invite_code_that_no_one_can_submit_is_refused():
    with pytest.raises(ValidationError):
        Settings(secret_key="test", invite_code="x" * 129)
