import type { ComponentProps, ReactNode } from 'react'
import { Header } from './Header'
import styles from './PageShell.module.css'

type PageShellProps = {
  headerMode: ComponentProps<typeof Header>['mode']
  grid?: boolean
  wide?: boolean
  children: ReactNode
}

export function PageShell({ headerMode, grid = false, wide = false, children }: PageShellProps) {
  return (
    <div className={styles.page}>
      <Header mode={headerMode} />

      <main
        id="main"
        className={[styles.main, grid && styles.grid, wide && styles.mainWide]
          .filter(Boolean)
          .join(' ')}
      >
        <section className={wide ? `${styles.content} ${styles.wide}` : styles.content}>
          {children}
        </section>
      </main>
    </div>
  )
}
