import { afterEach, describe, expect, it, vi } from 'vitest'
import indexHtml from '../../../index.html?raw'
import themeScript from '../../../public/theme-init.js?raw'
import { applyTheme, resolveTheme, themes, themeStorageKey, type ThemeId } from './themes'

const resolveCases: [string, string | null, boolean, ThemeId][] = [
  ['follows a dark system when nothing is stored', null, true, 'vscode-dark'],
  ['follows a light system when nothing is stored', null, false, 'vscode-light'],
  ['keeps a stored theme over a dark system', 'catppuccin-latte', true, 'catppuccin-latte'],
  ['keeps a stored theme over a light system', 'catppuccin-mocha', false, 'catppuccin-mocha'],
  ['ignores an unknown stored value on a dark system', 'solarized', true, 'vscode-dark'],
  ['ignores an unknown stored value on a light system', 'solarized', false, 'vscode-light'],
]

function stubMatchMedia(prefersDark: boolean) {
  vi.stubGlobal('matchMedia', () => ({ matches: prefersDark }))
}

function runThemeScript() {
  new Function(themeScript)()
}

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  delete document.documentElement.dataset.theme
})

describe('themes', () => {
  it('assigns dark or light mode to every theme', () => {
    expect(themes.map((theme) => ({ id: theme.id, mode: theme.mode }))).toEqual([
      { id: 'vscode-dark', mode: 'dark' },
      { id: 'vscode-light', mode: 'light' },
      { id: 'catppuccin-mocha', mode: 'dark' },
      { id: 'catppuccin-latte', mode: 'light' },
    ])
  })
})

describe('resolveTheme', () => {
  it.each(resolveCases)('%s', (_name, stored, prefersDark, expected) => {
    expect(resolveTheme(stored, prefersDark)).toBe(expected)
  })
})

describe('theme script', () => {
  it('blocks the page until the theme is set', () => {
    expect(indexHtml).toContain('<script src="/theme-init.js"></script>')
    expect(indexHtml.indexOf('/theme-init.js')).toBeLessThan(indexHtml.indexOf('<body>'))
  })

  it.each(resolveCases)('%s', (_name, stored, prefersDark, expected) => {
    stubMatchMedia(prefersDark)

    if (stored) {
      localStorage.setItem(themeStorageKey, stored)
    }

    runThemeScript()

    expect(document.documentElement.dataset.theme).toBe(expected)
  })

  it('still sets the theme when storage is blocked', () => {
    stubMatchMedia(true)
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })

    runThemeScript()

    expect(document.documentElement.dataset.theme).toBe('vscode-dark')
  })
})

describe('applyTheme', () => {
  it('sets the theme on the page and stores it', () => {
    applyTheme('catppuccin-mocha')

    expect(document.documentElement.dataset.theme).toBe('catppuccin-mocha')
    expect(localStorage.getItem(themeStorageKey)).toBe('catppuccin-mocha')
  })

  it('still sets the theme when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })

    applyTheme('vscode-light')

    expect(document.documentElement.dataset.theme).toBe('vscode-light')
  })
})
