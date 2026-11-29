import { useRealtimeOrders } from '../hooks/useRealtimeOrders'
import { orderService } from '../services/orderService'
import OrderCard from '../components/OrderCard'
import Loading from '../components/Loading'
import ErrorMessage from '../components/ErrorMessage'

export default function DeliveredOrders() {
  const { data, loading, error, refetch } = useRealtimeOrders('delivered', orderService.listDelivered)

  const orders = data ?? []

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <span className="eyebrow">History</span>
          <h1>Delivered Orders</h1>
          <p className="muted">Recent successful snack deliveries across all tables.</p>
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
          <p className="muted">Orders you deliver will be logged here for double-checking.</p>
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
