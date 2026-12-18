import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ScoreTrend } from './ScoreTrend'

describe('ScoreTrend', () => {
  it('draws one check without invalid numbers', () => {
    const { container } = render(
      <ScoreTrend
        points={[
          {
            id: 1,
            created_at: '2026-12-01T10:00:00Z',
            score: 0.5,
            accepted: false,
            tags: [],
            label: 'owner',
          },
        ]}
        threshold={0.7}
        activeTag={null}
        selectedId={1}
        onSelect={() => undefined}
      />,
    )

    expect(container.innerHTML).not.toContain('NaN')
    expect(screen.getByText('Threshold 0.70')).toBeInTheDocument()
  })
})
