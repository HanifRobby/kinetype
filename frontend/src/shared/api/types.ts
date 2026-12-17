export type SessionStage = 'anonymous' | 'password_ok' | 'verified'

export type SessionView = {
  stage: SessionStage
  username: string | null
  enrolled: boolean
}

export type LoginResult = {
  username: string
  next: 'enroll' | 'challenge'
}

export type KeyEvent = {
  code: string
  key: string
  down: number
  up: number
}

export type TypingSubmission = {
  sentence_id: number
  typed_text: string
  events: KeyEvent[]
}

export type EnrollmentStep = {
  sentence_id: number | null
  text: string | null
  completed: number
  required: number
}

export type EnrollmentProgress = {
  completed: number
  required: number
  profile_ready: boolean
}

export type ChallengeSentence = {
  sentence_id: number
  text: string
  max_typos: number
  attempts_left: number
}

export type PairComparisonView = {
  pair_code: string
  label: string
  you_ms: number
  usual_ms: number
  spread_ms: number
  distance: number
}

export type AttemptResult = {
  id: number
  created_at: string
  score: number
  threshold: number
  accepted: boolean
  shared_pairs: number
  pairs_within_range: number
  pace_ratio: number | null
  pairs: PairComparisonView[]
}

export type ChallengeOutcome = {
  status: 'verified' | 'rejected' | 'locked_out' | 'too_many_typos' | 'not_enough_data'
  attempts_left: number
  result: AttemptResult | null
}

export type ProfileSummary = {
  username: string
  threshold: number
  profile_pairs: number
  enrolled_at: string
  attempts_total: number
  week_checks: number
  week_verified: number
}

export type AttemptSummary = {
  id: number
  created_at: string
  score: number
  accepted: boolean
}

export type Feature = 'down_down' | 'up_down' | 'hold'

export type LabParameters = {
  min_shared_pairs: number
  distance_clip: number
  mad_epsilon_ms: number
  threshold_margin: number
  fallback_threshold: number
  outlier_gap_ms: number
  features: Feature[]
}

export type NumericParameter = Exclude<keyof LabParameters, 'features'>

export type ParameterBounds = {
  min: number
  max: number
  step: number
  whole: boolean
}

export type LabDefaults = {
  parameters: LabParameters
  bounds: Record<NumericParameter, ParameterBounds>
}

export type ThresholdReplay = {
  value: number
  default_value: number
  method: 'leave_one_out' | 'fallback'
  leave_one_out_scores: Array<number | null>
  margin: number
}

export type AttemptReplay = {
  id: number
  created_at: string
  original_score: number
  original_accepted: boolean
  new_score: number | null
  new_accepted: boolean | null
  changed: boolean
}

export type LabReplay = {
  threshold: ThresholdReplay
  attempts: AttemptReplay[]
  older_attempts: number
  missing_samples: number
}
