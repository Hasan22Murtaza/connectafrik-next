/** Dispatched when the current user marks a thread read (sidebar / lists sync). */
export const CHAT_THREAD_MARKED_READ_EVENT = 'chatThreadMarkedRead' as const

export type ChatThreadMarkedReadDetail = {
  threadId: string
  /** Unread messages cleared in this chat; used to drop header/sidebar badges immediately. */
  clearedCount?: number
}
