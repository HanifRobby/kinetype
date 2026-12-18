from dataclasses import dataclass
from typing import Literal

from sqlmodel import Session

from kinetype.modules.challenge import service as challenge_service
from kinetype.modules.challenge.schemas import AttemptLabel
from kinetype.modules.inspector.schemas import (
    InspectedEvent,
    InspectedPair,
    Inspection,
    PairStatus,
    SampleSummary,
)
from kinetype.modules.keystrokes.analysis import (
    PairDecision,
    down_down_intervals,
    estimate_quantization,
    find_anomalies,
    find_overlaps,
    hold_times,
    interval_histogram,
    pair_decisions,
    skipped_event_indices,
    timestamp_resolution,
    up_down_intervals,
)
from kinetype.modules.keystrokes.verifier import DEFAULT_VERIFIER_SETTINGS
from kinetype.modules.samples import service as samples_service
from kinetype.modules.sentences import service as sentences_service

HISTOGRAM_BIN_MS = 1
GAP_LIMIT_MS = DEFAULT_VERIFIER_SETTINGS.outlier_gap_ms
SAMPLE_PURPOSE: dict[str, samples_service.SamplePurpose] = {
    "attempt": "challenge",
    "sample": "enroll",
}


@dataclass(frozen=True)
class InspectionSource:
    kind: Literal["attempt", "sample"]
    id: int
    sample_id: int
    compared_codes: set[str] | None
    label: AttemptLabel | None


def sentence_text(db: Session, sentence_id: int) -> str:
    sentence = sentences_service.get_sentence(db, sentence_id)
    return "" if sentence is None else sentence.text


def within_gap_limit(intervals: list[float]) -> list[float]:
    return [interval for interval in intervals if interval <= GAP_LIMIT_MS]


def pair_status(decision: PairDecision, compared_codes: set[str] | None) -> PairStatus:
    if decision.skip_reason is not None:
        return decision.skip_reason

    if compared_codes is None:
        return "used"

    if not compared_codes:
        return "too_few_shared_pairs"

    return "used" if decision.pair_code in compared_codes else "not_in_profile"


def build_inspection(db: Session, user_id: int, source: InspectionSource) -> Inspection | None:
    sample = samples_service.get_sample(db, user_id, source.sample_id, SAMPLE_PURPOSE[source.kind])
    if sample is None:
        return None

    events = samples_service.events_of(sample)
    holds = hold_times(events)
    down_down = down_down_intervals(events)
    skipped_events = skipped_event_indices(events, GAP_LIMIT_MS)
    return Inspection(
        source=source.kind,
        id=source.id,
        label=source.label,
        created_at=sample.created_at,
        sentence=sentence_text(db, sample.sentence_id),
        typed_text=sample.typed_text,
        events=[
            InspectedEvent(
                **event.model_dump(), hold_ms=hold, verifier_skips=index in skipped_events
            )
            for index, (event, hold) in enumerate(zip(events, holds, strict=True))
        ],
        overlaps=find_overlaps(events),
        down_down_histogram=interval_histogram(within_gap_limit(down_down), HISTOGRAM_BIN_MS),
        up_down_histogram=interval_histogram(
            within_gap_limit(up_down_intervals(events)), HISTOGRAM_BIN_MS
        ),
        quantization=estimate_quantization([*down_down, *holds]),
        timestamp_resolution_ms=timestamp_resolution(events),
        gap_limit_ms=GAP_LIMIT_MS,
        anomalies=find_anomalies(events, GAP_LIMIT_MS),
        pairs=[
            InspectedPair(
                first_index=decision.first_index,
                pair_code=decision.pair_code,
                label=decision.label,
                down_down_ms=decision.down_down_ms,
                status=pair_status(decision, source.compared_codes),
            )
            for decision in pair_decisions(events, GAP_LIMIT_MS)
        ],
    )


def inspect_attempt(db: Session, user_id: int, attempt_id: int) -> Inspection | None:
    attempt = challenge_service.get_attempt(db, user_id, attempt_id)
    if attempt is None:
        return None

    source = InspectionSource(
        "attempt",
        attempt.id,
        attempt.sample_id,
        challenge_service.compared_pair_codes(attempt),
        attempt.label,
    )
    return build_inspection(db, user_id, source)


def inspect_sample(db: Session, user_id: int, sample_id: int) -> Inspection | None:
    return build_inspection(
        db, user_id, InspectionSource("sample", sample_id, sample_id, None, None)
    )


def sample_summaries(db: Session, user_id: int) -> list[SampleSummary]:
    return [
        SampleSummary(
            id=sample.id,
            created_at=sample.created_at,
            sentence=sentence_text(db, sample.sentence_id),
            key_count=len(sample.events),
        )
        for sample in samples_service.enrollment_samples(db, user_id)
    ]
