import { useEffect, useState } from 'react'
import type { LabParameters, LabReplay } from '../../shared/api/types'
import { replayAttempts } from './labApi'

const replayDelayMs = 300

export function useReplay(parameters: LabParameters) {
  const [replay, setReplay] = useState<LabReplay | null>(null)
  const [failed, setFailed] = useState(false)
  const [settledFor, setSettledFor] = useState<LabParameters | null>(null)
  const [requestCount, setRequestCount] = useState(0)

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

  return { replay, failed, pending: settledFor !== parameters, retry }
}
