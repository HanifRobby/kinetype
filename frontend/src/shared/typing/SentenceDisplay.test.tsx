import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { SentenceDisplay } from './SentenceDisplay'

describe('SentenceDisplay', () => {
  it('marks typed, wrong, current and remaining characters', () => {
    const { container } = render(<SentenceDisplay sentence="the cat" typedText="thx" />)

    expect(screen.getByText('the cat')).toBeInTheDocument()

    const characters = [...container.querySelectorAll('[data-state]')]
    expect(characters.map((character) => character.getAttribute('data-state'))).toEqual([
      'typed',
      'typed',
      'wrong',
      'current',
      'rest',
      'rest',
      'rest',
    ])
  })
})
