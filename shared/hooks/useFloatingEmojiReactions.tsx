'use client'

import { useCallback, useRef, useState, type CSSProperties, type RefObject } from 'react'

interface FloatingReaction {
  id: number
  emoji: string
  left: number
  top: number
  drift: number
  midDrift: number
  rotation: number
  midRotation: number
  scale: number
  duration: number
}

type FloatingReactionStyle = CSSProperties & Record<`--${string}`, string>

export function useFloatingEmojiReactions<T extends HTMLElement>(
  containerRef: RefObject<T | null>,
) {
  const [reactions, setReactions] = useState<FloatingReaction[]>([])
  const sequenceRef = useRef(0)

  const triggerReaction = useCallback((emoji: string, button: HTMLElement) => {
    const container = containerRef.current
    if (!container) return

    const containerRect = container.getBoundingClientRect()
    const buttonRect = button.getBoundingClientRect()
    const direction = Math.floor(Math.random() * 3) - 1
    const drift = direction === 0
      ? (Math.random() - 0.5) * 18
      : direction * (26 + Math.random() * 38)
    const rotation = (Math.random() - 0.5) * 36
    sequenceRef.current += 1
    const id = sequenceRef.current

    setReactions((current) => [
      ...current.slice(-23),
      {
        id,
        emoji,
        left: buttonRect.left + buttonRect.width / 2 - containerRect.left + (Math.random() - 0.5) * 12,
        top: buttonRect.top + buttonRect.height / 2 - containerRect.top,
        drift,
        midDrift: drift * 0.55,
        rotation,
        midRotation: rotation * 0.6,
        scale: 1 + Math.random() * 0.35,
        duration: 1300 + Math.random() * 550,
      },
    ])
  }, [containerRef])

  const removeReaction = useCallback((id: number) => {
    setReactions((current) => current.filter((reaction) => reaction.id !== id))
  }, [])

  const layer = reactions.length ? (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-[70] overflow-visible">
      {reactions.map((reaction) => {
        const style: FloatingReactionStyle = {
          left: reaction.left,
          top: reaction.top,
          '--reaction-drift': `${reaction.drift}px`,
          '--reaction-mid-drift': `${reaction.midDrift}px`,
          '--reaction-rotation': `${reaction.rotation}deg`,
          '--reaction-mid-rotation': `${reaction.midRotation}deg`,
          '--reaction-scale': String(reaction.scale),
          '--reaction-duration': `${reaction.duration}ms`,
        }

        return (
          <span
            key={reaction.id}
            className="floating-reaction-emoji noto-color-emoji-regular"
            style={style}
            onAnimationEnd={() => removeReaction(reaction.id)}
          >
            {reaction.emoji}
          </span>
        )
      })}
    </div>
  ) : null

  return { triggerReaction, layer }
}
