export const themes = [
  { id: 'vscode-dark', label: 'VS Code Dark Modern' },
  { id: 'vscode-light', label: 'VS Code Light Modern' },
  { id: 'catppuccin-mocha', label: 'Catppuccin Mocha' },
  { id: 'catppuccin-latte', label: 'Catppuccin Latte' },
] as const

export type ThemeId = (typeof themes)[number]['id']

export const themeStorageKey = 'kinetype-theme'

function isThemeId(value: string | null): value is ThemeId {
  return themes.some((theme) => theme.id === value)
}

export function resolveTheme(stored: string | null, prefersDark: boolean): ThemeId {
  if (isThemeId(stored)) {
    return stored
  }

  return prefersDark ? 'vscode-dark' : 'vscode-light'
}

export function currentTheme(): ThemeId {
  const applied = document.documentElement.dataset.theme ?? null

  return isThemeId(applied) ? applied : 'vscode-dark'
}

export function applyTheme(id: ThemeId) {
  document.documentElement.dataset.theme = id

  try {
    localStorage.setItem(themeStorageKey, id)
  } catch {
    return
  }
}
