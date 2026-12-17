import { themes, type ThemeId } from '../theme/themes'
import { useTheme } from '../theme/useTheme'
import styles from './ThemeSelect.module.css'

export function ThemeSelect() {
  const { theme, chooseTheme } = useTheme()

  return (
    <select
      aria-label="Theme"
      className={styles.select}
      value={theme}
      onChange={(event) => chooseTheme(event.target.value as ThemeId)}
    >
      {themes.map((option) => (
        <option key={option.id} value={option.id}>
          {option.label}
        </option>
      ))}
    </select>
  )
}
