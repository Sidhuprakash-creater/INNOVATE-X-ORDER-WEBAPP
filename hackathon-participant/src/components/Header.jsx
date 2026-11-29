import { Link, useLocation } from 'react-router-dom'
import { useApp } from '../context/AppContext'

export default function Header() {
  const { participant } = useApp()
  const location = useLocation()
  const isHistory = location.pathname === '/history'

  return (
    <header className="topbar">
      <Link to={participant ? '/products' : '/'} className="brand">
        Hackathon<span>Snacks</span>
      </Link>
      <div className="topbar__actions">
        <Link
          to={isHistory ? '/products' : '/history'}
          className="topbar__btn"
          title={isHistory ? 'Back to snacks' : 'View order history'}
        >
          {isHistory ? 'Menu' : 'My Orders'}
        </Link>
        {participant && (
          <Link to="/" className="table-chip" title="Change team or table">
            Table <strong>{participant.tableNumber}</strong>
          </Link>
        )}
      </div>
    </header>
  )
}
