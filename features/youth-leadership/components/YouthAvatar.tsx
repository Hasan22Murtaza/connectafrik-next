'use client'

import UserAvatar from '@/shared/components/ui/UserAvatar'

export default function YouthAvatar({
  src,
  name,
  size = 'md',
  className = '',
}: {
  src?: string | null
  name?: string | null
  size?: 'sm' | 'md' | 'lg'
  className?: string
}) {
  const sizeClass =
    size === 'sm' ? 'h-8 w-8 text-[10px]' : size === 'lg' ? 'h-12 w-12 text-sm' : 'h-10 w-10 text-xs'
  return (
    <UserAvatar
      imageUrl={src}
      name={name}
      className={`${sizeClass} ring-1 ring-border ${className}`}
    />
  )
}
