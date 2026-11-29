import { useState } from 'react'
import { useRealtimeOrders } from '../hooks/useRealtimeOrders'
import { orderService } from '../services/orderService'
import { useVolunteer } from '../lib/volunteerSession'
import OrderCard from '../components/OrderCard'
import Loading from '../components/Loading'
import ErrorMessage from '../components/ErrorMessage'

export default function PendingOrders() {
  const { data, loading, error, live, refetch, setData } = useRealtimeOrders('pending', orderService.listPending)
  const { volunteerName, setShowPrompt } = useVolunteer()
  const [busyIds, setBusyIds] = useState(() => new Set())
  const [notice, setNotice] = useState(null)
  const [failure, setFailure] = useState(null)

  const setBusy = (id, on) =>
    setBusyIds((prev) => {
      const next = new Set(prev)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })

  const deliver = async (order) => {
    if (busyIds.has(order.id)) return
    if (!volunteerName) {
      setShowPrompt(true)
      return
    }

    setBusy(order.id, true)
    setFailure(null)
    setNotice(null)

    const { error } = await orderService.markDelivered(order.id)
    setBusy(order.id, false)

    if (error) {
      setFailure(`Order #${order.order_number} delivery could not be saved: ${error.message}`)
      return
    }

    setNotice(`✓ Order #${order.order_number} successfully delivered to Table ${order.table_number}!`)
    // Remove from local list immediately
    setData((list) => (list ?? []).filter((item) => item.id !== order.id))
  }

  const orders = data ?? []

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <span className="eyebrow">Delivery Queue</span>
          <h1>Pending Orders</h1>
          <p className="muted">
            {data ? `${orders.length} orders ready for delivery` : 'Loading queue…'}
          </p>
        </div>
      </header>

      {notice && (
        <div className="notice notice--success" role="status">
          {notice}
        </div>
      )}

      {failure && (
        <div className="notice notice--danger" role="alert">
          {failure}
        </div>
      )}

      {error ? (
        <ErrorMessage message={error} onRetry={() => refetch()} />
      ) : data === null ? (
        <Loading full />
      ) : orders.length === 0 ? (
        <div className="panel empty-state">
          <p className="empty-state__icon">☕</p>
          <h2>All clear! No pending orders.</h2>
          <p className="muted">New orders will appear here automatically the moment participants place them.</p>
        </div>
      ) : (
        <div className={`order-board ${loading ? 'is-refreshing' : ''}`}>
          {orders.map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              busy={busyIds.has(order.id)}
              onDeliver={deliver}
              volunteerName={volunteerName}
            />
          ))}
        </div>
      )}
    </section>
  )
}
