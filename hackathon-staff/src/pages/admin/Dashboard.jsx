import { useDashboardStats, useRealtimeOrders } from '../../hooks/useRealtimeOrders'
import { orderService } from '../../services/orderService'
import { useAuth } from '../../lib/auth'
import PageHeader from '../../components/PageHeader'
import StatsCard from '../../components/StatsCard'
import OrdersTable from '../../components/OrdersTable'
import Loading from '../../components/Loading'
import ErrorMessage from '../../components/ErrorMessage'
import { LiveStatus } from '../../components/StatusBadge'
import { formatMoney, formatNumber } from '../../lib/format'

export default function AdminDashboard() {
  const { profile } = useAuth()
  const stats = useDashboardStats()
  const recent = useRealtimeOrders('recent', () => orderService.listRecent(8))
  const totals = stats.data

  return (
    <section className="page">
      <PageHeader title="Dashboard" subtitle={`Live overview${profile ? ` · signed in as ${profile.name}` : ''}`}>
        <LiveStatus live={stats.live} />
      </PageHeader>

      {stats.error ? (
        <ErrorMessage message={stats.error} onRetry={() => stats.refetch()} />
      ) : !totals ? (
        <Loading />
      ) : (
        <div className="stats">
          <StatsCard label="Total orders" value={formatNumber(totals.total_orders)} />
          <StatsCard label="Delivered" value={formatNumber(totals.delivered)} tone="success" />
          <StatsCard label="Pending" value={formatNumber(totals.pending)} tone="pending" />
          <StatsCard label="Total sales" value={formatMoney(totals.total_sales)} />
          <StatsCard label="Cash sales" value={formatMoney(totals.cash_sales)} />
          <StatsCard label="UPI sales" value={formatMoney(totals.upi_sales)} />
        </div>
      )}

      <h2 className="section-title">Latest orders</h2>
      {recent.error ? (
        <ErrorMessage message={recent.error} onRetry={() => recent.refetch()} />
      ) : recent.data === null ? (
        <Loading />
      ) : recent.data.length === 0 ? (
        <p className="empty">No orders yet. They appear here the moment a participant places one.</p>
      ) : (
        <div className={recent.loading ? 'is-refreshing' : ''}>
          <OrdersTable orders={recent.data} />
        </div>
      )}
    </section>
  )
}
