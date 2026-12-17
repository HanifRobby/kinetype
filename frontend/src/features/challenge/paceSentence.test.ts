import { describe, expect, it } from 'vitest'
import { paceSentence } from './paceSentence'

describe('paceSentence', () => {
  it('pace sentence for ratio 1.35 says 35% longer', () => {
    expect(paceSentence(1.35)).toBe('You paused about 35% longer between keys than you usually do.')
  })

  it('says faster at or below 0.87', () => {
    expect(paceSentence(0.8)).toBe('You typed about 20% faster than you usually do.')
    expect(paceSentence(0.87)).toBe('You typed about 13% faster than you usually do.')
  })

  it('says close to usual between the limits', () => {
    expect(paceSentence(1.14)).toBe('Your pace was close to usual.')
    expect(paceSentence(0.88)).toBe('Your pace was close to usual.')
  })

  it('says longer at exactly 1.15', () => {
    expect(paceSentence(1.15)).toBe('You paused about 15% longer between keys than you usually do.')
  })

  it('speaks about them for someone else', () => {
    expect(paceSentence(1.35, 'someone_else')).toBe(
      'They paused about 35% longer between keys than you usually do.',
    )
    expect(paceSentence(0.8, 'someone_else')).toBe(
      'They typed about 20% faster than you usually do.',
    )
    expect(paceSentence(1, 'someone_else')).toBe('Their pace was close to yours.')
  })
})
