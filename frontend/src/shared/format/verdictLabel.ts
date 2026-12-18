import type { AttemptLabel } from '../api/types'
import { attemptLabelDisplay } from './attemptLabelDisplay'

export function verdictLabel(accepted: boolean, label: AttemptLabel) {
  const display = attemptLabelDisplay[label]
  return accepted ? display.acceptedBadge : display.rejectedBadge
}
