import { NextRequest } from 'next/server'
import { createServiceClient } from '@/lib/supabase-server'
import { errorResponse, jsonResponse } from '@/lib/api-utils'
import { cronUnauthorizedResponse, verifyCronRequest } from '@/lib/marketplace/cronAuth'
import { reapStaleActiveCalls } from '@/lib/call-media/reap-stale-calls'

/**
 * Every minute (pg_cron → invoke_marketplace_http_cron): end calls whose heartbeat went quiet,
 * but only when LiveKit confirms the room has fewer than two people in it. See
 * lib/call-media/reap-stale-calls.ts for why the SQL-only reaper was cutting live calls.
 */
export async function POST(request: NextRequest) {
  if (!verifyCronRequest(request)) {
    return cronUnauthorizedResponse()
  }
  try {
    const result = await reapStaleActiveCalls(createServiceClient())
    if (result.ended > 0 || result.kept_alive > 0) {
      console.log('[call-reaper]', JSON.stringify(result))
    }
    return jsonResponse(result)
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error)
    console.error('[call-reaper] failed', message)
    return errorResponse(message, 500)
  }
}

export async function GET(request: NextRequest) {
  return POST(request)
}
