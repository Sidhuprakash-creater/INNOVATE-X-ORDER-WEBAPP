import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { orderService } from '../services/orderService'
import { supabase } from '../lib/supabase'
import Loading from '../components/Loading'
import ErrorMessage from '../components/ErrorMessage'
import { formatDateTime, formatMoney, formatTime, PAYMENT_LABELS } from '../lib/format'

export default function History() {
  const { participant } = useApp()
  const teamId = participant?.teamId
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const load = useCallback(async (background = false) => {
    if (!background) setLoading(true)
    const { data, error } = await orderService.listMyOrders(teamId)
    if (error && !background) {
      setError(error.message || 'Could not load your orders.')
    } else if (data) {
      setOrders(data)
      setError(null)
    }
    if (!background) setLoading(false)
  }, [teamId])

  useEffect(() => {
    load()

    // Listen to live order status updates
    const channel = supabase
      ?.channel('participant-orders-history')
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'orders' },
        (payload) => {
          if (payload.new) {
            setOrders((prev) =>
              prev.map((order) => (order.id === payload.new.id ? { ...order, ...payload.new } : order)),
            )
          }
        },
      )
      .subscribe()

    return () => {
      channel?.unsubscribe()
    }
  }, [load])

  return (
    <div className="page page--narrow history-page">
      <header className="page-head">
        <div>
          <span className="eyebrow">{teamId ? `Team ${teamId}` : 'Your Activity'}</span>
          <h1>Order History</h1>
          <p className="muted">
            {teamId ? `Orders for Table ${participant?.tableNumber ?? ''} · Team ${teamId}` : 'Track active orders and review past deliveries.'}
          </p>
        </div>
        <Link to="/products" className="btn btn-secondary btn-sm">
          Menu
        </Link>
      </header>

      {error ? (
        <ErrorMessage message={error} onRetry={() => load()} />
      ) : loading ? (
        <Loading full />
      ) : orders.length === 0 ? (
        <div className="panel empty-state">
          <p className="empty-state__icon">📦</p>
          <h2>No orders yet</h2>
          <p className="muted">You haven't placed any orders yet. Choose snacks from the menu to get started!</p>
          <Link to="/products" className="btn btn-primary" style={{ marginTop: 16 }}>
            Browse Snacks
          </Link>
        </div>
      ) : (
        <div className="history-list">
          {orders.map((order) => {
            const delivered = order.order_status === 'delivered'
            const items = order.items ?? []

            return (
              <article key={order.id} className={`panel order-history-card ${delivered ? 'order-history-card--delivered' : 'order-history-card--pending'}`}>
                <div className="order-history-card__head">
                  <div>
                    <span className="order-history-card__number">#{order.order_number}</span>
                    <span className="order-history-card__time">{formatDateTime(order.created_at)}</span>
                  </div>
                  <span className={`badge ${delivered ? 'badge--success' : 'badge--pending'}`}>
                    {delivered ? '✓ Delivered' : '🟡 Order Placed'}
                  </span>
                </div>

                <div className="order-history-card__meta">
                  <span>Table <strong>{order.table_number}</strong></span>
                  <span>·</span>
                  <span>Team <strong>{order.team_id}</strong></span>
                </div>

                <ul className="order-history-card__items">
                  {items.map((item, idx) => (
                    <li key={item.product_id ?? idx}>
                      <span>{item.product_name} <em className="muted">×{item.quantity}</em></span>
                      <span>{formatMoney(Number(item.price) * item.quantity)}</span>
                    </li>
                  ))}
                </ul>

                <div className="order-history-card__foot">
                  <div className="order-history-card__total">
                    <span className="muted">Total ({PAYMENT_LABELS[order.payment_method] ?? order.payment_method}):</span>
                    <strong>{formatMoney(order.total_amount)}</strong>
                  </div>
                  <Link to={`/order/${order.id}`} className="btn btn-secondary btn-sm">
                    {delivered ? 'View Details' : 'Track Live →'}
                  </Link>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
