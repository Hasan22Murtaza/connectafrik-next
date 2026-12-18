import type { ReactNode } from 'react'
import Link from 'next/link'

const TRAILING_PUNCT = /[),.;:!?]+$/

/** http(s) URLs, emails, and in-app paths like /feed or /profile?tab=privacy */
const TOKEN_RE =
  /(https?:\/\/[^\s<>"'`]+)|([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})|(\/[a-zA-Z][a-zA-Z0-9\-._~/?#&=%]*)/g

function stripTrailingPunct(raw: string): { value: string; trailing: string } {
  const match = raw.match(TRAILING_PUNCT)
  if (!match) return { value: raw, trailing: '' }
  return {
    value: raw.slice(0, -match[0].length),
    trailing: match[0],
  }
}

function isLikelyAppPath(path: string): boolean {
  if (!path.startsWith('/') || path.startsWith('//') || path.length < 2) return false
  if (/\.(png|jpe?g|gif|webp|svg|css|js|ts|tsx|json|md)$/i.test(path)) return false
  return true
}

const linkClassName =
  'font-medium text-primary-600 underline decoration-primary-600/40 underline-offset-2 transition hover:text-primary-700 hover:decoration-primary-700 dark:text-primary-400 dark:hover:text-primary-300'

type LinkifyOptions = {
  onNavigate?: () => void
}

export function linkifyAssistantText(
  text: string,
  options: LinkifyOptions = {}
): ReactNode[] {
  const { onNavigate } = options
  const nodes: ReactNode[] = []
  let lastIndex = 0
  let key = 0

  TOKEN_RE.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = TOKEN_RE.exec(text)) !== null) {
    const [, urlGroup, emailGroup, pathGroup] = match
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index))
    }

    const raw = match[0]
    const { value, trailing } = stripTrailingPunct(raw)

    if (urlGroup) {
      nodes.push(
        <a
          key={`u-${key++}`}
          href={value}
          target="_blank"
          rel="noopener noreferrer"
          className={linkClassName}
        >
          {value}
        </a>
      )
    } else if (emailGroup) {
      nodes.push(
        <a key={`e-${key++}`} href={`mailto:${value}`} className={linkClassName}>
          {value}
        </a>
      )
    } else if (pathGroup && isLikelyAppPath(value)) {
      nodes.push(
        <Link
          key={`p-${key++}`}
          href={value}
          className={linkClassName}
          onClick={onNavigate}
        >
          {value}
        </Link>
      )
    } else {
      nodes.push(raw)
      lastIndex = match.index + raw.length
      continue
    }

    if (trailing) nodes.push(trailing)
    lastIndex = match.index + value.length + trailing.length
    TOKEN_RE.lastIndex = lastIndex
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex))
  }

  return nodes.length > 0 ? nodes : [text]
}
