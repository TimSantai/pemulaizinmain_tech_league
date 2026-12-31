interface ErrorBannerProps {
  title: string
  message: string
  onDismiss?: () => void
}

export function ErrorBanner({ title, message, onDismiss }: ErrorBannerProps) {
  return (
    <section aria-live="assertive" className="error-banner" role="alert">
      <div>
        <h2>{title}</h2>
        <p>{message}</p>
      </div>
      {onDismiss && (
        <button
          aria-label="Dismiss error"
          className="error-banner__dismiss"
          onClick={onDismiss}
          type="button"
        >
          Dismiss
        </button>
      )}
    </section>
  )
}
