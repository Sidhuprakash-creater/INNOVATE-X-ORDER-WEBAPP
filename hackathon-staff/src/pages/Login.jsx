import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import Loading from '../components/Loading'

export default function Login() {
  const { status, user, profile, error, retry, signIn, signOut } = useAuth()
  const [email, setEmail] = useState('admin@innovate.com')
  const [password, setPassword] = useState('')
  const [failure, setFailure] = useState(null)
  const [busy, setBusy] = useState(false)

  if (status === 'loading' && user) return <Loading full label="Loading staff profile…" />
  if (user && profile && profile.role === 'admin') return <Navigate to="/admin" replace />

  const submit = async (event) => {
    event.preventDefault()
    if (busy) return
    if (!email.trim() || !password) {
      setFailure('Please enter your email and password.')
      return
    }
    setBusy(true)
    setFailure(null)
    const result = await signIn(email.trim(), password)
    setBusy(false)
    if (result.error) setFailure(result.error)
  }

  // Signed in but something is wrong with the staff profile.
  const signedInProblem = user && (status === 'error' || !profile)
  const notAdmin = user && profile && profile.role !== 'admin'

  return (
    <main className="login">
      <form className="login__card" onSubmit={submit} noValidate>
        <span className="eyebrow">Admin Portal</span>
        <h1>Sign In</h1>
        <p className="muted">Sign in with your admin account to manage products, orders and history.</p>

        {notAdmin && (
          <div className="notice notice--danger" role="alert">
            This account does not have admin access. Volunteers deliver orders from the volunteer app instead.
            <div className="notice__actions">
              <button type="button" className="btn btn-ghost btn-sm" onClick={signOut}>
                Sign out
              </button>
            </div>
          </div>
        )}

        {signedInProblem && (
          <div className="notice notice--danger" role="alert">
            {status === 'error'
              ? 'Your staff profile could not be loaded. Check your connection.'
              : 'This account is not registered as staff. Ask an admin to add it with a role.'}
            <div className="notice__actions">
              {status === 'error' && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={retry}>
                  Try again
                </button>
              )}
              <button type="button" className="btn btn-ghost btn-sm" onClick={signOut}>
                Sign out
              </button>
            </div>
          </div>
        )}

        <label className="field">
          <span className="field__label">Admin Email / Account</span>
          <input
            type="email"
            className="input"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            placeholder="admin@innovate.com"
          />
        </label>

        <label className="field">
          <span className="field__label">Password</span>
          <input
            type="password"
            className="input"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            placeholder="Enter password"
            autoFocus
          />
        </label>

        {failure && (
          <p className="form-error" role="alert">
            {failure}
          </p>
        )}

        <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in as Admin'}
        </button>

        <div style={{ marginTop: '16px', textAlign: 'center', fontSize: '13px', color: 'var(--muted)', borderTop: '1px solid var(--border)', paddingTop: '16px' }}>
          <span>Looking for the Volunteer Portal?</span>
          <div style={{ marginTop: '4px' }}>
            <a
              href={import.meta.env.VITE_VOLUNTEER_URL || (import.meta.env.PROD ? '/volunteer' : 'http://localhost:5175')}
              style={{ color: 'var(--accent-strong)', fontWeight: 600 }}
            >
              Open Dedicated Volunteer App →
            </a>
          </div>
        </div>
      </form>
    </main>
  )
}
