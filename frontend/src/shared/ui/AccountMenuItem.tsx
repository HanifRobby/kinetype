import type { ComponentProps } from 'react'
import styles from './AccountMenu.module.css'

export function AccountMenuItem({ children, ...props }: ComponentProps<'button'>) {
  return (
    <button type="button" role="menuitem" tabIndex={-1} className={styles.item} {...props}>
      {children}
    </button>
  )
}
