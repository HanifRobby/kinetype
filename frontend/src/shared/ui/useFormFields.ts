import { useRef, useState, type ChangeEvent } from 'react'

type FieldRules<K extends string> = Record<
  K,
  (value: string, values: Record<K, string>) => string | undefined
>

export function passwordRule(value: string) {
  const length = [...value].length
  if (length < 8) {
    return 'Use at least 8 characters.'
  }

  if (length > 128) {
    return 'Use at most 128 characters.'
  }

  return undefined
}

export function repeatPasswordRule(value: string, password: string) {
  if (!value) {
    return 'Type the same password again.'
  }

  if (value !== password) {
    return 'The passwords do not match.'
  }

  return undefined
}

export function useFormFields<K extends string>(rules: FieldRules<K>) {
  const [values, setValues] = useState<Record<K, string>>(() => {
    const initial = {} as Record<K, string>
    for (const key of Object.keys(rules) as K[]) {
      initial[key] = ''
    }
    return initial
  })
  const [focusedKey, setFocusedKey] = useState<K | null>(null)
  const [leftKeys, setLeftKeys] = useState<Set<K>>(() => new Set())
  const [serverErrors, setServerErrors] = useState<Partial<Record<K, string>>>({})
  const [hideSignal, setHideSignal] = useState(0)
  const refs = useRef<Partial<Record<K, HTMLInputElement | null>>>({})

  function fieldProps(key: K) {
    const value = values[key]
    const ruleMessage = rules[key](value, values)
    const serverError = serverErrors[key]
    const isLeft = leftKeys.has(key)
    const isFocused = focusedKey === key

    const error = serverError ?? (ruleMessage && isLeft ? ruleMessage : undefined)
    const hint = !error && ruleMessage && isFocused ? ruleMessage : undefined

    return {
      value,
      error,
      hint,
      ref: (element: HTMLInputElement | null) => {
        refs.current[key] = element
      },
      onChange: (event: ChangeEvent<HTMLInputElement>) => {
        const nextValue = event.target.value
        setValues((current) => ({ ...current, [key]: nextValue }))
        setServerErrors((current) => (current[key] ? { ...current, [key]: undefined } : current))
      },
      onFocus: () => setFocusedKey(key),
      onBlur: () => {
        setFocusedKey((current) => (current === key ? null : current))
        if (value) {
          setLeftKeys((current) => {
            if (current.has(key)) {
              return current
            }
            const next = new Set(current)
            next.add(key)
            return next
          })
        }
      },
    }
  }

  function validate(keys: K[]) {
    setLeftKeys((current) => new Set([...current, ...keys]))
    setServerErrors({})

    const firstInvalid = keys.find((key) => Boolean(rules[key](values[key], values)))
    if (firstInvalid) {
      refs.current[firstInvalid]?.focus()
      return false
    }

    return true
  }

  function markSent() {
    setHideSignal((count) => count + 1)
  }

  function setFieldError(key: K, message: string) {
    setServerErrors((current) => ({ ...current, [key]: message }))
    refs.current[key]?.focus()
  }

  function clearServerErrors() {
    setServerErrors({})
  }

  return {
    values,
    hideSignal,
    fieldProps,
    validate,
    markSent,
    setFieldError,
    clearServerErrors,
  }
}
