import type { ComponentProps, ReactNode } from 'react'
import { Header } from './Header'
import styles from './PageShell.module.css'

type PageShellProps = {
  headerMode: ComponentProps<typeof Header>['mode']
  grid?: boolean
  children: ReactNode
}

export function PageShell({ headerMode, grid = false, children }: PageShellProps) {
  return (
    <div className={styles.page}>
      <Header mode={headerMode} />

      <main className={grid ? `${styles.main} ${styles.grid}` : styles.main}>
        <section className={styles.content}>{children}</section>
      </main>
    </div>
  )
}
