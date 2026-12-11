import { ReelsVerticalFeed } from '@/features/social/components/ReelsVerticalFeed'
import { REEL_PAGE_SIZE } from '@/shared/types/reels'

type SearchParams = Record<string, string | string[] | undefined>

type PageProps = {
  params: Promise<{ userId: string }>
  searchParams: Promise<SearchParams>
}

export default async function CreatorReelsFeedPage({ params, searchParams }: PageProps) {
  const [{ userId }, query] = await Promise.all([params, searchParams])
  const rawIndex = Array.isArray(query.index) ? query.index[0] : query.index
  const parsedIndex = Number.parseInt(rawIndex ?? '0', 10)
  const initialPage =
    Number.isFinite(parsedIndex) && parsedIndex > 0
      ? Math.floor(parsedIndex / REEL_PAGE_SIZE)
      : 0
  const startReelId = Array.isArray(query.start) ? query.start[0] : query.start

  return (
    <ReelsVerticalFeed
      feed="explore"
      authorId={userId}
      initialPage={initialPage}
      startReelId={startReelId ?? null}
      exploreBackHref={`/reels/profile/${encodeURIComponent(userId)}`}
      listBackLabel="Profile"
    />
  )
}
