import type { AttemptLabel } from '../../shared/api/types'

export function paceSentence(ratio: number, label: AttemptLabel = 'owner'): string {
  const someoneElse = label === 'someone_else'

  if (ratio >= 1.15) {
    return `${someoneElse ? 'They' : 'You'} paused about ${Math.round((ratio - 1) * 100)}% longer between keys than you usually do.`
  }

  if (ratio <= 0.87) {
    return `${someoneElse ? 'They' : 'You'} typed about ${Math.round((1 - ratio) * 100)}% faster than you usually do.`
  }

  return someoneElse ? 'Their pace was close to yours.' : 'Your pace was close to usual.'
}
