import type { Meta } from '../api/types'

// сервер отдает время в своей таймзоне ("2026-12-16T10:00:00+03:00"), так что дату и время можно просто вырезать из строки
export const isoDate = (iso: string) => iso.slice(0, 10)
export const isoTime = (iso: string) => iso.slice(11, 16)

export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

export function fromMinutes(total: number): string {
  const h = Math.floor(total / 60)
  const m = total % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function addDays(ymd: string, days: number): string {
  const d = new Date(`${ymd}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

// "Wed, Dec 9"
export function formatDate(ymd: string, withWeekday = true): string {
  return new Date(`${ymd}T12:00:00Z`).toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
    weekday: withWeekday ? 'short' : undefined,
    timeZone: 'UTC',
  })
}

export const formatInterval = (startIso: string, endIso: string) => `${isoTime(startIso)}–${isoTime(endIso)}`

// текущая дата и время в минутах, но в таймзоне сервиса а не браузера
export function nowIn(timeZone: string): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date())
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00'
  return { date: `${get('year')}-${get('month')}-${get('day')}`, minutes: Number(get('hour')) * 60 + Number(get('minute')) }
}

export const todayIn = (timeZone: string) => nowIn(timeZone).date

// варианты для селектов: 08:00, 08:15 ... 22:00
export function timeOptions(meta: Meta): string[] {
  const result: string[] = []
  for (let m = meta.work_day_start_hour * 60; m <= meta.work_day_end_hour * 60; m += meta.booking_step_minutes) {
    result.push(fromMinutes(m))
  }
  return result
}

export const toLocalDateTime = (date: string, time: string) => `${date}T${time}`

export interface IntervalForm {
  date: string
  start: string
  end: string
}

// те же правила что на сервере, возвращает ошибки по полям
export function validateInterval({ date, start, end }: IntervalForm, meta: Meta): Record<string, string> {
  const errors: Record<string, string> = {}
  const now = nowIn(meta.timezone)
  const maxDate = addDays(now.date, meta.max_days_ahead)

  if (!date) errors.date = 'Pick a date'
  else if (date < now.date) errors.date = 'This date is in the past'
  else if (date > maxDate) errors.date = `Max ${meta.max_days_ahead} days ahead`

  if (!start) errors.start = 'Choose start time'
  if (!end) errors.end = 'Choose end time'
  if (errors.start || errors.end || errors.date) return errors

  const s = toMinutes(start)
  const e = toMinutes(end)
  if (e <= s) errors.end = 'End must be after start'
  else if (e - s < meta.min_booking_minutes) errors.end = `At least ${meta.min_booking_minutes} minutes`
  else if (e - s > meta.max_booking_minutes) errors.end = `Max ${meta.max_booking_minutes / 60} hours`
  if (date === now.date && s <= now.minutes) errors.start = 'This time already passed'
  return errors
}
