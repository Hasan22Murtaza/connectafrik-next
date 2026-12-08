import { NextRequest, NextResponse } from 'next/server'
import { getApnsVoipConfigStatus } from '@/lib/apns-voip'
import { createServiceClient } from '@/lib/supabase-server'
import { verifyCronRequest } from '@/lib/marketplace/cronAuth'

/**
 * GET /api/push-notifications/voip-health[?user_id=<uuid>]
 * Authorization: Bearer <CRON_SECRET>
 *
 * Answers "why don't iPhones ring?" without reading the server's env file: which APNs settings are
 * present (names and booleans only — never values), which topic VoIP pushes go to, and, for one
 * user, how many iOS devices have a PushKit token on file. Sends nothing to any phone.
 */
export async function GET(request: NextRequest) {
  if (!verifyCronRequest(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const apns = getApnsVoipConfigStatus()
  const userId = request.nextUrl.searchParams.get('user_id')?.trim() || ''

  let devices: null | {
    ios_active: number
    ios_active_with_voip_token: number
    android_active: number
    last_ios_update: string | null
  } = null

  if (userId) {
    const supabase = createServiceClient()
    const { data, error } = await supabase
      .from('fcm_tokens')
      .select('device_type, is_active, voip_token, updated_at')
      .eq('user_id', userId)
    if (error) {
      return NextResponse.json({ apns, error: 'Could not read fcm_tokens' }, { status: 500 })
    }
    const rows = (data ?? []) as Array<{
      device_type: string | null
      is_active: boolean | string | null
      voip_token: string | null
      updated_at: string | null
    }>
    const active = rows.filter((r) => r.is_active === true || r.is_active === 'true')
    const ios = active.filter((r) => (r.device_type || '').trim().toLowerCase() === 'ios')
    devices = {
      ios_active: ios.length,
      ios_active_with_voip_token: ios.filter((r) => Boolean(r.voip_token?.trim())).length,
      android_active: active.filter((r) => (r.device_type || '').trim().toLowerCase() === 'android').length,
      last_ios_update:
        ios
          .map((r) => r.updated_at)
          .filter((v): v is string => Boolean(v))
          .sort()
          .pop() ?? null,
    }
  }

  const problems: string[] = []
  if (!apns.configured) {
    const partial = apns.has_private_key || apns.has_key_id || apns.has_team_id
    problems.push(
      partial
        ? 'APNs Auth Key settings are incomplete: APNS_PRIVATE_KEY, APNS_KEY_ID and APNS_TEAM_ID must all be set. iPhones cannot ring.'
        : 'No APNs credential: iPhones cannot ring. Set APNS_PRIVATE_KEY + APNS_KEY_ID + APNS_TEAM_ID from an APNs Auth Key (.p8).',
    )
  }
  if (!apns.bundle_id_from_env) {
    problems.push(`IOS_BUNDLE_ID is not set; using the built-in default ${apns.bundle_id}.`)
  }
  if (devices && devices.ios_active > 0 && devices.ios_active_with_voip_token === 0) {
    problems.push('This user has an active iPhone but no PushKit (VoIP) token on file.')
  }

  const ok =
    apns.configured && !(devices && devices.ios_active > 0 && devices.ios_active_with_voip_token === 0)
  return NextResponse.json({ ok, apns, devices, problems })
}
