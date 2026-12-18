'use client'

import { AuthProvider } from '@/contexts/AuthContext'
import { ChatLockProvider } from '@/contexts/ChatLockContext'
import { ProductionChatProvider } from '@/contexts/ProductionChatContext'
import { ChatThemeProvider } from '@/features/chat/theme'
import { ThemeProvider } from '@/shared/theme/ThemeProvider'
import { ThemedToaster } from '@/shared/components/theme/ThemedToaster'
import ScreenTimeGate from '@/features/family/components/ScreenTimeGate'
import BirthdayGate from '@/features/profile/components/BirthdayGate'
import SignupEmailConfirmHandler from './components/SignupEmailConfirmHandler'
import DeepLinkHandler from './components/DeepLinkHandler'

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <AuthProvider>
        <ChatLockProvider>
        <ProductionChatProvider>
          <ChatThemeProvider>
            <SignupEmailConfirmHandler />
            <DeepLinkHandler />
            {children}
            <BirthdayGate />
            <ScreenTimeGate />
            <ThemedToaster />
          </ChatThemeProvider>
        </ProductionChatProvider>
        </ChatLockProvider>
      </AuthProvider>
    </ThemeProvider>
  )
}

