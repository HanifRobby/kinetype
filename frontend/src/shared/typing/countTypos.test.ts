import { describe, expect, it } from 'vitest'
import { countTypos } from './countTypos'

describe('countTypos', () => {
  it('countTypos("teh quick", "the quick") is 2', () => {
    expect(countTypos('teh quick', 'the quick')).toBe(2)
  })

  it('counts missing and extra characters', () => {
    expect(countTypos('', 'abc')).toBe(3)
    expect(countTypos('abcd', 'abc')).toBe(1)
    expect(countTypos('the quick', 'the quick')).toBe(0)
  })
})
