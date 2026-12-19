import { useMemo, useState, type FormEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { toApiError } from '../api/client'
import { api } from '../api/endpoints'
import type { Booking, Meta } from '../api/types'
import { useMeta } from '../components/MetaContext'
import { useToast } from '../components/Toast'
import { EquipmentBadges, ErrorBox, Field, Spinner, SubmitButton } from '../components/ui'
import {
  addDays,
  formatDate,
  formatInterval,
  fromMinutes,
  isoTime,
  nowIn,
  timeOptions,
  toLocalDateTime,
  toMinutes,
  validateInterval,
} from '../utils/time'
import { useQuery } from '../utils/useQuery'

interface Gap {
  start: number
  end: number
}

// свободные окна за день (в минутах от полуночи), учитывая брони и текущее время
function freeGaps(bookings: Booking[], date: string, meta: Meta): Gap[] {
  const step = meta.booking_step_minutes
  let cursor = meta.work_day_start_hour * 60
  const dayEnd = meta.work_day_end_hour * 60
  const now = nowIn(meta.timezone)
  if (date === now.date) cursor = Math.max(cursor, Math.ceil((now.minutes + 1) / step) * step)

  const gaps: Gap[] = []
  for (const b of bookings) {
    const s = toMinutes(isoTime(b.start_time))
    const e = toMinutes(isoTime(b.end_time))
    if (s - cursor >= meta.min_booking_minutes) gaps.push({ start: cursor, end: s })
    cursor = Math.max(cursor, e)
  }
  if (dayEnd - cursor >= meta.min_booking_minutes) gaps.push({ start: cursor, end: dayEnd })
  return gaps
}

function Timeline({ bookings, meta }: { bookings: Booking[]; meta: Meta }) {
  const start = meta.work_day_start_hour * 60
  const total = meta.work_day_end_hour * 60 - start
  const pos = (iso: string) => ((toMinutes(isoTime(iso)) - start) / total) * 100
  const hours = Array.from({ length: meta.work_day_end_hour - meta.work_day_start_hour + 1 }, (_, i) => meta.work_day_start_hour + i)

  return (
    <div className="timeline">
      <div className="timeline-track">
        {bookings.map((b) => (
          <div
            key={b.id}
            className="timeline-busy"
            style={{ left: `${pos(b.start_time)}%`, width: `${pos(b.end_time) - pos(b.start_time)}%` }}
            title={`${formatInterval(b.start_time, b.end_time)} · ${b.title}`}
          />
        ))}
      </div>
      <div className="timeline-hours">
        {hours.map((h) => (
          <span key={h} style={{ left: `${((h * 60 - start) / total) * 100}%` }}>
            {h}
          </span>
        ))}
      </div>
    </div>
  )
}

export function RoomPage() {
  const meta = useMeta()
  const toast = useToast()
  const roomId = Number(useParams().id)
  const [params] = useSearchParams()
  const today = nowIn(meta.timezone).date
  const maxDate = addDays(today, meta.max_days_ahead)

  const [date, setDate] = useState(params.get('date') ?? today)
  const [start, setStart] = useState(params.get('start') ?? '')
  const [end, setEnd] = useState(params.get('end') ?? '')
  const [title, setTitle] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date)
  const { data, loading, error, reload } = useQuery(
    () => (validDate ? api.schedule(roomId, date) : Promise.resolve(undefined)),
    [roomId, date],
  )
  const options = useMemo(() => timeOptions(meta), [meta])
  const gaps = data ? freeGaps(data.bookings, date, meta) : []

  function pickGap(g: Gap) {
    setStart(fromMinutes(g.start))
    setEnd(fromMinutes(Math.min(g.end, g.start + 60)))
    setErrors({})
    setFormError('')
    document.getElementById('booking-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const errs = validateInterval({ date, start, end }, meta)
    if (!title.trim()) errs.title = 'Enter what the booking is for'
    else if (title.trim().length > 200) errs.title = 'Max 200 characters'
    setErrors(errs)
    setFormError('')
    if (Object.keys(errs).length) return

    setSaving(true)
    try {
      const booking = await api.createBooking({
        room_id: roomId,
        title: title.trim(),
        start_time: toLocalDateTime(date, start),
        end_time: toLocalDateTime(date, end),
      })
      toast.show(`Room ${booking.room_name} booked for ${formatInterval(booking.start_time, booking.end_time)}`)
      setTitle('')
      setStart('')
      setEnd('')
      reload()
    } catch (err) {
      const apiErr = toApiError(err)
      setFormError(apiErr.message)
      const f = apiErr.fieldErrors
      setErrors({ title: f.title, start: f.start_time, end: f.end_time })
      if (apiErr.status === 409) reload() // кто-то успел раньше, обновляем расписание
    } finally {
      setSaving(false)
    }
  }

  if (error && !data)
    return (
      <>
        <Link to="/" className="back-link">
          ← All rooms
        </Link>
        <ErrorBox error={error} onRetry={error.status === 404 ? undefined : reload} />
      </>
    )

  const room = data?.room

  return (
    <>
      <Link to="/" className="back-link">
        ← All rooms
      </Link>
      {!room ? (
        <Spinner />
      ) : (
        <div className="page-head">
          <h1>
            Room {room.name} <span className="capacity">👥 {room.capacity}</span>
          </h1>
          <p className="muted">
            {room.building}, {room.floor === 0 ? 'ground floor' : `floor ${room.floor}`}
            {room.description ? ` · ${room.description}` : ''}
          </p>
          <EquipmentBadges items={room.equipment} />
        </div>
      )}

      <div className="room-layout">
        <section className="card">
          <div className="schedule-head">
            <h2>Schedule</h2>
            <div className="date-nav">
              <button className="btn btn-ghost btn-small" disabled={date <= today} onClick={() => setDate(addDays(date, -1))} aria-label="Previous day">
                ←
              </button>
              <input type="date" value={date} min={today} max={maxDate} onChange={(e) => setDate(e.target.value)} />
              <button className="btn btn-ghost btn-small" disabled={date >= maxDate} onClick={() => setDate(addDays(date, 1))} aria-label="Next day">
                →
              </button>
            </div>
          </div>
          {validDate && <p className="muted schedule-date">{formatDate(date)}</p>}

          {error && <ErrorBox error={error} onRetry={reload} />}
          {loading && !data ? (
            <Spinner />
          ) : data ? (
            <div className={loading ? 'is-reloading' : ''}>
              <Timeline bookings={data.bookings} meta={meta} />
              <ul className="slots">
                {[
                  ...data.bookings.map((b) => ({ kind: 'busy' as const, at: toMinutes(isoTime(b.start_time)), b })),
                  ...gaps.map((g) => ({ kind: 'free' as const, at: g.start, g })),
                ]
                  .sort((a, b) => a.at - b.at)
                  .map((item) =>
                    item.kind === 'busy' ? (
                      <li key={`b${item.b.id}`} className="slot slot-busy">
                        <span className="slot-time">{formatInterval(item.b.start_time, item.b.end_time)}</span>
                        <span className="slot-text">
                          {item.b.title} <span className="muted">· {item.b.user_name}</span>
                        </span>
                      </li>
                    ) : (
                      <li key={`g${item.g.start}`} className="slot slot-free">
                        <span className="slot-time">
                          {fromMinutes(item.g.start)}–{fromMinutes(item.g.end)}
                        </span>
                        <span className="slot-text">Free</span>
                        <button className="btn btn-small" onClick={() => pickGap(item.g)}>
                          Pick
                        </button>
                      </li>
                    ),
                  )}
                {data.bookings.length === 0 && gaps.length === 0 && <li className="slot muted">It's too late to book for this day</li>}
              </ul>
            </div>
          ) : null}
        </section>

        <section className="card" id="booking-form">
          <h2>Book</h2>
          <p className="muted small">
            From {meta.work_day_start_hour}:00 to {meta.work_day_end_hour}:00, {meta.min_booking_minutes} min to{' '}
            {meta.max_booking_minutes / 60} hours, time zone {meta.timezone}
          </p>
          {formError && <ErrorBox error={formError} />}
          <form onSubmit={onSubmit} noValidate>
            <Field label="Purpose" error={errors.title}>
              <input placeholder="e.g. algorithms seminar" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <Field label="Date" error={errors.date}>
              <input type="date" value={date} min={today} max={maxDate} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <div className="row-2">
              <Field label="Start" error={errors.start}>
                <select value={start} onChange={(e) => setStart(e.target.value)}>
                  <option value="">—</option>
                  {options.slice(0, -1).map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </Field>
              <Field label="End" error={errors.end}>
                <select value={end} onChange={(e) => setEnd(e.target.value)}>
                  <option value="">—</option>
                  {options.slice(1).map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </Field>
            </div>
            <SubmitButton loading={saving}>Book</SubmitButton>
          </form>
        </section>
      </div>
    </>
  )
}
