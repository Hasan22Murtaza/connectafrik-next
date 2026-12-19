/**
 * General feed post categories.
 * Politics and Culture were previously dedicated modules; they now live here
 * alongside Religion and Social Issues.
 */
export const POST_CATEGORIES = [
  { value: 'general', label: 'General', icon: '💬' },
  { value: 'politics', label: 'Politics', icon: '🏛️' },
  { value: 'culture', label: 'Culture', icon: '🎭' },
  { value: 'religion', label: 'Religion', icon: '🕊️' },
  { value: 'social_issues', label: 'Social Issues', icon: '🤝' },
] as const

export type PostCategory = (typeof POST_CATEGORIES)[number]['value']

export const POST_CATEGORY_VALUES: readonly PostCategory[] = POST_CATEGORIES.map((c) => c.value)

export function isPostCategory(value: unknown): value is PostCategory {
  return typeof value === 'string' && (POST_CATEGORY_VALUES as readonly string[]).includes(value)
}

export function normalizePostCategory(value: unknown): PostCategory {
  return isPostCategory(value) ? value : 'general'
}

export function getPostCategoryLabel(value: unknown): string {
  const match = POST_CATEGORIES.find((c) => c.value === value)
  return match?.label ?? 'General'
}
