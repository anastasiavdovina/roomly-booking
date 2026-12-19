import { useState, type FormEvent } from 'react'
import { toApiError } from '../api/client'
import { api } from '../api/endpoints'
import type { Booking, BookingStatus, EquipmentCode, Room } from '../api/types'
import { useMeta } from '../components/MetaContext'
import { useToast } from '../components/Toast'
import { Empty, EquipmentBadges, EquipmentPicker, ErrorBox, Field, Spinner, StatusBadge, SubmitButton } from '../components/ui'
import { formatInterval, isoDate, nowIn } from '../utils/time'
import { useQuery } from '../utils/useQuery'

export function AdminPage() {
  const [tab, setTab] = useState<'rooms' | 'bookings'>('rooms')
  return (
    <>
      <div className="page-head">
        <h1>Admin</h1>
      </div>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'rooms'} className={tab === 'rooms' ? 'tab tab-on' : 'tab'} onClick={() => setTab('rooms')}>
          Rooms
        </button>
        <button role="tab" aria-selected={tab === 'bookings'} className={tab === 'bookings' ? 'tab tab-on' : 'tab'} onClick={() => setTab('bookings')}>
          All bookings
        </button>
      </div>
      {tab === 'rooms' ? <RoomsAdmin /> : <BookingsAdmin />}
    </>
  )
}

// --- аудитории ---

interface RoomFormState {
  name: string
  building: string
  floor: string
  capacity: string
  equipment: EquipmentCode[]
  description: string
}

const emptyRoom: RoomFormState = { name: '', building: '', floor: '1', capacity: '', equipment: [], description: '' }

function RoomForm({ room, onDone, onCancel }: { room?: Room; onDone: () => void; onCancel: () => void }) {
  const toast = useToast()
  const [form, setForm] = useState<RoomFormState>(
    room
      ? { ...room, floor: String(room.floor), capacity: String(room.capacity), description: room.description ?? '' }
      : emptyRoom,
  )
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  const set = (key: keyof RoomFormState) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }))

  function validate() {
    const errs: Record<string, string> = {}
    if (!form.name.trim()) errs.name = 'Enter room name'
    else if (form.name.trim().length > 50) errs.name = 'Max 50 characters'
    if (!form.building.trim()) errs.building = 'Enter building'
    const floor = Number(form.floor)
    if (form.floor === '' || !Number.isInteger(floor) || floor < -5 || floor > 100) errs.floor = 'Whole number from -5 to 100'
    const cap = Number(form.capacity)
    if (form.capacity === '' || !Number.isInteger(cap) || cap < 1 || cap > 1000) errs.capacity = 'Whole number from 1 to 1000'
    if (form.description.length > 500) errs.description = 'Max 500 characters'
    return errs
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const errs = validate()
    setErrors(errs)
    setFormError('')
    if (Object.keys(errs).length) return
    const payload = {
      name: form.name.trim(),
      building: form.building.trim(),
      floor: Number(form.floor),
      capacity: Number(form.capacity),
      equipment: form.equipment,
      description: form.description.trim() || null,
    }
    setSaving(true)
    try {
      if (room) await api.updateRoom(room.id, payload)
      else await api.createRoom(payload)
      toast.show(room ? 'Room updated' : 'Room added')
      onDone()
    } catch (err) {
      const apiErr = toApiError(err)
      if (apiErr.status === 409) setErrors({ name: apiErr.message })
      else {
        setFormError(apiErr.message)
        setErrors(apiErr.fieldErrors)
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="card room-form" onSubmit={onSubmit} noValidate>
      <h2>{room ? `Edit ${room.name}` : 'New room'}</h2>
      {formError && <ErrorBox error={formError} />}
      <div className="filters-row">
        <Field label="Name" error={errors.name}>
          <input value={form.name} onChange={set('name')} placeholder="A-205" autoFocus />
        </Field>
        <Field label="Building" error={errors.building}>
          <input value={form.building} onChange={set('building')} placeholder="Building A" />
        </Field>
        <Field label="Floor" error={errors.floor}>
          <input type="number" value={form.floor} onChange={set('floor')} />
        </Field>
        <Field label="Capacity" error={errors.capacity}>
          <input type="number" min={1} value={form.capacity} onChange={set('capacity')} />
        </Field>
      </div>
      <Field label="Equipment" group>
        <EquipmentPicker value={form.equipment} onChange={(equipment) => setForm((f) => ({ ...f, equipment }))} />
      </Field>
      <Field label="Description" error={errors.description}>
        <textarea rows={2} value={form.description} onChange={set('description')} maxLength={500} />
      </Field>
      <div className="form-actions">
        <SubmitButton loading={saving}>{room ? 'Save' : 'Add'}</SubmitButton>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}

function RoomsAdmin() {
  const toast = useToast()
  const { data, loading, error, reload } = useQuery(() => api.rooms({ include_inactive: true }), [])
  const [editing, setEditing] = useState<Room | 'new' | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)

  async function toggleActive(room: Room) {
    if (room.is_active && !confirm(`Disable room ${room.name}? Nobody will be able to book it`)) return
    setBusyId(room.id)
    try {
      if (room.is_active) await api.deactivateRoom(room.id)
      else await api.updateRoom(room.id, { is_active: true })
      toast.show(room.is_active ? `Room ${room.name} disabled` : `Room ${room.name} is available again`)
      reload()
    } catch (err) {
      toast.show(toApiError(err).message, 'error')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <>
      {editing ? (
        <RoomForm
          key={editing === 'new' ? 'new' : editing.id}
          room={editing === 'new' ? undefined : editing}
          onCancel={() => setEditing(null)}
          onDone={() => {
            setEditing(null)
            reload()
          }}
        />
      ) : (
        <button className="btn btn-primary add-room" onClick={() => setEditing('new')}>
          + Add room
        </button>
      )}

      {error ? (
        <ErrorBox error={error} onRetry={reload} />
      ) : loading && !data ? (
        <Spinner />
      ) : !data?.length ? (
        <Empty>No rooms yet</Empty>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Building / floor</th>
                <th>Seats</th>
                <th>Equipment</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.map((r) => (
                <tr key={r.id} className={r.is_active ? '' : 'row-inactive'}>
                  <td>
                    <b>{r.name}</b>
                  </td>
                  <td>
                    {r.building}, floor {r.floor}
                  </td>
                  <td>{r.capacity}</td>
                  <td>
                    <EquipmentBadges items={r.equipment} />
                  </td>
                  <td>{r.is_active ? <span className="status status-active">Available</span> : <span className="status status-cancelled">Disabled</span>}</td>
                  <td className="actions">
                    <button className="btn btn-small" onClick={() => setEditing(r)}>
                      Edit
                    </button>
                    <button className={`btn btn-small ${r.is_active ? 'btn-danger' : ''}`} disabled={busyId === r.id} onClick={() => toggleActive(r)}>
                      {r.is_active ? 'Disable' : 'Enable'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

// --- брони ---

function BookingsAdmin() {
  const meta = useMeta()
  const toast = useToast()
  const [date, setDate] = useState(nowIn(meta.timezone).date)
  const [roomId, setRoomId] = useState('')
  const [status, setStatus] = useState<BookingStatus | ''>('active')
  const rooms = useQuery(() => api.rooms({ include_inactive: true }), [])
  const { data, loading, error, reload } = useQuery(
    () => api.adminBookings({ date: date || undefined, room_id: roomId ? Number(roomId) : undefined, status: status || undefined }),
    [date, roomId, status],
  )
  const [busyId, setBusyId] = useState<number | null>(null)

  async function cancel(b: Booking) {
    if (!confirm(`Cancel booking "${b.title}" by ${b.user_name}?`)) return
    setBusyId(b.id)
    try {
      await api.cancelBooking(b.id)
      toast.show('Booking cancelled')
      reload()
    } catch (err) {
      toast.show(toApiError(err).message, 'error')
    } finally {
      setBusyId(null)
    }
  }

  const now = Date.now()

  return (
    <>
      <div className="card filters">
        <div className="filters-row">
          <Field label="Date" hint="clear it to see all dates">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Room">
            <select value={roomId} onChange={(e) => setRoomId(e.target.value)}>
              <option value="">All</option>
              {rooms.data?.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Status">
            <select value={status} onChange={(e) => setStatus(e.target.value as BookingStatus | '')}>
              <option value="">Any</option>
              <option value="active">Active</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </Field>
        </div>
      </div>

      {error ? (
        <ErrorBox error={error} onRetry={reload} />
      ) : loading && !data ? (
        <Spinner />
      ) : !data?.length ? (
        <Empty>No bookings found</Empty>
      ) : (
        <div className={`table-wrap ${loading ? 'is-reloading' : ''}`}>
          <table className="table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Time</th>
                <th>Room</th>
                <th>Purpose</th>
                <th>Who</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.map((b) => {
                const ended = new Date(b.end_time).getTime() <= now
                return (
                  <tr key={b.id}>
                    <td>{isoDate(b.start_time)}</td>
                    <td>{formatInterval(b.start_time, b.end_time)}</td>
                    <td>{b.room_name}</td>
                    <td>{b.title}</td>
                    <td>{b.user_name}</td>
                    <td>
                      <StatusBadge status={b.status} ended={ended} />
                    </td>
                    <td className="actions">
                      {b.status === 'active' && !ended && (
                        <button className="btn btn-danger btn-small" disabled={busyId === b.id} onClick={() => cancel(b)}>
                          Cancel
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
