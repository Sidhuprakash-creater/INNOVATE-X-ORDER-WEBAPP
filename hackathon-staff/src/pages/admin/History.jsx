import { useCallback, useState } from 'react'
import { useRealtimeOrders } from '../../hooks/useRealtimeOrders'
import { orderService } from '../../services/orderService'
import PageHeader from '../../components/PageHeader'
import OrdersTable from '../../components/OrdersTable'
import Pagination from '../../components/Pagination'
import Loading from '../../components/Loading'
import ErrorMessage from '../../components/ErrorMessage'
import { LiveStatus } from '../../components/StatusBadge'

const PAGE_SIZE = 20

export default function AdminHistory() {
  const [page, setPage] = useState(0)

  const fetcher = useCallback(() => orderService.listHistory({ page, pageSize: PAGE_SIZE }), [page])
  const { data, count, loading, error, stale, live, refetch } = useRealtimeOrders(`history:${page}`, fetcher)

  const orders = data ?? []
  const pageCount = count === null ? 1 : Math.max(1, Math.ceil(count / PAGE_SIZE))

  return (
    <section className="page">
      <PageHeader title="Delivery history" subtitle="Completed deliveries, newest first.">
        <LiveStatus live={live} />
      </PageHeader>

      {stale && <div className="notice">Live updates are reconnecting — showing the latest loaded data.</div>}

      {error ? (
        <ErrorMessage message={error} onRetry={() => refetch()} />
      ) : data === null ? (
        <Loading />
      ) : orders.length === 0 ? (
        <p className="empty">No deliveries yet.</p>
      ) : (
        <div className={loading ? 'is-refreshing' : ''}>
          <OrdersTable orders={orders} />
          <Pagination page={page} pageCount={pageCount} onChange={setPage} />
        </div>
      )}
    </section>
  )
}
