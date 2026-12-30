import { NextRequest } from 'next/server'
import { getAuthenticatedUser, createServiceClient } from '@/lib/supabase-server'
import { errorResponse, jsonResponse, unauthorizedResponse } from '@/lib/api-utils'
import { requireChatThreadAccess } from '@/lib/chat/chatThreadAccess'
import { requireUnlockedLockedThread } from '@/lib/chat/chatLock'
import { decodeMessageContent } from '@/lib/chat/messageCodec'
import { hiddenAttachmentIdsForUser } from '@/lib/chat/chatDeletedFor'

type RouteContext = { params: Promise<{ threadId: string }> }

const isDeletedForUser = (deletedFor: unknown, userId: string): boolean =>
  Array.isArray(deletedFor) && deletedFor.includes(userId)

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { threadId } = await context.params
    const { user } = await getAuthenticatedUser(request)
    const serviceClient = createServiceClient()

    const allowed = await requireChatThreadAccess(serviceClient, user.id, threadId)
    if (!allowed) return errorResponse('Thread not found or access denied', 404)

    const lockedDenial = await requireUnlockedLockedThread(
      request,
      serviceClient,
      user.id,
      threadId
    )
    if (lockedDenial) return lockedDenial

    const { searchParams } = new URL(request.url)
    const parsedLimit = Number.parseInt(searchParams.get('limit') || '20', 10)
    const parsedPage = Number.parseInt(searchParams.get('page') || '0', 10)
    const limit = Number.isNaN(parsedLimit)
      ? 20
      : Math.min(Math.max(parsedLimit, 1), 100)
    const page = Number.isNaN(parsedPage) ? 0 : Math.max(parsedPage, 0)

    const { data: stars, error: starsError } = await serviceClient
      .from('chat_message_stars')
      .select('message_id, created_at')
      .eq('user_id', user.id)
      .eq('thread_id', threadId)
      .order('created_at', { ascending: false })
      .order('message_id', { ascending: false })
      .range(page * limit, page * limit + limit)

    if (starsError) return errorResponse(starsError.message, 400)
    const hasMore = (stars || []).length > limit
    const pageStars = (stars || []).slice(0, limit)

    if (pageStars.length === 0) {
      return jsonResponse({ data: [], page, pageSize: limit, hasMore: false })
    }

    const messageIds = pageStars.map((star) => star.message_id)
    const { data: messages, error: messagesError } = await serviceClient
      .from('chat_messages')
      .select(`
        id,
        thread_id,
        sender_id,
        content,
        created_at,
        message_type,
        metadata,
        view_once,
        is_deleted,
        deleted_for,
        expires_at,
        ciphertext,
        e2ee_version,
        sender:profiles!chat_messages_sender_id_fkey(id, username, full_name, avatar_url)
      `)
      .eq('thread_id', threadId)
      .in('id', messageIds)
      .eq('is_deleted', false)

    if (messagesError) return errorResponse(messagesError.message, 400)

    const { data: attachments, error: attachmentsError } = await serviceClient
      .from('message_attachments')
      .select('id, message_id, file_name, file_size, file_type, file_url')
      .in('message_id', messageIds)

    if (attachmentsError) return errorResponse(attachmentsError.message, 400)
    const audioMessageIds = new Set(
      (attachments || [])
        .filter((attachment) => {
          const fileType = String(attachment.file_type || '').toLowerCase()
          const fileName = String(attachment.file_name || '').toLowerCase()
          return (
            fileType.startsWith('audio/') ||
            /\.(mp3|m4a|wav|ogg|aac|webm|flac)$/.test(fileName)
          )
        })
        .map((attachment) => attachment.message_id)
    )

    const visibleMessages = new Map(
      (messages || [])
        .filter((message) => {
          if (isDeletedForUser(message.deleted_for, user.id)) return false
          if (
            typeof message.expires_at === 'string' &&
            Date.parse(message.expires_at) <= Date.now()
          ) {
            return false
          }
          return true
        })
        .map((message) => [message.id, message])
    )

    const data = await Promise.all(
      pageStars.flatMap((star) => {
        const message = visibleMessages.get(star.message_id)
        if (!message) return []

        return [
          (async () => {
            let content = ''
            if (message.view_once) {
              content = 'View-once message'
            } else if (
              audioMessageIds.has(message.id) ||
              ['audio', 'voice', 'voice_note'].includes(
                String(message.message_type || '').toLowerCase()
              )
            ) {
              content = ''
            } else if (message.ciphertext && message.e2ee_version) {
              content = 'Encrypted message'
            } else {
              content = await decodeMessageContent(
                threadId,
                String(message.content || '')
              )
            }

            const metadata =
              message.metadata && typeof message.metadata === 'object' &&
              !Array.isArray(message.metadata)
                ? message.metadata
                : {}
            const voiceDurationSeconds =
              typeof metadata.voiceDurationSeconds === 'number' &&
              Number.isFinite(metadata.voiceDurationSeconds) &&
              metadata.voiceDurationSeconds > 0
                ? metadata.voiceDurationSeconds
                : undefined
            const messageAttachments = message.view_once
              ? []
              : (attachments || [])
                  .filter((attachment) => attachment.message_id === message.id)
                  .filter(
                    (attachment) =>
                      !hiddenAttachmentIdsForUser(message.metadata, user.id).has(
                        String(attachment.id || '')
                      )
                  )
                  .map((attachment) => {
                    const mimeType = String(attachment.file_type || '')
                    return {
                      id: attachment.id,
                      name: attachment.file_name || 'Attachment',
                      url: attachment.file_url || '',
                      type: mimeType.startsWith('image/')
                        ? 'image'
                        : mimeType.startsWith('video/')
                          ? 'video'
                          : 'file',
                      size: Number(attachment.file_size) || 0,
                      mimeType,
                      durationSeconds: voiceDurationSeconds,
                    }
                  })
            const sender = Array.isArray(message.sender)
              ? message.sender[0]
              : message.sender

            return {
              id: message.id,
              thread_id: message.thread_id,
              sender_id: message.sender_id,
              content,
              created_at: message.created_at,
              starred_at: star.created_at,
              message_type: message.message_type || 'text',
              metadata,
              read_by: [],
              attachments: messageAttachments,
              is_starred: true,
              sender: sender
                ? {
                    id: sender.id,
                    name: sender.full_name || sender.username || 'Loading...',
                    avatarUrl: sender.avatar_url || undefined,
                  }
                : undefined,
            }
          })(),
        ]
      })
    )

    return jsonResponse({ data, page, pageSize: limit, hasMore })
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : ''
    if (message === 'Unauthorized' || message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(
      message || 'Failed to load starred messages',
      500
    )
  }
}
