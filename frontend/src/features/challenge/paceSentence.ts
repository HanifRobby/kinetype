import type { AttemptLabel } from '../../shared/api/types'
import { attemptLabelDisplay } from '../../shared/format/attemptLabelDisplay'

export function paceSentence(ratio: number, label: AttemptLabel = 'owner'): string {
  const display = attemptLabelDisplay[label]

  if (ratio >= 1.15) {
    return `${display.subject} paused about ${Math.round((ratio - 1) * 100)}% longer between keys than you usually do.`
  }

  if (ratio <= 0.87) {
    return `${display.subject} typed about ${Math.round((1 - ratio) * 100)}% faster than you usually do.`
  }

  return display.closePace
}
