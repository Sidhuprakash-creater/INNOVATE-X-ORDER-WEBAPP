import { StatusBadge, PaymentBadge } from './StatusBadge'
import { formatDateTime, formatMoney, formatPhone } from '../lib/format'

const summary = (items) => (items ?? []).map((item) => `${item.product_name} × ${item.quantity}`).join(', ')

/** Orders table shared by /admin/orders and /admin/history. */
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
            <th>Created</th>
            <th>Delivered</th>
            <th>Volunteer</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => (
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
              <td>{formatDateTime(order.created_at)}</td>
              <td>{order.delivered_at ? formatDateTime(order.delivered_at) : '—'}</td>
              <td>{order.deliverer?.name ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
