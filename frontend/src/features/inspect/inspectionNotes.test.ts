import { describe, expect, it } from 'vitest'
import type { Inspection } from '../../shared/api/types'
import { inspectionNotes } from './inspectionNotes'

function inspection(overrides: Partial<Inspection> = {}): Inspection {
  return {
    source: 'attempt',
    id: 1,
    label: null,
    created_at: '2026-12-17T10:00:00Z',
    sentence: 'the cat',
    typed_text: 'the cat',
    events: [],
    overlaps: [],
    down_down_histogram: [],
    up_down_histogram: [],
    quantization: null,
    timestamp_resolution_ms: 0.1,
    gap_limit_ms: 1500,
    anomalies: [],
    pairs: [],
    ...overrides,
  }
}

const usedPair = {
  first_index: 0,
  pair_code: 'KeyT>KeyH',
  label: 't→h',
  down_down_ms: 120,
  status: 'used' as const,
}

describe('inspectionNotes', () => {
  it('names the rate of an estimated step with its confidence', () => {
    const notes = inspectionNotes(
      inspection({ quantization: { step_ms: 8, concentration: 0.95, interval_count: 180 } }),
    )

    expect(notes).toContain(
      'Your key times come in steps of about 8 ms (125 Hz), from the keyboard polling, the browser frame timer or the system timer; this is an estimate from 180 intervals, with a concentration of 0.95 out of 1.',
    )
  })

  it('names 60 Hz frame timing', () => {
    const notes = inspectionNotes(
      inspection({ quantization: { step_ms: 16.67, concentration: 0.9, interval_count: 120 } }),
    )

    expect(notes[1]).toMatch(/^Your key times come in steps of about 16.67 ms \(60 Hz\)/)
  })

  it('says a 1 ms step can be the timer or the keyboard', () => {
    const notes = inspectionNotes(
      inspection({
        quantization: { step_ms: 1, concentration: 1, interval_count: 120 },
        timestamp_resolution_ms: 1,
      }),
    )

    expect(notes).toContain('Your browser reports key times in whole milliseconds.')
    expect(notes).toContain(
      'Key times fall on whole milliseconds, so a 1000 Hz keyboard and a 1 ms timer look the same here.',
    )
  })

  it('says when no step shows in enough intervals', () => {
    const notes = inspectionNotes(
      inspection({ quantization: { step_ms: null, concentration: 0.21, interval_count: 150 } }),
    )

    expect(notes).toContain('Your browser reports key times to 0.1 ms.')
    expect(notes).toContain(
      'Your 150 intervals show no common step, so the polling rate cannot be read from this data.',
    )
  })

  it('says nothing about a step when there are too few intervals', () => {
    expect(inspectionNotes(inspection()).join(' ')).not.toMatch(/step/)
  })

  it('counts rollover and explains each anomaly with the verifier decision from the data', () => {
    const notes = inspectionNotes(
      inspection({
        overlaps: [
          { first_index: 0, second_index: 1, overlap_ms: 12 },
          { first_index: 3, second_index: 4, overlap_ms: 5 },
        ],
        anomalies: [
          { kind: 'zero_hold', event_indices: [2], verifier_skips: false },
          { kind: 'modifier', event_indices: [0, 5], verifier_skips: true },
          { kind: 'backspace', event_indices: [3], verifier_skips: true },
          { kind: 'dead_or_unidentified', event_indices: [4, 6], verifier_skips: false },
          { kind: 'long_pause', event_indices: [7, 9], verifier_skips: true },
        ],
      }),
    )

    expect(notes).toEqual(
      expect.arrayContaining([
        'You pressed the next key before you released the previous one 2 times, and the verifier keeps these pairs.',
        '1 key press has its key up at the same time as its key down (0 ms hold), which a coarse timer or a key up lost when focus left the field can cause, and the verifier still uses it.',
        'You pressed a modifier key 2 times, and the verifier skips every pair with them.',
        'You pressed Backspace 1 time, and the verifier skips every pair with it.',
        '2 keys came as dead or unidentified keys, and the verifier still uses them by key position.',
        '2 pauses were longer than 1500 ms, and the verifier skips the pair across each pause.',
      ]),
    )
  })

  it('takes a skipped dead key from the data', () => {
    const notes = inspectionNotes(
      inspection({
        anomalies: [{ kind: 'dead_or_unidentified', event_indices: [1], verifier_skips: true }],
      }),
    )

    expect(notes).toContain(
      '1 key came as a dead or unidentified key, and the verifier skips every pair with it.',
    )
  })

  it('says how many keys of a kind the verifier skips when it skips only some', () => {
    const events = [
      { code: 'ShiftLeft', key: 'Shift', down: 0, up: 0, hold_ms: 0, verifier_skips: true },
      { code: 'KeyA', key: 'a', down: 100, up: 100, hold_ms: 0, verifier_skips: false },
      { code: 'KeyB', key: 'b', down: 200, up: 260, hold_ms: 60, verifier_skips: false },
    ]
    const notes = inspectionNotes(
      inspection({
        events,
        anomalies: [{ kind: 'zero_hold', event_indices: [0, 1], verifier_skips: false }],
      }),
    )

    expect(notes.find((note) => note.includes('0 ms hold'))).toMatch(
      /, and the verifier skips every pair with 1 of them.$/,
    )
  })

  it('says when keys never overlap', () => {
    expect(inspectionNotes(inspection())).toContain(
      'You always released a key before you pressed the next one.',
    )
  })

  it('counts the pairs the verifier used and those missing from the profile', () => {
    const notes = inspectionNotes(
      inspection({
        pairs: [
          usedPair,
          { ...usedPair, status: 'not_in_profile' },
          { ...usedPair, status: 'excluded_key' },
        ],
      }),
    )

    expect(notes).toContain('The verifier used 1 of 3 key pairs.')
    expect(notes).toContain('1 pair was not in your profile, so it did not count.')
  })

  it('says when too few pairs were shared to make a score', () => {
    const notes = inspectionNotes(
      inspection({ pairs: [{ ...usedPair, status: 'too_few_shared_pairs' }] }),
    )

    expect(notes).toContain(
      'Too few key pairs were shared with your profile, so the verifier made no score from this check.',
    )
  })

  it('says how many pairs of an enrollment sample go into the profile', () => {
    const notes = inspectionNotes(
      inspection({ source: 'sample', pairs: [usedPair, { ...usedPair, status: 'long_pause' }] }),
    )

    expect(notes).toContain('1 of 2 key pairs go into your profile.')
  })
})
