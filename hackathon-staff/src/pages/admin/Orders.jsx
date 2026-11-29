import { useCallback, useState } from 'react'
import { useRealtimeOrders } from '../../hooks/useRealtimeOrders'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { ORDER_FILTERS, orderService } from '../../services/orderService'
import PageHeader from '../../components/PageHeader'
import SearchBar from '../../components/SearchBar'
import FilterBar from '../../components/FilterBar'
import OrdersTable from '../../components/OrdersTable'
import Pagination from '../../components/Pagination'
import Loading from '../../components/Loading'
import ErrorMessage from '../../components/ErrorMessage'
import { LiveStatus } from '../../components/StatusBadge'

const PAGE_SIZE = 50

export default function AdminOrders() {
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const term = useDebouncedValue(search, 300)

  const key = JSON.stringify({ filter, term, page })
  const fetcher = useCallback(() => orderService.list({ filter, search: term, page, pageSize: PAGE_SIZE }), [filter, term, page])
  const { data, count, loading, error, stale, live, refetch } = useRealtimeOrders(key, fetcher)

  const orders = data ?? []
  const pageCount = count === null ? 1 : Math.max(1, Math.ceil(count / PAGE_SIZE))

  return (
    <section className="page">
      <PageHeader title="Orders" subtitle="Every order, updating live.">
        <LiveStatus live={live} />
      </PageHeader>

      <div className="toolbar">
        <FilterBar options={ORDER_FILTERS} value={filter} onChange={(next) => { setFilter(next); setPage(0) }} />
        <SearchBar value={search} onChange={(next) => { setSearch(next); setPage(0) }} />
      </div>

      {stale && <div className="notice">Live updates are reconnecting — showing the latest loaded data.</div>}

      {error ? (
        <ErrorMessage message={error} onRetry={() => refetch()} />
      ) : data === null ? (
        <Loading />
      ) : orders.length === 0 ? (
        <p className="empty">No orders match.</p>
      ) : (
        <div className={loading ? 'is-refreshing' : ''}>
          <OrdersTable orders={orders} />
          <Pagination page={page} pageCount={pageCount} onChange={setPage} />
        </div>
      )}
    </section>
  )
}
