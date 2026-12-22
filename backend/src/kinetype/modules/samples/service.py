from datetime import datetime
from typing import Literal

from sqlmodel import Session, col, delete, func, select

from kinetype.database import utc_now
from kinetype.modules.keystrokes.events import InvalidEventsError, KeyEvent
from kinetype.modules.keystrokes.features import DigraphTiming, extract_digraphs
from kinetype.modules.samples.models import Sample

SamplePurpose = Literal["enroll", "challenge"]


def add_sample(
    db: Session,
    user_id: int,
    sentence_id: int,
    purpose: SamplePurpose,
    typed_text: str,
    events: list[KeyEvent],
    created_at: datetime | None = None,
) -> Sample:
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
    for sample in enrollment_samples(db, user_id):
        db.delete(sample)
    db.commit()


def delete_samples_of_user(db: Session, user_id: int) -> None:
    db.exec(delete(Sample).where(col(Sample.user_id) == user_id))
    db.commit()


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


def digraphs_of(
    samples: list[Sample], outlier_gap_ms: float
) -> list[dict[str, list[DigraphTiming]]]:
    return [extract_digraphs(events_of(sample), outlier_gap_ms) for sample in samples]


def relative_timings(events: list[KeyEvent]) -> list[tuple[float, float]]:
    start = events[0].down if events else 0
    return [(round(event.down - start, 3), round(event.up - start, 3)) for event in events]


def refuse_stored_timings(db: Session, user_id: int, events: list[KeyEvent]) -> None:
    query = select(Sample.events).where(
        Sample.user_id == user_id, func.json_array_length(Sample.events) == len(events)
    )
    timings = relative_timings(events)
    for stored in db.exec(query):
        if relative_timings([KeyEvent.model_validate(event) for event in stored]) == timings:
            raise InvalidEventsError("These key timings were already sent.")
