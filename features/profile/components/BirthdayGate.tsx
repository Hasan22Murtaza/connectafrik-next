'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { usePathname } from 'next/navigation'
import { useAuth } from '@/contexts/AuthContext'
import { useProfile } from '@/shared/hooks/useProfile'
import BirthdayCollectionModal from './BirthdayCollectionModal'

const DISMISS_KEY_PREFIX = 'cribstalk:birthday-gate-dismissed:'

const SKIP_PATH_PREFIXES = [
  '/signin',
  '/signup',
  '/verify-otp',
  '/confirm-signup',
  '/account-activated',
  '/auth/',
  '/call/',
]

function shouldSkipPath(pathname: string | null): boolean {
  if (!pathname) return true
  return SKIP_PATH_PREFIXES.some(
    (prefix) => pathname === prefix.replace(/\/$/, '') || pathname.startsWith(prefix)
  )
}

function hasBirthday(value: string | null | undefined): boolean {
  return Boolean(value && String(value).trim())
}

export default function BirthdayGate() {
  const pathname = usePathname()
  const { user, loading: authLoading } = useAuth()
  const { profile, loading: profileLoading, updateProfile } = useProfile()
  const [dismissed, setDismissed] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const dismissKey = useMemo(
    () => (user?.id ? `${DISMISS_KEY_PREFIX}${user.id}` : null),
    [user?.id]
  )

  useEffect(() => {
    if (!dismissKey || typeof window === 'undefined') {
      setDismissed(false)
      return
    }
    setDismissed(sessionStorage.getItem(dismissKey) === '1')
  }, [dismissKey])

  const missingBirthday =
    Boolean(user) &&
    !authLoading &&
    !profileLoading &&
    Boolean(profile) &&
    !hasBirthday(profile?.birthday)

  const open =
    missingBirthday && !dismissed && !shouldSkipPath(pathname)

  const handleClose = useCallback(() => {
    if (!dismissKey) return
    sessionStorage.setItem(dismissKey, '1')
    setDismissed(true)
  }, [dismissKey])

  const handleSubmit = useCallback(
    async (birthday: string) => {
      setSubmitting(true)
      setError(null)
      try {
        const result = await updateProfile({ birthday })
        if (result.error) {
          setError(result.error)
          return
        }
        if (dismissKey) {
          sessionStorage.removeItem(dismissKey)
        }
        setDismissed(false)
      } finally {
        setSubmitting(false)
      }
    },
    [dismissKey, updateProfile]
  )

  return (
    <BirthdayCollectionModal
      open={open}
      submitting={submitting}
      error={error}
      onClose={handleClose}
      onSubmit={handleSubmit}
    />
  )
}
