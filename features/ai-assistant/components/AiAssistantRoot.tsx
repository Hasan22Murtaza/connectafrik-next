'use client'

import { AiAssistantProvider } from '@/features/ai-assistant/AiAssistantContext'
import AiAssistantFab from '@/features/ai-assistant/components/AiAssistantFab'
import AiAssistantPanel from '@/features/ai-assistant/components/AiAssistantPanel'

export default function AiAssistantRoot() {
  return (
    <AiAssistantProvider>
      <AiAssistantFab />
      <AiAssistantPanel />
    </AiAssistantProvider>
  )
}
