import type { AttemptLabel } from '../api/types'

export function verdictLabel(accepted: boolean, label: AttemptLabel) {
  if (label === 'someone_else') {
    return accepted ? 'Accepted' : 'Rejected'
  }

  return accepted ? 'Verified' : 'Not verified'
}
