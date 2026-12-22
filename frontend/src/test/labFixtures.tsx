import { render } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { vi } from 'vitest'
import { LabPage } from '../features/lab/LabPage'
import type {
  AttemptReplay,
  LabParameters,
  LabReplay,
  MethodName,
  MethodReplay,
} from '../shared/api/types'
import { SessionProvider } from '../shared/session/SessionProvider'
import { jsonResponse } from './stubApi'

export const labDefaults: LabParameters = {
  min_shared_pairs: 10,
  distance_clip: 3,
  mad_epsilon_ms: 5,
  threshold_margin: 0.05,
  fallback_threshold: 0.6,
  outlier_gap_ms: 1500,
  ratio_tolerance: 1.25,
  features: ['down_down', 'up_down', 'hold'],
  methods: ['median_mad', 'scaled_manhattan', 'gunetti_picardi'],
  learn_from_verified: false,
  poison_attempt_id: null,
}

export const labBounds = {
  min_shared_pairs: { min: 1, max: 80, step: 1, whole: true },
  distance_clip: { min: 0.5, max: 10, step: 0.5, whole: false },
  mad_epsilon_ms: { min: 0.5, max: 50, step: 0.5, whole: false },
  threshold_margin: { min: 0, max: 0.5, step: 0.01, whole: false },
  fallback_threshold: { min: 0, max: 1, step: 0.01, whole: false },
  outlier_gap_ms: { min: 200, max: 5000, step: 50, whole: false },
  ratio_tolerance: { min: 1.05, max: 3, step: 0.05, whole: false },
}

export function replayedAttempt(
  id: number,
  score: number,
  newScore: number | null,
  label: AttemptReplay['label'] = 'owner',
): AttemptReplay {
  const newAccepted = newScore === null ? null : newScore >= 0.6
  return {
    id,
    created_at: `2026-12-1${id}T09:30:00Z`,
    original_score: score,
    original_accepted: score >= 0.67,
    label,
    new_score: newScore,
    new_accepted: newAccepted,
    changed: newAccepted !== score >= 0.67,
  }
}

export function methodReplay(
  name: MethodName,
  threshold: number,
  scores: Record<number, number | null>,
  baseline?: MethodReplay,
): MethodReplay {
  const attempts = Object.entries(scores).map(([id, score]) => ({
    id: Number(id),
    score,
    accepted: score === null ? null : score >= threshold,
  }))
  const baselineDecisions = new Map(baseline?.attempts.map((item) => [item.id, item.accepted]))

  return {
    name,
    threshold: {
      value: threshold,
      method: 'leave_one_out',
      leave_one_out_scores: [0.7, 0.75, 0.8, 0.85, 0.9],
      margin: 0.05,
    },
    attempts,
    disagreements: baseline
      ? attempts
          .filter((item) => item.accepted !== baselineDecisions.get(item.id))
          .map((item) => item.id)
      : [],
  }
}

const medianMad = methodReplay('median_mad', 0.6, { 3: 0.85, 2: 0.64, 1: null })

export const labReplay: LabReplay = {
  threshold: {
    value: 0.6,
    default_value: 0.67,
    method: 'leave_one_out',
    leave_one_out_scores: [0.72, 0.65, 0.8, 0.77, 0.9],
    margin: 0.05,
  },
  attempts: [
    replayedAttempt(3, 0.82, 0.85),
    replayedAttempt(2, 0.63, 0.64),
    replayedAttempt(1, 0.3, null),
  ],
  methods: [
    medianMad,
    methodReplay('scaled_manhattan', 0.4, { 3: 0.55, 2: 0.42, 1: 0.2 }, medianMad),
    methodReplay('gunetti_picardi', 0.7, { 3: 0.8, 2: 0.66, 1: 0.5 }, medianMad),
  ],
  older_attempts: 0,
  missing_samples: 0,
  beyond_limit: 0,
  adaptive: null,
  poison: null,
}

export function renderLab(replayed: LabReplay = labReplay) {
  const fetchMock = vi.fn(async (path: string, _init?: RequestInit) => {
    if (path === '/api/session') {
      return jsonResponse({ stage: 'verified', username: 'ana', enrolled: true })
    }

    if (path === '/api/lab/defaults') {
      return jsonResponse({ parameters: labDefaults, bounds: labBounds })
    }

    return jsonResponse(replayed)
  })
  vi.stubGlobal('fetch', fetchMock)

  render(
    <MemoryRouter initialEntries={['/lab']}>
      <SessionProvider>
        <Routes>
          <Route path="/lab" element={<LabPage />} />
        </Routes>
      </SessionProvider>
    </MemoryRouter>,
  )

  return fetchMock
}

export function replayBodies(fetchMock: ReturnType<typeof renderLab>) {
  return fetchMock.mock.calls
    .filter(([path]) => path === '/api/lab/replay')
    .map(([, init]) => JSON.parse(String(init?.body)) as LabParameters)
}
