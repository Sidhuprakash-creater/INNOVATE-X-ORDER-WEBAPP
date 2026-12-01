import { useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { useVolunteer } from '../lib/volunteerSession'

const STATUS_META = {
  AVAILABLE: { dot: '🟢', label: 'AVAILABLE', cls: 'avail-pill--available' },
  BUSY: { dot: '🟡', label: 'BUSY', cls: 'avail-pill--busy' },
  OFFLINE: { dot: '🔴', label: 'OFFLINE', cls: 'avail-pill--offline' },
}

export default function Header({ live = true }) {
  const { profile, signOut, setAvailability } = useVolunteer()
  const [toggling, setToggling] = useState(false)

  const availability = profile?.availability_status || 'AVAILABLE'
  const meta = STATUS_META[availability] || STATUS_META.AVAILABLE
  const canToggle = availability !== 'BUSY' && !toggling

  const toggleAvailability = async () => {
    if (!canToggle) return
    setToggling(true)
    const next = availability === 'AVAILABLE' ? 'OFFLINE' : 'AVAILABLE'
    await setAvailability(next)
    setToggling(false)
  }

  const leave = async () => {
    await signOut()
  }

  return (
    <header className="topbar">
      <div className="topbar__brand-wrap">
        <Link to="/" className="brand">
          Hackathon<span>Snacks</span>
          <small className="brand__tag">Volunteer</small>
        </Link>
        <span
          className={`live-dot ${live ? 'live-dot--on' : 'live-dot--off'}`}
          title={live ? 'Connected to live orders' : 'Reconnecting live updates…'}
        />
      </div>

      <nav className="nav">
        <NavLink to="/" end>
          My Order
        </NavLink>
        <NavLink to="/delivered">
          Delivered
        </NavLink>
      </nav>

      <div className="topbar__user">
        <button
          type="button"
          className={`avail-pill ${meta.cls}`}
          onClick={toggleAvailability}
          disabled={!canToggle}
          title={
            availability === 'BUSY'
              ? 'Complete your current delivery before going offline'
              : `Click to switch to ${availability === 'AVAILABLE' ? 'OFFLINE' : 'AVAILABLE'}`
          }
        >
          <span>{meta.dot}</span>
          <span>{meta.label}</span>
        </button>

        <span className="volunteer-badge" title="Signed in volunteer">
          <span className="volunteer-badge__icon">🏃</span>
          <span className="volunteer-badge__name">{profile?.name || 'Volunteer'}</span>
        </span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={leave}>
          Sign out
        </button>
      </div>
    </header>
  )
}
