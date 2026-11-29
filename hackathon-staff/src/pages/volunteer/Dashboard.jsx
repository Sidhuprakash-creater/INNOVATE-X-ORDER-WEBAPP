import { useState } from 'react'
import { useRealtimeOrders } from '../../hooks/useRealtimeOrders'
import { orderService } from '../../services/orderService'
import PageHeader from '../../components/PageHeader'
import OrderCard from '../../components/OrderCard'
import Loading from '../../components/Loading'
import ErrorMessage from '../../components/ErrorMessage'
import { LiveStatus } from '../../components/StatusBadge'

export default function VolunteerDashboard() {
  const { data, loading, error, stale, live, refetch, setData } = useRealtimeOrders('pending', orderService.listPending)
  const [busyIds, setBusyIds] = useState(() => new Set())
  const [failure, setFailure] = useState(null)

  const setBusy = (id, on) =>
    setBusyIds((prev) => {
      const next = new Set(prev)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })

  /** Called by the slider once it reaches the end. */
  const deliver = async (order) => {
    if (busyIds.has(order.id)) return
    setBusy(order.id, true)
    setFailure(null)
    const { error } = await orderService.markDelivered(order.id)
    setBusy(order.id, false)
    if (error) {
      setFailure(`Order #${order.order_number} could not be marked delivered. ${error.message}`)
      return
    }
    // Realtime removes it on the next refresh; this covers a dropped connection.
    setTimeout(() => setData((list) => (list ?? []).filter((item) => item.id !== order.id)), 1500)
  }

  const orders = data ?? []

  return (
    <section className="page">
      <PageHeader title="Pending orders" subtitle={data ? `${orders.length} waiting for delivery` : 'Loading the queue…'}>
        <LiveStatus live={live} />
      </PageHeader>

      {failure && (
        <div className="notice notice--danger" role="alert">
          {failure}
        </div>
      )}
      {stale && <div className="notice">Live updates are reconnecting — showing the latest loaded data.</div>}

      {error ? (
        <ErrorMessage message={error} onRetry={() => refetch()} />
      ) : data === null ? (
        <Loading full />
      ) : orders.length === 0 ? (
        <p className="empty">No pending orders. New ones appear here the moment they are placed.</p>
      ) : (
        <div className={`order-board ${loading ? 'is-refreshing' : ''}`}>
          {orders.map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              delivered={false}
              busy={busyIds.has(order.id)}
              onDeliver={deliver}
            />
          ))}
        </div>
      )}
    </section>
  )
}
