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
