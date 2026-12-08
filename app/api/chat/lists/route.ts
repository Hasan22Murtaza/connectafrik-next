import { NextRequest } from 'next/server'
import { getAuthenticatedUser, createServiceClient } from '@/lib/supabase-server'
import { jsonResponse, errorResponse, unauthorizedResponse } from '@/lib/api-utils'
import {
  normalizeChatListName,
  PREDEFINED_CHAT_LISTS,
  type ChatListRow,
} from '@/lib/chat/chatLists'

async function ensurePredefinedLists(
  serviceClient: ReturnType<typeof createServiceClient>,
  userId: string
) {
  const { data: existing } = await serviceClient
    .from('chat_lists')
    .select('id, slug')
    .eq('user_id', userId)
    .eq('is_predefined', true)

  const have = new Set((existing || []).map((r) => r.slug).filter(Boolean))
  const missing = PREDEFINED_CHAT_LISTS.filter((p) => !have.has(p.slug))
  if (missing.length === 0) return

  await serviceClient.from('chat_lists').insert(
    missing.map((p) => ({
      user_id: userId,
      name: p.name,
      slug: p.slug,
      is_predefined: true,
      sort_order: p.sort_order,
    }))
  )
}

export async function GET(request: NextRequest) {
  try {
    const { user } = await getAuthenticatedUser(request)
    const serviceClient = createServiceClient()
    const threadId = request.nextUrl.searchParams.get('threadId')

    await ensurePredefinedLists(serviceClient, user.id)

    const { data: lists, error } = await serviceClient
      .from('chat_lists')
      .select('id, user_id, name, slug, is_predefined, sort_order, created_at, updated_at')
      .eq('user_id', user.id)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true })

    if (error) return errorResponse(error.message, 400)

    const listIds = (lists || []).map((l) => l.id)
    const memberCountByList = new Map<string, number>()
    const includesThread = new Set<string>()

    if (listIds.length > 0) {
      const { data: members } = await serviceClient
        .from('chat_list_members')
        .select('list_id, thread_id')
        .eq('user_id', user.id)
        .in('list_id', listIds)

      for (const row of members || []) {
        memberCountByList.set(
          row.list_id,
          (memberCountByList.get(row.list_id) || 0) + 1
        )
        if (threadId && row.thread_id === threadId) {
          includesThread.add(row.list_id)
        }
      }
    }

    const payload: ChatListRow[] = (lists || []).map((l) => ({
      ...l,
      member_count: memberCountByList.get(l.id) || 0,
      includes_thread: threadId ? includesThread.has(l.id) : undefined,
    }))

    return jsonResponse({ data: payload })
  } catch (error: unknown) {
    const err = error as { message?: string }
    if (err.message === 'Unauthorized' || err.message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(err.message || 'Failed to load lists', 500)
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user } = await getAuthenticatedUser(request)
    const serviceClient = createServiceClient()
    const body = await request.json().catch(() => ({}))
    const name = normalizeChatListName(typeof body.name === 'string' ? body.name : '')
    if (!name) return errorResponse('name is required', 400)

    const { data, error } = await serviceClient
      .from('chat_lists')
      .insert({
        user_id: user.id,
        name,
        is_predefined: false,
        sort_order: 100,
      })
      .select('id, user_id, name, slug, is_predefined, sort_order, created_at, updated_at')
      .single()

    if (error) {
      if (error.code === '23505') return errorResponse('A list with that name already exists', 409)
      return errorResponse(error.message, 400)
    }

    return jsonResponse({ data: { ...data, member_count: 0 } })
  } catch (error: unknown) {
    const err = error as { message?: string }
    if (err.message === 'Unauthorized' || err.message === 'Missing Authorization header') {
      return unauthorizedResponse()
    }
    return errorResponse(err.message || 'Failed to create list', 500)
  }
}
