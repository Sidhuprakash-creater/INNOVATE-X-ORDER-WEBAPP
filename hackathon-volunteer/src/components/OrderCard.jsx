import { useEffect, useState } from 'react'
import DeliverySlider from './DeliverySlider'
import { formatMoney, formatPhone, formatTime, PAYMENT_LABELS } from '../lib/format'

export default function OrderCard({
  order,
  delivered = false,
  busy = false,
  onAccept,
  onDecline,
  onDeliver,
  onExpire,
}) {
  const [enteredTeamId, setEnteredTeamId] = useState('')
  const [secondsLeft, setSecondsLeft] = useState(null)
  const items = order.items ?? []

  const isAssignedOnly = !delivered && order.assignment_status === 'ASSIGNED'
  const isAccepted = !delivered && (order.assignment_status === 'ACCEPTED' || order.assignment_status === 'OUT_FOR_DELIVERY')

  // Live countdown when awaiting acceptance
  useEffect(() => {
    if (!isAssignedOnly || !order.assignment_expires_at) {
      setSecondsLeft(null)
      return
    }

    let expiredTriggered = false
    const tick = () => {
      const ms = new Date(order.assignment_expires_at).getTime() - Date.now()
      const secs = Math.max(0, Math.ceil(ms / 1000))
      setSecondsLeft(secs)
      if (secs <= 0 && !expiredTriggered) {
        expiredTriggered = true
        onExpire?.(order)
      }
    }

    tick()
    const id = setInterval(tick, 500)
    return () => clearInterval(id)
  }, [isAssignedOnly, order.id, order.assignment_expires_at, onExpire])

  const targetTeamId = (order.team_id || '').trim().toUpperCase()
  const cleanedInput = enteredTeamId.trim().toUpperCase()

  const isVerified = delivered || (cleanedInput.length > 0 && cleanedInput === targetTeamId)
  const isWrong = !delivered && cleanedInput.length > 0 && cleanedInput !== targetTeamId

  return (
    <article
      className={`order-card ${
        delivered
          ? 'order-card--delivered'
          : isAssignedOnly
            ? 'order-card--incoming'
            : 'order-card--accepted'
      }`}
    >
      <header className="order-card__head">
        <div>
          <span className="order-card__number">#{order.order_number}</span>
          <span className="order-card__time">Ordered at {formatTime(order.created_at)}</span>
        </div>
        <span
          className={`badge ${
            delivered
              ? 'badge--success'
              : isAssignedOnly
                ? 'badge--pending'
                : 'badge--accepted'
          }`}
        >
          {delivered ? '✓ Delivered' : isAssignedOnly ? '🔔 New Request' : '✓ Accepted'}
        </span>
      </header>

      {/* Prominent Physical Delivery Table */}
      <div className="order-card__table-banner">
        <span className="order-card__table-label">Deliver To Table</span>
        <span className="order-card__table-number">{order.table_number}</span>
      </div>

      <div className="order-card__recipient">
        <p>
          Team: <strong>{order.team_id}</strong> · {order.leader_name}
        </p>
        <p>
          Phone: <a href={`tel:${order.phone}`}>{formatPhone(order.phone)}</a>
        </p>
      </div>

      <ul className="order-card__items">
        {items.map((item, idx) => (
          <li key={item.product_id ?? idx}>
            <span>
              {item.product_name} <strong className="order-card__qty">×{item.quantity}</strong>
            </span>
            <span>{formatMoney(Number(item.price) * item.quantity)}</span>
          </li>
        ))}
      </ul>

      <div className="order-card__meta">
        <div>
          <span className="muted">Total ({PAYMENT_LABELS[order.payment_method] ?? order.payment_method})</span>
          <strong>{formatMoney(order.total_amount)}</strong>
        </div>
        {delivered && order.delivered_at && (
          <span className="order-card__delivered-info">Delivered at {formatTime(order.delivered_at)}</span>
        )}
      </div>

      {/* Step 1: Awaiting Volunteer Accept / Decline with Countdown */}
      {isAssignedOnly && (
        <div className="order-card__decision">
          <div className={`countdown-banner ${secondsLeft !== null && secondsLeft <= 5 ? 'countdown-banner--urgent' : ''}`}>
            <span>⏳ Accept within</span>
            <strong>{secondsLeft !== null ? `${secondsLeft}s` : '20s'}</strong>
          </div>

          <div className="order-card__decision-actions">
            <button
              type="button"
              className="btn btn-primary btn-block btn-lg"
              disabled={busy}
              onClick={() => onAccept?.(order)}
            >
              {busy ? 'Processing…' : 'ACCEPT ORDER'}
            </button>
            <button
              type="button"
              className="btn btn-danger-ghost btn-block"
              disabled={busy}
              onClick={() => onDecline?.(order)}
            >
              DECLINE
            </button>
          </div>
        </div>
      )}

      {/* Step 2: Accepted -> Verify Team ID at Table -> Swipe to Mark Delivered */}
      {isAccepted && (
        <div className="order-card__verify">
          <label className="order-card__verify-label">
            <span>Verify Team ID at Table:</span>
            <input
              type="text"
              className={`input order-card__verify-input ${
                isVerified ? 'input--success' : isWrong ? 'input--error' : ''
              }`}
              value={enteredTeamId}
              onChange={(e) => setEnteredTeamId(e.target.value)}
              placeholder={`Ask team for their ID (e.g. ${targetTeamId.slice(0, 4)}...)`}
              autoCapitalize="characters"
            />
          </label>

          {isVerified ? (
            <p className="order-card__verify-msg order-card__verify-msg--success">
              ✓ Verified: Team <strong>{targetTeamId}</strong> confirmed at Table {order.table_number}!
            </p>
          ) : isWrong ? (
            <p className="order-card__verify-msg order-card__verify-msg--error">
              ✕ Team ID does not match! Verify table or ask team again.
            </p>
          ) : (
            <p className="order-card__verify-msg order-card__verify-msg--muted">
              🔒 Enter the table&apos;s Team ID to unlock delivery slider.
            </p>
          )}

          <div className="order-card__slider-wrapper">
            <DeliverySlider
              delivered={delivered}
              busy={busy}
              disabled={!isVerified}
              disabledMessage="Verify Team ID above to unlock"
              onConfirm={() => onDeliver?.(order, cleanedInput)}
            />
          </div>
        </div>
      )}
    </article>
  )
}
