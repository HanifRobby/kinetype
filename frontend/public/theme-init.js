const themes = ['vscode-dark', 'vscode-light', 'catppuccin-mocha', 'catppuccin-latte']
let stored = null

try {
  stored = localStorage.getItem('kinetype-theme')
} catch {}

const prefersDark = matchMedia('(prefers-color-scheme: dark)').matches
const theme =
  stored && themes.includes(stored) ? stored : prefersDark ? 'vscode-dark' : 'vscode-light'

document.documentElement.dataset.theme = theme
