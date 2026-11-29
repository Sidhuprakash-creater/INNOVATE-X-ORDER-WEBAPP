import { useState } from 'react'
import { useVolunteer } from '../lib/volunteerSession'

export default function VolunteerNameModal() {
  const { volunteerName, setVolunteerName, showPrompt, setShowPrompt } = useVolunteer()
  const [input, setInput] = useState(volunteerName || '')

  if (!showPrompt) return null

  const submit = (e) => {
    e.preventDefault()
    if (!input.trim()) return
    setVolunteerName(input.trim())
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="vol-modal-title">
      <div className="modal-card">
        <span className="eyebrow">Volunteer Identity</span>
        <h2 id="vol-modal-title">Enter Your Name</h2>
        <p className="muted">
          Your name will be attached to orders you deliver, so team tables and admins know who completed the delivery.
        </p>

        <form onSubmit={submit}>
          <label className="field">
            <span className="field__label">Your Full Name / Nickname</span>
            <input
              type="text"
              className="input input--lg"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="e.g. Alex, Sam, Volunteer 01"
              autoFocus
              required
            />
          </label>

          <div className="modal-actions" style={{ display: 'flex', gap: 10, marginTop: 16 }}>
            {volunteerName && (
              <button
                type="button"
                className="btn btn-secondary btn-block"
                onClick={() => setShowPrompt(false)}
              >
                Cancel
              </button>
            )}
            <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={!input.trim()}>
              Save Name & Start
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
