import { useCallback, useEffect, useState } from 'react'
import { staffService } from '../../services/staffService'
import PageHeader from '../../components/PageHeader'
import Loading from '../../components/Loading'
import ErrorMessage from '../../components/ErrorMessage'
import { useAuth } from '../../lib/auth'

const initialForm = () => ({ name: '', phone: '', email: '', password: '', role: 'volunteer', customEmail: false })

function nameToEmail(name, role) {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '')
  if (!slug) return ''
  return `${slug}@${role === 'admin' ? 'admin' : 'volunteer'}.innovate.com`
}

function generatePassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789'
  let out = ''
  for (let i = 0; i < 8; i++) out += chars[Math.floor(Math.random() * chars.length)]
  return out
}

/** Admin-only: create volunteer/admin accounts (Name + password) and manage staff. */
export default function AdminStaff() {
  const { profile: myProfile } = useAuth()
  const [staff, setStaff] = useState(null)
  const [error, setError] = useState(null)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState(initialForm)
  const [fieldErrors, setFieldErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState(null)
  const [pageError, setPageError] = useState(null)
  const [notice, setNotice] = useState(null)
  const [createdCreds, setCreatedCreds] = useState(null)
  const [copied, setCopied] = useState(false)
  const [removingId, setRemovingId] = useState(null)

  const load = useCallback(async () => {
    setError(null)
    const { data, error: listError } = await staffService.listStaff()
    if (listError) {
      setError(listError.message)
      setStaff(null)
      return
    }
    setStaff(data ?? [])
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const update = (event) => {
    const { name, value } = event.target
    setForm((prev) => {
      const next = { ...prev, [name]: value }
      if (name === 'email') next.customEmail = true
      if ((name === 'name' || name === 'role') && !prev.customEmail) {
        next.email = nameToEmail(name === 'name' ? value : prev.name, name === 'role' ? value : prev.role)
      }
      return next
    })
    setFieldErrors((prev) => ({ ...prev, [name]: undefined }))
  }

  const openForm = () => {
    setForm({ ...initialForm(), password: generatePassword() })
    setFieldErrors({})
    setFailure(null)
    setShowForm(true)
  }

  const submit = async (event) => {
    event.preventDefault()
    const resolvedEmail = form.email.trim() || nameToEmail(form.name, form.role)
    const phoneDigits = form.phone.replace(/\D/g, '')
    const found = {}
    if (!form.name.trim()) found.name = 'Name is required.'
    if (phoneDigits.length < 10 || phoneDigits.length > 15) found.phone = 'Valid phone number (10–15 digits) is required.'
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(resolvedEmail)) found.email = 'Enter a valid email address.'
    if (form.password.length < 8) found.password = 'Password must be at least 8 characters.'
    setFieldErrors(found)
    if (Object.keys(found).length > 0) return

    setSaving(true)
    setFailure(null)
    const { error: createError } = await staffService.createStaff(
      resolvedEmail,
      form.password,
      form.name.trim(),
      form.role,
      phoneDigits,
    )
    setSaving(false)
    if (createError) {
      setFailure(createError.message)
      return
    }
    setShowForm(false)
    setCreatedCreds({ name: form.name.trim(), phone: phoneDigits, email: resolvedEmail, password: form.password, role: form.role })
    setCopied(false)
    setNotice(null)
    load()
  }

  const remove = async (member) => {
    if (member.user_id === myProfile?.user_id) return
    if (!window.confirm(`Remove ${member.name} (${member.email || 'staff'})? They will lose access immediately.`)) return
    setRemovingId(member.user_id)
    setPageError(null)
    const { error: removeError } = await staffService.removeStaff(member.user_id)
    setRemovingId(null)
    if (removeError) {
      setNotice(null)
      setPageError(removeError.message)
      return
    }
    setNotice(`✓ ${member.name} removed.`)
    load()
  }

  return (
    <section className="page">
      <PageHeader
        title="Staff accounts"
        subtitle="Create volunteer and admin logins (ID + password) for the staff and volunteer apps."
      >
        <button type="button" className="btn btn-primary" onClick={openForm}>
          + Add staff
        </button>
      </PageHeader>

      {createdCreds && (
        <div className="notice notice--success" role="status" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <strong>
              ✓ {createdCreds.role === 'admin' ? 'Admin' : 'Volunteer'} "{createdCreds.name}" created! Share these login details:
            </strong>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  const text = `Volunteer App Login (http://localhost:5175)\nName: ${createdCreds.name}\nPassword: ${createdCreds.password}`
                  navigator.clipboard?.writeText(text)
                  setCopied(true)
                }}
              >
                {copied ? '✓ Copied!' : 'Copy Credentials'}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCreatedCreds(null)}>
                Dismiss
              </button>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', fontSize: '14px' }}>
            <span>
              Name: <strong>{createdCreds.name}</strong>
            </span>
            <span>
              Password: <code>{createdCreds.password}</code>
            </span>
            <span className="muted">Email: {createdCreds.email}</span>
          </div>
        </div>
      )}

      {pageError && (
        <div className="notice notice--danger" role="alert">
          {pageError}
        </div>
      )}

      {notice && (
        <div className="notice notice--success" role="status">
          {notice}
        </div>
      )}

      {error ? (
        <ErrorMessage message={error} onRetry={() => load()} />
      ) : staff === null ? (
        <Loading />
      ) : staff.length === 0 ? (
        <p className="empty">No staff accounts yet.</p>
      ) : (
        <div className="panel">
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Phone</th>
                <th>Email (ID)</th>
                <th>Role</th>
                <th>Created</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {staff.map((member) => (
                <tr key={member.user_id}>
                  <td>{member.name}</td>
                  <td>{member.phone || '—'}</td>
                  <td>{member.email || '—'}</td>
                  <td>
                    <span className={`badge ${member.role === 'admin' ? 'badge--success' : 'badge--pending'}`}>
                      {member.role === 'admin' ? 'Admin' : 'Volunteer'}
                    </span>
                  </td>
                  <td>{member.created_at ? new Date(member.created_at).toLocaleDateString() : '—'}</td>
                  <td>
                    {member.user_id !== myProfile?.user_id && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={removingId === member.user_id}
                        onClick={() => remove(member)}
                      >
                        {removingId === member.user_id ? 'Removing…' : 'Remove'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showForm && (
        <div className="modal" role="dialog" aria-modal="true" aria-label="Add staff">
          <div className="modal__backdrop" onClick={() => setShowForm(false)} />
          <form className="modal__card" onSubmit={submit} noValidate>
            <h2>Add staff account</h2>

            <label className="field">
              <span className="field__label">Full name</span>
              <input
                name="name"
                className={`input ${fieldErrors.name ? 'input--error' : ''}`}
                value={form.name}
                onChange={update}
                maxLength={80}
                placeholder="e.g. Priya Sharma"
              />
              {fieldErrors.name && <span className="field__error">{fieldErrors.name}</span>}
            </label>

            <label className="field">
              <span className="field__label">Phone number *</span>
              <input
                name="phone"
                type="tel"
                inputMode="numeric"
                className={`input ${fieldErrors.phone ? 'input--error' : ''}`}
                value={form.phone}
                onChange={update}
                maxLength={15}
                placeholder="e.g. 9876543210"
                required
              />
              {fieldErrors.phone && <span className="field__error">{fieldErrors.phone}</span>}
            </label>

            <label className="field">
              <span className="field__label">Email (their login ID)</span>
              <input
                name="email"
                type="email"
                className={`input ${fieldErrors.email ? 'input--error' : ''}`}
                value={form.email}
                onChange={update}
                placeholder="volunteer2@innovate.com"
                autoCapitalize="none"
              />
              {fieldErrors.email && <span className="field__error">{fieldErrors.email}</span>}
            </label>

            <label className="field">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="field__label">Password (min 8 characters)</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ padding: '2px 8px', fontSize: '12px' }}
                  onClick={() => {
                    setForm((prev) => ({ ...prev, password: generatePassword() }))
                    setFieldErrors((prev) => ({ ...prev, password: undefined }))
                  }}
                >
                  🎲 Generate
                </button>
              </div>
              <input
                name="password"
                type="text"
                className={`input ${fieldErrors.password ? 'input--error' : ''}`}
                value={form.password}
                onChange={update}
                placeholder="Choose or generate a password"
              />
              {fieldErrors.password && <span className="field__error">{fieldErrors.password}</span>}
            </label>

            <label className="field">
              <span className="field__label">Role</span>
              <select name="role" className="input" value={form.role} onChange={update}>
                <option value="volunteer">Volunteer — delivers orders in the volunteer app</option>
                <option value="admin">Admin — manages products, orders and staff</option>
              </select>
            </label>

            {failure && (
              <p className="form-error" role="alert">
                Could not create account. {failure}
              </p>
            )}

            <div className="modal__actions">
              <button type="button" className="btn btn-ghost" onClick={() => setShowForm(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Creating…' : 'Create account'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  )
}
