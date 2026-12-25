import hashlib
import math
import os
import random
import subprocess
import sys
from datetime import timedelta

import pytest
from conftest import INVITE_CODE, PASSWORD, PUBLIC_KEY
from sqlalchemy import text
from sqlmodel import Session, SQLModel
from weights_factory import write_weights

from kinetype.app import prepare_database
from kinetype.compare_methods import main
from kinetype.database import build_engine, utc_now
from kinetype.modules.challenge import service as challenge_service
from kinetype.modules.demo import service as demo_service
from kinetype.modules.enrollment import service as enrollment_service
from kinetype.modules.identity import service as identity_service
from kinetype.modules.identity.consent import CONSENT_VERSION
from kinetype.settings import get_settings

NOT_ENOUGH = "not enough data"


@pytest.fixture
def engine(command_database_url):
    engine = build_engine(command_database_url)
    prepare_database(engine)
    yield engine
    engine.dispose()


@pytest.fixture
def weights_path(tmp_path):
    return write_weights(tmp_path / "weights.npz")


def add_checks(engine, user_id, checks, rng):
    now = utc_now()
    with Session(engine) as db:
        for days_ago, typist in checks:
            purpose = "check" if typist == demo_service.OWNER else "someone_else"
            challenge = challenge_service.issue_sentence(db, user_id, purpose, rng)
            challenge_service.check_attempt(
                db,
                user_id,
                demo_service.typed_submission(challenge.sentence_id, challenge.text, typist, rng),
                created_at=now - timedelta(days=days_ago),
                label=demo_service.LABELS[typist],
            )


def add_account(engine, username, checks=(), agreed=False, seed=1):
    rng = random.Random(seed)
    now = utc_now()
    with Session(engine) as db:
        user = identity_service.register_user(db, username, PASSWORD, agreed=agreed)
        user_id = user.id
        demo_service.enroll(db, user_id, now - timedelta(days=6), rng)
    add_checks(engine, user_id, checks, rng)
    return user_id


def five_owner_and_one_other():
    owner = [(5.9, demo_service.OWNER)] * 2 + [(2, demo_service.OWNER)] * 3
    return [*owner, (1, demo_service.STRANGER)]


def report(weights_path, capsys):
    assert main([str(weights_path)]) == 0
    captured = capsys.readouterr()
    assert captured.err == ""
    return captured.out


def section(output, title):
    lines = output.split(f"\n{title}\n", 1)[1].split("\n\n", 1)[0].splitlines()
    return dict(line.strip().split(": ", 1) for line in lines)


def database_content(engine):
    with engine.connect() as connection:
        tables = [table.name for table in SQLModel.metadata.sorted_tables]
        return {
            table: sorted(map(repr, connection.execute(text(f"SELECT * FROM {table}"))))
            for table in [*tables, "alembic_version"]
        }


def test_report_starts_with_the_file_the_date_and_the_consent_version(engine, weights_path, capsys):
    add_account(engine, "nadia", five_owner_and_one_other())

    lines = report(weights_path, capsys).splitlines()

    assert lines[0] == f"weights SHA-256: {hashlib.sha256(weights_path.read_bytes()).hexdigest()}"
    assert lines[1] == f"date: {utc_now().date().isoformat()}"
    assert lines[2] == f"consent version: {CONSENT_VERSION}"


def test_two_people_are_compared_with_both_methods(engine, weights_path, capsys):
    add_account(engine, "nadia", five_owner_and_one_other(), seed=1)
    add_account(engine, "omar", five_owner_and_one_other(), seed=2)

    output = report(weights_path, capsys)

    assert "people: 2\n" in output
    assert "left out without the present consent: 0\n" in output
    for title in ("Trained network", "Present method"):
        numbers = section(output, title)
        counts = "(people 2, owner checks 10, strangers 10)"
        assert numbers["EER per person, strangers B"].endswith(counts)
        assert numbers["global EER, strangers B"].endswith(counts)
        assert numbers["global EER, strangers A"].endswith(
            "(people 2, owner checks 10, strangers 2)"
        )
        assert numbers["same day, global EER, strangers B"].endswith(
            "(people 2, owner checks 4, strangers 10)"
        )
        assert numbers["other days, global EER, strangers A"].endswith(
            "(people 2, owner checks 6, strangers 2)"
        )
        assert all("%" in value for value in numbers.values() if NOT_ENOUGH not in value)

    present = section(output, "Present method")
    assert present["owner checks refused at the threshold"].endswith("(people 2, owner checks 10)")
    assert present["strangers A accepted at the threshold"].endswith("(people 2, strangers 2)")
    assert present["strangers B accepted at the threshold"].endswith("(people 2, strangers 10)")
    assert "at the threshold" not in str(section(output, "Trained network"))
    people = section(output, "Each person")
    assert people["person 1"].startswith("owner checks 5, strangers A 1, strangers B 5, ")
    assert people["person 2"].startswith("owner checks 5, strangers A 1, strangers B 5, ")


def test_refused_shares_follow_the_threshold_of_each_person(engine, weights_path, capsys):
    user_id = add_account(engine, "nadia", five_owner_and_one_other())
    with Session(engine) as db:
        identity_service.set_threshold(db, user_id, math.inf)

    present = section(report(weights_path, capsys), "Present method")

    assert present["owner checks refused at the threshold"].startswith("100.00% ")
    assert present["strangers A accepted at the threshold"].startswith("0.00% ")


def test_one_account_alone_has_no_strangers_of_others(engine, weights_path, capsys):
    add_account(engine, "nadia", five_owner_and_one_other())

    output = report(weights_path, capsys)

    numbers = section(output, "Trained network")
    assert numbers["global EER, strangers B"].startswith(NOT_ENOUGH)
    assert numbers["EER per person, strangers B"].startswith(NOT_ENOUGH)
    assert numbers["global EER, strangers A"].endswith("(people 1, owner checks 5, strangers 1)")


def test_account_without_checks(engine, weights_path, capsys):
    add_account(engine, "nadia")

    output = report(weights_path, capsys)

    assert "people: 1\n" in output
    assert all(NOT_ENOUGH in value for value in section(output, "Present method").values())
    assert section(output, "Each person")["person 1"].startswith(
        "owner checks 0, strangers A 0, strangers B 0, "
    )


def test_empty_database(engine, weights_path, capsys):
    output = report(weights_path, capsys)

    assert "people: 0\n" in output
    assert NOT_ENOUGH in output


def test_a_person_with_fewer_than_five_owner_checks_has_no_own_eer(engine, weights_path, capsys):
    add_account(engine, "nadia", [(2, demo_service.OWNER)] * 4, seed=1)
    add_account(engine, "omar", five_owner_and_one_other(), seed=2)

    output = report(weights_path, capsys)

    assert section(output, "Trained network")["EER per person, strangers B"].endswith(
        "(people 1, owner checks 5, strangers 4)"
    )
    assert f"EER network {NOT_ENOUGH}" in section(output, "Each person")["person 1"]


def test_checks_more_than_a_day_before_or_after_the_enrollment_are_of_other_days(
    engine, weights_path, capsys
):
    user_id = add_account(engine, "nadia", [(36, demo_service.OWNER)])
    rng = random.Random(2)
    with Session(engine) as db:
        enrollment_service.reset_enrollment(db, user_id, delete_history=False)
        demo_service.enroll(db, user_id, utc_now() - timedelta(days=6), rng)

    add_checks(engine, user_id, [(5.9, demo_service.OWNER), (4, demo_service.OWNER)], rng)

    output = report(weights_path, capsys)

    assert "owner checks: 3\n" in output
    for title in ("Trained network", "Present method"):
        numbers = section(output, title)
        assert numbers["same day, global EER, strangers B"].endswith(
            "(people 1, owner checks 1, strangers 0)"
        )
        assert numbers["other days, global EER, strangers B"].endswith(
            "(people 1, owner checks 2, strangers 0)"
        )


def test_public_mode_leaves_out_people_without_the_present_consent(
    engine, weights_path, capsys, monkeypatch
):
    add_account(engine, "nadia", five_owner_and_one_other(), agreed=True, seed=1)
    add_account(engine, "omar", five_owner_and_one_other(), agreed=False, seed=2)
    monkeypatch.setenv("KINETYPE_PUBLIC", "true")
    monkeypatch.setenv("KINETYPE_SECRET_KEY", PUBLIC_KEY)
    monkeypatch.setenv("KINETYPE_INVITE_CODE", INVITE_CODE)
    get_settings.cache_clear()

    output = report(weights_path, capsys)

    assert "people: 1\n" in output
    assert "left out without the present consent: 1\n" in output
    assert section(output, "Each person").keys() == {"person 1"}
    assert section(output, "Each person")["person 1"].startswith(
        "owner checks 5, strangers A 1, strangers B 0, "
    )


def test_output_has_no_username_and_no_typed_text(engine, weights_path, capsys):
    add_account(engine, "zebedee-91", five_owner_and_one_other(), seed=1)
    add_account(engine, "quillon-47", five_owner_and_one_other(), seed=2)

    output = report(weights_path, capsys)

    assert "zebedee-91" not in output
    assert "quillon-47" not in output
    with engine.connect() as connection:
        for (typed,) in connection.execute(text("SELECT typed_text FROM samples")):
            assert typed not in output


def test_database_is_unchanged(engine, weights_path, capsys):
    add_account(engine, "nadia", five_owner_and_one_other())
    before = database_content(engine)

    report(weights_path, capsys)

    assert database_content(engine) == before


@pytest.mark.parametrize("content", [None, b"not weights"])
def test_bad_weights_file_gives_one_line(command_database_url, tmp_path, capsys, content):
    path = tmp_path / "weights.npz"
    if content is not None:
        path.write_bytes(content)

    assert main([str(path)]) == 1

    captured = capsys.readouterr()
    assert captured.out == ""
    assert len(captured.err.splitlines()) == 1


def test_database_without_tables_gives_one_line(command_database_url, weights_path, capsys):
    assert main([str(weights_path)]) == 1

    captured = capsys.readouterr()
    assert captured.out == ""
    assert len(captured.err.splitlines()) == 1


def test_site_does_not_load_numpy():
    program = (
        "import sys, kinetype.main; sys.exit('numpy was loaded' if 'numpy' in sys.modules else 0)"
    )

    finished = subprocess.run(
        [sys.executable, "-c", program],
        env=os.environ | {"KINETYPE_SECRET_KEY": "test", "KINETYPE_DATABASE_URL": "sqlite://"},
        capture_output=True,
        text=True,
    )

    assert finished.returncode == 0, finished.stderr
