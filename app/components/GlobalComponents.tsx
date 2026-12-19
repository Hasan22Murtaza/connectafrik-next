'use client'

import dynamic from 'next/dynamic'
import { usePathname } from 'next/navigation'
import { useAuth } from '@/contexts/AuthContext'

// Dynamically import components that might have SSR issues
const DynamicChatDock = dynamic(() => import('@/features/chat/components/ChatDock'), {
  ssr: false,
})

// const DynamicMobileChatButton = dynamic(() => import('@/features/chat/components/MobileChatButton'), {
//   ssr: false,
// })

const DynamicFriendRequestNotifications = dynamic(() => import('@/features/social/components/FriendRequestNotifications'), {
  ssr: false,
})

const DynamicGlobalCallNotification = dynamic(() => import('@/shared/components/ui/GlobalCallNotification'), {
  ssr: false,
})

const DynamicGlobalMessageTone = dynamic(() => import('@/shared/components/ui/GlobalMessageTone'), {
  ssr: false,
})

const DynamicFriendsRequiredCallDialog = dynamic(
  () => import('@/shared/components/ui/FriendsRequiredCallDialog'),
  { ssr: false }
)

const DynamicAiAssistantRoot = dynamic(
  () => import('@/features/ai-assistant/components/AiAssistantRoot'),
  { ssr: false }
)

export default function GlobalComponents() {
  const { user } = useAuth()
  const pathname = usePathname()
  const isChatPage = pathname?.startsWith('/chat')
  const isCallPage = pathname?.startsWith('/call/')

  return (
    <>
      {/* {user && !isChatPage && <DynamicChatDock />} */}
      {/* {user && <DynamicMobileChatButton/>} */}
      {/* {user && <DynamicFriendRequestNotifications />} */}
      {user && !isCallPage && <DynamicGlobalCallNotification />}
      {user && <DynamicGlobalMessageTone />}
      {user && <DynamicFriendsRequiredCallDialog />}
      {user && !isCallPage && !isChatPage && <DynamicAiAssistantRoot />}
    </>
  )
}

