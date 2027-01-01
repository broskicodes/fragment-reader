import type { Fragment } from './types.ts'

const dateOptions: Intl.DateTimeFormatOptions = {
  month: 'long',
  day: 'numeric',
  year: 'numeric',
}
const legacyDate = new Intl.DateTimeFormat('en-US', dateOptions)
const calendarDate = new Intl.DateTimeFormat('en-US', { ...dateOptions, timeZone: 'UTC' })
export function dateLabel(f: Pick<Fragment, 'writtenOn' | 'publishedAt'>) {
  return f.writtenOn
    ? calendarDate.format(new Date(f.writtenOn + 'T00:00:00Z'))
    : legacyDate.format(f.publishedAt)
}
