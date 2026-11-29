import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import Loading from './Loading'
import ErrorMessage from './ErrorMessage'

/** Signed-in staff only: anyone without a staff profile is sent to /login. */
export function RequireStaff() {
  const { status, user, profile, error, retry, signOut } = useAuth()

  if (status === 'loading') return <Loading full />
  if (status === 'error') {
    return (
      <div className="page page--narrow">
        <ErrorMessage title="Couldn't load your staff profile" message={error?.message || 'Please try again.'} onRetry={retry} />
      </div>
    )
  }
  if (!user) return <Navigate to="/login" replace />
  if (!profile) {
    return (
      <div className="page page--narrow">
        <ErrorMessage
          title="Not a staff account"
          message="This account is not registered as staff. Ask an admin to add it with a role (see README → Create staff accounts)."
        >
          <button type="button" className="btn btn-primary" onClick={signOut}>
            Sign out
          </button>
        </ErrorMessage>
      </div>
    )
  }
  return <Outlet />
}

/** Route guard on top of RLS. Volunteers are redirected away from admin routes. */
export function RequireRole({ roles }) {
  const { profile } = useAuth()
  if (!roles.includes(profile?.role)) {
    return <Navigate to={profile?.role === 'admin' ? '/admin' : '/volunteer'} replace />
  }
  return <Outlet />
}
