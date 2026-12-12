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
