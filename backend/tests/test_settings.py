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
