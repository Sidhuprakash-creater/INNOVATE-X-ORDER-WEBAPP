import { useState } from 'react'
import { useVolunteer } from '../lib/volunteerSession'
import Loading from './Loading'

/** Full-screen sign-in for the volunteer app. Uses staff credentials created by an admin. */
export default function VolunteerLogin() {
  const { status, user, profile, error, retry, signIn, signOut } = useVolunteer()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [failure, setFailure] = useState(null)
  const [busy, setBusy] = useState(false)

  const submit = async (event) => {
    event.preventDefault()
    if (busy) return
    if (!email.trim() || !password) {
      setFailure('Enter the email and password your admin gave you.')
      return
    }
    setBusy(true)
    setFailure(null)
    const result = await signIn(email.trim(), password)
    setBusy(false)
    if (result.error) setFailure(result.error)
  }

  if (status === 'loading' && user) return <Loading full label="Loading your volunteer profile…" />

  const profileProblem = user && (status === 'error' || !profile)

  return (
    <main className="login">
      <form className="login__card" onSubmit={submit} noValidate>
        <span className="eyebrow">Volunteer App</span>
        <h1>Sign In</h1>
        <p className="muted">
          Use the volunteer email and password created by your admin (Staff page in the admin webapp).
        </p>

        {profileProblem && (
          <div className="notice notice--danger" role="alert">
            {status === 'error'
              ? 'Your volunteer profile could not be loaded. Check your connection.'
              : 'This account is not registered as staff. Ask an admin to create it on the Staff page.'}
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
          <span className="field__label">Volunteer Email / ID</span>
          <input
            type="email"
            className="input"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            placeholder="volunteer@innovate.com"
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
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </main>
  )
}
