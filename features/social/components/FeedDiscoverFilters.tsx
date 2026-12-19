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
    <section className="mb-3 rounded-2xl border border-border-subtle bg-surface p-4 shadow-card">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-content">Filter posts</h2>
        {category !== 'all' ? (
          <button
            type="button"
            onClick={() => onChange('all')}
            className="text-xs font-medium text-primary-600 hover:text-primary-700"
          >
            Clear filters
          </button>
        ) : null}
      </div>

      <div>
        <p className="mb-2 text-xs font-medium text-content-secondary">Category</p>
        <div className="flex flex-wrap gap-2">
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
      </div>
    </section>
  )
}
