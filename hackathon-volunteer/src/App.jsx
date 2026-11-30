import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { VolunteerProvider, useVolunteer } from './lib/volunteerSession'
import Header from './components/Header'
import VolunteerLogin from './components/VolunteerLogin'
import Loading from './components/Loading'
import ErrorMessage from './components/ErrorMessage'
import PendingOrders from './pages/PendingOrders'
import DeliveredOrders from './pages/DeliveredOrders'

function VolunteerShell() {
  const { status, user, profile, error, retry } = useVolunteer()

  if (status === 'loading' && !user) return <Loading full />
  if (!user) return <VolunteerLogin />
  if (status === 'error') {
    return (
      <div className="page page--narrow">
        <ErrorMessage title="Couldn't load your volunteer profile" message={error?.message || 'Please try again.'} onRetry={retry} />
      </div>
    )
  }
  if (!profile) return <VolunteerLogin />

  return (
    <div className="shell">
      <Header />
      <main className="content">
        <Routes>
          <Route path="/" element={<PendingOrders />} />
          <Route path="/delivered" element={<DeliveredOrders />} />
        </Routes>
      </main>
    </div>
  )
}

export default function App() {
  const basename = import.meta.env.BASE_URL.replace(/\/+$/, '') || '/'

  return (
    <BrowserRouter basename={basename}>
      <VolunteerProvider>
        <VolunteerShell />
      </VolunteerProvider>
    </BrowserRouter>
  )
}
