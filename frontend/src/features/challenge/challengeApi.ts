import { apiRequest } from '../../shared/api/client'
import type { ChallengeOutcome, ChallengeSentence, TypingSubmission } from '../../shared/api/types'

export function fetchChallenge() {
  return apiRequest<ChallengeSentence>('/api/challenge')
}

export function submitChallenge(submission: TypingSubmission) {
  return apiRequest<ChallengeOutcome>('/api/challenge', { method: 'POST', body: submission })
}
