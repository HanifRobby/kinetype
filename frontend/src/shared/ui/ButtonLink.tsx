import type { ComponentProps } from 'react'
import { Link } from 'react-router'
import styles from './Button.module.css'

type ButtonLinkProps = ComponentProps<typeof Link> & {
  variant?: 'primary' | 'secondary' | 'dangerOutline'
}

export function ButtonLink({ variant = 'primary', className, ...rest }: ButtonLinkProps) {
  return (
    <Link
      {...rest}
      className={[styles.button, styles[variant], className].filter(Boolean).join(' ')}
    />
  )
}
