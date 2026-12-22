import type { AttemptResult } from '../../shared/api/types'

export type ResultState = {
  result: AttemptResult | null
  attemptsLeft: number
}
