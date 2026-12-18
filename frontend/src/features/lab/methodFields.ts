import type { MethodName, NumericParameter } from '../../shared/api/types'

export type MethodSetting = NumericParameter | 'features'

export type MethodField = {
  label: string
  summary: string
  explanation: string
  unused: MethodSetting[]
}

export const methodFields: Record<MethodName, MethodField> = {
  median_mad: {
    label: 'Median and MAD',
    summary: 'The live method. Always on; the others are compared with it.',
    explanation:
      'KineType’s own verifier, the one sign-in uses. For each key pair you share with your profile, it measures how far your timing is from your usual median, in units of the median absolute deviation as in Hampel (1974), caps each pair at the distance cap and averages. It ignores the order of your key pairs, and one very odd pair counts no more than the cap.',
    unused: ['ratio_tolerance'],
  },
  scaled_manhattan: {
    label: 'Scaled Manhattan',
    summary: 'Distance from your mean timings, scaled by their spread.',
    explanation:
      'The scaled Manhattan detector compared by Killourhy and Maxion (2009), adapted here to the key pairs you share with your profile. For each pair it takes how far your timing is from your mean, divides by your mean absolute deviation plus the spread floor, and averages; the score is 1 / (1 + that average). It uses means, so a few odd enrollment timings move your profile, and it has no cap, so one far-off pair can pull the whole score down.',
    unused: ['distance_clip', 'ratio_tolerance'],
  },
  gunetti_picardi: {
    label: 'Gunetti and Picardi',
    summary: 'Order of your key pairs from fast to slow, and how many stay within a ratio.',
    explanation:
      'The free-text measures of Gunetti and Picardi (2005), on down-to-down times only. Your check is compared with each enrollment sentence on the key pairs they share. R measures how differently the pairs rank from fastest to slowest; A is the share of pairs whose two times differ by more than the ratio tolerance. The score is 1 minus the average of (R + A) / 2. It ignores how far off a pair is past the tolerance, and R ignores an even change of speed.',
    unused: ['distance_clip', 'mad_epsilon_ms', 'features'],
  },
}
