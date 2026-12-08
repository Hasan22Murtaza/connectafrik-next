export const POST_REPORT_REASONS = [
  'spam_or_misleading',
  'harassment',
  'bullying',
  'inappropriate_content',
  'fake_account',
  'fraud_or_scam',
  'child_abuse',
  'other',
  'sexual_content',
  'violent_or_repulsive',
  'hateful_or_abusive',
  'harmful_or_dangerous',
] as const

export type PostReportReason = (typeof POST_REPORT_REASONS)[number]

export const POST_REPORT_REASON_LABELS: Record<PostReportReason, string> = {
  spam_or_misleading: 'Spam',
  harassment: 'Harassment',
  bullying: 'Bullying',
  inappropriate_content: 'Inappropriate content',
  fake_account: 'Fake account',
  fraud_or_scam: 'Fraud or scam',
  child_abuse: 'Child safety concern',
  other: 'Other',
  sexual_content: 'Sexual content',
  violent_or_repulsive: 'Violent or repulsive content',
  hateful_or_abusive: 'Hateful or abusive content',
  harmful_or_dangerous: 'Harmful or dangerous acts',
}

export const POST_REPORT_REASON_OPTIONS: { value: PostReportReason; label: string }[] =
  POST_REPORT_REASONS.map((value) => ({
    value,
    label: POST_REPORT_REASON_LABELS[value],
  }))

export const POST_REPORT_STATUSES = [
  'pending',
  'under_review',
  'resolved',
  'dismissed',
] as const

export type PostReportStatus = (typeof POST_REPORT_STATUSES)[number]

export const POST_REPORT_STATUS_LABELS: Record<PostReportStatus, string> = {
  pending: 'Pending',
  under_review: 'Under Review',
  resolved: 'Resolved',
  dismissed: 'Dismissed',
}

export const POST_REPORT_STATUS_OPTIONS: { value: PostReportStatus; label: string }[] =
  POST_REPORT_STATUSES.map((value) => ({
    value,
    label: POST_REPORT_STATUS_LABELS[value],
  }))

export const POST_REPORT_ACTIONS = [
  'keep_post',
  'remove_post',
  'warn_user',
  'suspend_user',
] as const

export type PostReportActionType = (typeof POST_REPORT_ACTIONS)[number]

export const POST_REPORT_ACTION_LABELS: Record<PostReportActionType, string> = {
  keep_post: 'Keep Post',
  remove_post: 'Remove Post',
  warn_user: 'Warn User',
  suspend_user: 'Suspend User',
}

export interface ReportProfile {
  id: string
  username: string | null
  full_name: string | null
  avatar_url: string | null
}

export interface PostReportRow {
  id: string
  post_id: string
  reported_by: string | null
  reason: PostReportReason
  status: PostReportStatus
  created_at: string
  updated_at: string
  reviewed_by: string | null
  reviewed_at: string | null
}

export interface PostReportWithReporter extends PostReportRow {
  reporter: ReportProfile | null
}

export interface PostReportActionRow {
  id: string
  post_id: string
  admin_id: string | null
  action: PostReportActionType
  notes: string | null
  metadata: Record<string, unknown>
  created_at: string
  admin: ReportProfile | null
}

export interface ReportedPostSummary {
  id: string
  content: string | null
  media_urls: string[] | null
  media_type: string | null
  is_deleted: boolean
  author_id: string
  created_at: string
  author: ReportProfile | null
}

export type ReasonCounts = Partial<Record<PostReportReason, number>>

export interface PostReportGroup {
  post_id: string
  author_id: string
  report_count: number
  first_reported_at: string
  last_reported_at: string
  latest_report_id: string
  latest_reason: PostReportReason
  latest_reporter_id: string | null
  status: PostReportStatus
  reason_counts: ReasonCounts
  post: ReportedPostSummary | null
  latest_reporter: ReportProfile | null
}

export interface PostReportGroupDetail extends PostReportGroup {
  reports: PostReportWithReporter[]
  actions: PostReportActionRow[]
}

export interface PostReportStats {
  total: number
  pending: number
  under_review: number
  resolved: number
  dismissed: number
}

export interface ListReportGroupsFilters {
  status?: PostReportStatus | 'all'
  reason?: PostReportReason | 'all'
  search?: string
  date_from?: string
  date_to?: string
  min_reports?: number
  author?: string
  page?: number
  limit?: number
}

export interface CreatePostReportInput {
  post_id: string
  reported_by: string
  reason: PostReportReason
}

export interface ChatReportedMessageSnapshot {
  id: string
  sender_id: string
  content: string | null
  created_at: string
  message_type: string | null
  has_attachments: boolean
}

export interface CreateChatUserReportInput {
  thread_id: string
  reported_user_id: string
  reported_by: string
  reason: PostReportReason
  notes?: string | null
  message_snapshot?: ChatReportedMessageSnapshot[]
}

export interface ChatUserReportRow {
  id: string
  thread_id: string
  reported_user_id: string
  reported_by: string | null
  reason: PostReportReason
  notes: string | null
  message_snapshot: ChatReportedMessageSnapshot[]
  status: PostReportStatus
  created_at: string
  updated_at: string
  reviewed_by: string | null
  reviewed_at: string | null
}

export const CHAT_USER_REPORT_ACTIONS = [
  'dismiss',
  'warn_user',
  'suspend_user',
] as const

export type ChatUserReportActionType = (typeof CHAT_USER_REPORT_ACTIONS)[number]

export const CHAT_USER_REPORT_ACTION_LABELS: Record<ChatUserReportActionType, string> = {
  dismiss: 'Dismiss report',
  warn_user: 'Warn user',
  suspend_user: 'Suspend user',
}

export interface ChatUserReportWithReporter extends ChatUserReportRow {
  reporter: ReportProfile | null
}

export interface ChatUserReportActionRow {
  id: string
  thread_id: string
  admin_id: string | null
  action: ChatUserReportActionType
  notes: string | null
  metadata: Record<string, unknown>
  created_at: string
  admin: ReportProfile | null
}

export interface ChatUserReportGroup {
  thread_id: string
  reported_user_id: string
  report_count: number
  first_reported_at: string
  last_reported_at: string
  latest_report_id: string
  latest_reason: PostReportReason
  latest_reporter_id: string | null
  status: PostReportStatus
  reason_counts: ReasonCounts
  reported_user: ReportProfile | null
  latest_reporter: ReportProfile | null
}

export interface ChatUserReportGroupDetail extends ChatUserReportGroup {
  reports: ChatUserReportWithReporter[]
  actions: ChatUserReportActionRow[]
}

export interface ListChatReportGroupsFilters {
  status?: PostReportStatus | 'all'
  reason?: PostReportReason | 'all'
  search?: string
  date_from?: string
  date_to?: string
  reported_user?: string
  min_reports?: number
  page?: number
  limit?: number
}

export interface ApplyChatReportActionInput {
  thread_id: string
  admin_id: string
  action: ChatUserReportActionType
  notes?: string | null
}

export interface ApplyReportActionInput {
  post_id: string
  admin_id: string
  action: PostReportActionType
  notes?: string | null
  remove_post?: boolean
}
