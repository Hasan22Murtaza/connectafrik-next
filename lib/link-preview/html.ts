const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  quot: '"',
  apos: "'",
  lt: '<',
  gt: '>',
  nbsp: ' ',
}

export function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
      const code = parseInt(hex, 16)
      return Number.isFinite(code) ? String.fromCodePoint(code) : ''
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = Number(dec)
      return Number.isFinite(code) ? String.fromCodePoint(code) : ''
    })
    .replace(/&([a-z]+);/gi, (match, name: string) => NAMED_ENTITIES[name.toLowerCase()] ?? match)
}

function attr(tag: string, name: string): string | null {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')
  const match = tag.match(re)
  const value = match?.[1] ?? match?.[2] ?? match?.[3]
  return value ? decodeHtmlEntities(value.trim()) : null
}

function collectMeta(html: string): Map<string, string[]> {
  const found = new Map<string, string[]>()
  const tags = html.match(/<meta\b[^>]*>/gi) || []
  for (const tag of tags) {
    const key = (attr(tag, 'property') || attr(tag, 'name') || attr(tag, 'itemprop') || '').toLowerCase()
    const content = attr(tag, 'content')
    if (!key || !content) continue
    const list = found.get(key) || []
    list.push(content)
    found.set(key, list)
  }
  return found
}

export function pickMeta(html: string, keys: string[]): string | null {
  const found = collectMeta(html)
  for (const key of keys) {
    const values = found.get(key.toLowerCase())
    if (values?.[0]) return values[0]
  }
  return null
}

export function pickAllMeta(html: string, keys: string[]): string[] {
  const found = collectMeta(html)
  const values: string[] = []
  for (const key of keys) {
    for (const value of found.get(key.toLowerCase()) || []) {
      if (!values.includes(value)) values.push(value)
    }
  }
  return values
}

export function pickMetaNumber(html: string, keys: string[]): number | null {
  const raw = pickMeta(html, keys)
  if (!raw) return null
  const value = Number.parseInt(raw, 10)
  return Number.isFinite(value) ? value : null
}

export function pickLinkHref(html: string, relValues: string[]): string | null {
  const wanted = relValues.map((value) => value.toLowerCase())
  const tags = html.match(/<link\b[^>]*>/gi) || []
  for (const tag of tags) {
    const rel = (attr(tag, 'rel') || '').toLowerCase().split(/\s+/)
    if (!wanted.some((value) => rel.includes(value))) continue
    const href = attr(tag, 'href')
    if (href) return href
  }
  return null
}

export function pickTitleTag(html: string): string | null {
  const match = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)
  if (!match?.[1]) return null
  return decodeHtmlEntities(match[1].replace(/\s+/g, ' ').trim()) || null
}

export function absoluteUrl(base: string, maybeRelative: string | null): string | null {
  if (!maybeRelative) return null
  try {
    return new URL(maybeRelative, base).toString()
  } catch {
    return null
  }
}

export function clipText(value: string | null | undefined, max: number): string | null {
  if (!value) return null
  const cleaned = value.replace(/\s+/g, ' ').trim()
  if (!cleaned) return null
  if (cleaned.length <= max) return cleaned
  return `${cleaned.slice(0, max - 1).trimEnd()}…`
}
