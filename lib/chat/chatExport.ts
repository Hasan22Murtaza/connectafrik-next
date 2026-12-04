import type { ChatMessage } from '@/features/chat/services/supabaseMessagingService'

export type ChatExportOptions = {
  includeMedia: boolean
  threadName: string
  currentUserId: string
}

function formatExportTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleString()
  } catch {
    return iso
  }
}

function senderLabel(message: ChatMessage, currentUserId: string): string {
  const authorId =
    typeof (message as { sender_id?: string }).sender_id === 'string'
      ? (message as { sender_id: string }).sender_id
      : typeof (message as { user_id?: string }).user_id === 'string'
        ? (message as { user_id: string }).user_id
        : ''
  if (authorId && authorId === currentUserId) return 'You'
  const name =
    typeof (message as { sender_name?: string }).sender_name === 'string'
      ? (message as { sender_name: string }).sender_name
      : typeof (message as { user?: { full_name?: string; username?: string } }).user === 'object'
        ? (message as { user?: { full_name?: string; username?: string } }).user?.full_name ||
          (message as { user?: { username?: string } }).user?.username
        : null
  return (name || 'Participant').trim() || 'Participant'
}

/** Build a readable plaintext export from already-decrypted client messages. */
export function buildChatExportText(
  messages: ChatMessage[],
  options: ChatExportOptions
): string {
  const lines: string[] = [
    `CribsTalk chat export`,
    `Chat: ${options.threadName}`,
    `Exported: ${new Date().toLocaleString()}`,
    `Media: ${options.includeMedia ? 'included (URLs)' : 'omitted'}`,
    `Note: End-to-end encrypted messages are exported only after local decryption on this device. Encryption keys are never included.`,
    `Screenshots, backups, and forwarded copies are outside disappearing-message guarantees.`,
    '',
    '----------------------------------------',
    '',
  ]

  const sorted = [...messages].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  )

  for (const message of sorted) {
    if (message.is_deleted) continue
    const when = formatExportTimestamp(message.created_at)
    const who = senderLabel(message, options.currentUserId)
    const content = (message.content || '').trim()
    const attachments = Array.isArray(message.attachments) ? message.attachments : []

    if (content) {
      lines.push(`[${when}] ${who}: ${content}`)
    } else if (attachments.length === 0) {
      lines.push(`[${when}] ${who}: (empty)`)
    }

    if (options.includeMedia && attachments.length > 0) {
      for (const att of attachments) {
        const url =
          typeof (att as { url?: string }).url === 'string'
            ? (att as { url: string }).url
            : typeof (att as { file_url?: string }).file_url === 'string'
              ? (att as { file_url: string }).file_url
              : ''
        const kind =
          typeof (att as { type?: string }).type === 'string'
            ? (att as { type: string }).type
            : typeof (att as { mime_type?: string }).mime_type === 'string'
              ? (att as { mime_type: string }).mime_type
              : 'attachment'
        const name =
          typeof (att as { name?: string }).name === 'string'
            ? (att as { name: string }).name
            : typeof (att as { file_name?: string }).file_name === 'string'
              ? (att as { file_name: string }).file_name
              : kind
        lines.push(
          content
            ? `  • ${name}${url ? ` — ${url}` : ''}`
            : `[${when}] ${who}: [${kind}] ${name}${url ? ` — ${url}` : ''}`
        )
      }
    } else if (!options.includeMedia && attachments.length > 0 && !content) {
      lines.push(`[${when}] ${who}: <media omitted>`)
    }
  }

  lines.push('', '----------------------------------------', 'End of export')
  return lines.join('\n')
}

export async function downloadOrShareTextFile(params: {
  filename: string
  text: string
  title?: string
}): Promise<'shared' | 'downloaded'> {
  const blob = new Blob([params.text], { type: 'text/plain;charset=utf-8' })
  const file = new File([blob], params.filename, { type: 'text/plain' })

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: params.title || params.filename,
          text: params.title || 'Chat export',
        })
        return 'shared'
      }
    } catch (err) {
      if (err && typeof err === 'object' && 'name' in err && (err as { name: string }).name === 'AbortError') {
        throw err
      }
      /* fall through to download */
    }
  }

  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = params.filename
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
  return 'downloaded'
}
