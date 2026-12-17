import { describe, expect, it } from 'vitest'
import { keyLabel, niceTickStep, ticksFor } from './chartScale'

describe('chartScale', () => {
  it('picks the smallest tick step that leaves room for a label', () => {
    expect(niceTickStep(0.1)).toBe(1000)
    expect(niceTickStep(1)).toBe(100)
    expect(niceTickStep(0.00001)).toBe(10000)
  })

  it('places ticks on whole steps inside the range', () => {
    expect(ticksFor(-30, 120, 50)).toEqual([0, 50, 100])
  })

  it('shows space as a visible symbol', () => {
    expect(keyLabel(' ')).toBe('␣')
    expect(keyLabel('Shift')).toBe('Shift')
  })
})
