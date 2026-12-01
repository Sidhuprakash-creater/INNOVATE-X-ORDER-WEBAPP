import { useCallback } from 'react'
import { useRealtimeOrders } from '../hooks/useRealtimeOrders'
import { orderService } from '../services/orderService'
import { useVolunteer } from '../lib/volunteerSession'
import OrderCard from '../components/OrderCard'
import Loading from '../components/Loading'
import ErrorMessage from '../components/ErrorMessage'

export default function DeliveredOrders() {
  const { profile } = useVolunteer()
  const fetchDelivered = useCallback(() => orderService.listDelivered(profile?.id), [profile?.id])
  const { data, loading, error, refetch } = useRealtimeOrders('delivered', fetchDelivered)

  const orders = data ?? []

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <span className="eyebrow">History</span>
          <h1>My Delivered Orders</h1>
          <p className="muted">Deliveries completed by you.</p>
        </div>
      </header>

      {error ? (
        <ErrorMessage message={error} onRetry={() => refetch()} />
      ) : data === null ? (
        <Loading full />
      ) : orders.length === 0 ? (
        <div className="panel empty-state">
          <p className="empty-state__icon">📋</p>
          <h2>No delivered orders yet</h2>
          <p className="muted">Orders you deliver will be logged here.</p>
        </div>
      ) : (
        <div className={`order-board order-board--compact ${loading ? 'is-refreshing' : ''}`}>
          {orders.map((order) => (
            <OrderCard key={order.id} order={order} delivered />
          ))}
        </div>
      )}
    </section>
  )
}
