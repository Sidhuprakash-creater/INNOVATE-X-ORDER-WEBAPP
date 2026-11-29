import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { isValidPhone, normalizePhone } from '../lib/format'
import { getTeamProfile } from '../lib/session'

function Field({ label, error, children }) {
  return (
    <label className="field">
      <span className="field__label">{label}</span>
      {children}
      {error && (
        <span className="field__error" role="alert">
          {error}
        </span>
      )}
    </label>
  )
}

export default function Entry() {
  const { participant, setParticipant } = useApp()
  const navigate = useNavigate()
  const [form, setForm] = useState(() => ({
    teamId: participant?.teamId ?? '',
    leaderName: participant?.leaderName ?? '',
    tableNumber: participant?.tableNumber ?? '',
    phone: participant?.phone ?? '',
  }))
  const [errors, setErrors] = useState({})
  const [autoLoaded, setAutoLoaded] = useState(Boolean(participant?.teamId))

  const update = (event) => {
    const { name, value } = event.target
    if (name === 'teamId') {
      const existing = getTeamProfile(value.trim())
      if (existing) {
        setForm({
          teamId: value,
          leaderName: existing.leaderName ?? '',
          tableNumber: existing.tableNumber ?? '',
          phone: existing.phone ?? '',
        })
        setAutoLoaded(true)
        setErrors({})
        return
      } else {
        setAutoLoaded(false)
      }
    }
    setForm((prev) => ({ ...prev, [name]: value }))
    setErrors((prev) => ({ ...prev, [name]: undefined }))
  }

  const submit = (event) => {
    event.preventDefault()
    const next = {
      teamId: form.teamId.trim().toUpperCase(),
      leaderName: form.leaderName.trim(),
      tableNumber: form.tableNumber.trim().toUpperCase(),
      phone: normalizePhone(form.phone),
    }

    const found = {}
    if (!next.teamId) found.teamId = 'Enter your team ID.'
    else if (next.teamId.length > 40) found.teamId = 'Team ID is too long.'
    if (!next.leaderName) found.leaderName = "Enter the team leader's name."
    else if (next.leaderName.length > 60) found.leaderName = 'Name is too long.'
    if (!next.tableNumber) found.tableNumber = 'Enter your table number.'
    else if (next.tableNumber.length > 20) found.tableNumber = 'Table number is too long.'
    if (!isValidPhone(next.phone)) found.phone = 'Enter a valid 10-digit mobile number.'

    setErrors(found)
    if (Object.keys(found).length > 0) return

    setParticipant(next)
    navigate('/products')
  }

  return (
    <div className="page page--narrow">
      <form className="entry" onSubmit={submit} noValidate>
        <div className="entry__hero">
          <span className="eyebrow">Hackathon Snacks</span>
          <h1>Snacks, delivered to your table.</h1>
          <p>Tell us where you're sitting and we'll bring your order over.</p>
        </div>

        {participant?.teamId && (
          <div className="panel" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 16px', background: 'var(--surface-2)', marginBottom: 16 }}>
            <div>
              <span className="eyebrow" style={{ fontSize: 10 }}>Active Profile</span>
              <p style={{ margin: 0, fontWeight: 700 }}>{participant.teamId} · Table {participant.tableNumber}</p>
            </div>
            <Link to="/products" className="btn btn-secondary btn-sm">
              Continue to Menu →
            </Link>
          </div>
        )}

        <Field label="Team ID" error={errors.teamId}>
          <input
            name="teamId"
            className={`input ${errors.teamId ? 'input--error' : ''}`}
            value={form.teamId}
            onChange={update}
            placeholder="TEAM123"
            autoCapitalize="characters"
            autoCorrect="off"
            autoComplete="off"
            maxLength={40}
          />
        </Field>
        {autoLoaded && form.teamId && (
          <p style={{ color: 'var(--accent-strong)', fontSize: 12, marginTop: -6, marginBottom: 12 }}>
            ✓ Auto-loaded details for team <strong>{form.teamId}</strong>
          </p>
        )}

        <Field label="Team leader name" error={errors.leaderName}>
          <input
            name="leaderName"
            className={`input ${errors.leaderName ? 'input--error' : ''}`}
            value={form.leaderName}
            onChange={update}
            placeholder="Jane Doe"
            autoComplete="name"
            maxLength={60}
          />
        </Field>

        <Field label="Table number" error={errors.tableNumber}>
          <input
            name="tableNumber"
            className={`input ${errors.tableNumber ? 'input--error' : ''}`}
            value={form.tableNumber}
            onChange={update}
            placeholder="T-24"
            autoCapitalize="characters"
            autoCorrect="off"
            autoComplete="off"
            maxLength={20}
          />
        </Field>

        <Field label="Phone number" error={errors.phone}>
          <input
            name="phone"
            type="tel"
            inputMode="numeric"
            className={`input ${errors.phone ? 'input--error' : ''}`}
            value={form.phone}
            onChange={update}
            placeholder="98765 43210"
            autoComplete="tel-national"
            maxLength={14}
          />
        </Field>

        <button type="submit" className="btn btn-primary btn-block btn-lg">
          Continue
        </button>
      </form>
    </div>
  )
}
