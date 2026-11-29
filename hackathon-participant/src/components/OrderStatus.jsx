/** Live order status: yellow "order placed" or the green delivered confirmation. */
export default function OrderStatus({ status }) {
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
      </div>
    )
  }

  return (
    <div className="status status--pending" role="status" aria-live="polite">
      <span className="status__dot" aria-hidden="true" />
      <h2>Order placed</h2>
      <p>Waiting for delivery…</p>
    </div>
  )
}
