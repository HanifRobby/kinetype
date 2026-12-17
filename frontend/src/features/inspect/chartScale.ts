const tickSteps = [1, 2, 5, 10, 20, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000]
const minimumTickGapPx = 72

export function niceTickStep(pixelsPerMs: number) {
  return tickSteps.find((step) => step * pixelsPerMs >= minimumTickGapPx) ?? tickSteps.at(-1)!
}

export function ticksFor(startMs: number, endMs: number, step: number) {
  const ticks = []
  for (let tick = Math.ceil(startMs / step) * step; tick <= endMs; tick += step) {
    ticks.push(tick || 0)
  }
  return ticks
}

export function keyLabel(key: string) {
  return key === ' ' ? '␣' : key
}
