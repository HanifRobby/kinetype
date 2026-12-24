import { useEffect, useRef, useState } from 'react'
import { matchPath, useLocation, useNavigationType } from 'react-router'
import styles from './PageTitle.module.css'

const routeTitles: Array<{ path: string; title: string | null }> = [
  { path: '/', title: null },
  { path: '/sign-in', title: 'Sign in' },
  { path: '/register', title: 'Create your account' },
  { path: '/privacy', title: 'How your data is used' },
  { path: '/consent', title: 'Agree to the stored data' },
  { path: '/enroll', title: 'Build your typing profile' },
  { path: '/challenge', title: "Confirm it's you" },
  { path: '/result/:attemptId', title: 'Check result' },
  { path: '/settings', title: 'Settings' },
  { path: '/profile', title: 'Your typing profile' },
  { path: '/change-password', title: 'Change your password' },
  { path: '/delete-account', title: 'Delete your account' },
  { path: '/rebuild-profile', title: 'Rebuild your typing profile' },
  { path: '/lab', title: 'Verifier lab' },
  { path: '/inspect/:source/:id', title: 'Inspect keystrokes' },
  { path: '/someone-else', title: 'Let someone else try' },
]

function titleFor(pathname: string) {
  const match = routeTitles.find((entry) => matchPath(entry.path, pathname))
  return match ? match.title : 'Page not found'
}

export function PageTitle() {
  const { pathname } = useLocation()
  const navigationType = useNavigationType()
  const title = titleFor(pathname)
  const documentTitle = title ? `${title} - KineType` : 'KineType'
  const spokenTitle = title ?? 'KineType'
  const previousPathRef = useRef(pathname)
  const [announcement, setAnnouncement] = useState('')

  useEffect(() => {
    document.title = documentTitle

    if (previousPathRef.current !== pathname) {
      previousPathRef.current = pathname
      setAnnouncement(spokenTitle)
      if (navigationType !== 'POP') {
        window.scrollTo(0, 0)
      }
    }
  }, [pathname, documentTitle, spokenTitle, navigationType])

  return (
    <div aria-live="polite" className={styles.visuallyHidden}>
      {announcement}
    </div>
  )
}
