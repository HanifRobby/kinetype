import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { useSession } from '../../shared/session/useSession'
import { Header } from '../../shared/ui/Header'
import styles from './LandingPage.module.css'
import { RhythmIllustration } from './RhythmIllustration'

type Step = {
  title: string
  text: string
  icon: ReactNode
}

const steps: Step[] = [
  {
    title: 'Build your profile once',
    text: 'Type five short sentences at your normal pace. KineType learns how long you hold each key and how quickly you move to the next.',
    icon: (
      <>
        <rect x="2" y="6" width="20" height="12" rx="2" />
        <path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8" />
      </>
    ),
  },
  {
    title: 'Sign in as usual',
    text: 'Your username and password come first. Nothing changes there.',
    icon: (
      <>
        <rect x="4" y="11" width="16" height="10" rx="2" />
        <path d="M8 11V7a4 4 0 0 1 8 0v4" />
      </>
    ),
  },
  {
    title: 'Type one new sentence',
    text: 'It is different every time, so there is nothing to memorise. If your rhythm matches, you are in.',
    icon: <path d="M20 6 9 17l-5-5" />,
  },
]

const pairs = [
  { pair: 'i→n', youMs: 140, usualMs: 118, note: 'Slower than usual', slower: true },
  { pair: 't→h', youMs: 112, usualMs: 108, note: 'Typical', slower: false },
  { pair: 'h→e', youMs: 95, usualMs: 101, note: 'Typical', slower: false },
  { pair: 'a→n', youMs: 117, usualMs: 120, note: 'Typical', slower: false },
]

function setupNote(
  verified: boolean,
  pending: boolean,
  enrolled: boolean,
  requiresInvite: boolean,
) {
  if (verified) {
    return null
  }

  if (pending) {
    return enrolled
      ? 'One typing check left to finish signing in.'
      : 'Takes about 3 minutes to set up.'
  }

  return requiresInvite
    ? 'You need an invite code to create an account. Setup takes about 3 minutes.'
    : 'Takes about 3 minutes to set up. Works with any physical keyboard.'
}

export function LandingPage() {
  const { session, loading, verified, pending, signedInPath } = useSession()
  const note = loading
    ? null
    : setupNote(verified, pending, session.enrolled, session.registration_requires_invite)

  return (
    <div className={styles.page}>
      <Header mode="public" />

      <main id="main">
        <section className={`${styles.wide} ${styles.hero}`}>
          <div className={styles.heroText}>
            <h1 className={styles.heroTitle}>Your password, plus the way you type.</h1>
            <p className={styles.lead}>
              After you sign in, KineType asks you to type one short sentence. It compares your
              rhythm with the profile you built, then shows you exactly why it said yes or no.
            </p>
            <div className={styles.actions}>
              {!loading && signedInPath && (
                <Link to={signedInPath} className={styles.primaryAction}>
                  {verified ? 'Go to your profile' : 'Continue signing in'}
                </Link>
              )}

              {!loading && !signedInPath && (
                <>
                  <Link to="/register" className={styles.primaryAction}>
                    Build your typing profile
                  </Link>
                  <Link to="/sign-in" className={styles.secondaryAction}>
                    Sign in
                  </Link>
                </>
              )}
            </div>
            {note && <p className={styles.note}>{note}</p>}
          </div>

          <RhythmIllustration />
        </section>

        <section className={styles.band}>
          <div className={`${styles.wide} ${styles.stack}`}>
            <h2 className={styles.sectionTitle}>How it works</h2>
            <div className={styles.steps}>
              {steps.map((step) => (
                <div key={step.title} className={styles.step}>
                  <svg
                    width="24"
                    height="24"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className={styles.stepIcon}
                    aria-hidden="true"
                  >
                    {step.icon}
                  </svg>
                  <h3 className={styles.stepTitle}>{step.title}</h3>
                  <p className={styles.stepText}>{step.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className={`${styles.wide} ${styles.explain}`}>
          <div className={styles.explainText}>
            <h2 className={styles.sectionTitle}>See why, not just yes or no</h2>
            <p className={styles.explainBody}>
              Every check lists the key pairs it compared, your timing next to your usual one, and
              which pairs pulled the score down. Use it to learn how keystroke verification works,
              or to see why a tired Monday morning failed.
            </p>
          </div>

          <div className={styles.pairTableFrame}>
            <table className={styles.pairTable}>
              <colgroup>
                <col className={styles.pairColumn} />
                <col className={styles.pairColumn} />
                <col className={styles.pairColumn} />
                <col className={styles.differenceColumn} />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">Key pair</th>
                  <th scope="col" className={styles.numberColumn}>
                    You
                  </th>
                  <th scope="col" className={styles.numberColumn}>
                    Usual
                  </th>
                  <th scope="col">Difference</th>
                </tr>
              </thead>
              <tbody>
                {pairs.map((pair) => (
                  <tr key={pair.pair}>
                    <td>{pair.pair}</td>
                    <td className={`${styles.numberColumn} ${styles.youValue}`}>{pair.youMs} ms</td>
                    <td className={`${styles.numberColumn} ${styles.usualValue}`}>
                      {pair.usualMs} ms
                    </td>
                    <td className={pair.slower ? styles.slower : styles.typical}>{pair.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className={`${styles.wide} ${styles.facts}`}>
          <div className={styles.fact}>
            <h2 className={styles.stepTitle}>What it stores</h2>
            <p className={styles.stepText}>
              Key timings and the sentences you type, on the server that runs this site. Your
              password is hashed with Argon2. The data is not shared.
            </p>
            <Link to="/privacy" className={styles.codeLink}>
              How your data is used
            </Link>
          </div>
          <div className={styles.fact}>
            <h2 className={styles.stepTitle}>Open source, made for learning</h2>
            <p className={styles.stepText}>
              MIT licensed. Read the verifier, change the threshold, try to fool it. It is a tool to
              explore keystroke dynamics, not a lock for real accounts.
            </p>
            <a href="https://github.com/HanifRobby/kinetype" className={styles.codeLink}>
              View the code on GitHub
            </a>
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={`${styles.wide} ${styles.footerRow}`}>
          <span>KineType, MIT License</span>
          <span>Desktop keyboards only. Phones and tablets are not supported yet.</span>
        </div>
      </footer>
    </div>
  )
}
