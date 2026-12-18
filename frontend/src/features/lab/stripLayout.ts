export const stripWidth = 640
export const plotLeft = 144
export const plotRight = 616
export const ticks = [0, 0.25, 0.5, 0.75, 1]

export function xOf(score: number, left = plotLeft, right = plotRight) {
  return left + score * (right - left)
}

export function jitter(index: number, spread = 4) {
  return ((index % 5) - 2) * spread
}
