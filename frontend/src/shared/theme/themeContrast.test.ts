import { describe, expect, it } from 'vitest'
import { contrastRatio } from './contrast'

const sources = import.meta.glob<string>('./?*.css', {
  query: '?raw',
  import: 'default',
  eager: true,
})

const themeIds = ['vscode-dark', 'vscode-light', 'catppuccin-mocha', 'catppuccin-latte']

function readTokens(themeId: string) {
  const source = sources[`./${themeId}.css`]

  return Object.fromEntries(
    [...source.matchAll(/--([a-z-]+):\s*(#[0-9a-f]{6})\s*;/g)].map(([, name, value]) => [
      name,
      value,
    ]),
  )
}

const surfaces = ['surface', 'surface-raised', 'surface-card', 'surface-sunken']

const textPairs: [string, string[]][] = [
  ['ink', [...surfaces, 'accent-soft']],
  ['ink-strong', [...surfaces, 'accent-soft']],
  ['ink-muted', [...surfaces, 'accent-soft']],
  ['accent-ink', [...surfaces, 'accent-soft']],
  ['profile', [...surfaces, 'profile-soft']],
  ['success', [...surfaces, 'success-soft']],
  ['danger', [...surfaces, 'danger-soft']],
  ['on-accent', ['accent', 'accent-hover']],
  ['on-danger', ['danger']],
]

const interfacePairs: [string, string[]][] = [
  ['line-control', surfaces],
  ['accent', ['surface', 'surface-raised', 'surface-card']],
  ['accent-ink', ['surface-sunken']],
  ['ink', ['surface-sunken']],
  ['success', ['surface-sunken']],
  ['danger', ['surface-sunken']],
  ['profile', ['profile-soft']],
]

function failingPairs(
  tokens: Record<string, string>,
  pairs: [string, string[]][],
  minimum: number,
) {
  return pairs.flatMap(([foreground, backgrounds]) =>
    backgrounds
      .map((background) => ({
        pair: `${foreground} on ${background}`,
        ratio: contrastRatio(tokens[foreground], tokens[background]),
      }))
      .filter(({ ratio }) => !(ratio >= minimum))
      .map(({ pair, ratio }) => `${pair} = ${ratio.toFixed(2)}`),
  )
}

describe.each(themeIds)('%s', (themeId) => {
  const tokens = readTokens(themeId)

  it('defines the same tokens as the default theme', () => {
    expect(Object.keys(tokens).sort()).toEqual(Object.keys(readTokens('vscode-dark')).sort())
  })

  it('keeps text pairs at 4.5:1 or more', () => {
    expect(failingPairs(tokens, textPairs, 4.5)).toEqual([])
  })

  it('keeps interface pairs at 3:1 or more', () => {
    expect(failingPairs(tokens, interfacePairs, 3)).toEqual([])
  })
})
