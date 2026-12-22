from collections.abc import Iterator
from datetime import datetime
from itertools import batched, pairwise
from typing import Any, Literal

from sqlmodel import Session, col, delete, select

from kinetype.database import utc_now
from kinetype.modules.identity import service as identity_service
from kinetype.modules.keystrokes.events import InvalidEventsError, KeyEvent
from kinetype.modules.keystrokes.features import DigraphTiming, extract_digraphs
from kinetype.modules.samples.models import Sample

SamplePurpose = Literal["enroll", "challenge"]
RECENT_SAMPLES = 2000
SAMPLES_PER_READ = 50


def add_sample(
    db: Session,
    user_id: int,
    sentence_id: int,
    purpose: SamplePurpose,
    typed_text: str,
    events: list[KeyEvent],
    created_at: datetime | None = None,
) -> Sample:
    identity_service.lock_user(db, user_id)
    sample = Sample(
        user_id=user_id,
        sentence_id=sentence_id,
        purpose=purpose,
        typed_text=typed_text,
        events=[event.model_dump() for event in events],
        created_at=created_at or utc_now(),
    )
    db.add(sample)
    return sample


def save_sample(
    db: Session,
    user_id: int,
    sentence_id: int,
    purpose: SamplePurpose,
    typed_text: str,
    events: list[KeyEvent],
    created_at: datetime | None = None,
) -> Sample:
    sample = add_sample(db, user_id, sentence_id, purpose, typed_text, events, created_at)
    db.commit()
    db.refresh(sample)
    return sample


def samples_of(db: Session, user_id: int, purpose: SamplePurpose) -> list[Sample]:
    query = select(Sample).where(Sample.user_id == user_id, Sample.purpose == purpose)
    return list(db.exec(query.order_by(Sample.id)).all())


def enrollment_samples(db: Session, user_id: int) -> list[Sample]:
    return samples_of(db, user_id, "enroll")


def delete_enrollment_samples(db: Session, user_id: int) -> None:
    db.exec(delete(Sample).where(col(Sample.user_id) == user_id, col(Sample.purpose) == "enroll"))


def delete_samples_of_user(db: Session, user_id: int) -> None:
    db.exec(delete(Sample).where(col(Sample.user_id) == user_id))


def sentence_ids_used(db: Session, user_id: int, purpose: SamplePurpose) -> set[int]:
    return {sample.sentence_id for sample in samples_of(db, user_id, purpose)}


def events_of(sample: Sample) -> list[KeyEvent]:
    return [KeyEvent.model_validate(event) for event in sample.events]


def get_sample(db: Session, user_id: int, sample_id: int, purpose: SamplePurpose) -> Sample | None:
    sample = db.get(Sample, sample_id)
    is_match = sample is not None and sample.user_id == user_id and sample.purpose == purpose
    return sample if is_match else None


def samples_by_ids(db: Session, user_id: int, sample_ids: list[int]) -> list[Sample]:
    if not sample_ids:
        return []

    rows = db.exec(
        select(Sample).where(Sample.user_id == user_id, col(Sample.id).in_(sample_ids))
    ).all()
    by_id = {sample.id: sample for sample in rows}
    return [by_id[sample_id] for sample_id in sample_ids if sample_id in by_id]


def challenge_sentence_ids(db: Session, user_id: int) -> dict[int, int]:
    query = select(Sample.id, Sample.sentence_id).where(
        Sample.user_id == user_id, Sample.purpose == "challenge"
    )
    return dict(db.exec(query).all())


def digraphs_by_sample(
    db: Session, user_id: int, sample_ids: list[int], outlier_gap_ms: float
) -> Iterator[tuple[int, dict[str, list[DigraphTiming]]]]:
    for group_ids in batched(sample_ids, SAMPLES_PER_READ):
        group = samples_by_ids(db, user_id, list(group_ids))
        digraphs = digraphs_of(group, outlier_gap_ms)
        found_ids = [sample.id for sample in group]
        del group
        yield from zip(found_ids, digraphs, strict=True)


def digraphs_of(
    samples: list[Sample], outlier_gap_ms: float
) -> list[dict[str, list[DigraphTiming]]]:
    return [extract_digraphs(events_of(sample), outlier_gap_ms) for sample in samples]


def stored_timing_marks(events: list[dict[str, Any]]) -> set[tuple[str, float, float]]:
    return {
        (
            f"{first['code']}>{second['code']}",
            round(second["down"] - first["down"], 1),
            round(first["up"] - first["down"], 1),
        )
        for first, second in pairwise(events)
    }


def refuse_stored_timings(
    db: Session, user_id: int, digraphs: dict[str, list[DigraphTiming]]
) -> None:
    marks = {
        (pair_code, round(timing.down_down, 1), round(timing.hold_first, 1))
        for pair_code, timings in digraphs.items()
        for timing in timings
    }
    query = (
        select(Sample.events)
        .where(Sample.user_id == user_id)
        .order_by(col(Sample.id).desc())
        .limit(RECENT_SAMPLES)
    )
    for stored in db.exec(query.execution_options(yield_per=SAMPLES_PER_READ)):
        repeated_pairs = {pair_code for pair_code, *_ in marks & stored_timing_marks(stored)}
        if repeated_pairs and 2 * len(repeated_pairs) >= len(digraphs):
            raise InvalidEventsError("These key timings were already sent.")
