import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './lib/auth'
import { configError } from './lib/supabase'
import { RequireStaff, RequireRole } from './components/RequireRole'
import Layout from './components/Layout'
import ErrorMessage from './components/ErrorMessage'
import Login from './pages/Login'
import AdminDashboard from './pages/admin/Dashboard'
import AdminOrders from './pages/admin/Orders'
import AdminProducts from './pages/admin/Products'
import AdminHistory from './pages/admin/History'
import AdminStaff from './pages/admin/Staff'

export default function App() {
  if (configError) {
    return (
      <div className="page page--narrow">
        <ErrorMessage title="Setup needed" message={configError} />
      </div>
    )
  }

  const basename = import.meta.env.BASE_URL.replace(/\/+$/, '') || '/'

  return (
    <BrowserRouter basename={basename}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<Login />} />

          <Route element={<RequireStaff />}>
            <Route element={<Layout />}>
              <Route element={<RequireRole roles={['admin']} />}>
                <Route path="/admin" element={<AdminDashboard />} />
                <Route path="/admin/orders" element={<AdminOrders />} />
                <Route path="/admin/products" element={<AdminProducts />} />
                <Route path="/admin/history" element={<AdminHistory />} />
                <Route path="/admin/staff" element={<AdminStaff />} />
              </Route>
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}
