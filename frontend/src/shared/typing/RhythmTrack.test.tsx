import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { RhythmTrack } from './RhythmTrack'

describe('RhythmTrack', () => {
  const events = [
    { code: 'KeyT', key: 't', down: 0, up: 100 },
    { code: 'KeyH', key: 'h', down: 150, up: 220 },
    { code: 'KeyE', key: 'e', down: 300, up: 300 },
  ]

  it('draws one bar per released key', () => {
    const { container } = render(<RhythmTrack events={events} visible />)

    expect(container.querySelectorAll('[data-bar]')).toHaveLength(2)
  })

  it('renders nothing when hidden', () => {
    const { container } = render(<RhythmTrack events={events} visible={false} />)

    expect(container).toBeEmptyDOMElement()
  })
})
