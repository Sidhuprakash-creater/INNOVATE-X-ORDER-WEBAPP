import { useEffect, useState } from 'react'
import { StatusBadge, PaymentBadge } from './StatusBadge'
import { formatDateTime, formatMoney, formatPhone, formatTime } from '../lib/format'

const summary = (items) => (items ?? []).map((item) => `${item.product_name} × ${item.quantity}`).join(', ')

const ASSIGNMENT_BADGE = {
  WAITING: { label: 'WAITING', cls: 'badge--pending' },
  ASSIGNED: { label: 'ASSIGNED', cls: 'badge--pending' },
  ACCEPTED: { label: 'ACCEPTED', cls: 'badge--success' },
  OUT_FOR_DELIVERY: { label: 'OUT FOR DELIVERY', cls: 'badge--success' },
  COMPLETED: { label: 'DELIVERED', cls: 'badge--success' },
  EXPIRED: { label: 'EXPIRED', cls: 'badge--danger' },
  DECLINED: { label: 'DECLINED', cls: 'badge--danger' },
}

export function formatDurationMs(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000))
  const hrs = Math.floor(totalSec / 3600)
  const mins = Math.floor((totalSec % 3600) / 60)
  const secs = totalSec % 60
  if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`
  if (mins > 0) return `${mins}m ${secs}s`
  return `${secs}s`
}

export function LiveAcceptTimer({ acceptedAt, deliveredAt, prefix = 'Accepted' }) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!acceptedAt || deliveredAt) return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [acceptedAt, deliveredAt])

  if (!acceptedAt) return null
  const start = new Date(acceptedAt).getTime()
  const end = deliveredAt ? new Date(deliveredAt).getTime() : now
  const label = deliveredAt ? 'Delivered in' : `${prefix} for`
  return (
    <span style={{ color: deliveredAt ? 'var(--muted)' : 'var(--success)', fontVariantNumeric: 'tabular-nums' }}>
      {label} {formatDurationMs(end - start)}
    </span>
  )
}

/** Orders table shared by /admin, /admin/orders and /admin/history. */
export default function OrdersTable({ orders }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Order #</th>
            <th>Team</th>
            <th>Table</th>
            <th>Phone</th>
            <th className="col-products">Products</th>
            <th className="num">Amount</th>
            <th>Payment</th>
            <th>Status</th>
            <th>Assignment</th>
            <th>Created</th>
            <th>Delivered</th>
            <th>Volunteer</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => {
            const assignState = order.assignment_status || (order.order_status === 'delivered' ? 'COMPLETED' : 'WAITING')
            const badge = ASSIGNMENT_BADGE[assignState] || ASSIGNMENT_BADGE.WAITING
            const volunteerName = order.deliverer?.name || order.assignee?.name || 'Not assigned'

            return (
              <tr key={order.id}>
                <td className="strong">#{order.order_number}</td>
                <td>
                  {order.team_id}
                  <small className="block muted">{order.leader_name}</small>
                </td>
                <td className="strong">{order.table_number}</td>
                <td>{formatPhone(order.phone)}</td>
                <td className="col-products">{summary(order.items)}</td>
                <td className="num">{formatMoney(order.total_amount)}</td>
                <td>
                  <PaymentBadge method={order.payment_method} />
                </td>
                <td>
                  <StatusBadge status={order.order_status} />
                </td>
                <td>
                  <span className={`badge ${badge.cls}`}>{badge.label}</span>
                  {order.assigned_at && (
                    <small className="block muted">
                      Asg: {formatTime(order.assigned_at)}
                      {order.accepted_at ? ` · Acc: ${formatTime(order.accepted_at)}` : ''}
                    </small>
                  )}
                  {order.accepted_at && (
                    <small className="block">
                      <LiveAcceptTimer
                        acceptedAt={order.accepted_at}
                        deliveredAt={order.order_status === 'delivered' ? order.delivered_at : null}
                      />
                    </small>
                  )}
                </td>
                <td>{formatDateTime(order.created_at)}</td>
                <td>{order.delivered_at ? formatDateTime(order.delivered_at) : '—'}</td>
                <td>{volunteerName}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
