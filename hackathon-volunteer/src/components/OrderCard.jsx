import { useState } from 'react'
import DeliverySlider from './DeliverySlider'
import { formatMoney, formatPhone, formatTime, PAYMENT_LABELS } from '../lib/format'

export default function OrderCard({ order, delivered = false, busy = false, onDeliver, volunteerName = '' }) {
  const [enteredTeamId, setEnteredTeamId] = useState('')
  const items = order.items ?? []

  const targetTeamId = (order.team_id || '').trim().toUpperCase()
  const cleanedInput = enteredTeamId.trim().toUpperCase()

  const isVerified = delivered || (cleanedInput.length > 0 && cleanedInput === targetTeamId)
  const isWrong = !delivered && cleanedInput.length > 0 && cleanedInput !== targetTeamId

  return (
    <article className={`order-card ${delivered ? 'order-card--delivered' : 'order-card--pending'}`}>
      <header className="order-card__head">
        <div>
          <span className="order-card__number">#{order.order_number}</span>
          <span className="order-card__time">Ordered at {formatTime(order.created_at)}</span>
        </div>
        <span className={`badge ${delivered ? 'badge--success' : 'badge--pending'}`}>
          {delivered ? '✓ Delivered' : '🟡 Pending'}
        </span>
      </header>

      {/* Prominent Physical Delivery Table */}
      <div className="order-card__table-banner">
        <span className="order-card__table-label">Deliver To Table</span>
        <span className="order-card__table-number">{order.table_number}</span>
      </div>

      <div className="order-card__recipient">
        <p>Leader: <strong>{order.leader_name}</strong></p>
        <p>Phone: <a href={`tel:${order.phone}`}>{formatPhone(order.phone)}</a></p>
      </div>

      <ul className="order-card__items">
        {items.map((item, idx) => (
          <li key={item.product_id ?? idx}>
            <span>{item.product_name} <strong className="order-card__qty">×{item.quantity}</strong></span>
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
          <span className="order-card__delivered-info">
            Delivered at {formatTime(order.delivered_at)}
          </span>
        )}
      </div>

      {/* Team ID Verification Step (Active for Pending Orders) */}
      {!delivered && (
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
              🔒 Enter the table's Team ID to unlock delivery slider.
            </p>
          )}

          <div className="order-card__slider-wrapper">
            <DeliverySlider
              delivered={delivered}
              busy={busy}
              disabled={!isVerified}
              disabledMessage="Verify Team ID above to unlock"
              onConfirm={() => onDeliver(order, volunteerName)}
            />
          </div>
        </div>
      )}
    </article>
  )
}
