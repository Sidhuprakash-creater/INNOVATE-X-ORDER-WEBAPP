import { useRealtimeOrders } from '../../hooks/useRealtimeOrders'
import { orderService } from '../../services/orderService'
import PageHeader from '../../components/PageHeader'
import OrderCard from '../../components/OrderCard'
import Loading from '../../components/Loading'
import ErrorMessage from '../../components/ErrorMessage'
import { LiveStatus } from '../../components/StatusBadge'
import { formatTime } from '../../lib/format'

/** Recently delivered orders — lets a volunteer double-check what was handed over. */
export default function VolunteerOrders() {
  const { data, loading, error, stale, live, refetch } = useRealtimeOrders('delivered', orderService.listDelivered)

  const orders = data ?? []

  return (
    <section className="page">
      <PageHeader title="Delivered" subtitle="The latest completed deliveries.">
        <LiveStatus live={live} />
      </PageHeader>

      {stale && <div className="notice">Live updates are reconnecting — showing the latest loaded data.</div>}

      {error ? (
        <ErrorMessage message={error} onRetry={() => refetch()} />
      ) : data === null ? (
        <Loading />
      ) : orders.length === 0 ? (
        <p className="empty">Nothing delivered yet.</p>
      ) : (
        <div className={`order-board order-board--compact ${loading ? 'is-refreshing' : ''}`}>
          {orders.map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              delivered
              note={
                <p className="order-card__note">
                  Delivered at {formatTime(order.delivered_at)}
                  {order.deliverer ? ` by ${order.deliverer.name}` : ''}
                </p>
              }
            />
          ))}
        </div>
      )}
    </section>
  )
}
