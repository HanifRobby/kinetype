import type { Feature, NumericParameter } from '../../shared/api/types'

export type ParameterField = {
  key: NumericParameter
  label: string
  unit?: string
  explanation: string
}

export const parameterFields: ParameterField[] = [
  {
    key: 'min_shared_pairs',
    label: 'Shared key pairs needed',
    explanation:
      'A check gets no score unless it shares at least this many key pairs with your profile.',
  },
  {
    key: 'distance_clip',
    label: 'Distance cap',
    explanation:
      'The most one key pair can count as off, so a single odd pair cannot sink the whole score.',
  },
  {
    key: 'mad_epsilon_ms',
    label: 'Spread floor',
    unit: 'ms',
    explanation:
      'Added to every pair’s usual spread, so very steady pairs do not treat a tiny wobble as a big miss.',
  },
  {
    key: 'threshold_margin',
    label: 'Threshold margin',
    explanation:
      'How far below your weakest enrollment sentence the threshold sits. More margin accepts more.',
  },
  {
    key: 'fallback_threshold',
    label: 'Fallback threshold',
    explanation:
      'The threshold used when fewer than two enrollment sentences can be scored against the rest.',
  },
  {
    key: 'outlier_gap_ms',
    label: 'Pause limit',
    unit: 'ms',
    explanation: 'A gap longer than this between two keys counts as a pause and is left out.',
  },
  {
    key: 'ratio_tolerance',
    label: 'Ratio tolerance',
    explanation:
      'Gunetti and Picardi only: two times of a key pair count as alike when the slower is at most this many times the faster.',
  },
]

export const featureFields: Record<Feature, { label: string; explanation: string }> = {
  down_down: {
    label: 'Down to down (DD)',
    explanation: 'Time from pressing one key to pressing the next.',
  },
  up_down: {
    label: 'Up to down (UD)',
    explanation: 'Time from releasing one key to pressing the next.',
  },
  hold: {
    label: 'Hold',
    explanation: 'How long the first key of the pair stays down.',
  },
}
