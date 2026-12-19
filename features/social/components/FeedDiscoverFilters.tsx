'use client'

import React from 'react'
import { POST_CATEGORIES, type PostCategory } from '@/shared/constants/postCategories'

export type FeedCategoryFilter = PostCategory | 'all'

interface FeedDiscoverFiltersProps {
  category: FeedCategoryFilter
  onChange: (category: FeedCategoryFilter) => void
}

function FilterChip({
  active,
  label,
  onClick,
}: {
  active: boolean
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors sm:text-sm ${
        active
          ? 'border-border-strong bg-surface-secondary text-content'
          : 'border-border text-content-secondary hover:border-border-strong hover:bg-surface-hover hover:text-content'
      }`}
    >
      {label}
    </button>
  )
}

export default function FeedDiscoverFilters({
  category,
  onChange,
}: FeedDiscoverFiltersProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <FilterChip
        active={category === 'all'}
        label="All"
        onClick={() => onChange('all')}
      />
      {POST_CATEGORIES.map((option) => (
        <FilterChip
          key={option.value}
          active={category === option.value}
          label={option.label}
          onClick={() => onChange(option.value)}
        />
      ))}
    </div>
  )
}
