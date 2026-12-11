import { apiRequest } from '../../shared/api/client'
import type {
  AttemptResult,
  ChallengeOutcome,
  ChallengeSentence,
  TypingSubmission,
} from '../../shared/api/types'

export function fetchChallenge() {
  return apiRequest<ChallengeSentence>('/api/challenge')
}

export function submitChallenge(submission: TypingSubmission) {
  return apiRequest<ChallengeOutcome>('/api/challenge', { method: 'POST', body: submission })
}

export function fetchAttempt(attemptId: string) {
  return apiRequest<AttemptResult>(`/api/attempts/${attemptId}`)
}
