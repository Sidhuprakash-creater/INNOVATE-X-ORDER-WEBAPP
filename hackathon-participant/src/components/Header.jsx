import { Link } from 'react-router-dom'
import { useApp } from '../context/AppContext'

export default function Header() {
  const { participant } = useApp()

  return (
    <header className="topbar">
      <Link to="/" className="brand">
        Hackathon<span>Snacks</span>
      </Link>
      {participant && (
        <Link to="/" className="table-chip" title="Change team or table">
          Table <strong>{participant.tableNumber}</strong>
        </Link>
      )}
    </header>
  )
}
