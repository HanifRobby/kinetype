import { useEffect, useState } from 'react'
import { ApiError } from '../../shared/api/client'
import type { LabParameters, LabReplay } from '../../shared/api/types'
import { replayAttempts } from './labApi'

const replayDelayMs = 300
const busyRetryMs = 2000

export function useReplay(parameters: LabParameters) {
  const [replay, setReplay] = useState<LabReplay | null>(null)
  const [failed, setFailed] = useState(false)
  const [settledFor, setSettledFor] = useState<LabParameters | null>(null)
  const [requestCount, setRequestCount] = useState(0)

  useEffect(() => {
    let current = true
    let timer = setTimeout(sendReplay, replayDelayMs)

    function sendReplay() {
      replayAttempts(parameters).then(
        (replayed) => {
          if (current) {
            setReplay(replayed)
            setFailed(false)
            setSettledFor(parameters)
          }
        },
        (error: unknown) => {
          if (!current) {
            return
          }

          if (error instanceof ApiError && error.status === 429) {
            timer = setTimeout(sendReplay, busyRetryMs)
            return
          }

          setFailed(true)
          setSettledFor(parameters)
        },
      )
    }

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
