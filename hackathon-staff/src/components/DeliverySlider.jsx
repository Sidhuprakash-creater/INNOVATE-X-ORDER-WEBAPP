import { useEffect, useRef, useState } from 'react'

const REST_INSET_PX = 6 // knob's left offset at rest, matches the CSS
const COMPLETE_RATIO = 0.9 // how far the knob must travel to confirm

/**
 * "Swipe to mark delivered" control. Drag the knob to the right end (or press
 * Enter / Space on it) to confirm. Releasing early springs back. While the
 * request is in flight, and once delivered, the control locks so the same
 * order cannot be delivered twice by accident.
 */
export default function DeliverySlider({ delivered = false, busy = false, disabled = false, onConfirm, disabledMessage = '' }) {
  const trackRef = useRef(null)
  const knobRef = useRef(null)
  const gesture = useRef(null)
  const position = useRef(0)
  const dragged = useRef(false)

  const [offset, setOffset] = useState(0)
  const [dragging, setDragging] = useState(false)
  const locked = delivered || busy || disabled

  const maxTravel = () => {
    const track = trackRef.current
    const knob = knobRef.current
    if (!track || !knob) return 0
    return track.clientWidth - knob.offsetWidth - knob.offsetLeft * 2
  }

  // A failed request unlocks the control: return the knob to its start.
  useEffect(() => {
    if (!locked) {
      position.current = 0
      setOffset(0)
    }
  }, [locked])

  const onPointerDown = (event) => {
    if (locked) return
    event.currentTarget.setPointerCapture(event.pointerId)
    gesture.current = { startX: event.clientX, max: maxTravel() }
    dragged.current = false
    setDragging(true)
  }

  const onPointerMove = (event) => {
    const g = gesture.current
    if (!g) return
    const next = Math.max(0, Math.min(g.max, event.clientX - g.startX))
    if (Math.abs(event.clientX - g.startX) > 4) dragged.current = true
    position.current = next
    setOffset(next)
  }

  const onPointerUp = () => {
    const g = gesture.current
    if (!g) return
    gesture.current = null
    setDragging(false)
    if (position.current >= g.max * COMPLETE_RATIO) {
      setOffset(g.max)
      onConfirm()
    } else {
      position.current = 0
      setOffset(0)
    }
  }

  // Keyboard (Enter / Space) confirms; a click that follows a drag does not.
  const onClick = () => {
    if (dragged.current) {
      dragged.current = false
      return
    }
    if (!locked) onConfirm()
  }

  const max = maxTravel()
  const progress = locked || max <= 0 ? 1 : Math.min(1, offset / max)
  const knobX = locked ? (delivered ? max : 0) : offset
  const text = delivered
    ? '✓ Delivered'
    : busy
      ? 'Marking…'
      : disabled
        ? disabledMessage || 'Verify Team ID to unlock →'
        : 'Swipe to mark delivered →'

  return (
    <div ref={trackRef} className={`slider ${locked ? 'slider--done' : ''} ${dragging ? 'slider--dragging' : ''}`}>
      <span className="slider__fill" style={locked ? undefined : { transform: `scaleX(${progress})` }} />
      <span className="slider__text">{text}</span>
      <button
        type="button"
        ref={knobRef}
        className="slider__knob"
        style={{ transform: `translateX(${knobX}px)` }}
        aria-label="Mark order as delivered"
        disabled={locked}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClick={onClick}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          {delivered ? (
            <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          ) : (
            <path d="M5 12h13M13 6.5l5.5 5.5-5.5 5.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          )}
        </svg>
      </button>
    </div>
  )
}
