import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import './shared/theme/vscode-dark.css'
import './shared/theme/vscode-light.css'
import './shared/theme/catppuccin-mocha.css'
import './shared/theme/catppuccin-latte.css'
import './shared/theme/base.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
