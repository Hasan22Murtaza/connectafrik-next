import { NextRequest } from 'next/server'
import { createServiceClient } from '@/lib/supabase-server'
import { jsonResponse } from '@/lib/api-utils'
import { cronUnauthorizedResponse, verifyCronRequest } from '@/lib/marketplace/cronAuth'
import { processScheduledCallReminders } from '@/lib/chat/scheduledCallReminders'

/** Every ~5 minutes: notify participants of upcoming scheduled calls. */
export async function POST(request: NextRequest) {
  if (!verifyCronRequest(request)) {
    return cronUnauthorizedResponse()
  }

  const service = createServiceClient()
  const result = await processScheduledCallReminders(service)
  return jsonResponse(result)
}

export async function GET(request: NextRequest) {
  return POST(request)
}
