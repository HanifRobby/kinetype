import type { Feature, LabParameters } from '../../shared/api/types'

export type NumericParameter = Exclude<keyof LabParameters, 'features'>

export type ParameterField = {
  key: NumericParameter
  label: string
  unit?: string
  min: number
  max: number
  step: number
  explanation: string
}

export const parameterFields: ParameterField[] = [
  {
    key: 'min_shared_pairs',
    label: 'Shared key pairs needed',
    min: 1,
    max: 80,
    step: 1,
    explanation:
      'A check gets no score unless it shares at least this many key pairs with your profile.',
  },
  {
    key: 'distance_clip',
    label: 'Distance cap',
    min: 0.5,
    max: 10,
    step: 0.5,
    explanation:
      'The most one key pair can count as off, so a single odd pair cannot sink the whole score.',
  },
  {
    key: 'mad_epsilon_ms',
    label: 'Spread floor',
    unit: 'ms',
    min: 0.5,
    max: 50,
    step: 0.5,
    explanation:
      'Added to every pair’s usual spread, so very steady pairs do not treat a tiny wobble as a big miss.',
  },
  {
    key: 'threshold_margin',
    label: 'Threshold margin',
    min: 0,
    max: 0.5,
    step: 0.01,
    explanation:
      'How far below your weakest enrollment sentence the threshold sits. More margin accepts more.',
  },
  {
    key: 'fallback_threshold',
    label: 'Fallback threshold',
    min: 0,
    max: 1,
    step: 0.01,
    explanation:
      'The threshold used when fewer than two enrollment sentences can be scored against the rest.',
  },
  {
    key: 'outlier_gap_ms',
    label: 'Pause limit',
    unit: 'ms',
    min: 200,
    max: 5000,
    step: 50,
    explanation: 'A gap longer than this between two keys counts as a pause and is left out.',
  },
]

export const featureFields: Array<{ key: Feature; label: string; explanation: string }> = [
  {
    key: 'down_down',
    label: 'Down to down (DD)',
    explanation: 'Time from pressing one key to pressing the next.',
  },
  {
    key: 'up_down',
    label: 'Up to down (UD)',
    explanation: 'Time from releasing one key to pressing the next.',
  },
  {
    key: 'hold',
    label: 'Hold',
    explanation: 'How long the first key of the pair stays down.',
  },
]
