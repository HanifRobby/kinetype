import { useCallback, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { fetchAttempts, fetchProfile, fetchTrend } from '../../shared/api/profileApi'
import type { AdaptiveProfileState } from '../../shared/api/types'
import { useLoad } from '../../shared/api/useLoad'
import { formatDay } from '../../shared/format/formatDate'
import { useRebuildProfile } from '../../shared/session/useRebuildProfile'
import { Alert } from '../../shared/ui/Alert'
import { ButtonLink } from '../../shared/ui/ButtonLink'
import { Card } from '../../shared/ui/Card'
import { DownloadButton } from '../../shared/ui/DownloadButton'
import { LoadError } from '../../shared/ui/LoadError'
import { genericErrorMessage } from '../../shared/ui/messages'
import { PageShell } from '../../shared/ui/PageShell'
import { Spinner } from '../../shared/ui/Spinner'
import { AdaptiveProfileSection } from './AdaptiveProfileSection'
import { AttemptList } from './AttemptList'
import { CheckDetails } from './CheckDetails'
import styles from './ProfilePage.module.css'
import { SampleList } from './SampleList'
import { ScoreTrend } from './ScoreTrend'

const enrollmentSentences = 5

export function ProfilePage() {
  const location = useLocation()
  const notice = (location.state as { notice?: string } | null)?.notice
  const {
    rebuild: rebuildProfile,
    pending: rebuildPending,
    failed: rebuildFailed,
  } = useRebuildProfile()
  const [activeTag, setActiveTag] = useState<string | null>(null)
  const loadOverview = useCallback(
    () => Promise.all([fetchProfile(), fetchAttempts(activeTag), fetchTrend()]),
    [activeTag],
  )
  const { data, failed, retry } = useLoad(loadOverview)
  const [pickedId, setPickedId] = useState<number | null>(null)
  const [adaptiveOverride, setAdaptiveOverride] = useState<AdaptiveProfileState | null>(null)

  if (failed || !data) {
    return (
      <PageShell headerMode="app" wide>
        <h1>Your typing profile</h1>
        {failed ? (
          <LoadError message="Your profile could not load." onRetry={retry} />
        ) : (
          <Spinner label="Loading profile" />
        )}
      </PageShell>
    )
  }

  const [profile, attempts, trend] = data
  const displayedThreshold = adaptiveOverride?.current_threshold ?? profile.threshold
  const displayedPairs = adaptiveOverride?.profile_pairs ?? profile.profile_pairs
  const selectedId = pickedId ?? attempts[0]?.id
  const allTags = [
    ...new Set([...trend.flatMap((point) => point.tags), ...(activeTag ? [activeTag] : [])]),
  ].sort()
  const taggedCount = trend.filter((point) => activeTag && point.tags.includes(activeTag)).length

  return (
    <PageShell headerMode="app" wide>
      <div className={styles.top}>
        <div className={styles.title}>
          <h1>Your typing profile</h1>
          <p className={styles.subtitle}>
            Built from {enrollmentSentences} sentences on {formatDay(profile.enrolled_at)}. Typing
            feels different now?{' '}
            <button
              type="button"
              className={styles.rebuild}
              disabled={rebuildPending}
              onClick={() => void rebuildProfile()}
            >
              Rebuild your profile
            </button>
            .
          </p>
          <p className={styles.subtitle}>
            Curious how other verifier settings would decide your checks? Open the{' '}
            <Link to="/lab">verifier lab</Link>.
          </p>
          <div className={styles.downloads}>
            <DownloadButton path="/api/export.json">Download my data (JSON)</DownloadButton>
            <DownloadButton path="/api/export.csv">Check summary (CSV)</DownloadButton>
          </div>
          {profile.attempts_total > profile.history_limit && (
            <p className={styles.subtitle}>
              The trend and the lab use your latest {profile.history_limit.toLocaleString('en-US')}{' '}
              checks.
            </p>
          )}
        </div>

        <div className={styles.stats}>
          <div className={styles.stat}>
            <span className={styles.statLabel}>Threshold</span>
            <span className={styles.statValue}>{displayedThreshold.toFixed(2)}</span>
          </div>
          <div className={styles.stat}>
            <span className={styles.statLabel}>Key pairs in profile</span>
            <span className={styles.statValue}>{displayedPairs}</span>
          </div>
          <div className={styles.stat}>
            <span className={styles.statLabel}>Verified this week</span>
            <span className={styles.statValue}>
              {profile.week_verified} of {profile.week_checks}
            </span>
          </div>
          <div className={styles.practice}>
            <ButtonLink to="/challenge">Run a practice check</ButtonLink>
            <ButtonLink to="/someone-else" variant="secondary">
              Let someone else try
            </ButtonLink>
          </div>
        </div>
      </div>

      {notice && (
        <p role="status" className={styles.notice}>
          {notice}
        </p>
      )}

      {rebuildFailed && <Alert>{genericErrorMessage}</Alert>}

      {trend.length === 0 ? (
        <Card>
          <p className={styles.empty}>
            No checks yet. Run a practice check to see how your typing compares.
          </p>
        </Card>
      ) : (
        <>
          <ScoreTrend
            points={trend}
            threshold={displayedThreshold}
            activeTag={activeTag}
            selectedId={selectedId}
            onSelect={setPickedId}
          />

          <div className={styles.columns}>
            <AttemptList
              attempts={attempts}
              totalCount={activeTag ? taggedCount : profile.attempts_total}
              selectedId={selectedId}
              onSelect={setPickedId}
              tags={allTags}
              activeTag={activeTag}
              onTagChange={setActiveTag}
            />
            {selectedId !== undefined && (
              <CheckDetails
                key={selectedId}
                attemptId={selectedId}
                tags={trend.find((point) => point.id === selectedId)?.tags ?? []}
                onTagsSaved={retry}
              />
            )}
          </div>
        </>
      )}

      <AdaptiveProfileSection onProfileChange={setAdaptiveOverride} />

      <SampleList />

      <section className={styles.accountSection} aria-labelledby="password-heading">
        <h2 id="password-heading" className={styles.sectionTitle}>
          Password
        </h2>
        <p className={styles.subtitle}>Change your password and sign out your other devices.</p>
        <div>
          <ButtonLink to="/change-password" variant="secondary">
            Change my password
          </ButtonLink>
        </div>
      </section>

      <section className={styles.accountSection} aria-labelledby="delete-heading">
        <h2 id="delete-heading" className={styles.sectionTitle}>
          Delete account
        </h2>
        <p className={styles.subtitle}>
          This deletes your account and all your typing data. It cannot be undone.
        </p>
        <div>
          <ButtonLink to="/delete-account" variant="secondary">
            Delete my account
          </ButtonLink>
        </div>
      </section>
    </PageShell>
  )
}
