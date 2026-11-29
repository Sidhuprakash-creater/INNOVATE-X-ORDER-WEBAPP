import DeliverySlider from './DeliverySlider'
import { PaymentBadge } from './StatusBadge'
import { formatMoney, formatPhone, formatTime, timeAgo } from '../lib/format'

/**
 * Order card used by the volunteer board (with slider) and the "delivered"
 * list (with a note). The table number is the largest element on purpose —
 * it is where the volunteer has to go.
 */
export default function OrderCard({ order, delivered = false, busy = false, onDeliver, note }) {
  const items = order.items ?? []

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

      {onDeliver && <DeliverySlider delivered={delivered} busy={busy} onConfirm={() => onDeliver(order)} />}
      {note}
    </article>
  )
}
