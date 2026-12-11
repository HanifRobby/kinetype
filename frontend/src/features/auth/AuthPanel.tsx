import type { FormEventHandler, ReactNode } from 'react'
import { Header } from '../../shared/ui/Header'
import styles from './AuthPanel.module.css'

type AuthPanelProps = {
  title: string
  intro: string
  alert?: string
  onSubmit: FormEventHandler<HTMLFormElement>
  children: ReactNode
  footer: ReactNode
}

export function AuthPanel({ title, intro, alert, onSubmit, children, footer }: AuthPanelProps) {
  return (
    <div className={styles.page}>
      <Header mode="public" />

      <main className={styles.main}>
        <form className={styles.panel} onSubmit={onSubmit}>
          <div className={styles.heading}>
            <h1>{title}</h1>
            <p className={styles.intro}>{intro}</p>
          </div>

          {alert && (
            <p role="alert" className={styles.alert}>
              {alert}
            </p>
          )}

          {children}

          <hr className={styles.divider} />

          <p className={styles.footer}>{footer}</p>
        </form>
      </main>
    </div>
  )
}
