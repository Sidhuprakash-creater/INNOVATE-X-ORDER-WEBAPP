export function StatusBadge({ status }) {
  const delivered = status === 'delivered'
  return (
    <span className={`badge ${delivered ? 'badge--success' : 'badge--pending'}`}>
      <i className="badge__dot" aria-hidden="true" />
      {delivered ? 'Delivered' : 'Pending'}
    </span>
  )
}

export function PaymentBadge({ method }) {
  const upi = method === 'upi'
  return <span className={`badge ${upi ? 'badge--accent' : 'badge--neutral'}`}>{upi ? 'UPI' : 'Cash'}</span>
}

/** Small indicator showing whether live updates are connected. */
export function LiveStatus({ live }) {
  return (
    <span className={`live-status ${live ? '' : 'live-status--off'}`} title={live ? 'Realtime connected' : 'Realtime reconnecting — refreshing every few seconds'}>
      <i className="live-status__dot" aria-hidden="true" />
      {live ? 'Live' : 'Reconnecting…'}
    </span>
  )
}
