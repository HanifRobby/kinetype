const themes = ['vscode-dark', 'vscode-light', 'catppuccin-mocha', 'catppuccin-latte']
let stored: string | null = null

try {
  stored = localStorage.getItem('kinetype-theme')
} catch {}

const prefersDark = matchMedia('(prefers-color-scheme: dark)').matches

document.documentElement.dataset.theme =
  themes.includes(stored ?? '') ? stored : prefersDark ? 'vscode-dark' : 'vscode-light'
