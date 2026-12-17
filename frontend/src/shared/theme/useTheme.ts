import { useState } from 'react'
import { applyTheme, currentTheme, type ThemeId } from './themes'

export function useTheme() {
  const [theme, setTheme] = useState(currentTheme)

  function chooseTheme(id: ThemeId) {
    applyTheme(id)
    setTheme(id)
  }

  return { theme, chooseTheme }
}
