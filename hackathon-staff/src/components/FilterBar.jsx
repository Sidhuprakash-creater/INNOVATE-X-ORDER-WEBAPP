export default function FilterBar({ options, value, onChange }) {
  return (
    <div className="filterbar" role="group" aria-label="Filter orders">
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          className={`filterbar__btn ${value === option.id ? 'filterbar__btn--active' : ''}`}
          aria-pressed={value === option.id}
          onClick={() => onChange(option.id)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
