'use client'

import { useEffect, useRef, useState } from 'react'
import StoryViewer from './StoryViewer'
import { getStoriesByUserId, type Story } from '@/features/social/services/storiesService'

interface UserStoryViewerModalProps {
  userId: string | null
  currentUserId?: string | null
  storyId?: string | null
  onClose: () => void
}

export default function UserStoryViewerModal({
  userId,
  currentUserId,
  storyId,
  onClose,
}: UserStoryViewerModalProps) {
  const [stories, setStories] = useState<Story[]>([])
  const [ready, setReady] = useState(false)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!userId) {
      setStories([])
      setReady(false)
      return
    }

    let cancelled = false
    setReady(false)
    void getStoriesByUserId(userId, currentUserId)
      .then((rows) => {
        if (cancelled) return
        setStories(rows)
        setReady(true)
        if (rows.length === 0) onCloseRef.current()
      })
      .catch(() => {
        if (cancelled) return
        setStories([])
        setReady(true)
        onCloseRef.current()
      })

    return () => {
      cancelled = true
    }
  }, [userId, currentUserId])

  if (!userId || !ready || stories.length === 0) return null

  const initialStoryIndex = storyId
    ? Math.max(0, stories.findIndex((story) => story.id === storyId))
    : 0

  return (
    <StoryViewer
      isOpen
      onClose={onClose}
      stories={stories}
      initialStoryIndex={initialStoryIndex === -1 ? 0 : initialStoryIndex}
    />
  )
}
