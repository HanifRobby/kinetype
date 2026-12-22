import type { MouseEvent } from 'react'
import styles from './SkipLink.module.css'

function focusMain(event: MouseEvent<HTMLAnchorElement>) {
  const main = document.querySelector('main')
  if (!(main instanceof HTMLElement)) {
    return
  }

  event.preventDefault()
  if (!main.hasAttribute('tabindex')) {
    main.tabIndex = -1
  }
  main.focus()
}

export function SkipLink() {
  return (
    <a href="#main" className={styles.skipLink} onClick={focusMain}>
      Skip to the content
    </a>
  )
}
