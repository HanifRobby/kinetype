import { themes, type ThemeId } from '../theme/themes'
import { useTheme } from '../theme/useTheme'
import styles from './ThemeSelect.module.css'

const groups = [
  { label: 'Dark', options: themes.filter((option) => option.mode === 'dark') },
  { label: 'Light', options: themes.filter((option) => option.mode === 'light') },
]

type ThemeSelectProps = {
  id?: string
  className?: string
}

export function ThemeSelect({ id, className }: ThemeSelectProps) {
  const { theme, chooseTheme } = useTheme()

  return (
    <select
      id={id}
      aria-label={id ? undefined : 'Theme'}
      className={[styles.select, className].filter(Boolean).join(' ')}
      value={theme}
      onChange={(event) => chooseTheme(event.target.value as ThemeId)}
    >
      {groups.map((group) => (
        <optgroup key={group.label} label={group.label}>
          {group.options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  )
}
