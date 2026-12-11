import { useCallback, useEffect, useState } from 'react'

export function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null)
  const [failed, setFailed] = useState(false)
  const [requestCount, setRequestCount] = useState(0)

  useEffect(() => {
    let current = true
    load().then(
      (loaded) => current && setData(loaded),
      () => current && setFailed(true),
    )

    return () => {
      current = false
    }
  }, [load, requestCount])

  const retry = useCallback(() => {
    setFailed(false)
    setRequestCount((count) => count + 1)
  }, [])

  return { data, failed, retry }
}
