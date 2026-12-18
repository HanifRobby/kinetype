import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router'
import { useRebuildProfile } from '../session/useRebuildProfile'
import { useSession } from '../session/useSession'
import styles from './AccountMenu.module.css'
import { AccountMenuItem } from './AccountMenuItem'
import { Alert } from './Alert'
import { genericErrorMessage } from './messages'
import { ProfileBuiltOn } from './ProfileBuiltOn'
import { themes } from '../theme/themes'
import { useTheme } from '../theme/useTheme'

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

type FocusTarget = (count: number, currentIndex: number) => number

const focusTargets: Record<string, FocusTarget> = {
  ArrowDown: (count, currentIndex) => (currentIndex + 1) % count,
  ArrowUp: (count, currentIndex) => (currentIndex - 1 + count) % count,
  Home: () => 0,
  End: (count) => count - 1,
}

export function AccountMenu() {
  const { session, verified, signOut } = useSession()
  const { rebuild, pending: rebuildPending, failed: rebuildFailed } = useRebuildProfile()
  const navigate = useNavigate()
  const { theme, chooseTheme } = useTheme()
  const [open, setOpen] = useState(false)
  const focusLastOnOpen = useRef(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuId = useId()
  const triggerId = useId()
  const themeLabelId = useId()
  const username = session.username ?? ''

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
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]:not(:disabled)') ??
        [],
    )
  }

  function focusItem(target: FocusTarget) {
    const items = menuItems()
    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement)
    items[target(items.length, currentIndex)]?.focus()
  }

  function closeAndFocusTrigger() {
    setOpen(false)
    triggerRef.current?.focus()
  }

  function handleMenuKeyDown(event: KeyboardEvent) {
    const target = focusTargets[event.key]

    if (target) {
      event.preventDefault()
      focusItem(target)
    } else if (event.key === 'Escape' || event.key === 'Tab') {
      closeAndFocusTrigger()
    }
  }

  function handleTriggerKeyDown(event: KeyboardEvent) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      focusLastOnOpen.current = event.key === 'ArrowUp'
      setOpen(true)
    }
  }

  function rebuildUnlessPending() {
    if (!rebuildPending) {
      void rebuild()
    }
  }

  function goTo(path: string) {
    closeAndFocusTrigger()
    navigate(path)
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
        id={triggerId}
        type="button"
        className={styles.trigger}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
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
        <div className={styles.popover}>
          <div className={styles.identity}>
            <span className={styles.username}>{username}</span>
            {verified && <ProfileBuiltOn />}
          </div>

          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-labelledby={triggerId}
            className={styles.menu}
            onKeyDown={handleMenuKeyDown}
          >
            {verified && (
              <AccountMenuItem onClick={() => goTo('/profile')}>
                <svg {...iconProps}>
                  <circle cx="12" cy="8" r="4" />
                  <path d="M4 21a8 8 0 0 1 16 0" />
                </svg>
                Your profile
              </AccountMenuItem>
            )}

            {verified && (
              <AccountMenuItem aria-disabled={rebuildPending} onClick={rebuildUnlessPending}>
                <svg {...iconProps}>
                  <path d="M3 12a9 9 0 0 1 15-6.7L21 8" />
                  <path d="M21 3v5h-5" />
                  <path d="M21 12a9 9 0 0 1-15 6.7L3 16" />
                  <path d="M3 21v-5h5" />
                </svg>
                Rebuild typing profile
              </AccountMenuItem>
            )}

            {verified && (
              <AccountMenuItem onClick={() => goTo('/lab')}>
                <svg {...iconProps}>
                  <path d="M10 2v7.527a2 2 0 0 1-.211.896L4.72 20.55a1 1 0 0 0 .9 1.45h12.76a1 1 0 0 0 .9-1.45l-5.069-10.127A2 2 0 0 1 14 9.527V2" />
                  <path d="M8.5 2h7" />
                  <path d="M7 16h10" />
                </svg>
                Verifier lab
              </AccountMenuItem>
            )}

            <div role="separator" className={styles.separator} />

            <div role="group" aria-labelledby={themeLabelId}>
              <span id={themeLabelId} className={styles.groupLabel}>
                Theme
              </span>

              {themes.map((option) => (
                <AccountMenuItem
                  key={option.id}
                  role="menuitemradio"
                  aria-checked={option.id === theme}
                  onClick={() => chooseTheme(option.id)}
                >
                  {option.label}
                  {option.id === theme && (
                    <svg {...iconProps} className={styles.check}>
                      <path d="M20 6 9 17l-5-5" />
                    </svg>
                  )}
                </AccountMenuItem>
              ))}
            </div>

            <div role="separator" className={styles.separator} />

            <AccountMenuItem onClick={() => void signOutAndLeave()}>
              <svg {...iconProps}>
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <path d="m16 17 5-5-5-5" />
                <path d="M21 12H9" />
              </svg>
              Sign out
            </AccountMenuItem>
          </div>

          {rebuildFailed && <Alert>{genericErrorMessage}</Alert>}
        </div>
      )}
    </div>
  )
}
