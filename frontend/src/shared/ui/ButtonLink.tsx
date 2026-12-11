import type { ComponentProps } from 'react'
import { Link } from 'react-router'
import styles from './Button.module.css'

export function ButtonLink({ className, ...rest }: ComponentProps<typeof Link>) {
  return (
    <Link
      {...rest}
      className={[styles.button, styles.primary, className].filter(Boolean).join(' ')}
    />
  )
}
