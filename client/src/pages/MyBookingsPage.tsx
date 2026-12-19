import { useState } from 'react'
import { Link } from 'react-router-dom'
import { toApiError } from '../api/client'
import { api } from '../api/endpoints'
import type { Booking } from '../api/types'
import { useToast } from '../components/Toast'
import { Empty, ErrorBox, Spinner, StatusBadge } from '../components/ui'
import { formatDate, formatInterval, isoDate } from '../utils/time'
import { useQuery } from '../utils/useQuery'

type Tab = 'upcoming' | 'past'

export function MyBookingsPage() {
  const [tab, setTab] = useState<Tab>('upcoming')
  const { data, loading, error, reload } = useQuery(() => api.myBookings(tab), [tab])
  const [cancelling, setCancelling] = useState<number | null>(null)
  const toast = useToast()

  async function cancel(b: Booking) {
    if (!confirm(`Cancel booking "${b.title}" (${b.room_name}, ${formatInterval(b.start_time, b.end_time)})?`)) return
    setCancelling(b.id)
    try {
      await api.cancelBooking(b.id)
      toast.show('Booking cancelled')
      reload()
    } catch (err) {
      toast.show(toApiError(err).message, 'error')
    } finally {
      setCancelling(null)
    }
  }

  const now = Date.now()

  return (
    <>
      <div className="page-head">
        <h1>My bookings</h1>
      </div>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'upcoming'} className={tab === 'upcoming' ? 'tab tab-on' : 'tab'} onClick={() => setTab('upcoming')}>
          Upcoming
        </button>
        <button role="tab" aria-selected={tab === 'past'} className={tab === 'past' ? 'tab tab-on' : 'tab'} onClick={() => setTab('past')}>
          History
        </button>
      </div>

      {error ? (
        <ErrorBox error={error} onRetry={reload} />
      ) : loading && !data ? (
        <Spinner />
      ) : !data?.length ? (
        <Empty>
          {tab === 'upcoming' ? (
            <>
              No upcoming bookings <Link to="/find">find a free room</Link>
            </>
          ) : (
            'Past and cancelled bookings will be here'
          )}
        </Empty>
      ) : (
        <ul className={`booking-list ${loading ? 'is-reloading' : ''}`}>
          {data.map((b) => {
            const started = new Date(b.start_time).getTime() <= now
            const ended = new Date(b.end_time).getTime() <= now
            return (
              <li key={b.id} className="card booking-item">
                <div className="booking-when">
                  <b>{formatDate(isoDate(b.start_time))}</b>
                  <span>{formatInterval(b.start_time, b.end_time)}</span>
                </div>
                <div className="booking-what">
                  <div className="booking-title">{b.title}</div>
                  <Link to={`/rooms/${b.room_id}?date=${isoDate(b.start_time)}`}>Room {b.room_name}</Link>
                </div>
                <StatusBadge status={b.status} ended={ended} />
                {b.status === 'active' && !started && (
                  <button className="btn btn-danger btn-small" disabled={cancelling === b.id} onClick={() => cancel(b)}>
                    {cancelling === b.id ? 'Cancelling...' : 'Cancel'}
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}
