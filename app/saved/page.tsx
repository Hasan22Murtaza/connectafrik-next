'use client'

import { useAuth } from '@/contexts/AuthContext'
import { PostCard } from '@/features/social/components/PostCard'
import GroupPostCard from '@/features/groups/components/GroupPostCard'
import ShareModal from '@/features/social/components/ShareModal'
import { trackEvent } from '@/features/social/services/engagementTracking'
import { apiClient, ApiError } from '@/lib/api-client'
import { PostCardShimmer } from '@/shared/components/ui/ShimmerLoaders'
import { useConfirmDialog } from '@/shared/components/ui/ConfirmDialog'
import Portal from '@/shared/components/ui/Portal'
import { useEmojiReaction } from '@/shared/hooks/useEmojiReaction'
import {
  Bookmark,
  Check,
  ChevronDown,
  Edit,
  Folder,
  Plus,
  Search,
  Trash2,
  X,
} from '@/shared/icons'
import type { PostCategory } from '@/shared/constants/postCategories'
import type { GroupPost } from '@/shared/hooks/useGroupPosts'
import { savedMediaTypeLabel } from '@/shared/utils/postMediaType'
import { getReactionTypeFromEmoji } from '@/shared/utils/reactionUtils'
import { useRouter } from 'next/navigation'
import React, { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react'
import toast from 'react-hot-toast'

type SavedPostRow = ComponentProps<typeof PostCard>['post']
type MediaFilter = 'all' | 'none' | 'video' | 'image' | 'link'
type SortOrder = 'recent' | 'oldest'
type CollectionFilter = 'all' | 'uncategorized' | string

type SavedCollection = {
  id: string
  name: string
  items_count: number
}

type SavedItem =
  | {
      kind: 'post'
      saved_at: string
      collection_id: string | null
      collection_name: string | null
      media_type: string
      post: SavedPostRow
    }
  | {
      kind: 'group_post'
      saved_at: string
      collection_id: string | null
      collection_name: string | null
      media_type: string
      post: GroupPost & { group?: { id: string; name: string; avatar_url?: string | null } | null }
    }

type SavedListPayload = {
  data: SavedItem[]
  page: number
  pageSize: number
  hasMore: boolean
  total: number
}

type ReactionResponse = {
  action: 'added' | 'updated' | 'removed'
  reaction_type: string
}

const FILTERS: { id: MediaFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'none', label: 'Posts' },
  { id: 'video', label: 'Videos' },
  { id: 'image', label: 'Photos' },
  { id: 'link', label: 'Links' },
]

const SavedPage: React.FC = () => {
  const { user } = useAuth()
  const router = useRouter()
  const { confirm, dialog } = useConfirmDialog()
  const [items, setItems] = useState<SavedItem[]>([])
  const [collections, setCollections] = useState<SavedCollection[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [page, setPage] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [total, setTotal] = useState(0)
  const [mediaFilter, setMediaFilter] = useState<MediaFilter>('all')
  const [collectionFilter, setCollectionFilter] = useState<CollectionFilter>('all')
  const [sort, setSort] = useState<SortOrder>('recent')
  const [search, setSearch] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [createDialogOpen, setCreateDialogOpen] = useState(false)
  const [newCollectionName, setNewCollectionName] = useState('')
  const [creatingCollection, setCreatingCollection] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')
  const [showCommentsFor, setShowCommentsFor] = useState<string | null>(null)
  const [shareModalState, setShareModalState] = useState<{
    open: boolean
    postId: string | null
    groupId: string | null
    kind: 'post' | 'group_post'
  }>({ open: false, postId: null, groupId: null, kind: 'post' })
  const [sortOpen, setSortOpen] = useState(false)
  const sortMenuRef = useRef<HTMLDivElement>(null)

  const updatePostLikesCount = useCallback((postId: string, delta: number) => {
    setItems((prev) =>
      prev.map((item) =>
        item.kind === 'post' && item.post.id === postId
          ? { ...item, post: { ...item.post, likes_count: Math.max(0, item.post.likes_count + delta) } }
          : item
      )
    )
  }, [])

  const handleEmojiReaction = useEmojiReaction({
    onLikesCountChange: updatePostLikesCount,
    trackEngagement: true,
  })

  const fetchCollections = useCallback(async () => {
    const res = await apiClient.get<{ collections: SavedCollection[] }>('/api/saved/collections')
    setCollections(res.collections || [])
  }, [])

  const fetchSavedItems = useCallback(
    async (nextPage = 0, append = false) => {
      try {
        if (append) setLoadingMore(true)
        else setLoading(true)

        const res = await apiClient.get<SavedListPayload>('/api/saved', {
          page: nextPage,
          limit: 12,
          media_type: mediaFilter,
          collection_id: collectionFilter === 'all' ? undefined : collectionFilter,
          sort,
          q: search || undefined,
        })
        const chunk = res.data || []
        setItems((prev) => (append ? [...prev, ...chunk] : chunk))
        setHasMore(Boolean(res.hasMore))
        setTotal(res.total ?? chunk.length)
        setPage(nextPage)
      } catch (error: unknown) {
        console.error('Error fetching saved items:', error)
        toast.error('Failed to load saved items')
      } finally {
        setLoading(false)
        setLoadingMore(false)
      }
    },
    [collectionFilter, mediaFilter, search, sort]
  )

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchInput.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  useEffect(() => {
    if (!user) return
    void fetchCollections().catch(() => toast.error('Failed to load collections'))
  }, [user, fetchCollections])

  useEffect(() => {
    if (user) void fetchSavedItems(0, false)
  }, [user, fetchSavedItems])

  useEffect(() => {
    setItems((prev) =>
      [...prev].sort((a, b) => {
        const delta = new Date(a.saved_at).getTime() - new Date(b.saved_at).getTime()
        return sort === 'oldest' ? delta : -delta
      })
    )
  }, [sort])

  useEffect(() => {
    if (!sortOpen) return
    const onPointer = (event: MouseEvent) => {
      if (!sortMenuRef.current?.contains(event.target as Node)) setSortOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSortOpen(false)
    }
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [sortOpen])

  const refreshAll = useCallback(async () => {
    await Promise.all([fetchCollections(), fetchSavedItems(0, false)])
  }, [fetchCollections, fetchSavedItems])

  const handleSaveStateChange = useCallback((postId: string, saved: boolean) => {
    if (!saved) {
      setItems((prev) => prev.filter((item) => item.post.id !== postId))
      setTotal((prev) => Math.max(0, prev - 1))
      void fetchCollections().catch(() => undefined)
    }
  }, [fetchCollections])

  const handleSavedCollectionAdded = useCallback(
    async (postId: string, collectionId: string) => {
      let collectionName = collections.find((collection) => collection.id === collectionId)?.name ?? null
      if (!collectionName) {
        const res = await apiClient.get<{ collections: SavedCollection[] }>('/api/saved/collections')
        setCollections(res.collections || [])
        collectionName = res.collections?.find((collection) => collection.id === collectionId)?.name ?? null
      }

      setItems((prev) => {
        const updated = prev.map((item) =>
          item.post.id === postId
            ? { ...item, collection_id: collectionId, collection_name: collectionName }
            : item
        )
        if (collectionFilter === 'all') return updated
        if (collectionFilter === 'uncategorized') {
          return updated.filter((item) => item.post.id !== postId)
        }
        return updated.filter((item) => item.collection_id === collectionFilter)
      })

      if (collectionFilter !== 'all' && collectionFilter !== collectionId) {
        setTotal((prev) => Math.max(0, prev - 1))
      }

      await fetchCollections().catch(() => undefined)
    },
    [collectionFilter, collections, fetchCollections]
  )

  const handleToggleLike = useCallback(
    async (postId: string) => {
      if (!user) return
      try {
        const response = await apiClient.post<ReactionResponse>(`/api/posts/${postId}/reaction`, {
          reaction_type: 'like',
        })
        setItems((prev) =>
          prev.map((item) =>
            item.kind === 'post' && item.post.id === postId
              ? {
                  ...item,
                  post: {
                    ...item.post,
                    isLiked: response.action !== 'removed',
                    likes_count:
                      response.action === 'added'
                        ? item.post.likes_count + 1
                        : response.action === 'removed'
                          ? Math.max(0, item.post.likes_count - 1)
                          : item.post.likes_count,
                  },
                }
              : item
          )
        )
        trackEvent.like(user.id, postId)
      } catch {
        toast.error('Failed to update like')
      }
    },
    [user]
  )

  const handleComment = useCallback(
    (postId: string) => {
      if (user?.id) trackEvent.comment(user.id, postId)
    },
    [user?.id]
  )

  const handleShare = useCallback((postId: string) => {
    setShareModalState({ open: true, postId, groupId: null, kind: 'post' })
    if (user?.id) trackEvent.share(user.id, postId)
  }, [user?.id])

  const handleDeletePost = useCallback(
    async (postId: string) => {
      if (!user) return
      try {
        await apiClient.delete(`/api/posts/${postId}`)
        setItems((prev) => prev.filter((item) => item.post.id !== postId))
        toast.success('Post deleted')
      } catch {
        toast.error('Failed to delete post')
      }
    },
    [user]
  )

  const handleEditPost = useCallback(
    (
      postId: string,
      updates: {
        content: string
        category: PostCategory
        media_urls?: string[]
        media_type?: string
        tags?: string[]
        background_id?: string | null
      }
    ) => {
      setItems((prev) =>
        prev.map((item) =>
          item.kind === 'post' && item.post.id === postId
            ? { ...item, post: { ...item.post, ...updates } }
            : item
        )
      )
    },
    []
  )

  const handleGroupReaction = useCallback(
    async (postId: string, emoji: string) => {
      if (!user) {
        toast.error('You must be logged in to react to posts')
        return
      }
      const target = items.find((item) => item.kind === 'group_post' && item.post.id === postId)
      if (!target || target.kind !== 'group_post') return
      try {
        const reactionType = getReactionTypeFromEmoji(emoji)
        const response = await apiClient.post<{ action: 'added' | 'updated' | 'removed' }>(
          `/api/groups/${target.post.group_id}/posts/${postId}/reactions`,
          { reaction_type: reactionType }
        )
        setItems((prev) =>
          prev.map((item) =>
            item.kind === 'group_post' && item.post.id === postId
              ? {
                  ...item,
                  post: {
                    ...item.post,
                    likes_count:
                      response.action === 'added'
                        ? item.post.likes_count + 1
                        : response.action === 'removed'
                          ? Math.max(0, item.post.likes_count - 1)
                          : item.post.likes_count,
                    isLiked: response.action !== 'removed',
                  },
                }
              : item
          )
        )
      } catch {
        toast.error('Something went wrong')
      }
    },
    [items, user]
  )

  const openCreateDialog = () => {
    setNewCollectionName('')
    setCreateDialogOpen(true)
  }

  const upsertCollection = useCallback((collection: { id: string; name: string; items_count?: number }) => {
    const next: SavedCollection = {
      id: collection.id,
      name: collection.name,
      items_count: collection.items_count ?? 0,
    }
    setCollections((prev) => [next, ...prev.filter((item) => item.id !== next.id)])
  }, [])

  const handleCreateCollection = async () => {
    const name = newCollectionName.trim()
    if (!name) {
      toast.error('Enter a collection name')
      return
    }
    try {
      setCreatingCollection(true)
      const res = await apiClient.post<{ collection: SavedCollection }>('/api/saved/collections', { name })
      upsertCollection(res.collection)
      setNewCollectionName('')
      setCreateDialogOpen(false)
      toast.success('Collection created')
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not create collection')
    } finally {
      setCreatingCollection(false)
    }
  }

  const handleRenameCollection = async (id: string) => {
    const name = editingName.trim()
    if (!name) {
      toast.error('Enter a collection name')
      return
    }
    try {
      await apiClient.patch(`/api/saved/collections/${id}`, { name })
      setEditingId(null)
      setEditingName('')
      await refreshAll()
      toast.success('Collection updated')
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not update collection')
    }
  }

  const handleDeleteCollection = async (collection: SavedCollection) => {
    const ok = await confirm({
      title: 'Remove collection',
      message: `Remove “${collection.name}”? Saved posts will stay in All saved.`,
      confirmLabel: 'Remove',
      variant: 'danger',
    })
    if (!ok) return
    try {
      await apiClient.delete(`/api/saved/collections/${collection.id}`)
      if (collectionFilter === collection.id) setCollectionFilter('all')
      await refreshAll()
      toast.success('Collection removed')
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not remove collection')
    }
  }

  const shareUrl = useMemo(() => {
    if (!shareModalState.postId) return ''
    if (shareModalState.kind === 'group_post' && shareModalState.groupId) {
      return `${process.env.NEXT_PUBLIC_APP_URL}/groups/${shareModalState.groupId}/post/${shareModalState.postId}`
    }
    return `${process.env.NEXT_PUBLIC_APP_URL}/post/${shareModalState.postId}`
  }, [shareModalState])

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="max-w-md rounded-2xl border border-border bg-surface p-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-surface-secondary">
            <Bookmark className="h-7 w-7 text-primary" />
          </div>
          <h1 className="text-lg font-semibold text-content">Sign in to view saved items</h1>
          <p className="mt-2 text-content-secondary">Your saved posts appear here.</p>
          <button type="button" className="btn-primary mt-6" onClick={() => router.push('/')}>
            Go home
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto min-h-screen w-full max-w-6xl px-3 py-5 sm:px-6">
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <div className="min-w-0 flex-1">
          <div className="rounded-2xl border border-border-subtle bg-surface p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h1 className="text-2xl font-semibold text-content">Saved</h1>
                <p className="mt-1 text-sm text-content-secondary">Your saved posts, all in one place.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="relative min-w-[180px] flex-1 sm:flex-none">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-content-tertiary" />
                  <input
                    value={searchInput}
                    onChange={(event) => setSearchInput(event.target.value)}
                    placeholder="Search saved posts..."
                    className="w-full rounded-full border border-border bg-transparent py-2 pl-9 pr-3 text-sm text-content outline-none focus:border-primary sm:w-56"
                  />
                </label>
                <div className="relative w-[148px] shrink-0" ref={sortMenuRef}>
                  <button
                    type="button"
                    onClick={() => setSortOpen((open) => !open)}
                    className="inline-flex w-full items-center justify-between gap-1.5 whitespace-nowrap rounded-full border border-border bg-surface py-2 pl-3 pr-2.5 text-sm font-medium text-content outline-none transition-colors hover:bg-surface-secondary focus:border-primary"
                    aria-haspopup="listbox"
                    aria-expanded={sortOpen}
                    aria-label="Sort saved posts"
                  >
                    {sort === 'oldest' ? 'Oldest' : 'Most recent'}
                    <ChevronDown className={`h-4 w-4 shrink-0 text-content-tertiary transition-transform ${sortOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {sortOpen ? (
                    <div
                      role="listbox"
                      aria-label="Sort saved posts"
                      className="absolute right-0 top-full z-30 mt-1 w-full overflow-hidden rounded-xl border border-border-subtle bg-surface p-1.5"
                    >
                      {([
                        { id: 'recent', label: 'Most recent' },
                        { id: 'oldest', label: 'Oldest' },
                      ] as const).map((option) => {
                        const active = sort === option.id
                        return (
                          <button
                            key={option.id}
                            type="button"
                            role="option"
                            aria-selected={active}
                            onClick={() => {
                              setSort(option.id)
                              setSortOpen(false)
                            }}
                            className={`flex w-full items-center justify-between gap-3 whitespace-nowrap rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                              active
                                ? 'bg-surface-tertiary font-semibold text-content'
                                : 'font-medium text-content hover:bg-surface-secondary'
                            }`}
                          >
                            {option.label}
                            {active ? <Check className="h-4 w-4 text-primary" /> : null}
                          </button>
                        )
                      })}
                    </div>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
              {FILTERS.map((filter) => {
                const active = mediaFilter === filter.id
                return (
                  <button
                    key={filter.id}
                    type="button"
                    onClick={() => setMediaFilter(filter.id)}
                    className={`inline-flex shrink-0 items-center rounded-full px-4 py-2 text-sm transition-colors ${
                      active
                        ? 'bg-surface-tertiary font-semibold text-content'
                        : 'border border-border bg-surface font-medium text-content-secondary hover:text-content'
                    }`}
                  >
                    {filter.label}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="mt-4 lg:hidden">
            <CollectionsPanel
              collections={collections}
              collectionFilter={collectionFilter}
              editingId={editingId}
              editingName={editingName}
              onSelect={setCollectionFilter}
              onOpenCreate={openCreateDialog}
              onStartEdit={(collection) => {
                setEditingId(collection.id)
                setEditingName(collection.name)
              }}
              onEditName={setEditingName}
              onRename={(id) => void handleRenameCollection(id)}
              onDelete={(collection) => void handleDeleteCollection(collection)}
            />
          </div>

          <div className="mt-4 space-y-4">
            {loading ? (
              <div className="space-y-4" role="status" aria-label="Loading saved posts">
                {Array.from({ length: 3 }).map((_, index) => (
                  <PostCardShimmer key={index} />
                ))}
              </div>
            ) : items.length > 0 ? (
              <>
                <p className="px-1 text-sm text-content-secondary">
                  {total} saved {total === 1 ? 'item' : 'items'}
                </p>
                {items.map((item) => (
                  <div key={`${item.kind}-${item.post.id}`} className="space-y-2">
                    {item.kind === 'group_post' && item.post.group?.name ? (
                      <p className="px-1 text-xs text-content-tertiary">{item.post.group.name}</p>
                    ) : null}
                    {item.kind === 'post' ? (
                      <PostCard
                        post={item.post}
                        onLike={handleToggleLike}
                        onComment={handleComment}
                        onShare={handleShare}
                        onDelete={user.id === item.post.author_id ? handleDeletePost : undefined}
                        onEdit={user.id === item.post.author_id ? handleEditPost : undefined}
                        onEmojiReaction={handleEmojiReaction}
                        isPostLiked={item.post.isLiked}
                        canComment={item.post.canComment}
                        canFollow={item.post.canFollow}
                        onSaveStateChange={handleSaveStateChange}
                        savedChipLabel={savedMediaTypeLabel(item.media_type)}
                        savedCollectionName={item.collection_name}
                        onSavedCollectionAdded={(postId, collectionId) =>
                          void handleSavedCollectionAdded(postId, collectionId)
                        }
                        onSavedCollectionCreated={upsertCollection}
                      />
                    ) : (
                      <GroupPostCard
                        post={item.post}
                        onLike={() => handleGroupReaction(item.post.id, '👍')}
                        onComment={() =>
                          setShowCommentsFor((prev) => (prev === item.post.id ? null : item.post.id))
                        }
                        onShare={() =>
                          setShareModalState({
                            open: true,
                            postId: item.post.id,
                            groupId: item.post.group_id,
                            kind: 'group_post',
                          })
                        }
                        onEmojiReaction={handleGroupReaction}
                        isPostLiked={item.post.isLiked}
                        showCommentsFor={showCommentsFor === item.post.id}
                        onToggleComments={() =>
                          setShowCommentsFor((prev) => (prev === item.post.id ? null : item.post.id))
                        }
                        onSaveStateChange={handleSaveStateChange}
                        savedChipLabel={savedMediaTypeLabel(item.media_type)}
                        savedCollectionName={item.collection_name}
                        onSavedCollectionAdded={(postId, collectionId) =>
                          void handleSavedCollectionAdded(postId, collectionId)
                        }
                        onSavedCollectionCreated={upsertCollection}
                      />
                    )}
                  </div>
                ))}
                {hasMore ? (
                  <div className="flex justify-center pt-2">
                    <button
                      type="button"
                      className="btn-secondary px-4 py-2 text-sm"
                      disabled={loadingMore}
                      onClick={() => void fetchSavedItems(page + 1, true)}
                    >
                      {loadingMore ? 'Loading…' : 'Load more'}
                    </button>
                  </div>
                ) : null}
              </>
            ) : (
              <div className="flex flex-col items-center rounded-2xl border border-dashed border-border bg-surface py-16 text-center">
                <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-surface-secondary">
                  <Bookmark className="h-8 w-8 text-content-tertiary" />
                </div>
                <h3 className="mb-1 text-lg font-semibold text-content">No saved posts</h3>
                <p className="mb-5 max-w-xs text-sm text-content-secondary">
                  Save a post from Feed or Groups, then organize it into a collection.
                </p>
                <button type="button" className="btn-primary" onClick={() => router.push('/feed')}>
                  Go to feed
                </button>
              </div>
            )}
          </div>
        </div>

        <aside className="hidden w-72 shrink-0 self-start lg:sticky lg:top-[84px] lg:block">
          <div className="max-h-[calc(100dvh-5.5rem)] overflow-y-auto">
            <CollectionsPanel
              collections={collections}
              collectionFilter={collectionFilter}
              editingId={editingId}
              editingName={editingName}
              onSelect={setCollectionFilter}
              onOpenCreate={openCreateDialog}
              onStartEdit={(collection) => {
                setEditingId(collection.id)
                setEditingName(collection.name)
              }}
              onEditName={setEditingName}
              onRename={(id) => void handleRenameCollection(id)}
              onDelete={(collection) => void handleDeleteCollection(collection)}
            />
          </div>
        </aside>
      </div>

      {shareModalState.postId ? (
        <ShareModal
          isOpen={shareModalState.open}
          onClose={() => setShareModalState({ open: false, postId: null, groupId: null, kind: 'post' })}
          postUrl={shareUrl}
          postId={shareModalState.postId}
          shareContentType={shareModalState.kind === 'group_post' ? 'group_post' : 'post'}
        />
      ) : null}
      {dialog}
      <CreateCollectionDialog
        open={createDialogOpen}
        name={newCollectionName}
        saving={creatingCollection}
        onNameChange={setNewCollectionName}
        onClose={() => {
          if (!creatingCollection) setCreateDialogOpen(false)
        }}
        onSave={() => void handleCreateCollection()}
      />
    </div>
  )
}

const CollectionsPanel: React.FC<{
  collections: SavedCollection[]
  collectionFilter: CollectionFilter
  editingId: string | null
  editingName: string
  onSelect: (id: CollectionFilter) => void
  onOpenCreate: () => void
  onStartEdit: (collection: SavedCollection) => void
  onEditName: (value: string) => void
  onRename: (id: string) => void
  onDelete: (collection: SavedCollection) => void
}> = ({
  collections,
  collectionFilter,
  editingId,
  editingName,
  onSelect,
  onOpenCreate,
  onStartEdit,
  onEditName,
  onRename,
  onDelete,
}) => (
  <div className="rounded-2xl border border-border-subtle bg-surface p-4">
    <div className="mb-3">
      <h2 className="text-base font-semibold text-content">Collections</h2>
    </div>

    <div className="space-y-1">
      <CollectionRow
        label="All saved"
        icon="saved"
        active={collectionFilter === 'all'}
        onClick={() => onSelect('all')}
      />
      {collections.map((collection) => (
        <div key={collection.id} className="group relative w-full">
          {editingId === collection.id ? (
            <div className="flex w-full gap-2">
              <input
                value={editingName}
                onChange={(event) => onEditName(event.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-border bg-surface-input px-2 py-1.5 text-sm text-content outline-none focus:border-primary"
              />
              <button type="button" className="text-sm font-semibold text-primary" onClick={() => onRename(collection.id)}>
                Save
              </button>
            </div>
          ) : (
            <>
              <CollectionRow
                label={collection.name}
                active={collectionFilter === collection.id}
                onClick={() => onSelect(collection.id)}
              />
              <div className="absolute right-2 top-1/2 hidden -translate-y-1/2 items-center group-hover:flex">
                <button
                  type="button"
                  className="rounded-lg p-1.5 text-content-secondary hover:bg-surface"
                  onClick={() => onStartEdit(collection)}
                  aria-label={`Rename ${collection.name}`}
                >
                  <Edit className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  className="rounded-lg p-1.5 text-content-secondary hover:bg-surface"
                  onClick={() => onDelete(collection)}
                  aria-label={`Remove ${collection.name}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </>
          )}
        </div>
      ))}
    </div>

    <button
      type="button"
      onClick={onOpenCreate}
      className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border px-3 py-2.5 text-sm font-semibold text-primary transition-colors hover:bg-surface-secondary"
    >
      <Plus className="h-4 w-4" />
      Create New Collection
    </button>
  </div>
)

const CollectionRow: React.FC<{
  label: string
  count?: number
  active: boolean
  icon?: 'saved' | 'folder'
  onClick: () => void
}> = ({ label, count, active, icon = 'folder', onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
      active ? 'bg-surface-tertiary text-content' : 'text-content hover:bg-surface-secondary'
    }`}
  >
    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${active ? 'bg-surface' : 'bg-surface-secondary'}`}>
      {icon === 'saved' ? <Bookmark className="h-4 w-4" /> : <Folder className="h-4 w-4" />}
    </span>
    <span className="min-w-0 flex-1 truncate text-sm font-semibold">{label}</span>
    {typeof count === 'number' ? (
      <span className="text-xs font-medium text-content-tertiary">{count}</span>
    ) : null}
  </button>
)

const CreateCollectionDialog: React.FC<{
  open: boolean
  name: string
  saving: boolean
  onNameChange: (value: string) => void
  onClose: () => void
  onSave: () => void
}> = ({ open, name, saving, onNameChange, onClose, onSave }) => {
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open, onClose])

  if (!open) return null

  return (
    <Portal>
      <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4">
        <button type="button" className="absolute inset-0 cursor-default" aria-label="Close create collection dialog" onClick={onClose} />
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-collection-title"
          className="relative z-10 w-full max-w-md rounded-2xl border border-border-subtle bg-surface p-5"
        >
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <h2 id="create-collection-title" className="text-lg font-semibold text-content">
                Create collection
              </h2>
              <p className="mt-1 text-sm text-content-secondary">Give this collection a name.</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full p-1.5 text-content-secondary transition-colors hover:bg-surface-secondary"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <input
            value={name}
            onChange={(event) => onNameChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') onSave()
            }}
            placeholder="Collection name"
            maxLength={80}
            autoFocus
            className="w-full rounded-xl border border-border bg-surface-input px-3 py-2.5 text-sm text-content outline-none focus:border-primary"
          />
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className="btn-secondary px-4 py-2 text-sm" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="button" className="btn-primary px-4 py-2 text-sm" onClick={onSave} disabled={saving}>
              {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      </div>
    </Portal>
  )
}

export default SavedPage
