'use client'

import { useEffect } from 'react'
import Link from 'next/link'

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4">
      <div className="max-w-md text-center">
        <h1 className="text-2xl font-semibold text-content">Something went wrong</h1>
        <p className="mt-2 text-sm text-content-secondary">
          CribsTalk hit an unexpected error. You can try again or return home.
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <button type="button" onClick={reset} className="btn-primary">
            Try again
          </button>
          <Link href="/" className="text-sm font-medium text-content-secondary hover:underline">
            Back to CribsTalk
          </Link>
        </div>
      </div>
    </div>
  )
}
