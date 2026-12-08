import apn from 'apn'

type VoipNotification = apn.Notification & {
  headers: () => Record<string, string>
}

/**
 * CribsTalk's iOS bundle id (cribsTalk.xcodeproj PRODUCT_BUNDLE_IDENTIFIER). VoIP pushes go to
 * `<bundle id>.voip`. Used only when IOS_BUNDLE_ID / APNS_BUNDLE_ID are unset or blank.
 */
const DEFAULT_IOS_BUNDLE_ID = 'com.alora.cribsTalk'

type ApnsCredentialKind = 'token' | 'certificate'

/**
 * Two ways to authenticate to APNs for VoIP:
 *  - token: an APNs Auth Key (.p8) — APNS_PRIVATE_KEY + APNS_KEY_ID + APNS_TEAM_ID. One key covers
 *    alert AND VoIP pushes for every app on the team. Preferred.
 *  - certificate: a "VoIP Services Certificate" exported as .p12 — APNS_VOIP_CERT_P12_BASE64
 *    (+ APNS_VOIP_CERT_PASSPHRASE). A plain "Apple Push Notification service SSL" .p12 does NOT
 *    allow the `.voip` topic and APNs will reject it with TopicDisallowed.
 */
function readCredential():
  | { kind: 'token'; options: apn.ProviderOptions }
  | { kind: 'certificate'; options: apn.ProviderOptions }
  | null {
  const key = process.env.APNS_PRIVATE_KEY?.trim().replace(/\\n/g, '\n')
  const keyId = process.env.APNS_KEY_ID?.trim()
  const teamId = process.env.APNS_TEAM_ID?.trim()
  if (key && keyId && teamId) {
    return { kind: 'token', options: { token: { key, keyId, teamId } } }
  }

  const p12 = process.env.APNS_VOIP_CERT_P12_BASE64?.trim()
  if (p12) {
    return {
      kind: 'certificate',
      options: {
        pfx: Buffer.from(p12, 'base64'),
        passphrase: process.env.APNS_VOIP_CERT_PASSPHRASE || undefined,
      },
    }
  }
  return null
}

function configuredProduction(): boolean {
  return (process.env.APNS_PRODUCTION || '').trim().toLowerCase() === 'true'
}

export function resolveIosBundleId(): string {
  const fromEnv = (process.env.IOS_BUNDLE_ID || '').trim() || (process.env.APNS_BUNDLE_ID || '').trim()
  return fromEnv || DEFAULT_IOS_BUNDLE_ID
}

const providers = new Map<'production' | 'sandbox', apn.Provider>()

function getProvider(production: boolean): apn.Provider {
  const slot = production ? 'production' : 'sandbox'
  const existing = providers.get(slot)
  if (existing) return existing

  const credential = readCredential()
  if (!credential) {
    throw new Error(
      'APNs VoIP not configured: set APNS_PRIVATE_KEY + APNS_KEY_ID + APNS_TEAM_ID (Auth Key .p8), ' +
        'or APNS_VOIP_CERT_P12_BASE64 (VoIP Services Certificate)',
    )
  }
  const provider = new apn.Provider({ ...credential.options, production })
  providers.set(slot, provider)
  return provider
}

/** Kept for existing imports: the provider for the configured environment. */
export function getApnsVoipProvider(): apn.Provider {
  return getProvider(configuredProduction())
}

export function shutdownApnsVoipProvider(): void {
  for (const provider of providers.values()) {
    try {
      provider.shutdown()
    } catch {
      /* ignore */
    }
  }
  providers.clear()
}

/** Which settings are present — names and booleans only, never values. Safe to return from a health check. */
export function getApnsVoipConfigStatus(): {
  configured: boolean
  credential: ApnsCredentialKind | null
  has_private_key: boolean
  has_key_id: boolean
  has_team_id: boolean
  has_voip_certificate: boolean
  bundle_id: string
  bundle_id_from_env: boolean
  voip_topic: string
  primary_gateway: 'production' | 'sandbox'
} {
  const credential = readCredential()
  const bundleId = resolveIosBundleId()
  return {
    configured: credential !== null,
    credential: credential?.kind ?? null,
    has_private_key: Boolean(process.env.APNS_PRIVATE_KEY?.trim()),
    has_key_id: Boolean(process.env.APNS_KEY_ID?.trim()),
    has_team_id: Boolean(process.env.APNS_TEAM_ID?.trim()),
    has_voip_certificate: Boolean(process.env.APNS_VOIP_CERT_P12_BASE64?.trim()),
    bundle_id: bundleId,
    bundle_id_from_env: Boolean(
      (process.env.IOS_BUNDLE_ID || '').trim() || (process.env.APNS_BUNDLE_ID || '').trim(),
    ),
    voip_topic: `${bundleId}.voip`,
    primary_gateway: configuredProduction() ? 'production' : 'sandbox',
  }
}

/** Strip spaces; ensure 64 hex chars (PushKit device token). */
export function normalizeVoipDeviceToken(token: string): string {
  const t = token.replace(/\s/g, '')
  if (!/^[0-9a-f]{64}$/i.test(t)) {
    throw new Error('Invalid VoIP device token (expected 64 hex characters)')
  }
  return t
}

/**
 * Builds a PushKit-compatible VoIP APNs notification.
 *
 * Important: Apple expects `apns-push-type: voip` pushes to drive **CallKit** for incoming calls.
 * User-visible `aps.alert` / sound on VoIP pushes is discouraged, can duplicate UI, and is associated
 * with throttling or degraded delivery when the app is not running.
 *
 * Call metadata lives in `payload` (root JSON keys next to `aps`); iOS reads them from PushKit's
 * `dictionaryPayload`.
 */
export function buildVoipApnsNotification(options: {
  bundleId: string
  title: string
  body: string
  /** Custom JSON root fields (e.g. type, call id). */
  payload: Record<string, string>
}): VoipNotification {
  const note = new apn.Notification() as VoipNotification
  note.topic = `${options.bundleId}.voip`
  note.priority = 10
  // A ring is worthless once the caller has given up: let APNs retry briefly, then drop it.
  note.expiry = Math.floor(Date.now() / 1000) + 45
  note.payload = {
    ...options.payload,
  }
  // Wakes the app for PushKit; UI is CallKit + optional FCM banner, not `aps.alert` here.
  note.contentAvailable = true

  const origHeaders = note.headers.bind(note)
  note.headers = function apnsVoipHeaders() {
    return {
      ...origHeaders(),
      'apns-push-type': 'voip',
      'apns-priority': '10',
    }
  }

  return note
}

export function formatApnsVoipFailure(firstFailure: unknown): string {
  if (typeof firstFailure === 'string') return firstFailure
  const f = firstFailure as {
    status?: string | number
    response?: { reason?: string }
    error?: { message?: string }
  }
  const reason = f.response?.reason || f.error?.message || JSON.stringify(firstFailure)
  return f.status ? `${f.status} ${reason}` : reason
}

function failureReason(firstFailure: unknown): string {
  const f = firstFailure as { response?: { reason?: string } }
  return f?.response?.reason || ''
}

/** Raised when APNs refuses the token itself, so callers can deactivate it. */
export class ApnsVoipTokenRejectedError extends Error {
  constructor(
    message: string,
    readonly reason: string,
  ) {
    super(message)
    this.name = 'ApnsVoipTokenRejectedError'
  }
}

/**
 * Sends one VoIP push. A token minted by a debug (Xcode) build only works on the sandbox gateway and
 * one from TestFlight / App Store only on production; sending to the wrong one returns
 * `BadDeviceToken`. Mixed builds are normal while testing, so on BadDeviceToken we retry once on the
 * other gateway instead of silently failing every call to that phone.
 */
export async function sendVoipApnsPush(params: {
  token: string
  title: string
  body: string
  data: Record<string, string>
}): Promise<{ gateway: 'production' | 'sandbox' }> {
  const bundleId = resolveIosBundleId()
  const deviceToken = normalizeVoipDeviceToken(params.token)

  const primaryProduction = configuredProduction()
  const attempts = [primaryProduction, !primaryProduction]
  let lastFailure = ''
  let lastReason = ''

  for (const production of attempts) {
    const note = buildVoipApnsNotification({
      bundleId,
      title: params.title,
      body: params.body,
      payload: params.data,
    })
    const result = await getProvider(production).send(note, deviceToken)
    if (!result.failed || result.failed.length === 0) {
      return { gateway: production ? 'production' : 'sandbox' }
    }
    lastFailure = formatApnsVoipFailure(result.failed[0])
    lastReason = failureReason(result.failed[0])
    // Only an environment mismatch is worth a second gateway; anything else fails the same way twice.
    if (lastReason !== 'BadDeviceToken') break
  }

  const message = `APNs VoIP failed (topic ${bundleId}.voip): ${lastFailure}`
  if (lastReason === 'BadDeviceToken' || lastReason === 'Unregistered') {
    throw new ApnsVoipTokenRejectedError(message, lastReason)
  }
  throw new Error(message)
}
