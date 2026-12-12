const dayFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

const dateTimeFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

export function formatDay(isoDate: string) {
  return dayFormat.format(new Date(isoDate))
}

export function formatDateTime(isoDate: string) {
  return dateTimeFormat.format(new Date(isoDate))
}
