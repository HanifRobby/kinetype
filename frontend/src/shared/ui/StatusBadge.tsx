import type { ReactNode } from 'react'
import styles from './StatusBadge.module.css'

type StatusBadgeProps = {
  tone: 'success' | 'danger' | 'neutral'
  children: ReactNode
}

export function StatusBadge({ tone, children }: StatusBadgeProps) {
  return <span className={`${styles.badge} ${styles[tone]}`}>{children}</span>
}
