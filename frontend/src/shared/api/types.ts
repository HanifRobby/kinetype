export type SessionStage = 'anonymous' | 'password_ok' | 'verified'

export type SessionView = {
  stage: SessionStage
  username: string | null
  enrolled: boolean
  registration_requires_invite: boolean
  public: boolean
  consent_required: boolean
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

export type AttemptLabel = 'owner' | 'someone_else'

export type IssuedSentence = {
  sentence_id: number
  text: string
  max_typos: number
}

export type ChallengeSentence = IssuedSentence & {
  attempts_left: number
  wait_seconds: number
}

export type Verdict = 'accepted' | 'rejected' | 'too_many_typos' | 'not_enough_data'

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
  label: AttemptLabel
  shared_pairs: number
  pairs_within_range: number
  pace_ratio: number | null
  pairs: PairComparisonView[]
}

export type ChallengeOutcome = {
  status: 'verified' | 'rejected' | 'locked_out' | 'too_many_typos' | 'not_enough_data'
  attempts_left: number
  wait_seconds: number
  attempt_id: number | null
  result: AttemptResult | null
}

export type SomeoneElseSentence = IssuedSentence

export type SomeoneElseOutcome = {
  status: Verdict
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
  history_limit: number
}

export type AttemptSummary = {
  id: number
  created_at: string
  score: number
  accepted: boolean
  tags: string[]
  label: AttemptLabel
}

export type Feature = 'down_down' | 'up_down' | 'hold'

export type MethodName = 'median_mad' | 'scaled_manhattan' | 'gunetti_picardi'

export type LabParameters = {
  min_shared_pairs: number
  distance_clip: number
  mad_epsilon_ms: number
  threshold_margin: number
  fallback_threshold: number
  outlier_gap_ms: number
  ratio_tolerance: number
  features: Feature[]
  methods: MethodName[]
  learn_from_verified: boolean
  poison_attempt_id: number | null
}

export type NumericParameter = Exclude<
  keyof LabParameters,
  'features' | 'methods' | 'learn_from_verified' | 'poison_attempt_id'
>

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

export type MethodThreshold = {
  value: number
  method: 'leave_one_out' | 'fallback'
  leave_one_out_scores: Array<number | null>
  margin: number
}

export type ThresholdReplay = MethodThreshold & {
  default_value: number
}

export type MethodAttempt = {
  id: number
  score: number | null
  accepted: boolean | null
}

export type MethodReplay = {
  name: MethodName
  threshold: MethodThreshold
  attempts: MethodAttempt[]
  disagreements: number[]
}

export type AttemptReplay = {
  id: number
  created_at: string
  original_score: number
  original_accepted: boolean
  label: AttemptLabel
  new_score: number | null
  new_accepted: boolean | null
  changed: boolean
}

export type AdaptiveStepReplay = {
  attempt_id: number
  created_at: string
  original_score: number
  new_score: number | null
  threshold_before: number
  threshold_after: number
  learned: boolean
}

export type AdaptiveReplaySummary = {
  initial_threshold: number
  final_threshold: number
  learned_count: number
  steps: AdaptiveStepReplay[]
}

export type PoisonedLaterCheck = {
  attempt_id: number
  created_at: string
  label: AttemptLabel
  clean_score: number | null
  clean_accepted: boolean | null
  poisoned_score: number | null
  poisoned_accepted: boolean | null
  score_delta: number | null
  decision_flipped: boolean
}

export type PoisonReplaySummary = {
  poison_attempt_id: number
  poison_created_at: string
  original_score: number
  threshold_before: number
  threshold_after: number
  threshold_delta: number
  later_checks: PoisonedLaterCheck[]
}

export type LabReplay = {
  threshold: ThresholdReplay
  attempts: AttemptReplay[]
  methods: MethodReplay[]
  older_attempts: number
  missing_samples: number
  beyond_limit: number
  adaptive: AdaptiveReplaySummary | null
  poison: PoisonReplaySummary | null
}

export type ProfileChangeView = {
  id: number
  attempt_id: number
  created_at: string
  threshold_before: number
  threshold_after: number
  sentence: string
}

export type AdaptiveProfileState = {
  learn_from_verified: boolean
  window_size: number
  enrollment_count: number
  learned_count: number
  active_count: number
  current_threshold: number
  profile_pairs: number
  changes: ProfileChangeView[]
}

export type InspectedEvent = KeyEvent & {
  hold_ms: number
  verifier_skips: boolean
}

export type Overlap = {
  first_index: number
  second_index: number
  overlap_ms: number
}

export type HistogramBin = {
  start_ms: number
  count: number
}

export type AnomalyKind =
  'zero_hold' | 'modifier' | 'backspace' | 'dead_or_unidentified' | 'long_pause'

export type Anomaly = {
  kind: AnomalyKind
  event_indices: number[]
  verifier_skips: boolean
}

export type PairStatus =
  'used' | 'not_in_profile' | 'too_few_shared_pairs' | 'excluded_key' | 'long_pause'

export type QuantizationEstimate = {
  step_ms: number | null
  concentration: number
  interval_count: number
}

export type InspectedPair = {
  first_index: number
  pair_code: string
  label: string
  down_down_ms: number
  status: PairStatus
}

export type Inspection = {
  source: 'attempt' | 'sample'
  id: number
  label: AttemptLabel | null
  created_at: string
  sentence: string
  typed_text: string
  events: InspectedEvent[]
  overlaps: Overlap[]
  down_down_histogram: HistogramBin[]
  up_down_histogram: HistogramBin[]
  quantization: QuantizationEstimate | null
  timestamp_resolution_ms: number
  gap_limit_ms: number
  anomalies: Anomaly[]
  pairs: InspectedPair[]
}

export type SampleSummary = {
  id: number
  created_at: string
  sentence: string
  key_count: number
}
