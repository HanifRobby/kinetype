import { useState } from 'react'
import { ApiError } from '../../shared/api/client'
import { genericErrorMessage } from '../../shared/ui/messages'

export function usePasswordAction() {
  const [busy, setBusy] = useState(false)
  const [passwordError, setPasswordError] = useState<string>()
  const [formError, setFormError] = useState<string>()

  function clearErrors() {
    setPasswordError(undefined)
    setFormError(undefined)
  }

  async function run(action: () => Promise<void>, onSuccess: () => void) {
    setBusy(true)
    clearErrors()

    try {
      await action()
      onSuccess()
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) {
        setPasswordError(error.detail)
      } else if (error instanceof ApiError && error.status === 429) {
        setFormError(error.detail)
      } else {
        setFormError(genericErrorMessage)
      }

      setBusy(false)
    }
  }

  return { busy, passwordError, formError, clearErrors, run }
}
