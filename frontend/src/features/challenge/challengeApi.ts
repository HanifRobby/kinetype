import { apiRequest } from '../../shared/api/client'
import type {
  ChallengeOutcome,
  ChallengeSentence,
  SomeoneElseOutcome,
  SomeoneElseSentence,
  TypingSubmission,
} from '../../shared/api/types'

export function fetchChallenge() {
  return apiRequest<ChallengeSentence>('/api/challenge')
}

export function submitChallenge(submission: TypingSubmission) {
  return apiRequest<ChallengeOutcome>('/api/challenge', { method: 'POST', body: submission })
}

export function fetchSomeoneElseSentence() {
  return apiRequest<SomeoneElseSentence>('/api/someone-else')
}

export function submitSomeoneElse(submission: TypingSubmission) {
  return apiRequest<SomeoneElseOutcome>('/api/someone-else', { method: 'POST', body: submission })
}
