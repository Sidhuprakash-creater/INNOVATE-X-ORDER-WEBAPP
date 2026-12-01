import { useCallback, useEffect, useState } from 'react'
import { useDashboardStats, useRealtimeOrders } from '../../hooks/useRealtimeOrders'
import { orderService } from '../../services/orderService'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import PageHeader from '../../components/PageHeader'
import StatsCard from '../../components/StatsCard'
import OrdersTable, { LiveAcceptTimer } from '../../components/OrdersTable'
import Loading from '../../components/Loading'
import ErrorMessage from '../../components/ErrorMessage'
import { LiveStatus } from '../../components/StatusBadge'
import { formatMoney, formatNumber } from '../../lib/format'

const AVAIL_BADGE = {
  AVAILABLE: { dot: '🟢', label: 'AVAILABLE', cls: 'badge--success' },
  BUSY: { dot: '🟡', label: 'BUSY', cls: 'badge--pending' },
  OFFLINE: { dot: '🔴', label: 'OFFLINE', cls: 'badge--danger' },
}

export default function AdminDashboard() {
  const { profile } = useAuth()
  const stats = useDashboardStats()
  const recent = useRealtimeOrders('recent', () => orderService.listRecent(8))
  const [volunteers, setVolunteers] = useState(null)
  const [migrationPending, setMigrationPending] = useState(false)
  const [timeoutSec, setTimeoutSec] = useState(20)
  const [savingTimeout, setSavingTimeout] = useState(false)

  const loadMonitor = useCallback(async () => {
    const [monRes, cfgRes] = await Promise.all([
      orderService.listVolunteerMonitor(),
      orderService.getAssignmentConfig(),
    ])
    setVolunteers(monRes.data ?? [])
    setMigrationPending(Boolean(monRes.migrationPending))
    if (!cfgRes.error && cfgRes.data?.accept_timeout_seconds) {
      setTimeoutSec(cfgRes.data.accept_timeout_seconds)
    }
  }, [])

  useEffect(() => {
    loadMonitor()
    const channel = supabase
      ?.channel('admin-volunteer-monitor')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'staff_profiles' }, () => loadMonitor())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => loadMonitor())
      .subscribe()

    return () => {
      channel?.unsubscribe()
    }
  }, [loadMonitor])

  // Browser-crash recovery: if any ASSIGNED order has expired, trigger server reassignment
  useEffect(() => {
    if (!volunteers) return
    const expiredOrder = volunteers.find(
      (v) =>
        v.currentOrder?.assignment_status === 'ASSIGNED' &&
        v.currentOrder?.assignment_expires_at &&
        new Date(v.currentOrder.assignment_expires_at).getTime() <= Date.now(),
    )
    if (expiredOrder) {
      orderService.triggerReassignment().then(() => {
        loadMonitor()
        recent.refetch()
      })
      return
    }

    const soonest = volunteers
      .filter((v) => v.currentOrder?.assignment_status === 'ASSIGNED' && v.currentOrder?.assignment_expires_at)
      .map((v) => new Date(v.currentOrder.assignment_expires_at).getTime() - Date.now())
      .sort((a, b) => a - b)[0]

    if (soonest !== undefined && soonest > 0) {
      const timer = setTimeout(() => {
        orderService.triggerReassignment().then(() => {
          loadMonitor()
          recent.refetch()
        })
      }, soonest + 300)
      return () => clearTimeout(timer)
    }
  }, [volunteers, loadMonitor, recent])

  const saveTimeout = async (nextSec) => {
    const val = Math.max(5, Math.min(300, Number(nextSec) || 20))
    setTimeoutSec(val)
    setSavingTimeout(true)
    await orderService.updateAcceptTimeout(val)
    setSavingTimeout(false)
  }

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

      {/* Live Volunteer Rotation & Availability Monitor */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginTop: '8px' }}>
        <h2 className="section-title" style={{ margin: 0 }}>Volunteers Monitor</h2>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: 'var(--muted)' }}>
          <span>Accept timeout (sec):</span>
          <input
            type="number"
            min={5}
            max={300}
            className="input"
            style={{ width: '74px', padding: '4px 8px', minHeight: '32px' }}
            value={timeoutSec}
            onChange={(e) => setTimeoutSec(e.target.value)}
            onBlur={(e) => saveTimeout(e.target.value)}
          />
          {savingTimeout && <span>Saving…</span>}
        </label>
      </div>

      {migrationPending && (
        <div className="notice notice--danger" role="status">
          Volunteer assignment database migration (<code>supabase/migrations/0004_volunteer_assignment.sql</code>) has not been run in Supabase SQL Editor yet. Run it to enable live availability, LIFO queue &amp; auto-assignment.
        </div>
      )}

      {volunteers === null ? (
        <Loading />
      ) : volunteers.length === 0 ? (
        <p className="empty">No volunteer accounts yet. Add volunteers on the Staff page.</p>
      ) : (
        <div className="panel" style={{ padding: '0', overflow: 'hidden' }}>
          <table className="table">
            <thead>
              <tr>
                <th>Volunteer</th>
                <th>Status</th>
                <th>Current Order</th>
                <th>Assignment State</th>
              </tr>
            </thead>
            <tbody>
              {volunteers.map((v) => {
                const meta = AVAIL_BADGE[v.availability_status] || AVAIL_BADGE.OFFLINE
                return (
                  <tr key={v.id}>
                    <td className="strong">{v.name}</td>
                    <td>
                      <span className={`badge ${meta.cls}`}>
                        {meta.dot} {meta.label}
                      </span>
                    </td>
                    <td>
                      {v.currentOrder
                        ? `#${v.currentOrder.order_number} · Table ${v.currentOrder.table_number} (${v.currentOrder.team_id})`
                        : 'None'}
                    </td>
                    <td>
                      {v.currentOrder ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                          <span className={`badge ${v.currentOrder.assignment_status === 'ACCEPTED' ? 'badge--success' : 'badge--pending'}`} style={{ width: 'fit-content' }}>
                            {v.currentOrder.assignment_status}
                          </span>
                          {v.currentOrder.accepted_at && (
                            <small>
                              <LiveAcceptTimer acceptedAt={v.currentOrder.accepted_at} />
                            </small>
                          )}
                        </div>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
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
