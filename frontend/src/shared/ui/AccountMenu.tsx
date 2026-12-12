import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router'
import { useRebuildProfile } from '../session/useRebuildProfile'
import { useSession } from '../session/useSession'
import styles from './AccountMenu.module.css'
import { Alert } from './Alert'
import { genericErrorMessage } from './messages'

const iconProps = {
  width: 16,
  height: 16,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const

export function AccountMenu() {
  const { session, signOut } = useSession()
  const { rebuild, pending: rebuildPending, failed: rebuildFailed } = useRebuildProfile()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const focusLastOnOpen = useRef(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const username = session.username ?? ''
  const verified = session.stage === 'verified'

  useEffect(() => {
    if (!open) {
      return
    }

    const items = menuItems()
    items[focusLastOnOpen.current ? items.length - 1 : 0]?.focus()
    focusLastOnOpen.current = false

    function closeOnOutsideClick(event: MouseEvent) {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }

    document.addEventListener('mousedown', closeOnOutsideClick)
    return () => document.removeEventListener('mousedown', closeOnOutsideClick)
  }, [open])

  function menuItems() {
    return Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ??
        [],
    )
  }

  function moveFocus(step: number) {
    const items = menuItems()
    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement)
    items[(currentIndex + step + items.length) % items.length]?.focus()
  }

  function handleMenuKeyDown(event: KeyboardEvent) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      moveFocus(event.key === 'ArrowDown' ? 1 : -1)
    } else if (event.key === 'Escape') {
      setOpen(false)
      triggerRef.current?.focus()
    } else if (event.key === 'Tab') {
      setOpen(false)
    }
  }

  function handleTriggerKeyDown(event: KeyboardEvent) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      focusLastOnOpen.current = event.key === 'ArrowUp'
      setOpen(true)
    }
  }

  function goToProfile() {
    setOpen(false)
    triggerRef.current?.focus()
    navigate('/profile')
  }

  async function signOutAndLeave() {
    setOpen(false)
    await signOut()
    navigate('/')
  }

  return (
    <div ref={containerRef} className={styles.container}>
      <button
        ref={triggerRef}
        type="button"
        className={styles.trigger}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account menu for ${username}`}
        onClick={() => setOpen(!open)}
        onKeyDown={handleTriggerKeyDown}
      >
        <span className={styles.avatar}>{username.charAt(0).toUpperCase()}</span>
        <svg {...iconProps} className={styles.chevron}>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Account"
          className={styles.menu}
          onKeyDown={handleMenuKeyDown}
        >
          <div role="none" className={styles.identity}>
            <span className={styles.username}>{username}</span>
          </div>

          {verified && (
            <button
              type="button"
              role="menuitem"
              tabIndex={-1}
              className={styles.item}
              onClick={goToProfile}
            >
              <svg {...iconProps}>
                <circle cx="12" cy="8" r="4" />
                <path d="M4 21a8 8 0 0 1 16 0" />
              </svg>
              Your profile
            </button>
          )}

          {verified && (
            <button
              type="button"
              role="menuitem"
              tabIndex={-1}
              className={styles.item}
              disabled={rebuildPending}
              onClick={() => void rebuild()}
            >
              <svg {...iconProps}>
                <path d="M3 12a9 9 0 0 1 15-6.7L21 8" />
                <path d="M21 3v5h-5" />
                <path d="M21 12a9 9 0 0 1-15 6.7L3 16" />
                <path d="M3 21v-5h5" />
              </svg>
              Rebuild typing profile
            </button>
          )}

          {rebuildFailed && (
            <div role="none">
              <Alert>{genericErrorMessage}</Alert>
            </div>
          )}

          <button type="button" role="menuitem" tabIndex={-1} className={styles.item} disabled>
            <svg {...iconProps}>
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
            </svg>
            Settings
            <span className={styles.soon}>Soon</span>
          </button>

          <div role="separator" className={styles.separator} />

          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            className={styles.item}
            onClick={() => void signOutAndLeave()}
          >
            <svg {...iconProps}>
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <path d="m16 17 5-5-5-5" />
              <path d="M21 12H9" />
            </svg>
            Sign out
          </button>
        </div>
      )}
    </div>
  )
}
