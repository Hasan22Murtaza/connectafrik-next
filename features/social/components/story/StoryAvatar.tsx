'use client'

import UserAvatar from '@/shared/components/ui/UserAvatar'

interface StoryAvatarProps {
  name?: string | null
  imageUrl?: string | null
  alt?: string
  storyId?: string | null
  sizeClassName?: string
  className?: string
  onOpenStory?: () => void
}

export default function StoryAvatar({
  name,
  imageUrl,
  alt,
  storyId,
  sizeClassName = 'h-12 w-12',
  className = '',
  onOpenStory,
}: StoryAvatarProps) {
  const hasStory = Boolean(storyId)
  const avatar = (
    <UserAvatar
      name={name}
      imageUrl={imageUrl}
      alt={alt}
      className="h-full w-full rounded-full"
      roundedClassName="rounded-full"
    />
  )

  const circle = hasStory ? (
    <span
      className={`relative inline-flex aspect-square shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#F97316] p-[2.5px] ${sizeClassName} ${className}`}
    >
      <span className="inline-flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-surface p-[2px]">
        {avatar}
      </span>
    </span>
  ) : (
    <span className={`relative inline-flex aspect-square shrink-0 overflow-hidden rounded-full ${sizeClassName} ${className}`}>
      {avatar}
    </span>
  )

  if (!hasStory || !onOpenStory) return circle

  return (
    <button
      type="button"
      aria-label={name ? `View ${name}'s story` : 'View story'}
      onClick={(event) => {
        event.stopPropagation()
        onOpenStory()
      }}
      className="inline-flex shrink-0 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] focus-visible:ring-offset-2"
    >
      {circle}
    </button>
  )
}
