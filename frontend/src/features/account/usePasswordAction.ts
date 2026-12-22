import { useState } from 'react'
import { ApiError } from '../../shared/api/client'
import { genericErrorMessage } from '../../shared/ui/messages'

export function usePasswordAction(onPasswordError: (message: string) => void) {
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string>()

  async function run(action: () => Promise<void>, onSuccess: () => void) {
    setBusy(true)
    setFormError(undefined)

    try {
      await action()
      onSuccess()
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) {
        onPasswordError(error.detail)
      } else if (error instanceof ApiError && error.status === 422) {
        onPasswordError('Wrong password')
      } else if (error instanceof ApiError && error.status === 429) {
        setFormError(error.detail)
      } else {
        setFormError(genericErrorMessage)
      }

      setBusy(false)
    }
  }

  return { busy, formError, run }
}
