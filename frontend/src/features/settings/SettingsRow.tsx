import type { ReactNode } from 'react'
import styles from './SettingsPage.module.css'

type SettingsRowProps = {
  title: string
  description: string
  htmlFor?: string
  keepInline?: boolean
  control: ReactNode
}

export function SettingsRow({
  title,
  description,
  htmlFor,
  keepInline = false,
  control,
}: SettingsRowProps) {
  return (
    <div className={keepInline ? `${styles.row} ${styles.keepRow}` : styles.row}>
      <div className={styles.rowText}>
        {htmlFor ? (
          <label htmlFor={htmlFor} className={styles.rowTitle}>
            {title}
          </label>
        ) : (
          <strong className={styles.rowTitle}>{title}</strong>
        )}
        <p className={styles.rowDescription}>{description}</p>
      </div>

      <div className={styles.rowControl}>{control}</div>
    </div>
  )
}
