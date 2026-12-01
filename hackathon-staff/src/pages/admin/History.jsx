import { useCallback, useEffect, useState } from 'react'
import { useRealtimeOrders } from '../../hooks/useRealtimeOrders'
import { orderService } from '../../services/orderService'
import { supabase } from '../../lib/supabase'
import PageHeader from '../../components/PageHeader'
import OrdersTable from '../../components/OrdersTable'
import Pagination from '../../components/Pagination'
import Loading from '../../components/Loading'
import ErrorMessage from '../../components/ErrorMessage'
import { LiveStatus } from '../../components/StatusBadge'
import { formatTime } from '../../lib/format'

const PAGE_SIZE = 20

const ASSIGN_BADGE = {
  ASSIGNED: 'badge--pending',
  ACCEPTED: 'badge--success',
  COMPLETED: 'badge--success',
  EXPIRED: 'badge--danger',
  DECLINED: 'badge--danger',
}

export default function AdminHistory() {
  const [page, setPage] = useState(0)
  const [assignments, setAssignments] = useState(null)

  const fetcher = useCallback(() => orderService.listHistory({ page, pageSize: PAGE_SIZE }), [page])
  const { data, count, loading, error, stale, live, refetch } = useRealtimeOrders(`history:${page}`, fetcher)

  const loadAssignments = useCallback(async () => {
    const { data: rows, error: err } = await orderService.listAssignmentHistory(30)
    if (!err) setAssignments(rows ?? [])
  }, [])

  useEffect(() => {
    loadAssignments()
    const channel = supabase
      ?.channel('admin-assignment-history')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'order_assignments' }, () => loadAssignments())
      .subscribe()

    return () => {
      channel?.unsubscribe()
    }
  }, [loadAssignments])

  const orders = data ?? []
  const pageCount = count === null ? 1 : Math.max(1, Math.ceil(count / PAGE_SIZE))

  return (
    <section className="page">
      <PageHeader title="Delivery & Assignment History" subtitle="Completed deliveries and full volunteer assignment audit log.">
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

      <h2 className="section-title">Assignment Audit Log</h2>
      {assignments === null ? (
        <Loading />
      ) : assignments.length === 0 ? (
        <p className="empty">No assignment events yet.</p>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Order #</th>
                <th>Table / Team</th>
                <th>Volunteer</th>
                <th>Outcome</th>
                <th>Assigned</th>
                <th>Accepted</th>
                <th>Ended / Completed</th>
              </tr>
            </thead>
            <tbody>
              {assignments.map((row) => (
                <tr key={row.id}>
                  <td className="strong">#{row.order?.order_number ?? '—'}</td>
                  <td>
                    Table {row.order?.table_number ?? '—'}
                    <small className="block muted">{row.order?.team_id ?? ''}</small>
                  </td>
                  <td className="strong">{row.volunteer?.name ?? '—'}</td>
                  <td>
                    <span className={`badge ${ASSIGN_BADGE[row.status] || 'badge--pending'}`}>{row.status}</span>
                  </td>
                  <td>{row.assigned_at ? formatTime(row.assigned_at) : '—'}</td>
                  <td>{row.accepted_at ? formatTime(row.accepted_at) : '—'}</td>
                  <td>
                    {row.completed_at
                      ? `Delivered ${formatTime(row.completed_at)}`
                      : row.declined_at
                        ? `Declined ${formatTime(row.declined_at)}`
                        : row.expired_at
                          ? `Expired ${formatTime(row.expired_at)}`
                          : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
