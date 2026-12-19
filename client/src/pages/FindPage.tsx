import { useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { toApiError, type ApiError } from '../api/client'
import { api } from '../api/endpoints'
import type { EquipmentCode, Room } from '../api/types'
import { useMeta } from '../components/MetaContext'
import { Empty, EquipmentPicker, ErrorBox, Field, SubmitButton } from '../components/ui'
import { addDays, formatDate, nowIn, timeOptions, toLocalDateTime, validateInterval } from '../utils/time'
import { RoomCard } from './RoomsPage'

export function FindPage() {
  const meta = useMeta()
  const today = nowIn(meta.timezone).date
  const options = useMemo(() => timeOptions(meta), [meta])

  const [date, setDate] = useState(today)
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [capacity, setCapacity] = useState('')
  const [equipment, setEquipment] = useState<EquipmentCode[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<ApiError>()
  const [result, setResult] = useState<{ rooms: Room[]; date: string; start: string; end: string }>()

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const errs = validateInterval({ date, start, end }, meta)
    const cap = Number(capacity)
    if (capacity && (!Number.isInteger(cap) || cap < 1 || cap > 1000)) errs.capacity = 'Whole number from 1 to 1000'
    setErrors(errs)
    setError(undefined)
    if (Object.keys(errs).length) return

    setLoading(true)
    try {
      const rooms = await api.availableRooms({
        start: toLocalDateTime(date, start),
        end: toLocalDateTime(date, end),
        min_capacity: capacity ? cap : undefined,
        equipment,
      })
      setResult({ rooms, date, start, end })
    } catch (err) {
      setError(toApiError(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <div className="page-head">
        <h1>Find a free room</h1>
        <p className="muted">Choose time and what you need, we will show rooms that are free for the whole time</p>
      </div>

      <form className="card filters" onSubmit={onSubmit} noValidate>
        <div className="filters-row">
          <Field label="Date" error={errors.date}>
            <input type="date" value={date} min={today} max={addDays(today, meta.max_days_ahead)} onChange={(e) => setDate(e.target.value)} />
          </Field>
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
          <Field label="People" error={errors.capacity}>
            <input type="number" min={1} max={1000} placeholder="any" value={capacity} onChange={(e) => setCapacity(e.target.value)} />
          </Field>
        </div>
        <div className="filters-row filters-bottom">
          <EquipmentPicker value={equipment} onChange={setEquipment} />
          <SubmitButton loading={loading}>Search</SubmitButton>
        </div>
      </form>

      {error && <ErrorBox error={error} />}
      {result &&
        (result.rooms.length === 0 ? (
          <Empty>
            No free rooms for {formatDate(result.date)} {result.start}–{result.end}, try another time
          </Empty>
        ) : (
          <>
            <h2 className="result-title">
              Free on {formatDate(result.date)}, {result.start}–{result.end}: {result.rooms.length}
            </h2>
            <div className="grid">
              {result.rooms.map((room) => (
                <RoomCard
                  key={room.id}
                  room={room}
                  action={
                    <Link
                      className="btn btn-primary"
                      to={`/rooms/${room.id}?date=${result.date}&start=${result.start}&end=${result.end}`}
                    >
                      Book
                    </Link>
                  }
                />
              ))}
            </div>
          </>
        ))}
    </>
  )
}
