import { apiRequest } from '../../shared/api/client'
import type { EnrollmentProgress, EnrollmentStep, TypingSubmission } from '../../shared/api/types'

export function fetchNextStep() {
  return apiRequest<EnrollmentStep>('/api/enroll/next')
}

export function submitSample(submission: TypingSubmission) {
  return apiRequest<EnrollmentProgress>('/api/enroll', { method: 'POST', body: submission })
}
