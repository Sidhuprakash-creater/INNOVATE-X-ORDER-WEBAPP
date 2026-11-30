import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'

export default function Layout() {
  const { profile, signOut } = useAuth()
  const navigate = useNavigate()

  const leave = async () => {
    await signOut()
    navigate('/login', { replace: true })
  }

  return (
    <div className="shell">
      <header className="topbar">
        <Link to="/admin" className="brand">
          Hackathon<span>Snacks</span>
          <small>Staff</small>
        </Link>

        <nav className="nav" aria-label="Main">
          <NavLink to="/admin" end>
            Dashboard
          </NavLink>
          <NavLink to="/admin/orders">Orders</NavLink>
          <NavLink to="/admin/products">Products</NavLink>
          <NavLink to="/admin/history">History</NavLink>
          <NavLink to="/admin/staff">Staff</NavLink>
        </nav>

        <div className="user">
          <span className="user__name">{profile.name}</span>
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
