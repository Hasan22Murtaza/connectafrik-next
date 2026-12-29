'use client'

import { usePathname } from 'next/navigation'
import Footer from '@/shared/components/layout/FooterNext'
import { useAuth } from '@/contexts/AuthContext'

export default function ConditionalFooter() {
  const pathname = usePathname()
  const { user, loading } = useAuth()
  
  // Hide footer on these auth pages and call pages
  const hideFooterPaths = [
    "/signin",
    "/signup",
    "/forgot-password",
    "/reset-password",
    "/account-activated",
    "/confirm-signup",
    "/auth/callback",
    "/get-the-app",
  ];
  
  // Hide footer on call pages
  if (pathname?.startsWith('/call/')) {
    return null
  }

  if (pathname?.startsWith('/post/')) {
    return null
  }
  
  if (hideFooterPaths.includes(pathname)) {
    return null
  }

  // Hide footer for authenticated users
  if (loading || user) {
    return null
  }
  
  return <Footer />
}
