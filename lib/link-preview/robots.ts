const ROBOTS_TIMEOUT_MS = 2_500
const robotsCache = new Map<string, { body: string | null; expiresAt: number }>()
const ROBOTS_TTL_MS = 6 * 60 * 60 * 1000

function parseRobots(body: string, pathname: string): boolean {
  const lines = body.split(/\r?\n/)
  let applies = false
  const disallows: string[] = []

  for (const raw of lines) {
    const line = raw.replace(/#.*$/, '').trim()
    if (!line) continue
    const separator = line.indexOf(':')
    if (separator < 0) continue
    const key = line.slice(0, separator).trim().toLowerCase()
    const value = line.slice(separator + 1).trim()
    if (key === 'user-agent') {
      const agent = value.toLowerCase()
      applies = agent === '*' || agent.includes('cribstalk') || agent.includes('facebookexternalhit')
      continue
    }
    if (!applies) continue
    if (key === 'disallow' && value) disallows.push(value)
  }

  return !disallows.some((rule) => rule === '/' || (rule !== '' && pathname.startsWith(rule)))
}

async function loadRobotsBody(origin: string): Promise<string | null> {
  const cached = robotsCache.get(origin)
  if (cached && cached.expiresAt > Date.now()) return cached.body

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ROBOTS_TIMEOUT_MS)
  try {
    const response = await fetch(`${origin}/robots.txt`, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: { Accept: 'text/plain,*/*;q=0.8' },
    })
    const body = response.ok ? (await response.text()).slice(0, 64_000) : null
    robotsCache.set(origin, { body, expiresAt: Date.now() + ROBOTS_TTL_MS })
    return body
  } catch {
    robotsCache.set(origin, { body: null, expiresAt: Date.now() + 10 * 60 * 1000 })
    return null
  } finally {
    clearTimeout(timer)
  }
}

export async function isPreviewAllowedByRobots(pageUrl: URL): Promise<boolean> {
  const body = await loadRobotsBody(pageUrl.origin)
  if (!body) return true
  return parseRobots(body, pageUrl.pathname || '/')
}
