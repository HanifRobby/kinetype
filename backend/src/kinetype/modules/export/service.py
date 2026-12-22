import csv
import io
from dataclasses import asdict
from typing import Any

from sqlmodel import Session

from kinetype.database import utc_now
from kinetype.modules.challenge import service as challenge_service
from kinetype.modules.identity import service as identity_service
from kinetype.modules.keystrokes.verifier import DEFAULT_VERIFIER_SETTINGS
from kinetype.modules.samples import service as samples_service
from kinetype.modules.sentences import service as sentences_service
from kinetype.modules.tags import service as tags_service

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


def sample_fields(db: Session, sample: samples_service.Sample) -> dict[str, Any]:
    return {
        "sample_id": sample.id,
        "sentence_id": sample.sentence_id,
        "sentence": sentences_service.get_sentence(db, sample.sentence_id).text,
        "typed_text": sample.typed_text,
        "events": sample.events,
    }


def export_data(db: Session, user_id: int) -> dict[str, Any]:
    user = identity_service.get_user(db, user_id)
    attempts = challenge_service.latest_attempts(db, user_id, oldest_first=True)
    challenge_samples = {
        sample.id: sample
        for sample in samples_service.samples_by_ids(
            db, user_id, [attempt.sample_id for attempt in attempts]
        )
    }
    tags = tags_service.tags_by_attempt(db, user_id)
    return {
        "exported_at": utc_now(),
        "user": {
            "username": user.username,
            "created_at": user.created_at,
            "threshold": user.threshold,
        },
        "verifier_settings": asdict(DEFAULT_VERIFIER_SETTINGS)
        | {"features": sorted(DEFAULT_VERIFIER_SETTINGS.features), "threshold": user.threshold},
        "enrollment_samples": [
            {"created_at": sample.created_at, **sample_fields(db, sample)}
            for sample in samples_service.enrollment_samples(db, user_id)
        ],
        "attempts": [
            {
                "id": attempt.id,
                "created_at": attempt.created_at,
                "score": attempt.score,
                "threshold": attempt.threshold,
                "decision": "verified" if attempt.accepted else "rejected",
                "tags": tags.get(attempt.id, []),
                **sample_fields(db, challenge_samples[attempt.sample_id]),
                "details": attempt.details,
            }
            for attempt in attempts
        ],
    }


def export_csv(db: Session, user_id: int) -> str:
    output = io.StringIO()
    writer = csv.DictWriter(output, CSV_COLUMNS)
    writer.writeheader()
    for attempt in export_data(db, user_id)["attempts"]:
        writer.writerow(
            {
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
        )
    return output.getvalue()
