import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom'
import { AppProvider, useApp } from './context/AppContext'
import { configError } from './lib/supabase'
import Header from './components/Header'
import Loading from './components/Loading'
import ErrorMessage from './components/ErrorMessage'
import Entry from './pages/Entry'
import Products from './pages/Products'
import CartPage from './pages/Cart'
import Checkout from './pages/Checkout'
import Order from './pages/Order'
import History from './pages/History'

/** Pages that need a participant session and a filled-in entry form. */
function RequireParticipant() {
  const { participant, session, retrySession } = useApp()

  if (session.status === 'starting') return <Loading full />
  if (session.status === 'error') {
    return (
      <div className="page page--narrow">
        <ErrorMessage title="Couldn't start" message={session.error} onRetry={retrySession} />
      </div>
    )
  }
  if (!participant) return <Navigate to="/" replace />
  return <Outlet />
}

function Shell() {
  return (
    <BrowserRouter>
      <Header />
      <main className="app">
        <Routes>
          <Route path="/" element={<Entry />} />
          <Route element={<RequireParticipant />}>
            <Route path="/products" element={<Products />} />
            <Route path="/cart" element={<CartPage />} />
            <Route path="/checkout" element={<Checkout />} />
          </Route>
          {/* Tracking and history stay reachable directly */}
          <Route path="/order/:orderId" element={<Order />} />
          <Route path="/history" element={<History />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </BrowserRouter>
  )
}

export default function App() {
  if (configError) {
    return (
      <div className="page page--narrow">
        <ErrorMessage title="Setup needed" message={configError} />
      </div>
    )
  }
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  )
}
