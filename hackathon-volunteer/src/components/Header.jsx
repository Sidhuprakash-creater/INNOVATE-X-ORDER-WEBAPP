import { Link, NavLink } from 'react-router-dom'
import { useVolunteer } from '../lib/volunteerSession'

export default function Header({ live = true }) {
  const { profile, signOut } = useVolunteer()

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
          Pending
        </NavLink>
        <NavLink to="/delivered">
          Delivered
        </NavLink>
      </nav>

      <div className="topbar__user">
        <button type="button" className="volunteer-badge" title="Signed in volunteer">
          <span className="volunteer-badge__icon">🏃</span>
          <span className="volunteer-badge__name">{profile?.name || 'Volunteer'}</span>
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={leave}>
          Sign out
        </button>
      </div>
    </header>
  )
}
