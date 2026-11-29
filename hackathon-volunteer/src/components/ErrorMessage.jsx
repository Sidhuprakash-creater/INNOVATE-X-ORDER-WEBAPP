export default function ErrorMessage({ title = 'Something went wrong', message, onRetry }) {
  return (
    <div className="panel error-box" role="alert">
      <h2>{title}</h2>
      {message && <p>{message}</p>}
      {onRetry && (
        <button type="button" className="btn btn-primary btn-sm" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  )
}
