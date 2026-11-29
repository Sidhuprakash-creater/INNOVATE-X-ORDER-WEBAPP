import { Link, NavLink } from 'react-router-dom'
import { useVolunteer } from '../lib/volunteerSession'

export default function Header({ live = true }) {
  const { volunteerName, setShowPrompt } = useVolunteer()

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
          Pending
        </NavLink>
        <NavLink to="/delivered">
          Delivered
        </NavLink>
      </nav>

      <div className="topbar__user">
        <button
          type="button"
          className="volunteer-badge"
          onClick={() => setShowPrompt(true)}
          title="Click to change your volunteer name"
        >
          <span className="volunteer-badge__icon">🏃</span>
          <span className="volunteer-badge__name">{volunteerName || 'Set Name'}</span>
          <span className="volunteer-badge__edit">✏️</span>
        </button>
      </div>
    </header>
  )
}
