/** One-click availability switch (ON = available, OFF = out of stock). */
export default function ProductToggle({ available, disabled = false, onChange }) {
  const label = available ? 'Available. Click to mark out of stock' : 'Out of stock. Click to make available'
  return (
    <button
      type="button"
      role="switch"
      aria-checked={available}
      aria-label={label}
      title={label}
      className={`switch ${available ? 'switch--on' : ''}`}
      disabled={disabled}
      onClick={() => onChange(!available)}
    >
      <span className="switch__track" aria-hidden="true">
        <span className="switch__knob" />
      </span>
      <span className="switch__label">{available ? 'On' : 'Off'}</span>
    </button>
  )
}
