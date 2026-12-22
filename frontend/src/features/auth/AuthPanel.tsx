import type { FormEventHandler, ReactNode } from 'react'
import { Alert } from '../../shared/ui/Alert'
import { Header } from '../../shared/ui/Header'
import styles from './AuthPanel.module.css'

type AuthPanelProps = {
  title: string
  intro: string
  alert?: string
  notice?: string
  onSubmit: FormEventHandler<HTMLFormElement>
  children: ReactNode
  footer: ReactNode
}

export function AuthPanel({
  title,
  intro,
  alert,
  notice,
  onSubmit,
  children,
  footer,
}: AuthPanelProps) {
  return (
    <div className={styles.page}>
      <Header mode="public" />

      <main id="main" className={styles.main}>
        <form className={styles.panel} onSubmit={onSubmit} noValidate>
          <div className={styles.heading}>
            <h1>{title}</h1>
            <p className={styles.intro}>{intro}</p>
          </div>

          {notice && (
            <p role="status" className={styles.notice}>
              {notice}
            </p>
          )}

          {alert && <Alert>{alert}</Alert>}

          {children}

          <hr className={styles.divider} />

          <p className={styles.footer}>{footer}</p>
        </form>
      </main>
    </div>
  )
}
