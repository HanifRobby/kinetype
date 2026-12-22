import { useEffect, useId, useRef, useState, type FocusEvent } from 'react'
import { NavLink, useNavigate } from 'react-router'
import { useSession } from '../session/useSession'
import styles from './AccountMenu.module.css'
import { ProfileBuiltOn } from './ProfileBuiltOn'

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
  const { session, verified, signOut } = useSession()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuId = useId()
  const username = session.username ?? ''

  useEffect(() => {
    if (!open) {
      return
    }

    function closeOnOutsideClick(event: MouseEvent) {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        setOpen(false)
        triggerRef.current?.focus()
      }
    }

    document.addEventListener('mousedown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('mousedown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  function handleBlur(event: FocusEvent<HTMLDivElement>) {
    const nextTarget = event.relatedTarget as Node | null
    if (open && nextTarget && !event.currentTarget.contains(nextTarget)) {
      setOpen(false)
    }
  }

  async function signOutAndLeave() {
    setOpen(false)
    await signOut()
    navigate('/')
  }

  return (
    <div ref={containerRef} className={styles.container} onBlur={handleBlur}>
      <button
        ref={triggerRef}
        type="button"
        className={styles.trigger}
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`Account menu for ${username}`}
        onClick={() => setOpen((wasOpen) => !wasOpen)}
      >
        <span className={styles.avatar}>{username.charAt(0).toUpperCase()}</span>
        <svg {...iconProps} className={styles.chevron}>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <nav id={menuId} aria-label="Account" className={styles.menu}>
          <div className={styles.identity}>
            <span className={styles.username}>{username}</span>
            {verified && <ProfileBuiltOn />}
          </div>

          {verified && (
            <NavLink to="/profile" className={styles.item} onClick={() => setOpen(false)}>
              <svg {...iconProps}>
                <circle cx="12" cy="8" r="4" />
                <path d="M4 21a8 8 0 0 1 16 0" />
              </svg>
              Your profile
            </NavLink>
          )}

          {verified && (
            <NavLink to="/lab" className={styles.item} onClick={() => setOpen(false)}>
              <svg {...iconProps}>
                <path d="M10 2v7.527a2 2 0 0 1-.211.896L4.72 20.55a1 1 0 0 0 .9 1.45h12.76a1 1 0 0 0 .9-1.45l-5.069-10.127A2 2 0 0 1 14 9.527V2" />
                <path d="M8.5 2h7" />
                <path d="M7 16h10" />
              </svg>
              Verifier lab
            </NavLink>
          )}

          <NavLink to="/settings" className={styles.item} onClick={() => setOpen(false)}>
            <svg {...iconProps}>
              <path d="M4 7h9M19 7h1M4 17h1M11 17h9" />
              <circle cx="16" cy="7" r="3" />
              <circle cx="8" cy="17" r="3" />
            </svg>
            Settings
          </NavLink>

          <hr className={styles.separator} />

          <button type="button" className={styles.item} onClick={() => void signOutAndLeave()}>
            <svg {...iconProps}>
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <path d="m16 17 5-5-5-5" />
              <path d="M21 12H9" />
            </svg>
            Sign out
          </button>
        </nav>
      )}
    </div>
  )
}
