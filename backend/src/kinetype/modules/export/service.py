import csv
import io
import json
from collections.abc import Iterator
from dataclasses import asdict
from datetime import datetime
from itertools import batched
from typing import Any

from sqlmodel import Session

from kinetype.database import utc_now
from kinetype.modules.challenge import service as challenge_service
from kinetype.modules.identity import service as identity_service
from kinetype.modules.keystrokes.verifier import DEFAULT_VERIFIER_SETTINGS
from kinetype.modules.samples import service as samples_service
from kinetype.modules.sentences import service as sentences_service
from kinetype.modules.tags import service as tags_service

BATCH_SIZE = 50
CSV_COLUMNS = [
    "attempt_id",
    "created_at",
    "score",
    "threshold",
    "decision",
    "tags",
    "shared_pairs",
    "pairs_within_range",
    "pace_ratio",
    "key_events",
    "typed_text",
]


SPREADSHEET_FORMULA_PREFIXES = ("=", "+", "-", "@")


def without_formula(value: str) -> str:
    return "'" + value if value.startswith(SPREADSHEET_FORMULA_PREFIXES) else value


class IncompleteExportError(Exception):
    pass


def to_json(value: Any) -> str:
    return json.dumps(
        value,
        ensure_ascii=False,
        allow_nan=False,
        separators=(",", ":"),
        default=datetime.isoformat,
    )


def sample_fields(db: Session, sample: samples_service.Sample) -> dict[str, Any]:
    return {
        "sample_id": sample.id,
        "sentence_id": sample.sentence_id,
        "sentence": sentences_service.get_sentence(db, sample.sentence_id).text,
        "typed_text": sample.typed_text,
        "events": sample.events,
    }


def account_fields(db: Session, user_id: int) -> dict[str, Any]:
    user = identity_service.get_user(db, user_id)
    return {
        "exported_at": utc_now(),
        "user": {
            "username": user.username,
            "created_at": user.created_at,
            "threshold": user.threshold,
            "consented_at": user.consented_at,
            "consent_version": user.consent_version,
        },
        "verifier_settings": asdict(DEFAULT_VERIFIER_SETTINGS)
        | {"features": sorted(DEFAULT_VERIFIER_SETTINGS.features), "threshold": user.threshold},
        "enrollment_samples": [
            {"created_at": sample.created_at, **sample_fields(db, sample)}
            for sample in samples_service.enrollment_samples(db, user_id)
        ],
    }


def attempt_group(db: Session, user_id: int, attempt_ids: set[int]) -> list[dict[str, Any]]:
    tags = tags_service.tags_by_attempt(db, user_id, attempt_ids)
    attempts = challenge_service.list_attempts(
        db, user_id, limit=None, attempt_ids=attempt_ids, oldest_first=True, with_details=True
    )
    samples = {
        sample.id: sample
        for sample in samples_service.samples_by_ids(
            db, user_id, [attempt.sample_id for attempt in attempts]
        )
    }
    if len(samples) < len(attempt_ids):
        raise IncompleteExportError

    return [
        {
            "id": attempt.id,
            "created_at": attempt.created_at,
            "score": attempt.score,
            "threshold": attempt.threshold,
            "decision": "verified" if attempt.accepted else "rejected",
            "tags": tags.get(attempt.id, []),
            **sample_fields(db, samples[attempt.sample_id]),
            "details": attempt.details,
        }
        for attempt in attempts
    ]


def attempt_groups(
    db: Session, user_id: int, attempt_ids: list[int]
) -> Iterator[list[dict[str, Any]]]:
    for group_ids in batched(attempt_ids, BATCH_SIZE):
        group = attempt_group(db, user_id, set(group_ids))
        db.rollback()
        yield group


def export_json(db: Session, user_id: int) -> Iterator[str]:
    attempt_ids = challenge_service.all_attempt_ids(db, user_id)
    account = to_json(account_fields(db, user_id))
    db.rollback()
    yield account.removesuffix("}") + ',"attempts":['

    separator = ""
    for group in attempt_groups(db, user_id, attempt_ids):
        for attempt in group:
            yield separator + to_json(attempt)
            separator = ","

    yield "]}"


def csv_row(attempt: dict[str, Any]) -> dict[str, Any]:
    return {
        "attempt_id": attempt["id"],
        "created_at": attempt["created_at"].isoformat(),
        "score": attempt["score"],
        "threshold": attempt["threshold"],
        "decision": attempt["decision"],
        "tags": without_formula(";".join(attempt["tags"])),
        "shared_pairs": attempt["details"].get("shared_pairs"),
        "pairs_within_range": attempt["details"].get("pairs_within_range"),
        "pace_ratio": attempt["details"].get("pace_ratio"),
        "key_events": len(attempt["events"]),
        "typed_text": without_formula(attempt["typed_text"]),
    }


def csv_text(rows: list[dict[str, Any]], with_header: bool = False) -> str:
    output = io.StringIO()
    writer = csv.DictWriter(output, CSV_COLUMNS)
    if with_header:
        writer.writeheader()

    writer.writerows(rows)
    return output.getvalue()


def export_csv(db: Session, user_id: int) -> Iterator[str]:
    attempt_ids = challenge_service.all_attempt_ids(db, user_id)
    db.rollback()
    yield csv_text([], with_header=True)

    for group in attempt_groups(db, user_id, attempt_ids):
        yield csv_text([csv_row(attempt) for attempt in group])
