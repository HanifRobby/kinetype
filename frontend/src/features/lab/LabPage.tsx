import { useState } from 'react'
import type { Feature, LabDefaults, LabParameters, LabReplay } from '../../shared/api/types'
import { useLoad } from '../../shared/api/useLoad'
import { Button } from '../../shared/ui/Button'
import { ButtonLink } from '../../shared/ui/ButtonLink'
import { Card } from '../../shared/ui/Card'
import { LoadError } from '../../shared/ui/LoadError'
import { PageShell } from '../../shared/ui/PageShell'
import { Spinner } from '../../shared/ui/Spinner'
import { attemptLabelDisplay } from '../../shared/format/attemptLabelDisplay'
import { AdaptiveDriftChart } from './AdaptiveDriftChart'
import { ChangedDecisions } from './ChangedDecisions'
import { LeftOutNotes } from './LeftOutNotes'
import { MethodComparison } from './MethodComparison'
import { MethodNotes } from './MethodNotes'
import { MethodPicker } from './MethodPicker'
import { NotUsedNote } from './NotUsedNote'
import { fetchLabDefaults } from './labApi'
import styles from './LabPage.module.css'
import { ParameterControl } from './ParameterControl'
import { featureFields, parameterFields } from './parameterFields'
import { PoisoningDemo } from './PoisoningDemo'
import { ScoreStrip } from './ScoreStrip'
import { SomeoneElseComparison } from './SomeoneElseComparison'
import { ThresholdSummary } from './ThresholdSummary'
import { useReplay } from './useReplay'

export const minimumAttempts = 3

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
      {defaults && <Lab defaults={defaults.parameters} bounds={defaults.bounds} />}
    </PageShell>
  )
}

type LabProps = {
  defaults: LabParameters
  bounds: LabDefaults['bounds']
}

function Lab({ defaults, bounds }: LabProps) {
  const [parameters, setParameters] = useState(defaults)
  const { replay, failed, pending, retry } = useReplay(parameters)
  const isDefault = JSON.stringify(parameters) === JSON.stringify(defaults)

  function toggleFeature(feature: Feature) {
    const toggled = parameters.features.includes(feature)
      ? parameters.features.filter((item) => item !== feature)
      : [...parameters.features, feature]
    const inDefaultOrder = defaults.features.filter((item) => toggled.includes(item))
    setParameters({ ...parameters, features: inDefaultOrder })
  }

  return (
    <div className={styles.columns}>
      <Card className={styles.settings} aria-labelledby="lab-settings">
        <h2 id="lab-settings" className={styles.heading}>
          Settings
        </h2>

        {parameterFields.map((field) => (
          <div key={field.key} className={styles.setting}>
            <ParameterControl
              field={field}
              bounds={bounds[field.key]}
              value={parameters[field.key]}
              defaultValue={defaults[field.key]}
              onChange={(value) => setParameters({ ...parameters, [field.key]: value })}
            />
            <NotUsedNote setting={field.key} methods={parameters.methods} />
          </div>
        ))}

        <fieldset className={styles.features}>
          <legend className={styles.legend}>Timings compared per key pair</legend>
          <p className={styles.help}>Default: all three. At least one stays on.</p>

          {defaults.features.map((feature) => {
            const checked = parameters.features.includes(feature)

            return (
              <label key={feature} className={styles.feature}>
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={checked && parameters.features.length === 1}
                  onChange={() => toggleFeature(feature)}
                />
                <span>
                  <span className={styles.featureLabel}>{featureFields[feature].label}</span>
                  <span className={styles.help}>{featureFields[feature].explanation}</span>
                </span>
              </label>
            )
          })}

          <NotUsedNote setting="features" methods={parameters.methods} />
        </fieldset>

        <MethodPicker
          options={defaults.methods}
          chosen={parameters.methods}
          onChange={(methods) => setParameters({ ...parameters, methods })}
        />

        <label className={styles.feature}>
          <input
            type="checkbox"
            checked={parameters.learn_from_verified}
            onChange={() =>
              setParameters({
                ...parameters,
                learn_from_verified: !parameters.learn_from_verified,
              })
            }
          />
          <span>
            <span className={styles.featureLabel}>Replay as if learning was on</span>
            <span className={styles.help}>
              Replays checks in time order, adding each verified check to a 15-sample window.
            </span>
          </span>
        </label>

        <Button variant="secondary" disabled={isDefault} onClick={() => setParameters(defaults)}>
          Reset to defaults
        </Button>
      </Card>

      <div className={styles.results} aria-busy={pending}>
        {replay !== null && <LeftOutNotes replay={replay} />}

        <Results
          replay={replay}
          failed={failed}
          pending={pending}
          poisonAttemptId={parameters.poison_attempt_id}
          onPoisonSelect={(poisonAttemptId) =>
            setParameters({ ...parameters, poison_attempt_id: poisonAttemptId })
          }
          onRetry={retry}
        />
      </div>
    </div>
  )
}

type ResultsProps = {
  replay: LabReplay | null
  failed: boolean
  pending: boolean
  poisonAttemptId: number | null
  onPoisonSelect: (attemptId: number | null) => void
  onRetry: () => void
}

function Results({
  replay,
  failed,
  pending,
  poisonAttemptId,
  onPoisonSelect,
  onRetry,
}: ResultsProps) {
  if (failed) {
    return <LoadError message="Your checks could not be replayed." onRetry={onRetry} />
  }

  if (!replay) {
    return <Spinner label="Replaying your checks" />
  }

  const ownerAttempts = replay.attempts.filter(
    (attempt) => attemptLabelDisplay[attempt.label].isOwner,
  )
  const someoneElseAttempts = replay.attempts.filter(
    (attempt) => !attemptLabelDisplay[attempt.label].isOwner,
  )
  const enoughOwnerAttempts = ownerAttempts.length >= minimumAttempts

  const changed = ownerAttempts.filter((attempt) => attempt.changed)
  const unscored = ownerAttempts.filter((attempt) => attempt.new_score === null).length

  return (
    <>
      {enoughOwnerAttempts ? (
        <>
          <ThresholdSummary threshold={replay.threshold} adaptive={replay.adaptive} />
          {replay.adaptive && (
            <AdaptiveDriftChart adaptive={replay.adaptive} poisonAttemptId={poisonAttemptId} />
          )}
        </>
      ) : (
        <Card className={styles.empty}>
          <h2 className={styles.heading}>Too few checks to replay</h2>
          <p>
            The lab needs at least {minimumAttempts} scored checks to show a pattern; you have{' '}
            {ownerAttempts.length}. Run a few practice checks, then come back.
          </p>
          <ButtonLink to="/challenge" className={styles.emptyAction}>
            Run a practice check
          </ButtonLink>
        </Card>
      )}

      {enoughOwnerAttempts && (
        <Card aria-labelledby="lab-scores">
          <div className={styles.cardHead}>
            <h2 id="lab-scores" className={styles.heading}>
              Scores against both thresholds
            </h2>
            <p role="status" className={styles.status}>
              {pending
                ? 'Updating'
                : `${changed.length} of ${ownerAttempts.length} decisions change`}
            </p>
          </div>
          <ScoreStrip attempts={ownerAttempts} threshold={replay.threshold} />
          {unscored > 0 && (
            <p className={styles.help}>
              {unscored} {unscored === 1 ? 'check gets' : 'checks get'} no score with these
              settings, so {unscored === 1 ? 'it is' : 'they are'} missing from the lab row.
            </p>
          )}
        </Card>
      )}

      {ownerAttempts.length > 0 && someoneElseAttempts.length > 0 && (
        <SomeoneElseComparison
          ownerAttempts={ownerAttempts}
          someoneElseAttempts={someoneElseAttempts}
          threshold={replay.threshold.value}
        />
      )}

      {(enoughOwnerAttempts || someoneElseAttempts.length > 0) && (
        <PoisoningDemo
          someoneElseAttempts={someoneElseAttempts}
          poisonAttemptId={poisonAttemptId}
          poison={replay.poison}
          onSelectAttempt={onPoisonSelect}
        />
      )}

      {enoughOwnerAttempts && (
        <>
          <ChangedDecisions attempts={changed} />
          <MethodComparison replay={replay} />
          <MethodNotes methods={replay.methods.map((method) => method.name)} />
        </>
      )}
    </>
  )
}
