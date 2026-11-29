import { useState } from 'react'
import DeliverySlider from './DeliverySlider'
import { PaymentBadge } from './StatusBadge'
import { formatMoney, formatPhone, formatTime, timeAgo } from '../lib/format'

/**
 * Order card used by the volunteer board (with slider) and the "delivered"
 * list (with a note). The table number is the largest element on purpose —
 * it is where the volunteer has to go.
 */
export default function OrderCard({ order, delivered = false, busy = false, onDeliver, note }) {
  const [enteredTeamId, setEnteredTeamId] = useState('')
  const items = order.items ?? []

  const targetTeamId = (order.team_id || '').trim().toUpperCase()
  const cleanedInput = enteredTeamId.trim().toUpperCase()

  const isVerified = delivered || (cleanedInput.length > 0 && cleanedInput === targetTeamId)
  const isWrong = !delivered && cleanedInput.length > 0 && cleanedInput !== targetTeamId

  return (
    <article className={`order-card ${delivered ? 'order-card--done' : ''}`}>
      <header className="order-card__top">
        <span className="order-card__num">#{order.order_number}</span>
        <span className="order-card__time">
          {formatTime(order.created_at)} · {timeAgo(order.created_at)}
        </span>
      </header>

      <div className="order-card__table">
        <span>Table</span>
        <strong>{order.table_number}</strong>
      </div>

      <dl className="order-card__meta">
        <div>
          <dt>Team</dt>
          <dd>
            {order.team_id} · {order.leader_name}
          </dd>
        </div>
        <div>
          <dt>Phone</dt>
          <dd>
            <a href={`tel:${order.phone}`}>{formatPhone(order.phone)}</a>
          </dd>
        </div>
        <div>
          <dt>Payment</dt>
          <dd>
            <PaymentBadge method={order.payment_method} />
          </dd>
        </div>
      </dl>

      <ul className="order-card__items">
        {items.map((item) => (
          <li key={item.product_id}>
            <span>{item.product_name}</span>
            <em>× {item.quantity}</em>
          </li>
        ))}
      </ul>

      <footer className="order-card__foot">
        <span>Total</span>
        <strong>{formatMoney(order.total_amount)}</strong>
      </footer>

      {onDeliver && !delivered && (
        <div style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--muted)' }}>
            Verify Team ID at Table:
            <input
              type="text"
              className="input"
              style={{
                marginTop: '4px',
                borderColor: isVerified ? 'var(--success)' : isWrong ? 'var(--danger)' : undefined,
                background: isVerified ? 'rgba(52, 211, 153, 0.08)' : isWrong ? 'rgba(248, 113, 113, 0.08)' : undefined,
              }}
              value={enteredTeamId}
              onChange={(e) => setEnteredTeamId(e.target.value)}
              placeholder="Ask team for their ID..."
              autoCapitalize="characters"
            />
          </label>

          {isVerified ? (
            <p style={{ margin: 0, fontSize: '12px', color: 'var(--success)', fontWeight: 600 }}>
              ✓ Verified: Team {targetTeamId} confirmed!
            </p>
          ) : isWrong ? (
            <p style={{ margin: 0, fontSize: '12px', color: 'var(--danger)' }}>
              ✕ Incorrect Team ID for Table {order.table_number}
            </p>
          ) : (
            <p style={{ margin: 0, fontSize: '12px', color: 'var(--muted)' }}>
              🔒 Enter Team ID to unlock delivery slider
            </p>
          )}

          <DeliverySlider
            delivered={delivered}
            busy={busy}
            disabled={!isVerified}
            disabledMessage="Enter Team ID to unlock"
            onConfirm={() => onDeliver(order)}
          />
        </div>
      )}

      {note}
    </article>
  )
}
