import { MAX_QUANTITY } from '../context/AppContext'

/** − / count / + with large touch targets. Going down to `min` removes the line. */
export default function QuantityStepper({ quantity, onChange, min = 0, max = MAX_QUANTITY, disabled = false }) {
  return (
    <div className="stepper">
      <button
        type="button"
        className="stepper__btn"
        aria-label={quantity <= min + 1 ? 'Remove item' : 'Decrease quantity'}
        disabled={disabled || quantity <= min}
        onClick={() => onChange(quantity - 1)}
      >
        −
      </button>
      <span className="stepper__value" aria-live="polite">
        {quantity}
      </span>
      <button
        type="button"
        className="stepper__btn"
        aria-label="Increase quantity"
        disabled={disabled || quantity >= max}
        onClick={() => onChange(quantity + 1)}
      >
        +
      </button>
    </div>
  )
}
