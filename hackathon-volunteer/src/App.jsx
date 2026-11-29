import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { VolunteerProvider } from './lib/volunteerSession'
import Header from './components/Header'
import VolunteerNameModal from './components/VolunteerNameModal'
import PendingOrders from './pages/PendingOrders'
import DeliveredOrders from './pages/DeliveredOrders'

export default function App() {
  return (
    <BrowserRouter>
      <VolunteerProvider>
        <div className="shell">
          <Header />
          <VolunteerNameModal />
          <main className="content">
            <Routes>
              <Route path="/" element={<PendingOrders />} />
              <Route path="/delivered" element={<DeliveredOrders />} />
            </Routes>
          </main>
        </div>
      </VolunteerProvider>
    </BrowserRouter>
  )
}
