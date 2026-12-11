import { useCallback, useEffect, useState } from 'react'

export function useLoad<T>(load: () => Promise<T>, enabled = true) {
  const [data, setData] = useState<T | null>(null)
  const [failed, setFailed] = useState(false)
  const [requestCount, setRequestCount] = useState(0)

  useEffect(() => {
    if (!enabled) {
      return
    }

    let current = true
    load().then(
      (loaded) => current && setData(loaded),
      () => current && setFailed(true),
    )

    return () => {
      current = false
    }
  }, [load, enabled, requestCount])

  const retry = useCallback(() => {
    setFailed(false)
    setRequestCount((count) => count + 1)
  }, [])

  return { data, failed, retry }
}
