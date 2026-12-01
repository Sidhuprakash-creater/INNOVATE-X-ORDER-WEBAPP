import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { orderService } from '../services/orderService'
import { useVolunteer } from '../lib/volunteerSession'
import OrderCard from '../components/OrderCard'
import Loading from '../components/Loading'
import ErrorMessage from '../components/ErrorMessage'

/** Play a subtle alert chime using Web Audio API when a new order is assigned. */
function playAssignmentAlert() {
  try {
    if (navigator.vibrate) navigator.vibrate([200, 100, 200])
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(660, ctx.currentTime)
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.12)
    gain.gain.setValueAtTime(0.12, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.36)
  } catch {}
}

export default function PendingOrders() {
  const { profile, setAvailability } = useVolunteer()
  const [order, setOrder] = useState(undefined) // undefined = loading, null = none, object = active
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)
  const [failure, setFailure] = useState(null)
  const lastAlertOrderId = useRef(null)

  const profileId = profile?.id
  const availability = profile?.availability_status || 'AVAILABLE'

  const loadCurrent = useCallback(
    async (background = false) => {
      if (!profileId) return
      if (!background) setError(null)

      // Opportunistically expire any timed-out assignments in the system
      try {
        await orderService.expireAndReassign()
      } catch {}

      const { data, error: fetchError } = await orderService.getMyCurrentOrder(profileId)
      if (fetchError) {
        if (!background) setError(fetchError.message)
        return
      }
      setOrder(data ?? null)
      setError(null)
    },
    [profileId],
  )

  useEffect(() => {
    if (!profileId) return
    loadCurrent()

    const channel = supabase
      ?.channel(`volunteer-my-order-${profileId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        () => {
          loadCurrent(true)
        },
      )
      .subscribe()

    return () => {
      channel?.unsubscribe()
    }
  }, [profileId, loadCurrent])

  // Notify volunteer with chime + vibration whenever a new ASSIGNED order arrives
  useEffect(() => {
    if (order && order.assignment_status === 'ASSIGNED' && lastAlertOrderId.current !== order.id) {
      lastAlertOrderId.current = order.id
      playAssignmentAlert()
    } else if (!order) {
      lastAlertOrderId.current = null
    }
  }, [order])

  const handleAccept = async (target) => {
    if (busy) return
    setBusy(true)
    setFailure(null)
    setNotice(null)
    const { data, error: err } = await orderService.acceptOrder(target.id)
    setBusy(false)
    if (err) {
      setFailure(err.message)
      loadCurrent(true)
      return
    }
    setOrder((prev) => (prev ? { ...prev, ...data } : prev))
    setNotice(`✓ Order #${target.order_number} accepted! Head to Table ${target.table_number}.`)
  }

  const handleDecline = async (target) => {
    if (busy) return
    setBusy(true)
    setFailure(null)
    setNotice(null)
    const { error: err } = await orderService.declineOrder(target.id)
    setBusy(false)
    if (err) {
      setFailure(err.message)
      loadCurrent(true)
      return
    }
    setOrder(null)
    setNotice(`Order #${target.order_number} declined and passed to the next available volunteer.`)
  }

  const handleExpire = useCallback(
    async (target) => {
      setNotice(`⏱ Time expired for Order #${target.order_number}. Reassigning to next volunteer…`)
      await orderService.expireAndReassign()
      loadCurrent(true)
    },
    [loadCurrent],
  )

  const handleDeliver = async (target, teamId) => {
    if (busy) return
    setBusy(true)
    setFailure(null)
    setNotice(null)
    const { error: err } = await orderService.markDelivered(target.id, teamId)
    setBusy(false)
    if (err) {
      setFailure(`Order #${target.order_number} could not be marked delivered: ${err.message}`)
      return
    }
    setOrder(null)
    setNotice(`✓ Order #${target.order_number} delivered to Table ${target.table_number}! You are AVAILABLE again.`)
    loadCurrent(true)
  }

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <span className="eyebrow">Single-Order Dispatch</span>
          <h1>My Current Order</h1>
          <p className="muted">
            {order
              ? order.assignment_status === 'ASSIGNED'
                ? 'New delivery request assigned exclusively to you.'
                : 'Active delivery in progress.'
              : availability === 'OFFLINE'
                ? 'You are currently offline and will not receive orders.'
                : 'Waiting for the next order in rotation.'}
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
        <ErrorMessage message={error} onRetry={() => loadCurrent()} />
      ) : order === undefined ? (
        <Loading full />
      ) : !order ? (
        <div className="panel empty-state">
          <p className="empty-state__icon">{availability === 'OFFLINE' ? '🔴' : '🟢'}</p>
          <h2>{availability === 'OFFLINE' ? 'You are Offline' : 'Ready for Next Delivery'}</h2>
          <p className="muted">
            {availability === 'OFFLINE'
              ? 'Switch your status to AVAILABLE to start receiving orders.'
              : 'When an order is assigned to you, it will appear right here with a 20-second accept timer.'}
          </p>
          {availability === 'OFFLINE' && (
            <button
              type="button"
              className="btn btn-primary"
              style={{ marginTop: '14px' }}
              onClick={() => setAvailability('AVAILABLE')}
            >
              🟢 Go Available
            </button>
          )}
        </div>
      ) : (
        <div className="single-order-wrap">
          <OrderCard
            key={order.id}
            order={order}
            busy={busy}
            onAccept={handleAccept}
            onDecline={handleDecline}
            onExpire={handleExpire}
            onDeliver={handleDeliver}
          />
        </div>
      )}
    </section>
  )
}
