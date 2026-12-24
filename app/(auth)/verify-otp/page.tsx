'use client'

import React, { useState, useEffect, Suspense } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { ArrowLeft, RefreshCw, CheckCircle, Mail, Phone } from '@/shared/icons'
import { supabase } from '@/lib/supabase'
import { apiClient } from '@/lib/api-client'
import { getPostAuthRedirect } from '@/lib/auth/postAuthRedirect'
import { maskEmail } from '@/lib/auth/format'
import type { OtpPurpose } from '@/lib/auth/otpTypes'
import {
  saveVerificationState,
  readPendingLogin,
  clearPendingLogin,
  readSignupMetadata,
} from '@/lib/auth/clientStorage'
import toast from 'react-hot-toast'
import { AuthPageShell } from '@/shared/components/auth/AuthPageShell'
import { trackEvent } from '@/lib/analytics/events'
import { OtpInput } from '@/shared/components/auth/OtpInput'

const RESEND_COOLDOWN = 60

const VerifyOTPForm: React.FC = () => {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [otp, setOtp] = useState(['', '', '', '', '', ''])
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [purpose, setPurpose] = useState<OtpPurpose | 'phone'>('signup')
  const [isLoading, setIsLoading] = useState(false)
  const [isResending, setIsResending] = useState(false)
  const [countdown, setCountdown] = useState(RESEND_COOLDOWN)
  const [isSuccess, setIsSuccess] = useState(false)
  const [inlineError, setInlineError] = useState('')

  const isPhoneFlow = purpose === 'phone'

  useEffect(() => {
    const phoneParam = searchParams.get('phone')
    const emailParam = searchParams.get('email')
    const purposeParam = searchParams.get('purpose') as OtpPurpose | null

    if (phoneParam) {
      setPhone(decodeURIComponent(phoneParam))
      setPurpose('phone')
      return
    }

    if (emailParam && purposeParam) {
      setEmail(decodeURIComponent(emailParam))
      setPurpose(purposeParam)
      return
    }

    toast.error('Verification details are missing')
    router.push('/signin')
  }, [searchParams, router])

  useEffect(() => {
    if (countdown <= 0) return
    const timer = setTimeout(() => setCountdown((prev) => prev - 1), 1000)
    return () => clearTimeout(timer)
  }, [countdown])

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault()
    setInlineError('')

    const otpCode = otp.join('')
    if (otpCode.length !== 6) {
      setInlineError('Please enter the complete 6-digit code')
      return
    }

    setIsLoading(true)
    try {
      if (isPhoneFlow) {
        const data = await apiClient.post<{
          user: unknown
          session: { access_token: string; refresh_token: string } | null
        }>('/api/auth/verify-otp', {
          phone,
          token: otpCode,
          type: 'sms',
        })

        if (!data?.session?.access_token || !data?.session?.refresh_token) {
          toast.error('Verification succeeded, but no session was returned.')
          setIsLoading(false)
          return
        }

        const { error: setSessionError } = await supabase.auth.setSession({
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token,
        })

        if (setSessionError) {
          toast.error(setSessionError.message)
          setIsLoading(false)
          return
        }

        setIsSuccess(true)
        toast.success('Verification successful! Welcome back!')
        trackEvent('login', { method: 'otp' })
        const redirectTo = searchParams.get('redirect') || '/feed'
        setTimeout(() => {
          window.location.href = redirectTo
        }, 1200)
        return
      }

      const pendingLogin =
        purpose === 'login' || purpose === 'two_factor' ? readPendingLogin() : null

      const data = await apiClient.post<{
        verified: boolean
        verificationToken?: string
        nextStep?: string
        session?: { access_token: string; refresh_token: string }
        platform_role?: string | null
      }>('/api/auth/verify-email-otp', {
        email,
        token: otpCode,
        purpose,
        password: pendingLogin?.password,
      })

      setIsSuccess(true)
      toast.success(purpose === 'two_factor' ? 'Verified. Welcome back!' : 'Email verified successfully!')

      if (data.session?.access_token && data.session?.refresh_token) {
        const { error: setSessionError } = await supabase.auth.setSession({
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token,
        })

        if (setSessionError) {
          toast.error(setSessionError.message)
          setIsLoading(false)
          return
        }

        if (purpose === 'login' || purpose === 'two_factor') {
          trackEvent('login', { method: purpose === 'two_factor' ? 'two_factor' : 'otp' })
        }

        clearPendingLogin()
        const redirectTo = getPostAuthRedirect(
          data.platform_role,
          searchParams.get('redirect')
        )
        setTimeout(() => {
          window.location.href = redirectTo
        }, 1200)
        return
      }

      if (data.verificationToken) {
        saveVerificationState({
          token: data.verificationToken,
          purpose: purpose as OtpPurpose,
          email,
        })
      }

      setTimeout(() => {
        if (data.nextStep === 'create-password' || purpose === 'signup' || purpose === 'recovery') {
          router.push(`/create-password?purpose=${purpose}`)
          return
        }

        if (purpose === 'login' || purpose === 'two_factor') {
          clearPendingLogin()
          router.push('/signin')
        }
      }, 1200)
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Verification failed'
      if (message.toLowerCase().includes('invalid')) {
        setInlineError('Invalid verification code. Please try again.')
        setOtp(['', '', '', '', '', ''])
        document.getElementById('otp-0')?.focus()
      } else if (message.toLowerCase().includes('expired')) {
        setInlineError('Verification code has expired. Please request a new one.')
      } else if (message.toLowerCase().includes('rate limit')) {
        setInlineError('Too many attempts. Please wait a moment and try again.')
      } else {
        setInlineError(message)
      }
      setIsLoading(false)
    }
  }

  const handleResend = async () => {
    if (countdown > 0 || isResending) return
    setInlineError('')
    setIsResending(true)

    try {
      if (isPhoneFlow) {
        await apiClient.post<{ sent: boolean }>('/api/auth/send-otp', { phone })
      } else if (purpose === 'recovery') {
        await apiClient.post<{ sent: boolean }>('/api/auth/reset-password', { email })
      } else if (purpose === 'signup') {
        const metadata = readSignupMetadata()
        if (!metadata) {
          toast.error('Signup session expired. Please start again.')
          router.push('/signup')
          return
        }
        await apiClient.post<{ sent: boolean }>('/api/auth/signup', {
          email,
          metadata,
        })
      } else {
        await apiClient.post<{ sent: boolean }>('/api/auth/send-email-otp', {
          email,
          purpose: purpose === 'two_factor' ? 'two_factor' : 'login',
        })
      }

      toast.success('Verification code sent!')
      setCountdown(RESEND_COOLDOWN)
      setOtp(['', '', '', '', '', ''])
      document.getElementById('otp-0')?.focus()
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to resend code'
      toast.error(message)
    } finally {
      setIsResending(false)
    }
  }

  const handleChangeEmail = () => {
    if (purpose === 'signup') {
      router.push('/signup')
      return
    }
    if (purpose === 'recovery') {
      router.push('/forgot-password')
      return
    }
    router.push('/signin')
  }

  const title = isPhoneFlow
    ? 'Verify Your Phone'
    : purpose === 'two_factor'
      ? 'Two-factor authentication'
      : purpose === 'recovery'
        ? 'Verify Your Email'
        : 'Verify Your Email'

  const subtitle = isPhoneFlow
    ? `Enter the 6-digit code sent to ${phone.slice(0, 3)}****${phone.slice(-4)}`
    : purpose === 'two_factor'
      ? `Enter the 6-digit code sent to ${maskEmail(email)} to finish signing in.`
      : `Enter the 6-digit code sent to ${maskEmail(email)}`

  if (isSuccess) {
    return (
      <AuthPageShell title="Verified!" subtitle="Your email has been verified successfully.">
        <div className="text-center py-8">
          <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4 animate-bounce">
            <CheckCircle className="w-8 h-8 text-green-600" />
          </div>
          <p className="text-sm text-[#6B7280]">Redirecting you to the next step...</p>
        </div>
      </AuthPageShell>
    )
  }

  return (
    <AuthPageShell title={title} subtitle={subtitle}>
      <form onSubmit={handleVerify} className="space-y-3.5">
        <div>
          <label htmlFor="otp-0" className="sr-only">
            Verification Code
          </label>
          <OtpInput value={otp} onChange={setOtp} disabled={isLoading} />
          {inlineError && (
            <p className="mt-1.5 text-xs text-red-600 text-center" role="alert">
              {inlineError}
            </p>
          )}
        </div>

        <div className="space-y-2 text-center">
          {countdown > 0 ? (
            <p className="text-sm text-[#6B7280]">Resend code in {countdown}s</p>
          ) : (
            <button
              type="button"
              onClick={handleResend}
              disabled={isResending}
              className="inline-flex items-center gap-2 text-sm disabled:cursor-not-allowed disabled:opacity-50 font-medium text-[#22C55E] hover:text-[#16A34A]"
            >
              {isResending ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  Sending...
                </>
              ) : (
                <>
                  <RefreshCw className="h-4 w-4" />
                  Resend OTP
                </>
              )}
            </button>
          )}

          {!isPhoneFlow && (
            <button
              type="button"
              onClick={handleChangeEmail}
              className="block w-full text-sm font-medium text-[#22C55E] hover:text-[#16A34A]"
            >
              Change Email
            </button>
          )}
        </div>

        <button
          type="submit"
          disabled={isLoading || otp.join('').length !== 6}
          className="flex h-12 min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#F97316] text-sm font-semibold text-white transition-colors hover:bg-[#EA580C] disabled:cursor-not-allowed disabled:opacity-50 sm:text-base"
        >
          {isLoading ? (
            'Verifying...'
          ) : (
            <>
              Verify <span aria-hidden="true">→</span>
            </>
          )}
        </button>

        <p className="text-center text-sm text-[#6B7280]">
          <Link href="/signin" className="inline-flex items-center gap-2 font-medium text-[#22C55E] hover:text-[#16A34A]">
            <ArrowLeft className="h-4 w-4" />
            Back to Sign In
          </Link>
        </p>
      </form>

      <div className="mt-5 text-center">
        <p className="text-xs text-[#6B7280] inline-flex items-center justify-center gap-1">
          {isPhoneFlow ? <Phone className="h-3 w-3" /> : <Mail className="h-3 w-3" />}
          {isPhoneFlow
            ? "Didn't receive the code? Check your SMS messages or try resending."
            : "Didn't receive the code? Check your inbox and spam folder."}
        </p>
      </div>
    </AuthPageShell>
  )
}

const VerifyOTP: React.FC = () => {
  return (
    <Suspense
      fallback={
        <AuthPageShell title="Verify" subtitle="Loading...">
          <p className="text-center text-sm text-content-secondary">Loading...</p>
        </AuthPageShell>
      }
    >
      <VerifyOTPForm />
    </Suspense>
  )
}

export default VerifyOTP
