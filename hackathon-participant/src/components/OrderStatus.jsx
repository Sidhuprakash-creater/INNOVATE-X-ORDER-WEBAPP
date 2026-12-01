import { useEffect, useState } from 'react'
import { formatTime } from '../lib/format'

function formatDurationMs(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000))
  const hrs = Math.floor(totalSec / 3600)
  const mins = Math.floor((totalSec % 3600) / 60)
  const secs = totalSec % 60
  if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`
  if (mins > 0) return `${mins}m ${secs}s`
  return `${secs}s`
}

/** Live order status: pending/assigned/accepted with volunteer contact & elapsed timer, or delivered. */
export default function OrderStatus({ status, order }) {
  const [now, setNow] = useState(() => Date.now())

  const acceptedAt = order?.accepted_at
  const isAccepted = status !== 'delivered' && order?.assignment_status && ['ACCEPTED', 'OUT_FOR_DELIVERY'].includes(order.assignment_status)
  const volunteer = order?.volunteer || order?.deliverer

  useEffect(() => {
    if (!acceptedAt || status === 'delivered') return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [acceptedAt, status])

  if (status === 'delivered') {
    return (
      <div className="status status--delivered" role="status" aria-live="polite">
        <span className="status__check" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <h2>Order delivered</h2>
        <span className="badge badge--success">Completed</span>
        {volunteer?.name && (
          <p style={{ marginTop: '6px', fontSize: '14px', color: 'var(--muted)' }}>
            Delivered by <strong>{volunteer.name}</strong>
            {volunteer.phone ? (
              <>
                {' '}
                · <a href={`tel:${volunteer.phone}`} style={{ color: 'var(--accent-strong)' }}>{volunteer.phone}</a>
              </>
            ) : null}
          </p>
        )}
      </div>
    )
  }

  return (
    <div className="status status--pending" role="status" aria-live="polite">
      <span className="status__dot" aria-hidden="true" />
      <h2>{isAccepted ? 'Volunteer on the way!' : 'Order placed'}</h2>
      <p>
        {isAccepted && acceptedAt
          ? `Accepted ${formatDurationMs(now - new Date(acceptedAt).getTime())} ago (at ${formatTime(acceptedAt)})`
          : order?.assignment_status === 'ASSIGNED'
            ? 'Assigning to a volunteer…'
            : 'Waiting for delivery…'}
      </p>

      {volunteer?.name && (
        <div
          style={{
            marginTop: '12px',
            padding: '10px 14px',
            borderRadius: '10px',
            background: 'rgba(255, 255, 255, 0.05)',
            border: '1px solid var(--border)',
            display: 'flex',
            flexDirection: 'column',
            gap: '4px',
            fontSize: '14px',
          }}
        >
          <span>
            Runner: <strong>{volunteer.name}</strong>
          </span>
          {volunteer.phone && (
            <span>
              Phone:{' '}
              <a href={`tel:${volunteer.phone}`} style={{ color: 'var(--accent-strong)', fontWeight: 700 }}>
                📞 {volunteer.phone}
              </a>
            </span>
          )}
        </div>
      )}
    </div>
  )
}
