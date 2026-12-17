import type {
  Anomaly,
  InspectedEvent,
  Inspection,
  PairStatus,
  QuantizationEstimate,
} from '../../shared/api/types'

function times(count: number) {
  return count === 1 ? '1 time' : `${count} times`
}

export function hertz(stepMs: number) {
  return Math.round(1000 / stepMs)
}

function anomalyFinding(anomaly: Anomaly, gapLimitMs: number) {
  const count = anomaly.event_indices.length
  const one = count === 1

  switch (anomaly.kind) {
    case 'zero_hold':
      return `${one ? '1 key press has its key up at the same time as its key down' : `${count} key presses have their key up at the same time as their key down`} (0 ms hold), which a coarse timer or a key up lost when focus left the field can cause`
    case 'modifier':
      return `You pressed a modifier key ${times(count)}`
    case 'backspace':
      return `You pressed Backspace ${times(count)}`
    case 'dead_or_unidentified':
      return one
        ? '1 key came as a dead or unidentified key'
        : `${count} keys came as dead or unidentified keys`
    case 'long_pause':
      return `${one ? '1 pause was' : `${count} pauses were`} longer than ${gapLimitMs} ms`
  }
}

export function skippedCount(anomaly: Anomaly, events: InspectedEvent[]) {
  return anomaly.verifier_skips
    ? anomaly.event_indices.length
    : anomaly.event_indices.filter((index) => events[index]?.verifier_skips).length
}

function verifierDecision(anomaly: Anomaly, events: InspectedEvent[]) {
  const count = anomaly.event_indices.length
  const them = count === 1 ? 'it' : 'them'
  const skipped = skippedCount(anomaly, events)

  if (anomaly.kind === 'long_pause') {
    return anomaly.verifier_skips
      ? 'the verifier skips the pair across each pause'
      : 'the verifier still uses the pairs across them'
  }

  if (skipped === count) {
    return `the verifier skips every pair with ${them}`
  }

  if (skipped > 0) {
    return `the verifier skips every pair with ${skipped} of them`
  }

  return anomaly.kind === 'dead_or_unidentified'
    ? `the verifier still uses ${them} by key position`
    : `the verifier still uses ${them}`
}

function anomalyNote(anomaly: Anomaly, inspection: Inspection) {
  return `${anomalyFinding(anomaly, inspection.gap_limit_ms)}, and ${verifierDecision(anomaly, inspection.events)}.`
}

function resolutionNote(resolutionMs: number) {
  return resolutionMs === 1
    ? 'Your browser reports key times in whole milliseconds.'
    : `Your browser reports key times to ${resolutionMs} ms.`
}

function stepNotes(estimate: QuantizationEstimate | null) {
  if (estimate === null) {
    return []
  }

  if (estimate.step_ms === null) {
    return [
      `Your ${estimate.interval_count} intervals show no common step, so the polling rate cannot be read from this data.`,
    ]
  }

  if (estimate.step_ms === 1) {
    return [
      'Key times fall on whole milliseconds, so a 1000 Hz keyboard and a 1 ms timer look the same here.',
    ]
  }

  return [
    `Your key times come in steps of about ${estimate.step_ms} ms (${hertz(estimate.step_ms)} Hz), from the keyboard polling, the browser frame timer or the system timer; this is an estimate from ${estimate.interval_count} intervals, with a concentration of ${estimate.concentration} out of 1.`,
  ]
}

function overlapNote(overlapCount: number) {
  return overlapCount === 0
    ? 'You always released a key before you pressed the next one.'
    : `You pressed the next key before you released the previous one ${times(overlapCount)}, and the verifier keeps these pairs.`
}

function pairNotes(inspection: Inspection) {
  const countOf = (status: PairStatus) =>
    inspection.pairs.filter((pair) => pair.status === status).length
  const used = countOf('used')
  const missing = countOf('not_in_profile')
  const total = inspection.pairs.length

  if (inspection.source === 'sample') {
    return [`${used} of ${total} key pairs go into your profile.`]
  }

  return [
    `The verifier used ${used} of ${total} key pairs.`,
    ...(missing === 0
      ? []
      : [
          missing === 1
            ? '1 pair was not in your profile, so it did not count.'
            : `${missing} pairs were not in your profile, so they did not count.`,
        ]),
    ...(countOf('too_few_shared_pairs') === 0
      ? []
      : [
          'Too few key pairs were shared with your profile, so the verifier made no score from this check.',
        ]),
  ]
}

export function inspectionNotes(inspection: Inspection) {
  return [
    resolutionNote(inspection.timestamp_resolution_ms),
    ...stepNotes(inspection.quantization),
    overlapNote(inspection.overlaps.length),
    ...inspection.anomalies.map((anomaly) => anomalyNote(anomaly, inspection)),
    ...pairNotes(inspection),
    'The capture ignores a key up without a key down and the repeats of a held key, so they never reach this data.',
  ]
}
