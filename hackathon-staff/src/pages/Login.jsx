import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import Loading from '../components/Loading'

const ROLE_PRESETS = {
  admin: {
    label: 'Admin',
    icon: '🧑‍💼',
    defaultEmail: 'admin@innovate.com',
    subtitle: 'Dashboard, products, stock control & order analytics',
  },
  volunteer: {
    label: 'Volunteer',
    icon: '🏃',
    defaultEmail: 'volunteer@innovate.com',
    subtitle: 'Delivery queue & swipe-to-deliver for tables',
  },
}

export default function Login() {
  const { status, user, profile, error, retry, signIn, signOut } = useAuth()
  const [role, setRole] = useState('admin')
  const [email, setEmail] = useState('admin@innovate.com')
  const [password, setPassword] = useState('')
  const [customEmail, setCustomEmail] = useState(false)
  const [failure, setFailure] = useState(null)
  const [busy, setBusy] = useState(false)

  if (status === 'loading' && user) return <Loading full label="Loading staff profile…" />
  if (user && profile) return <Navigate to={profile.role === 'admin' ? '/admin' : '/volunteer'} replace />

  const selectRole = (newRole) => {
    setRole(newRole)
    setFailure(null)
    if (!customEmail) {
      setEmail(ROLE_PRESETS[newRole].defaultEmail)
    }
  }

  const submit = async (event) => {
    event.preventDefault()
    if (busy) return
    if (!email.trim() || !password) {
      setFailure('Please enter the password for this role.')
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
        <span className="eyebrow">Staff Portal</span>
        <h1>Sign In by Role</h1>
        <p className="muted">Select your staff role, enter password, and sign in.</p>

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

        {/* Role Selector */}
        <div className="role-select-group">
          <span className="field__label">Select Your Role</span>
          <div className="role-cards" role="radiogroup" aria-label="Staff role">
            {Object.entries(ROLE_PRESETS).map(([key, config]) => {
              const active = role === key
              return (
                <button
                  key={key}
                  type="button"
                  className={`role-card ${active ? 'role-card--active' : ''}`}
                  onClick={() => selectRole(key)}
                  aria-checked={active}
                  role="radio"
                >
                  <span className="role-card__icon">{config.icon}</span>
                  <div className="role-card__info">
                    <span className="role-card__title">{config.label}</span>
                    <span className="role-card__sub">{config.subtitle}</span>
                  </div>
                </button>
              )
            })}
          </div>
        </div>

        {/* Email with toggle for custom */}
        <label className="field">
          <div className="field__label-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="field__label">Staff Email / Account</span>
            <button
              type="button"
              className="link-btn"
              style={{ background: 'none', border: 'none', color: 'var(--accent)', fontSize: '11px', cursor: 'pointer', padding: 0 }}
              onClick={() => {
                setCustomEmail(!customEmail)
                if (customEmail) setEmail(ROLE_PRESETS[role].defaultEmail)
              }}
            >
              {customEmail ? 'Use default email' : 'Custom email?'}
            </button>
          </div>
          <input
            type="email"
            className="input"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value)
              setCustomEmail(true)
            }}
            autoComplete="username"
            autoCapitalize="none"
            placeholder={ROLE_PRESETS[role].defaultEmail}
          />
        </label>

        {/* Password input */}
        <label className="field">
          <span className="field__label">{ROLE_PRESETS[role].label} Password</span>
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
          {busy ? 'Signing in…' : `Sign in as ${ROLE_PRESETS[role].label}`}
        </button>
      </form>
    </main>
  )
}
