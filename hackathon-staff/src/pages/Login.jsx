import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import Loading from '../components/Loading'

export default function Login() {
  const { status, user, profile, error, retry, signIn, signOut } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [failure, setFailure] = useState(null)
  const [busy, setBusy] = useState(false)

  if (status === 'loading') return <Loading full />
  if (user && profile) return <Navigate to={profile.role === 'admin' ? '/admin' : '/volunteer'} replace />

  const submit = async (event) => {
    event.preventDefault()
    if (busy) return
    if (!email.trim() || !password) {
      setFailure('Enter your email and password.')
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

  return (
    <main className="login">
      <form className="login__card" onSubmit={submit} noValidate>
        <span className="eyebrow">Hackathon Snacks</span>
        <h1>Staff sign in</h1>
        <p className="muted">For admins and delivery volunteers.</p>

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
          <span className="field__label">Email</span>
          <input
            type="email"
            className="input"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            placeholder="you@hackathon.com"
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
            placeholder="••••••••"
          />
        </label>

        {failure && (
          <p className="form-error" role="alert">
            {failure}
          </p>
        )}

        <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </main>
  )
}
