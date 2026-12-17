export const stripWidth = 640
export const plotLeft = 144
export const plotRight = 616
export const ticks = [0, 0.25, 0.5, 0.75, 1]

export function xOf(score: number) {
  return plotLeft + score * (plotRight - plotLeft)
}

export function jitter(index: number) {
  return ((index % 5) - 2) * 4
}
