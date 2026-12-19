import { isIP } from 'node:net'
import { lookup } from 'node:dns/promises'

export const MAX_PREVIEW_URL_LENGTH = 2048
const ALLOWED_PORTS = new Set(['', '80', '443'])

const BLOCKED_HOST_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.intranet',
  '.lan',
  '.home',
  '.corp',
  '.localdomain',
]

const BLOCKED_HOSTS = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata.google.com',
  'metadata',
  'kubernetes',
  'kubernetes.default',
  'kubernetes.default.svc',
])

export class UnsafeUrlError extends Error {
  constructor(message = 'URL not allowed') {
    super(message)
    this.name = 'UnsafeUrlError'
  }
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.').map(Number)
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return null
  }
  return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]
}

function inCidr(ipInt: number, base: string, bits: number): boolean {
  const baseInt = ipv4ToInt(base)
  if (baseInt === null) return false
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0
  return (ipInt & mask) === (baseInt & mask)
}

export function isPrivateIPv4(ip: string): boolean {
  const value = ipv4ToInt(ip)
  if (value === null) return true
  return (
    inCidr(value, '0.0.0.0', 8) ||
    inCidr(value, '10.0.0.0', 8) ||
    inCidr(value, '100.64.0.0', 10) ||
    inCidr(value, '127.0.0.0', 8) ||
    inCidr(value, '169.254.0.0', 16) ||
    inCidr(value, '172.16.0.0', 12) ||
    inCidr(value, '192.0.0.0', 24) ||
    inCidr(value, '192.0.2.0', 24) ||
    inCidr(value, '192.168.0.0', 16) ||
    inCidr(value, '198.18.0.0', 15) ||
    inCidr(value, '198.51.100.0', 24) ||
    inCidr(value, '203.0.113.0', 24) ||
    inCidr(value, '224.0.0.0', 4) ||
    inCidr(value, '240.0.0.0', 4) ||
    ip === '255.255.255.255'
  )
}

function expandIPv6(ip: string): string[] | null {
  const raw = ip.toLowerCase().split('%')[0]
  if (raw.includes('.')) {
    const lastColon = raw.lastIndexOf(':')
    const ipv4 = raw.slice(lastColon + 1)
    if (!isIP(ipv4)) return null
    const mapped = ipv4ToInt(ipv4)
    if (mapped === null) return null
    const hi = ((mapped >>> 16) & 0xffff).toString(16)
    const lo = (mapped & 0xffff).toString(16)
    return expandIPv6(`${raw.slice(0, lastColon)}:${hi}:${lo}`)
  }

  const halves = raw.split('::')
  if (halves.length > 2) return null
  const head = halves[0] ? halves[0].split(':') : []
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : []
  if (head.some((part) => !/^[0-9a-f]{1,4}$/.test(part)) || tail.some((part) => !/^[0-9a-f]{1,4}$/.test(part))) {
    return null
  }
  const missing = 8 - head.length - tail.length
  if (halves.length === 1 && missing !== 0) return null
  if (missing < 0) return null
  return [...head, ...Array(Math.max(missing, 0)).fill('0'), ...tail].map((part) => part.padStart(4, '0'))
}

export function isPrivateIPv6(ip: string): boolean {
  const parts = expandIPv6(ip)
  if (!parts) return true
  const first = parseInt(parts[0], 16)
  const second = parseInt(parts[1], 16)
  if (parts.every((part) => part === '0000')) return true
  if (parts.slice(0, 7).every((part) => part === '0000') && parts[7] === '0001') return true
  if ((first & 0xfe00) === 0xfc00) return true
  if ((first & 0xffc0) === 0xfe80) return true
  if ((first & 0xff00) === 0xff00) return true
  if (first === 0x2001 && second === 0x0db8) return true
  // IPv4-mapped and IPv4-compatible
  if (parts.slice(0, 5).every((part) => part === '0000') && (parts[5] === 'ffff' || parts[5] === '0000')) {
    const hi = parseInt(parts[6], 16)
    const lo = parseInt(parts[7], 16)
    const ipv4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`
    return isPrivateIPv4(ipv4)
  }
  return false
}

export function isPrivateIp(ip: string): boolean {
  const version = isIP(ip)
  if (version === 4) return isPrivateIPv4(ip)
  if (version === 6) return isPrivateIPv6(ip)
  return true
}

function unwrapHostname(hostname: string): string {
  return hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase()
}

export function isBlockedHostname(hostname: string): boolean {
  const host = unwrapHostname(hostname)
  if (!host) return true
  if (BLOCKED_HOSTS.has(host)) return true
  if (BLOCKED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))) return true
  const ipVersion = isIP(host)
  if (ipVersion) return isPrivateIp(host)
  return false
}

export function parsePreviewUrl(raw: string): URL {
  const trimmed = raw.trim()
  if (!trimmed) throw new UnsafeUrlError('Missing url')
  if (trimmed.length > MAX_PREVIEW_URL_LENGTH) throw new UnsafeUrlError('URL is too long')

  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)
  if (hasScheme && !/^https?:\/\//i.test(trimmed)) {
    throw new UnsafeUrlError('Only http(s) urls are allowed')
  }

  let parsed: URL
  try {
    parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`)
  } catch {
    throw new UnsafeUrlError('Invalid url')
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new UnsafeUrlError('Only http(s) urls are allowed')
  }
  if (parsed.username || parsed.password) {
    throw new UnsafeUrlError('URL not allowed')
  }
  if (!ALLOWED_PORTS.has(parsed.port)) {
    throw new UnsafeUrlError('URL not allowed')
  }
  if (isBlockedHostname(parsed.hostname)) {
    throw new UnsafeUrlError('URL not allowed')
  }
  return parsed
}

export async function assertPublicHostname(hostname: string): Promise<void> {
  const host = unwrapHostname(hostname)
  if (isBlockedHostname(host)) {
    throw new UnsafeUrlError('URL not allowed')
  }
  if (isIP(host)) {
    if (isPrivateIp(host)) throw new UnsafeUrlError('URL not allowed')
    return
  }

  let records: Array<{ address: string }>
  try {
    records = await lookup(host, { all: true, verbatim: true })
  } catch {
    throw new UnsafeUrlError('Could not resolve host')
  }
  if (!records.length) throw new UnsafeUrlError('Could not resolve host')
  if (records.some((record) => isPrivateIp(record.address))) {
    throw new UnsafeUrlError('URL not allowed')
  }
}

export async function assertSafePreviewUrl(raw: string | URL): Promise<URL> {
  const parsed = typeof raw === 'string' ? parsePreviewUrl(raw) : parsePreviewUrl(raw.toString())
  await assertPublicHostname(parsed.hostname)
  return parsed
}

export function isSafeHttpUrl(value: string | null | undefined): boolean {
  if (!value) return false
  try {
    parsePreviewUrl(value)
    return true
  } catch {
    return false
  }
}
