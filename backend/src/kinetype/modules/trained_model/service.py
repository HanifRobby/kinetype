from dataclasses import dataclass
from datetime import timedelta
from itertools import batched

import numpy as np
from sqlmodel import Session

from kinetype.modules.challenge import service as challenge_service
from kinetype.modules.enrollment import service as enrollment_service
from kinetype.modules.identity import service as identity_service
from kinetype.modules.keystrokes.features import extract_digraphs
from kinetype.modules.keystrokes.verifier import DEFAULT_VERIFIER_SETTINGS, Profile, build_profile
from kinetype.modules.samples import service as samples_service
from kinetype.modules.trained_model import network
from kinetype.modules.trained_model.network import Weights, WeightsError, load_weights
from kinetype.modules.trained_model.present_method import PairTimings
from kinetype.modules.trained_model.rates import equal_error_rate

__all__ = ["WeightsError", "comparison_report", "load_weights"]

SAME_DAY = timedelta(hours=24)
NOT_ENOUGH = "not enough data"
OWNER_CHECKS_FOR_OWN_EER = 5


@dataclass
class Person:
    threshold: float
    enrolled: np.ndarray
    profile: Profile


@dataclass
class Checks:
    person: np.ndarray
    is_owner: np.ndarray
    same_day: np.ndarray
    embeddings: np.ndarray
    timings: PairTimings


@dataclass
class Scored:
    owner: np.ndarray
    same_day: np.ndarray
    other_days: np.ndarray
    strangers_a: np.ndarray
    strangers_b: np.ndarray


def read_people(db: Session, weights: Weights, public: bool) -> tuple[list[Person], Checks, int]:
    people, left_out = [], 0
    person_of_check, is_owner, same_day = [], [], []
    embeddings = [np.empty((0, network.EMBEDDING), np.float32)]
    timings = PairTimings()
    outlier_gap_ms = DEFAULT_VERIFIER_SETTINGS.outlier_gap_ms

    for user in identity_service.list_users(db):
        enrollment = samples_service.enrollment_samples(db, user.id)
        complete = len(enrollment) >= enrollment_service.REQUIRED_SAMPLES
        if not identity_service.is_enrolled(user) or not complete:
            continue

        if public and not identity_service.has_current_consent(user):
            left_out += 1
            continue

        enrollment_events = [samples_service.events_of(sample) for sample in enrollment]
        number = len(people)
        people.append(
            Person(
                threshold=user.threshold,
                enrolled=network.embed(weights, enrollment_events),
                profile=build_profile(
                    [extract_digraphs(events, outlier_gap_ms) for events in enrollment_events]
                ),
            )
        )
        enrolled_at = max(sample.created_at for sample in enrollment)
        attempts = [
            (attempt.sample_id, attempt.label, attempt.created_at)
            for attempt in challenge_service.list_attempts(db, user.id, None, oldest_first=True)
        ]
        for group in batched(attempts, samples_service.SAMPLES_PER_READ):
            sample_ids = [sample_id for sample_id, _, _ in group]
            events = [
                samples_service.events_of(sample)
                for sample in samples_service.samples_by_ids(db, user.id, sample_ids)
            ]
            embeddings.append(network.embed(weights, events))
            for sentence in events:
                timings.add(extract_digraphs(sentence, outlier_gap_ms))

            for _, label, created_at in group:
                person_of_check.append(number)
                is_owner.append(label == "owner")
                same_day.append(abs(created_at - enrolled_at) <= SAME_DAY)

    checks = Checks(
        person=np.array(person_of_check, int),
        is_owner=np.array(is_owner, bool),
        same_day=np.array(same_day, bool),
        embeddings=np.concatenate(embeddings),
        timings=timings,
    )
    return people, checks, left_out


def split_scores(scores: np.ndarray, checks: Checks, number: int) -> Scored:
    own = checks.person == number
    genuine = own & checks.is_owner
    return Scored(
        owner=scores[genuine],
        same_day=scores[genuine & checks.same_day],
        other_days=scores[genuine & ~checks.same_day],
        strangers_a=scores[own & ~checks.is_owner],
        strangers_b=scores[~own & checks.is_owner],
    )


def percent(share: float | None) -> str:
    return NOT_ENOUGH if share is None else f"{share:.2%}"


def global_eer(people: list[Scored], owner: str, strangers: str) -> str:
    genuine = [getattr(person, owner) for person in people]
    impostor = [getattr(person, strangers) for person in people]
    rate = equal_error_rate(np.concatenate([[], *genuine]), np.concatenate([[], *impostor]))
    contributing = sum(bool(g.size or i.size) for g, i in zip(genuine, impostor, strict=True))
    return (
        f"{percent(rate)} (people {contributing}, owner checks {sum(map(len, genuine))}, "
        f"strangers {sum(map(len, impostor))})"
    )


def own_eer(person: Scored) -> float | None:
    if person.owner.size < OWNER_CHECKS_FOR_OWN_EER:
        return None

    return equal_error_rate(person.owner, person.strangers_b)


def mean_own_eer(people: list[Scored]) -> str:
    rated = [(rate, person) for person in people if (rate := own_eer(person)) is not None]
    mean_rate = sum(rate for rate, _ in rated) / len(rated) if rated else None
    return (
        f"{percent(mean_rate)} (people {len(rated)}, "
        f"owner checks {sum(person.owner.size for _, person in rated)}, "
        f"strangers {sum(person.strangers_b.size for _, person in rated)})"
    )


def method_lines(people: list[Scored]) -> list[str]:
    lines = [
        f"  EER per person, strangers B: {mean_own_eer(people)}",
        f"  global EER, strangers B: {global_eer(people, 'owner', 'strangers_b')}",
        f"  global EER, strangers A: {global_eer(people, 'owner', 'strangers_a')}",
    ]
    for title, owner in (("same day", "same_day"), ("other days", "other_days")):
        lines += [
            f"  {title}, global EER, strangers B: {global_eer(people, owner, 'strangers_b')}",
            f"  {title}, global EER, strangers A: {global_eer(people, owner, 'strangers_a')}",
        ]

    return lines


def share_at_threshold(
    people: list[Person], scored: list[Scored], group: str, noun: str, *, accepted: bool
) -> str:
    hits, total, contributing = 0, 0, 0
    for person, scores in zip(people, scored, strict=True):
        values = getattr(scores, group)
        passed = values >= person.threshold
        hits += int((passed if accepted else ~passed).sum())
        total += values.size
        contributing += bool(values.size)

    share = hits / total if total else None
    return f"{percent(share)} (people {contributing}, {noun} {total})"


def threshold_lines(people: list[Person], scored: list[Scored]) -> list[str]:
    owner = share_at_threshold(people, scored, "owner", "owner checks", accepted=False)
    strangers_a = share_at_threshold(people, scored, "strangers_a", "strangers", accepted=True)
    strangers_b = share_at_threshold(people, scored, "strangers_b", "strangers", accepted=True)
    return [
        f"  owner checks refused at the threshold: {owner}",
        f"  strangers A accepted at the threshold: {strangers_a}",
        f"  strangers B accepted at the threshold: {strangers_b}",
    ]


def comparison_report(db: Session, weights: Weights, public: bool) -> list[str]:
    people, checks, left_out = read_people(db, weights, public)
    network_scores = [
        split_scores(network.scores(person.enrolled, checks.embeddings), checks, number)
        for number, person in enumerate(people)
    ]
    present_scores = [
        split_scores(checks.timings.scores(person.profile), checks, number)
        for number, person in enumerate(people)
    ]

    owner_checks = sum(scores.owner.size for scores in present_scores)
    lines = [
        f"people: {len(people)}",
        f"left out without the present consent: {left_out}",
        f"owner checks: {owner_checks}",
        f"strangers A: {sum(scores.strangers_a.size for scores in present_scores)}",
        f"strangers B: {sum(scores.strangers_b.size for scores in present_scores)}",
        "",
        "Trained network",
        *method_lines(network_scores),
        "",
        "Present method",
        *method_lines(present_scores),
        *threshold_lines(people, present_scores),
        "",
        "Each person",
    ]
    for number, (trained, present) in enumerate(
        zip(network_scores, present_scores, strict=True), start=1
    ):
        lines.append(
            f"  person {number}: owner checks {present.owner.size}, "
            f"strangers A {present.strangers_a.size}, strangers B {present.strangers_b.size}, "
            f"EER network {percent(own_eer(trained))}, "
            f"EER present method {percent(own_eer(present))}"
        )

    return lines
