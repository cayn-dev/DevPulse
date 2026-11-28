import { languageColor } from './palette'
export function formatNumber(value: number | null | undefined) {
  return value == null ? '—' : new Intl.NumberFormat('en-US', { notation: value > 9999 ? 'compact' : 'standard' }).format(value)
}

export function relativeDate(value: string | null | undefined) {
  if (!value) return 'Date unavailable'
  const date = new Date(value)
  if (Number.isNaN(date.valueOf())) return 'Date unavailable'
  const days = Math.round((date.valueOf() - Date.now()) / 86_400_000)
  const formatter = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
  if (Math.abs(days) < 1) return formatter.format(0, 'day')
  if (Math.abs(days) < 30) return formatter.format(days, 'day')
  const months = Math.round(days / 30)
  if (Math.abs(months) < 12) return formatter.format(months, 'month')
  return formatter.format(Math.round(months / 12), 'year')
}

export function formatDate(value: string | null | undefined) {
  if (!value) return 'Not available'
  const date = new Date(value)
  return Number.isNaN(date.valueOf())
    ? 'Not available'
    : new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(date)
}

export function initials(value: string) {
  return value.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('')
}

export const languageHue = languageColor
