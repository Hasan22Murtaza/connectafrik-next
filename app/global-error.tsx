'use client'

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <html lang="en">
      <body>
        <div style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ maxWidth: 420, textAlign: 'center' }}>
            <h1>Something went wrong</h1>
            <p>CribsTalk hit an unexpected error. Please try again.</p>
            <button type="button" onClick={reset}>
              Try again
            </button>
          </div>
        </div>
      </body>
    </html>
  )
}
