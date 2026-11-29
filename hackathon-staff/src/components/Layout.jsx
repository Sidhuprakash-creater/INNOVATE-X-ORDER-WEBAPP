import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'

export default function Layout() {
  const { profile, signOut } = useAuth()
  const navigate = useNavigate()
  const isAdmin = profile.role === 'admin'

  const leave = async () => {
    await signOut()
    navigate('/login', { replace: true })
  }

  return (
    <div className="shell">
      <header className="topbar">
        <Link to={isAdmin ? '/admin' : '/volunteer'} className="brand">
          Hackathon<span>Snacks</span>
          <small>Staff</small>
        </Link>

        <nav className="nav" aria-label="Main">
          {isAdmin ? (
            <>
              <NavLink to="/admin" end>
                Dashboard
              </NavLink>
              <NavLink to="/admin/orders">Orders</NavLink>
              <NavLink to="/admin/products">Products</NavLink>
              <NavLink to="/admin/history">History</NavLink>
              <NavLink to="/volunteer" end>
                Deliveries
              </NavLink>
            </>
          ) : (
            <>
              <NavLink to="/volunteer" end>
                Pending
              </NavLink>
              <NavLink to="/volunteer/orders">Delivered</NavLink>
            </>
          )}
        </nav>

        <div className="user">
          <span className="user__name">{profile.name}</span>
          <span className={`badge ${isAdmin ? 'badge--accent' : 'badge--neutral'}`}>{profile.role}</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={leave}>
            Sign out
          </button>
        </div>
      </header>

      <main className="content">
        <Outlet />
      </main>
    </div>
  )
}
