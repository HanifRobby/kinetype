import { useEffect, useState } from 'react'
import type { Feature, LabParameters, LabReplay } from '../../shared/api/types'
import { useLoad } from '../../shared/api/useLoad'
import { Button } from '../../shared/ui/Button'
import { ButtonLink } from '../../shared/ui/ButtonLink'
import { Card } from '../../shared/ui/Card'
import { LoadError } from '../../shared/ui/LoadError'
import { PageShell } from '../../shared/ui/PageShell'
import { Spinner } from '../../shared/ui/Spinner'
import { ChangedDecisions } from './ChangedDecisions'
import { fetchLabDefaults, replayAttempts } from './labApi'
import styles from './LabPage.module.css'
import { ParameterControl } from './ParameterControl'
import { featureFields, parameterFields } from './parameterFields'
import { ScoreStrip } from './ScoreStrip'
import { ThresholdSummary } from './ThresholdSummary'

export const minimumAttempts = 3
export const replayDelayMs = 300

export function LabPage() {
  const { data: defaults, failed, retry } = useLoad(fetchLabDefaults)

  return (
    <PageShell headerMode="app" wide>
      <div className={styles.title}>
        <h1>Verifier lab</h1>
        <p className={styles.subtitle}>
          Replay your stored checks with other verifier settings. Nothing here is saved, and the
          live verifier keeps its defaults.
        </p>
      </div>

      {failed && <LoadError message="The verifier settings could not load." onRetry={retry} />}
      {!failed && !defaults && <Spinner label="Loading verifier settings" />}
      {defaults && <Lab defaults={defaults} />}
    </PageShell>
  )
}

function Lab({ defaults }: { defaults: LabParameters }) {
  const [parameters, setParameters] = useState(defaults)
  const [replay, setReplay] = useState<LabReplay | null>(null)
  const [failed, setFailed] = useState(false)
  const [settledFor, setSettledFor] = useState<LabParameters | null>(null)
  const [requestCount, setRequestCount] = useState(0)
  const pending = settledFor !== parameters
  const isDefault = JSON.stringify(parameters) === JSON.stringify(defaults)

  useEffect(() => {
    let current = true
    const timer = setTimeout(() => {
      replayAttempts(parameters).then(
        (replayed) => {
          if (current) {
            setReplay(replayed)
            setFailed(false)
            setSettledFor(parameters)
          }
        },
        () => {
          if (current) {
            setFailed(true)
            setSettledFor(parameters)
          }
        },
      )
    }, replayDelayMs)

    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [parameters, requestCount])

  function retry() {
    setFailed(false)
    setSettledFor(null)
    setRequestCount((count) => count + 1)
  }

  function toggleFeature(feature: Feature) {
    const features = parameters.features.includes(feature)
      ? parameters.features.filter((item) => item !== feature)
      : [...parameters.features, feature].sort()
    setParameters({ ...parameters, features })
  }

  return (
    <div className={styles.columns}>
      <Card className={styles.settings} aria-labelledby="lab-settings">
        <h2 id="lab-settings" className={styles.heading}>
          Settings
        </h2>

        {parameterFields.map((field) => (
          <ParameterControl
            key={field.key}
            field={field}
            value={parameters[field.key]}
            defaultValue={defaults[field.key]}
            onChange={(value) => setParameters({ ...parameters, [field.key]: value })}
          />
        ))}

        <fieldset className={styles.features}>
          <legend className={styles.legend}>Timings compared per key pair</legend>
          <p className={styles.help}>Default: all three. At least one stays on.</p>

          {featureFields.map((feature) => {
            const checked = parameters.features.includes(feature.key)

            return (
              <label key={feature.key} className={styles.feature}>
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={checked && parameters.features.length === 1}
                  onChange={() => toggleFeature(feature.key)}
                />
                <span>
                  <span className={styles.featureLabel}>{feature.label}</span>
                  <span className={styles.help}>{feature.explanation}</span>
                </span>
              </label>
            )
          })}
        </fieldset>

        <Button variant="secondary" disabled={isDefault} onClick={() => setParameters(defaults)}>
          Reset to defaults
        </Button>
      </Card>

      <div className={styles.results} aria-busy={pending}>
        {replay !== null && replay.older_attempts > 0 && (
          <p className={styles.note}>
            {replay.older_attempts === 1
              ? '1 older check was made with a previous profile and is left out.'
              : `${replay.older_attempts} older checks were made with a previous profile and are left out.`}
          </p>
        )}

        <Results replay={replay} failed={failed} pending={pending} onRetry={retry} />
      </div>
    </div>
  )
}

type ResultsProps = {
  replay: LabReplay | null
  failed: boolean
  pending: boolean
  onRetry: () => void
}

function Results({ replay, failed, pending, onRetry }: ResultsProps) {
  if (failed) {
    return <LoadError message="Your checks could not be replayed." onRetry={onRetry} />
  }

  if (!replay) {
    return <Spinner label="Replaying your checks" />
  }

  if (replay.attempts.length < minimumAttempts) {
    return (
      <Card className={styles.empty}>
        <h2 className={styles.heading}>Too few checks to replay</h2>
        <p>
          The lab needs at least {minimumAttempts} scored checks to show a pattern; you have{' '}
          {replay.attempts.length}. Run a few practice checks, then come back.
        </p>
        <ButtonLink to="/challenge" className={styles.emptyAction}>
          Run a practice check
        </ButtonLink>
      </Card>
    )
  }

  const changed = replay.attempts.filter((attempt) => attempt.changed)
  const unscored = replay.attempts.filter((attempt) => attempt.new_score === null).length

  return (
    <>
      <ThresholdSummary threshold={replay.threshold} />

      <Card aria-labelledby="lab-scores">
        <div className={styles.cardHead}>
          <h2 id="lab-scores" className={styles.heading}>
            Scores against both thresholds
          </h2>
          <p role="status" className={styles.status}>
            {pending
              ? 'Updating'
              : `${changed.length} of ${replay.attempts.length} decisions change`}
          </p>
        </div>
        <ScoreStrip attempts={replay.attempts} threshold={replay.threshold} />
        {unscored > 0 && (
          <p className={styles.help}>
            {unscored} {unscored === 1 ? 'check gets' : 'checks get'} no score with these settings,
            so {unscored === 1 ? 'it is' : 'they are'} missing from the lab row.
          </p>
        )}
      </Card>

      <ChangedDecisions attempts={changed} />
    </>
  )
}
