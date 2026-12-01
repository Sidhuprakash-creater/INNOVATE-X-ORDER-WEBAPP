import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useOrderRealtime } from '../hooks/useOrderRealtime'
import OrderStatus from '../components/OrderStatus'
import Loading from '../components/Loading'
import ErrorMessage from '../components/ErrorMessage'
import { formatMoney, formatTime, PAYMENT_LABELS } from '../lib/format'
import { orderService } from '../services/orderService'

export default function Order() {
  const { orderId } = useParams()
  const [order, setOrder] = useState(null)
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const load = useCallback(
    async (background = false) => {
      const { data, error } = await orderService.getOrder(orderId)
      if (error) {
        if (!background) {
          setError(error.message)
          setLoading(false)
        }
        return
      }
      if (!data) {
        setError('We could not find this order on this device.')
        setLoading(false)
        return
      }
      const { items: lines, ...rest } = data
      setOrder(rest)
      setItems(lines ?? [])
      setError(null)
      setLoading(false)
    },
    [orderId],
  )

  useEffect(() => {
    setLoading(true)
    load()
  }, [load])

  // Status changes arrive live; refetch so joined volunteer name & phone update too.
  const live = useOrderRealtime(orderId, (payload) => {
    if (payload?.new) setOrder((prev) => (prev ? { ...prev, ...payload.new } : prev))
    load(true)
  })

  // Realtime is down: poll until the order is delivered.
  const delivered = order?.order_status === 'delivered'
  useEffect(() => {
    if (live || delivered) return undefined
    const id = setInterval(() => load(true), 15000)
    return () => clearInterval(id)
  }, [live, delivered, load])

  if (loading) {
    return (
      <div className="page page--narrow">
        <Loading full />
      </div>
    )
  }

  if (error || !order) {
    return (
      <div className="page page--narrow">
        <ErrorMessage title="Order not found" message={error || 'This order could not be loaded.'}>
          <Link to="/" className="btn btn-primary">
            Start again
          </Link>
        </ErrorMessage>
      </div>
    )
  }

  return (
    <div className="page page--narrow order">
      <header className="order__head">
        <span className="eyebrow">Order #{order.order_number}</span>
        <span className="order__time">Placed at {formatTime(order.created_at)}</span>
      </header>

      <dl className="details panel">
        <div>
          <dt>Table</dt>
          <dd className="details__big">{order.table_number}</dd>
        </div>
        <div>
          <dt>Team</dt>
          <dd>
            {order.team_id} · {order.leader_name}
          </dd>
        </div>
      </dl>

      <section className="panel">
        <ul className="order__items">
          {items.map((item) => (
            <li key={item.product_id}>
              <span>
                {item.product_name} <em>× {item.quantity}</em>
              </span>
              <span>{formatMoney(Number(item.price) * item.quantity)}</span>
            </li>
          ))}
        </ul>
        <div className="order__total">
          <span>Total</span>
          <strong>{formatMoney(order.total_amount)}</strong>
        </div>
        <p className="order__payment">
          Payment: <strong>{PAYMENT_LABELS[order.payment_method] ?? order.payment_method}</strong>
          <span> · pay when your order arrives</span>
        </p>
      </section>

      <OrderStatus status={order.order_status} order={order} />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 16 }}>
        {delivered ? (
          <Link to="/products" className="btn btn-primary btn-block">
            Order more snacks
          </Link>
        ) : (
          <Link to="/products" className="btn btn-secondary btn-block">
            ← Browse Menu
          </Link>
        )}
        <Link to="/history" className="btn btn-ghost btn-block" style={{ textAlign: 'center' }}>
          View all your orders
        </Link>
      </div>
    </div>
  )
}
