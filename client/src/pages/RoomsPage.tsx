import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/endpoints'
import type { EquipmentCode, Room } from '../api/types'
import { Empty, EquipmentBadges, EquipmentPicker, ErrorBox, Field, Spinner } from '../components/ui'
import { useDebounced, useQuery } from '../utils/useQuery'

export function RoomCard({ room, action }: { room: Room; action?: React.ReactNode }) {
  return (
    <div className="card room-card">
      <div className="room-card-head">
        <h3>{room.name}</h3>
        <span className="capacity" title="Capacity">
          👥 {room.capacity}
        </span>
      </div>
      <div className="muted">
        {room.building}, {room.floor === 0 ? 'ground floor' : `floor ${room.floor}`}
      </div>
      {room.description && <p className="room-desc">{room.description}</p>}
      <EquipmentBadges items={room.equipment} />
      <div className="room-card-actions">
        {action ?? (
          <Link className="btn btn-primary" to={`/rooms/${room.id}`}>
            Schedule & booking
          </Link>
        )}
      </div>
    </div>
  )
}

export function RoomsPage() {
  const [q, setQ] = useState('')
  const [capacity, setCapacity] = useState('')
  const [equipment, setEquipment] = useState<EquipmentCode[]>([])

  const debouncedQ = useDebounced(q.trim())
  const capNum = Number(capacity)
  const capacityError =
    capacity && (!Number.isInteger(capNum) || capNum < 1 || capNum > 1000) ? 'Whole number from 1 to 1000' : ''
  const minCapacity = capacity && !capacityError ? capNum : undefined

  const { data, loading, error, reload } = useQuery(
    () => api.rooms({ q: debouncedQ, min_capacity: minCapacity, equipment }),
    [debouncedQ, minCapacity, equipment.join(',')],
  )

  const hasFilters = Boolean(q || capacity || equipment.length)

  return (
    <>
      <div className="page-head">
        <h1>Rooms</h1>
        <p className="muted">Pick a room, check its schedule and book free time</p>
      </div>

      <div className="card filters">
        <div className="filters-row">
          <Field label="Search">
            <input placeholder="Name, building, description" value={q} onChange={(e) => setQ(e.target.value)} />
          </Field>
          <Field label="Min capacity" error={capacityError}>
            <input type="number" min={1} max={1000} placeholder="e.g. 20" value={capacity} onChange={(e) => setCapacity(e.target.value)} />
          </Field>
        </div>
        <div className="filters-row filters-bottom">
          <EquipmentPicker value={equipment} onChange={setEquipment} />
          {hasFilters && (
            <button
              className="btn btn-ghost btn-small"
              onClick={() => {
                setQ('')
                setCapacity('')
                setEquipment([])
              }}
            >
              Reset filters
            </button>
          )}
        </div>
      </div>

      {error ? (
        <ErrorBox error={error} onRetry={reload} />
      ) : loading && !data ? (
        <Spinner />
      ) : data && data.length === 0 ? (
        <Empty>No rooms found for these filters</Empty>
      ) : (
        <div className={`grid ${loading ? 'is-reloading' : ''}`}>
          {data?.map((room) => <RoomCard key={room.id} room={room} />)}
        </div>
      )}
    </>
  )
}
