import type { AttemptLabel } from '../api/types'

type AttemptLabelDisplay = {
  name: string
  subject: string
  distanceSubject: string
  passingChecks: string
  ariaChecks: string
  acceptedBadge: string
  rejectedBadge: string
  closePace: string
  isOwner: boolean
  inspectionDescription: string
}

export const attemptLabelDisplay = {
  owner: {
    name: 'You',
    subject: 'You',
    distanceSubject: 'you',
    passingChecks: 'Your checks that pass',
    ariaChecks: 'Your checks',
    acceptedBadge: 'Verified',
    rejectedBadge: 'Not verified',
    closePace: 'Your pace was close to usual.',
    isOwner: true,
    inspectionDescription: 'You typed this',
  },
  someone_else: {
    name: 'Someone else',
    subject: 'They',
    distanceSubject: 'they',
    passingChecks: "Someone else's checks that pass",
    ariaChecks: 'Someone else',
    acceptedBadge: 'Accepted',
    rejectedBadge: 'Rejected',
    closePace: 'Their pace was close to yours.',
    isOwner: false,
    inspectionDescription: 'Someone else typed this',
  },
} satisfies Record<AttemptLabel, AttemptLabelDisplay>
