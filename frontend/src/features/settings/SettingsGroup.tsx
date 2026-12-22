import { useId, type ReactNode } from 'react'
import styles from './SettingsPage.module.css'

type SettingsGroupProps = {
  title: string
  children: ReactNode
}

export function SettingsGroup({ title, children }: SettingsGroupProps) {
  const headingId = useId()

  return (
    <section className={styles.group} aria-labelledby={headingId}>
      <h2 id={headingId} className={styles.groupTitle}>
        {title}
      </h2>

      <div className={styles.rows}>{children}</div>
    </section>
  )
}
