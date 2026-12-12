export function paceSentence(ratio: number): string {
  if (ratio >= 1.15) {
    return `You paused about ${Math.round((ratio - 1) * 100)}% longer between keys than you usually do.`
  }

  if (ratio <= 0.87) {
    return `You typed about ${Math.round((1 - ratio) * 100)}% faster than you usually do.`
  }

  return 'Your pace was close to usual.'
}
