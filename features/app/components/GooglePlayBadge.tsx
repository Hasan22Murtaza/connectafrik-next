export const PLAY_STORE_URL =
  process.env.NEXT_PUBLIC_PLAY_STORE_URL?.trim() ||
  'https://play.google.com/store/apps/details?id=com.alora.cribsTalk&pcampaignid=web_share'

const GOOGLE_PLAY_BADGE_SRC = '/assets/google-play-badge-v1.png'

export default function GooglePlayBadge({ className = '' }: { className?: string }) {
  return (
    <a
      href={PLAY_STORE_URL}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex transition hover:opacity-90 ${className}`}
      aria-label="Get CribsTalk on Google Play"
    >
      <img
        src={GOOGLE_PLAY_BADGE_SRC}
        alt="Get it on Google Play"
        width={100}
        height={30}
        className="h-10 w-auto sm:h-14"
      />
    </a>
  )
}
