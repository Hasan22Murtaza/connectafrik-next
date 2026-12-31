"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { format, isThisYear, isToday, isYesterday } from "date-fns";
import { Archive, ArrowLeft, Ban, ChevronDown, Loader2, Lock, MoreVertical, Pin, PinOff, Plus, Search, SquarePen, Store, Trash2, Unlock, UserPlus, Users, X } from '@/shared/icons';
import { isDirectBlockableThread } from "@/features/chat/utils/threadHelpers";
import { useProductionChat } from "@/contexts/ProductionChatContext";
import { useChatLock } from "@/contexts/ChatLockContext";
import { ChatThread, supabaseMessagingService } from "@/features/chat/services/supabaseMessagingService";
import { CHAT_THREAD_MARKED_READ_EVENT } from "@/features/chat/threadReadEvents";
import { CHAT_LOCK_CHANGED_EVENT } from "@/features/chat/chatLockEvents";
import type { ChatParticipant } from "@/shared/types/chat";
import { toast } from "react-hot-toast";
import { ChatRichTextPreview, stripMarkdown } from "@/features/chat/richtext";
import { extractCribsTalkPostId, extractFirstUrl, extractStickerUrl } from "./messageMediaUtils";
import { useChatDraft } from "@/features/chat/hooks/useChatDraft";
import { useConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import UserAvatar from "@/shared/components/ui/UserAvatar";
import StoryAvatar from "@/features/social/components/story/StoryAvatar";
import UserStoryViewerModal from "@/features/social/components/story/UserStoryViewerModal";
import CreateChatGroupModal from "@/features/chat/components/CreateChatGroupModal";
import { apiClient } from "@/lib/api-client";
import { supabase } from "@/lib/supabase";
import type { ChatListRow } from "@/lib/chat/chatLists";
import { useHeaderInboxCounts } from "@/shared/hooks/useHeaderInboxCounts";
import { inboxCountsStore } from "@/shared/hooks/inboxCountsStore";

const PAGE_SIZE = 20;

function readUnreadCount(value: unknown): number {
  const count = Number(value);
  return Number.isFinite(count) ? Math.max(0, count) : 0;
}

function mergeUnreadCounts(base: ChatThread[], unreadRows: ChatThread[]): ChatThread[] {
  if (!unreadRows.length) return base;
  const byId = new Map(base.map((thread) => [thread.id, thread]));
  for (const unread of unreadRows) {
    const existing = byId.get(unread.id);
    const unreadCount = readUnreadCount(unread.unread_count);
    if (existing) {
      byId.set(unread.id, {
        ...existing,
        unread_count: unreadCount,
      });
    } else if (unreadCount > 0) {
      byId.set(unread.id, { ...unread, unread_count: unreadCount });
    }
  }
  return Array.from(byId.values());
}

type SidebarFilter = "all" | "unread" | "favourites" | "groups" | "list";

function getThreadPreview(content: string): string {
  if (extractCribsTalkPostId(content)) return "Shared post";
  if (extractStickerUrl(content)) return "Sticker";
  return content;
}

function ThreadPreview({
  content,
  threadId,
  userId,
  activeThreadId,
  emptyText,
}: {
  content: string;
  threadId: string;
  userId?: string;
  activeThreadId?: string;
  emptyText?: string;
}) {
  const [draft] = useChatDraft(threadId, userId);
  const draftPreview =
    threadId === activeThreadId
      ? ""
      : stripMarkdown(draft).replace(/\s+/g, " ").trim();
  if (draftPreview) {
    return (
      <span className="block truncate">
        <span className="font-semibold text-orange-500">Draft: </span>
        {draftPreview}
      </span>
    );
  }
  if (!content.trim()) return emptyText ? <span>{emptyText}</span> : null;

  const preview = getThreadPreview(content);
  if (extractFirstUrl(preview)) {
    return <span className="block truncate">{stripMarkdown(preview)}</span>;
  }
  return <ChatRichTextPreview content={preview} />;
}

function ChatListStoryAvatar({
  name,
  imageUrl,
  storyId,
  userId,
  isGroup,
  onOpenStory,
}: {
  name: string;
  imageUrl?: string;
  storyId?: string | null;
  userId?: string;
  isGroup?: boolean;
  onOpenStory: (userId: string, storyId: string) => void;
}) {
  const canOpenStory = Boolean(!isGroup && storyId && userId);
  if (!canOpenStory) {
    return (
      <StoryAvatar
        name={name}
        imageUrl={imageUrl}
        sizeClassName="h-12 w-12"
      />
    );
  }
  return (
    <StoryAvatar
      name={name}
      imageUrl={imageUrl}
      storyId={storyId}
      sizeClassName="h-12 w-12"
      onOpenStory={() => onOpenStory(userId!, storyId!)}
    />
  );
}

function formatThreadListTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  const t = d.getTime();
  if (Number.isNaN(t) || t <= 0) return "";
  if (isToday(d)) return format(d, "HH:mm");
  if (isYesterday(d)) return "Yesterday";
  if (isThisYear(d)) return format(d, "MMM d");
  return format(d, "MMM d, yyyy");
}

function isGroupThread(thread: ChatThread, currentUserId?: string): boolean {
  const others = thread.participants.filter((p) => p.id !== currentUserId);
  return (
    thread.type === "group" ||
    Boolean(thread.group_id) ||
    others.length > 1 ||
    Boolean((thread as { isGroup?: boolean }).isGroup)
  );
}

/** Pinned-first, then most-recent activity. Mirrors the main thread list ordering. */
function sortThreadsByPinnedRecency(a: ChatThread, b: ChatThread): number {
  const pinA = a.pinned ? 1 : 0;
  const pinB = b.pinned ? 1 : 0;
  if (pinA !== pinB) return pinB - pinA;
  if (pinA && pinB) {
    const pinnedAtA = a.pinned_at ? new Date(a.pinned_at).getTime() : 0;
    const pinnedAtB = b.pinned_at ? new Date(b.pinned_at).getTime() : 0;
    if (pinnedAtA !== pinnedAtB) return pinnedAtB - pinnedAtA;
  }
  const aTime = a.last_message_at ? new Date(a.last_message_at).getTime() : 0;
  const bTime = b.last_message_at ? new Date(b.last_message_at).getTime() : 0;
  return bTime - aTime;
}

function matchesThreadSearch(thread: ChatThread, query: string, currentUserId?: string): boolean {
  const words = query.split(/\s+/).filter(Boolean);
  if (!words.length) return true;

  const others = thread.participants.filter((participant) => participant.id !== currentUserId);
  const searchableText = [
    thread.name,
    thread.product_title,
    thread.last_message_preview,
    ...others.map((participant) => participant.name),
  ]
    .filter(Boolean)
    .join(" ")
    .toLocaleLowerCase();

  return words.every((word) => searchableText.includes(word));
}

interface ChatSidebarProps {
  selectedThreadId?: string;
  /** Pass the row’s thread when opening from the list so the app shell does not refetch the full thread list (WhatsApp-style). */
  onOpenThread: (threadId: string, seedThread?: ChatThread) => void;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
}

export default function ChatSidebar({
  selectedThreadId,
  onOpenThread,
  searchInputRef,
}: ChatSidebarProps) {
  const router = useRouter();
  const { currentUser, threads: contextThreads, activeCallsByThread } = useProductionChat();
  const { unreadMessages } = useHeaderInboxCounts();
  const {
    lockedCount,
    lockedUnread,
    folderOpen,
    openLockedFolder,
    closeLockedFolder,
    isThreadUnlocked,
    unlockChat,
    changePin,
    lockThread,
    unlockThread,
  } = useChatLock();
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const hasMoreRef = useRef(false);
  const lastLoadedPageRef = useRef(-1);
  const pageRequestRef = useRef<Promise<boolean> | null>(null);
  const threadsRef = useRef(threads);
  const [search, setSearch] = useState("");
  const query = search.trim().toLocaleLowerCase();
  const [searchLoading, setSearchLoading] = useState(false);
  const [menuThreadId, setMenuThreadId] = useState<string | null>(null);
  const [view, setView] = useState<"chats" | "marketplace" | "locked" | "archived" | "blocked">("chats");
  const [filter, setFilter] = useState<SidebarFilter>("all");
  const [activeListId, setActiveListId] = useState<string | null>(null);
  const [activeListName, setActiveListName] = useState<string>("");
  const [chatLists, setChatLists] = useState<ChatListRow[]>([]);
  const [listsMenuOpen, setListsMenuOpen] = useState(false);
  const [creatingList, setCreatingList] = useState(false);
  const [newListName, setNewListName] = useState("");
  const [listBusy, setListBusy] = useState(false);
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [storyViewer, setStoryViewer] = useState<{ userId: string; storyId: string } | null>(null);
  const closeStoryViewer = useCallback(() => setStoryViewer(null), []);
  const openStoryViewer = useCallback((userId: string, storyId: string) => {
    setStoryViewer({ userId, storyId });
  }, []);
  const [mpThreads, setMpThreads] = useState<ChatThread[]>([]);
  const [mpLoading, setMpLoading] = useState(false);
  const [mpLoaded, setMpLoaded] = useState(false);
  const [lockedThreads, setLockedThreads] = useState<ChatThread[]>([]);
  const [lockedLoading, setLockedLoading] = useState(false);
  const [filterThreads, setFilterThreads] = useState<ChatThread[]>([]);
  const [filterLoading, setFilterLoading] = useState(false);
  const [locallyReadIds, setLocallyReadIds] = useState<Set<string>>(() => new Set());
  const locallyReadIdsRef = useRef(locallyReadIds);
  const { confirm, dialog } = useConfirmDialog();

  useEffect(() => {
    threadsRef.current = threads;
  }, [threads]);

  useEffect(() => {
    locallyReadIdsRef.current = locallyReadIds;
  }, [locallyReadIds]);

  const previousSelectedThreadIdRef = useRef(selectedThreadId);
  useEffect(() => {
    const previous = previousSelectedThreadIdRef.current;
    previousSelectedThreadIdRef.current = selectedThreadId;
    if (!previous || previous === selectedThreadId) return;
    setLocallyReadIds((prev) => {
      if (!prev.has(previous)) return prev;
      const next = new Set(prev);
      next.delete(previous);
      return next;
    });
  }, [selectedThreadId]);

  const loadChatLists = useCallback(async () => {
    if (!currentUser?.id) {
      setChatLists([]);
      return;
    }
    try {
      const res = await apiClient.get<{ data: ChatListRow[] }>("/api/chat/lists");
      setChatLists(res.data || []);
    } catch {
      // Lists are optional UI; keep silent and retry on next open.
    }
  }, [currentUser?.id]);

  useEffect(() => {
    if (view !== "chats" || !currentUser?.id) return;
    void loadChatLists();
  }, [view, currentUser?.id, loadChatLists]);

  useEffect(() => {
    if (!listsMenuOpen) return;
    const close = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("[data-chat-lists-menu]")) return;
      setListsMenuOpen(false);
      setCreatingList(false);
      setNewListName("");
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [listsMenuOpen]);

  const loadGeneral = useCallback(async () => {
    if (!currentUser?.id) {
      setThreads([]);
      setIsLoading(false);
      setHasMore(false);
      hasMoreRef.current = false;
      lastLoadedPageRef.current = -1;
      return;
    }
    setIsLoading(true);
    lastLoadedPageRef.current = -1;
    hasMoreRef.current = false;
    try {
      const participant = { id: currentUser.id, name: currentUser.name || "" };
      const [{ threads: rows, hasMore: more }, unreadResult] = await Promise.all([
        supabaseMessagingService.getUserThreads(participant, {
          limit: PAGE_SIZE,
          page: 0,
          category: "general",
        }),
        supabaseMessagingService.getUnreadThreads(participant, {
          limit: 50,
          page: 0,
          category: "general",
        }),
      ]);
      setThreads(mergeUnreadCounts(rows, unreadResult.threads));
      setHasMore(more);
      hasMoreRef.current = more;
      lastLoadedPageRef.current = 0;
    } finally {
      setIsLoading(false);
    }
  }, [currentUser?.id, currentUser?.name]);

  const loadMarketplace = useCallback(async () => {
    if (!currentUser?.id) {
      setMpThreads([]);
      setMpLoading(false);
      setMpLoaded(false);
      return;
    }
    setMpLoading(true);
    try {
      const participant = { id: currentUser.id, name: currentUser.name || "" };
      const [{ threads: rows }, unreadResult] = await Promise.all([
        supabaseMessagingService.getUserThreads(participant, {
          limit: PAGE_SIZE,
          page: 0,
          category: "marketplace",
        }),
        supabaseMessagingService.getUnreadThreads(participant, {
          limit: 50,
          page: 0,
          category: "marketplace",
        }),
      ]);
      setMpThreads(mergeUnreadCounts(rows, unreadResult.threads));
      setMpLoaded(true);
    } finally {
      setMpLoading(false);
    }
  }, [currentUser?.id, currentUser?.name]);

  useEffect(() => {
    void loadGeneral();
  }, [loadGeneral]);

  // Only fetch marketplace threads when that section is open.
  useEffect(() => {
    if (view === "marketplace" && currentUser?.id) {
      void loadMarketplace();
    }
  }, [view, currentUser?.id, loadMarketplace]);

  useEffect(() => {
    if (folderOpen) setView("locked");
    else if (view === "locked") setView("chats");
  }, [folderOpen, view]);

  const loadLocked = useCallback(async () => {
    if (!currentUser?.id) {
      setLockedThreads([]);
      setLockedLoading(false);
      return;
    }
    setLockedLoading(true);
    try {
      const { threads: rows } = await supabaseMessagingService.getLockedThreads(
        { id: currentUser.id, name: currentUser.name || "" },
        { limit: PAGE_SIZE, page: 0 }
      );
      setLockedThreads(rows);
    } catch {
      setLockedThreads([]);
    } finally {
      setLockedLoading(false);
    }
  }, [currentUser?.id, currentUser?.name]);

  useEffect(() => {
    if (view === "locked") void loadLocked();
  }, [view, loadLocked]);

  useEffect(() => {
    const onLockChanged = (event: Event) => {
      const updated = (event as CustomEvent<{ thread?: ChatThread }>).detail?.thread;
      if (!updated?.id) return;
      const apply = (prev: ChatThread[]) => {
        const idx = prev.findIndex((t) => t.id === updated.id);
        if (updated.is_locked) {
          return prev.filter((t) => t.id !== updated.id);
        }
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = updated;
          return next;
        }
        return [updated, ...prev];
      };
      setThreads(apply);
      setMpThreads((prev) => prev.filter((t) => t.id !== updated.id || !updated.is_locked));
      setLockedThreads((prev) => {
        if (updated.is_locked) {
          const idx = prev.findIndex((t) => t.id === updated.id);
          if (idx >= 0) {
            const next = [...prev];
            next[idx] = updated;
            return next;
          }
          return [updated, ...prev];
        }
        return prev.filter((t) => t.id !== updated.id);
      });
    };
    window.addEventListener(CHAT_LOCK_CHANGED_EVENT, onLockChanged as EventListener);
    return () => window.removeEventListener(CHAT_LOCK_CHANGED_EVENT, onLockChanged as EventListener);
  }, []);

  useEffect(() => {
    if (filter === "all" || filter === "favourites") {
      setFilterThreads([]);
      setFilterLoading(false);
      return;
    }
    if (!currentUser?.id) {
      setFilterThreads([]);
      return;
    }
    let cancelled = false;
    setFilterLoading(true);
    const participant = { id: currentUser.id, name: currentUser.name || "" };

    const run = async () => {
      try {
        if (filter === "list") {
          if (!activeListId) {
            if (!cancelled) setFilterThreads([]);
            return;
          }
          const res = await apiClient.get<{ data: { thread_ids: string[] } }>(
            `/api/chat/lists/${activeListId}/members`
          );
          const ids = res.data?.thread_ids || [];
          if (cancelled) return;
          setFilterThreads(
            ids.map((id) => ({ id }) as ChatThread)
          );
          return;
        }

        const { threads: rows } =
          filter === "groups"
            ? await supabaseMessagingService.getGroupThreads(participant, {
                limit: PAGE_SIZE,
                page: 0,
              })
            : await supabaseMessagingService.getUnreadThreads(participant, {
                // Header badge counts unread across general + TradeHub chats.
                // Existing /api/chat/threads/unread already supports omitting category.
                limit: 50,
                page: 0,
              });
        if (!cancelled) {
          setFilterThreads(rows);
          if (filter === "unread") {
            const unreadById = new Map(rows.map((thread) => [thread.id, readUnreadCount(thread.unread_count)]));
            const applyUnreadRows = (prev: ChatThread[]) =>
              prev.map((thread) =>
                unreadById.has(thread.id)
                  ? { ...thread, unread_count: unreadById.get(thread.id) ?? 0 }
                  : thread
              );
            setThreads(applyUnreadRows);
            setMpThreads(applyUnreadRows);
            inboxCountsStore.refresh();
          }
        }
      } catch {
        if (!cancelled) setFilterThreads([]);
      } finally {
        if (!cancelled) setFilterLoading(false);
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [filter, activeListId, currentUser?.id, currentUser?.name]);

  useEffect(() => {
    if (!currentUser?.id) return;
    const handler = (event: Event) => {
      const tid = (event as CustomEvent<{ threadId?: string }>).detail?.threadId;
      if (!tid) return;
      const known = threads.some((t) => t.id === tid) || mpThreads.some((t) => t.id === tid);
      if (known) return;
      // Unknown thread opened - refresh the list(s) that are actually in use.
      void loadGeneral();
      if (view === "marketplace" || mpLoaded) void loadMarketplace();
    };
    window.addEventListener("openChatThread", handler as EventListener);
    return () => window.removeEventListener("openChatThread", handler as EventListener);
  }, [currentUser?.id, threads, mpThreads, view, mpLoaded, loadGeneral, loadMarketplace]);

  useEffect(() => {
    const onThreadDetailsUpdated = (event: Event) => {
      const thread = (event as CustomEvent<{ thread?: ChatThread }>).detail?.thread;
      if (!thread?.id) return;

      const upsert = (previous: ChatThread[]) => {
        const index = previous.findIndex((item) => item.id === thread.id);
        if (index < 0) {
          return [...previous, thread].sort(sortThreadsByPinnedRecency);
        }
        return previous.map((item) =>
          item.id === thread.id
            ? { ...item, ...thread }
            : item
        );
      };

      if (thread.is_locked) {
        setLockedThreads(upsert);
      } else if (thread.type === "marketplace") {
        setMpThreads(upsert);
      } else {
        setThreads(upsert);
      }
    };

    window.addEventListener("chatThreadDetailsUpdated", onThreadDetailsUpdated);
    return () => window.removeEventListener("chatThreadDetailsUpdated", onThreadDetailsUpdated);
  }, []);

  const loadNextThreadPage = useCallback((): Promise<boolean> => {
    if (!currentUser?.id || !hasMoreRef.current) return Promise.resolve(false);
    if (pageRequestRef.current) return pageRequestRef.current;

    const nextPage = lastLoadedPageRef.current + 1;
    const request = (async () => {
      try {
        const { threads: more, hasMore: moreLeft } = await supabaseMessagingService.getUserThreads(
          { id: currentUser.id, name: currentUser.name || "" },
          { limit: PAGE_SIZE, page: nextPage, category: "general" }
        );
        const nextHasMore = moreLeft && more.length > 0;
        lastLoadedPageRef.current = nextPage;
        hasMoreRef.current = nextHasMore;
        setHasMore(nextHasMore);
        setThreads((prev) => {
          const seen = new Set(prev.map((thread) => thread.id));
          return [...prev, ...more.filter((thread) => !seen.has(thread.id))];
        });
        return true;
      } finally {
        pageRequestRef.current = null;
      }
    })();

    pageRequestRef.current = request;
    return request;
  }, [currentUser?.id, currentUser?.name]);

  const loadMoreThreads = useCallback(async () => {
    if (!hasMoreRef.current || pageRequestRef.current) return;
    setIsLoadingMore(true);
    try {
      await loadNextThreadPage();
    } catch {
      toast.error("Unable to load more chats. Please try again.");
    } finally {
      setIsLoadingMore(false);
    }
  }, [loadNextThreadPage]);

  useEffect(() => {
    if (!query || !currentUser?.id || isLoading) {
      setSearchLoading(false);
      return;
    }

    const cachedMatch = threadsRef.current.some((thread) =>
      matchesThreadSearch(thread, query, currentUser.id)
    );
    if (cachedMatch || !hasMoreRef.current) {
      setSearchLoading(false);
      return;
    }

    let cancelled = false;
    setSearchLoading(true);
    const timeout = setTimeout(() => {
      void (async () => {
        try {
          while (!cancelled && hasMoreRef.current) {
            const loaded = await loadNextThreadPage();
            if (!loaded) break;
          }
        } catch {
          if (!cancelled) toast.error("Unable to search all chats. Please try again.");
        } finally {
          if (!cancelled) setSearchLoading(false);
        }
      })();
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [query, currentUser?.id, isLoading, loadNextThreadPage]);

  const handleThreadsScroll = useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      const { scrollTop, scrollHeight, clientHeight } = e.currentTarget;
      if (scrollHeight - scrollTop - clientHeight < 100) {
        void loadMoreThreads();
      }
    },
    [loadMoreThreads]
  );

  useEffect(() => {
    const onMarkedRead = (event: Event) => {
      const tid = (event as CustomEvent<{ threadId?: string }>).detail?.threadId;
      if (!tid) return;
      setThreads((prev) =>
        prev.map((t) => (t.id === tid ? { ...t, unread_count: 0 } : t))
      );
      setMpThreads((prev) =>
        prev.map((t) => (t.id === tid ? { ...t, unread_count: 0 } : t))
      );
      setFilterThreads((prev) =>
        prev.map((t) => (t.id === tid ? { ...t, unread_count: 0 } : t))
      );
      setLocallyReadIds((prev) => {
        if (prev.has(tid)) return prev;
        const next = new Set(prev);
        next.add(tid);
        return next;
      });
    };
    const onPreviewUpdated = (event: Event) => {
      const detail = (event as CustomEvent<{
        threadId?: string;
        last_message_preview?: string | null;
        last_message_at?: string;
        unreadDelta?: number;
        name?: string;
      }>).detail;
      const tid = detail?.threadId;
      if (!tid) return;
      const patch = (t: ChatThread): ChatThread => {
        if (t.id !== tid) return t;
        const unreadDelta = typeof detail.unreadDelta === "number" ? detail.unreadDelta : 0;
        return {
          ...t,
          name: detail.name || t.name,
          last_message_preview:
            detail.last_message_preview !== undefined
              ? detail.last_message_preview
              : t.last_message_preview,
          last_message_at: detail.last_message_at || t.last_message_at,
          unread_count: Math.max(0, (t.unread_count ?? 0) + unreadDelta),
        };
      };
      if ((detail.unreadDelta ?? 0) > 0) {
        setLocallyReadIds((prev) => {
          if (!prev.has(tid)) return prev;
          const next = new Set(prev);
          next.delete(tid);
          return next;
        });
      }
      setThreads((prev) => prev.map(patch));
      setMpThreads((prev) => prev.map(patch));
      setFilterThreads((prev) => prev.map(patch));
    };
    window.addEventListener(CHAT_THREAD_MARKED_READ_EVENT, onMarkedRead as EventListener);
    window.addEventListener("chatThreadPreviewUpdated", onPreviewUpdated as EventListener);
    return () => {
      window.removeEventListener(CHAT_THREAD_MARKED_READ_EVENT, onMarkedRead as EventListener);
      window.removeEventListener("chatThreadPreviewUpdated", onPreviewUpdated as EventListener);
    };
  }, []);

  useEffect(() => {
    if (!currentUser?.id) return;
    const applyUnread = (threadId: string, unreadCount: number) => {
      const patch = (prev: ChatThread[]) =>
        prev.map((thread) =>
          thread.id === threadId ? { ...thread, unread_count: unreadCount } : thread
        );
      setThreads(patch);
      setMpThreads(patch);
      setFilterThreads(patch);
      if (unreadCount > 0) {
        setLocallyReadIds((prev) => {
          if (!prev.has(threadId)) return prev;
          const next = new Set(prev);
          next.delete(threadId);
          return next;
        });
      }
    };
    const channel = supabase
      .channel(`sidebar_unread:${currentUser.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "chat_participants",
          filter: `user_id=eq.${currentUser.id}`,
        },
        (payload) => {
          const row = (payload.new || {}) as { thread_id?: string; unread_count?: unknown };
          const threadId = typeof row.thread_id === "string" ? row.thread_id : "";
          if (!threadId) return;
          const unreadCount = readUnreadCount(row.unread_count);
          if (unreadCount > 0 && locallyReadIdsRef.current.has(threadId)) return;
          applyUnread(threadId, unreadCount);
        }
      )
      .subscribe();
    return () => {
      try {
        supabase.removeChannel(channel);
      } catch {
        /* ignore */
      }
    };
  }, [currentUser?.id]);

  useEffect(() => {
    if (!menuThreadId) return;
    const closeMenu = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("[data-chat-menu]") || target?.closest("[data-chat-menu-trigger]")) {
        return;
      }
      setMenuThreadId(null);
    };
    document.addEventListener("mousedown", closeMenu);
    return () => document.removeEventListener("mousedown", closeMenu);
  }, [menuThreadId]);

  const overlayLiveThreadFields = useCallback((local: ChatThread, ctx?: ChatThread): ChatThread => {
    if (!ctx) return local;
    return {
      ...local,
      name: ctx.name || local.name,
      last_message_preview:
        ctx.last_message_preview !== undefined ? ctx.last_message_preview : local.last_message_preview,
      last_message_at: ctx.last_message_at || local.last_message_at,
      unread_count: local.unread_count,
      disappearing_duration_sec:
        ctx.disappearing_duration_sec !== undefined
          ? ctx.disappearing_duration_sec
          : local.disappearing_duration_sec,
      banner_url: ctx.banner_url !== undefined ? ctx.banner_url : local.banner_url,
      updated_at: ctx.updated_at || local.updated_at,
    };
  }, []);

  const mergedThreads = useMemo(() => {
    // Membership comes from the API (general category). The realtime context
    // pool overlays live fields (unread, last message); keep local prefs.
    const ctxById = new Map(contextThreads.map((t) => [t.id, t]));
    return threads
      .map((t) => {
        const overlaid = overlayLiveThreadFields(t, ctxById.get(t.id));
        if (locallyReadIds.has(t.id)) return { ...overlaid, unread_count: 0 };
        return {
          ...overlaid,
          unread_count: readUnreadCount(t.unread_count),
        };
      })
      .sort((a, b) => {
        const pinA = a.pinned ? 1 : 0;
        const pinB = b.pinned ? 1 : 0;
        if (pinA !== pinB) return pinB - pinA;
        if (pinA && pinB) {
          const pinnedAtA = a.pinned_at ? new Date(a.pinned_at).getTime() : 0;
          const pinnedAtB = b.pinned_at ? new Date(b.pinned_at).getTime() : 0;
          if (pinnedAtA !== pinnedAtB) return pinnedAtB - pinnedAtA;
        }
        const aTime = a.last_message_at ? new Date(a.last_message_at).getTime() : 0;
        const bTime = b.last_message_at ? new Date(b.last_message_at).getTime() : 0;
        return bTime - aTime;
      });
  }, [threads, contextThreads, overlayLiveThreadFields, locallyReadIds]);

  const marketplaceThreads = useMemo(() => {
    // Membership from the API (marketplace category); overlay live fields by id.
    const ctxById = new Map(contextThreads.map((t) => [t.id, t]));
    return mpThreads
      .map((t) => {
        const overlaid = overlayLiveThreadFields(t, ctxById.get(t.id));
        if (locallyReadIds.has(t.id)) return { ...overlaid, unread_count: 0 };
        return {
          ...overlaid,
          unread_count: readUnreadCount(t.unread_count),
        };
      })
      .filter((t) => !t.archived && !t.is_block && !t.is_locked)
      .sort((a, b) => {
        const aTime = a.last_message_at ? new Date(a.last_message_at).getTime() : 0;
        const bTime = b.last_message_at ? new Date(b.last_message_at).getTime() : 0;
        return bTime - aTime;
      });
  }, [mpThreads, contextThreads, overlayLiveThreadFields, locallyReadIds]);

  const matchesSearch = useCallback(
    (t: ChatThread) => matchesThreadSearch(t, query, currentUser?.id),
    [query, currentUser?.id]
  );

  const activeThreads = useMemo(
    () => mergedThreads.filter((t) => !t.archived && !t.is_block && !t.is_locked),
    [mergedThreads]
  );

  const blockedThreads = useMemo(
    () => mergedThreads.filter((t) => !t.archived && t.is_block === true && !t.is_locked),
    [mergedThreads]
  );

  const archivedThreads = useMemo(
    () =>
      mergedThreads
        .filter((t) => t.archived === true && !t.is_locked)
        .sort((a, b) => {
          const aTime = a.last_message_at ? new Date(a.last_message_at).getTime() : 0;
          const bTime = b.last_message_at ? new Date(b.last_message_at).getTime() : 0;
          return bTime - aTime;
        }),
    [mergedThreads]
  );

  const archivedUnread = useMemo(
    () =>
      archivedThreads.reduce(
        (sum, thread) => sum + (typeof thread.unread_count === "number" ? thread.unread_count : 0),
        0
      ),
    [archivedThreads]
  );

  const filteredActive = useMemo(
    () => activeThreads.filter(matchesSearch),
    [activeThreads, matchesSearch]
  );

  const favouriteThreads = useMemo(
    () =>
      filteredActive
        .filter((t) => t.is_favourite)
        .sort((a, b) => {
          const aTime = a.favourited_at ? new Date(a.favourited_at).getTime() : 0;
          const bTime = b.favourited_at ? new Date(b.favourited_at).getTime() : 0;
          return bTime - aTime;
        }),
    [filteredActive]
  );

  const filteredBlocked = useMemo(
    () => blockedThreads.filter(matchesSearch),
    [blockedThreads, matchesSearch]
  );

  const filteredArchived = useMemo(
    () => archivedThreads.filter(matchesSearch),
    [archivedThreads, matchesSearch]
  );

  // Server-fetched filter list (groups/unread/list), overlaid with realtime context
  // fields, kept to active conversations and matched against the search query.
  const filteredFilterThreads = useMemo(() => {
    if (filter === "all" || filter === "favourites") return [];
    const pool = new Map<string, ChatThread>();
    for (const t of contextThreads) pool.set(t.id, t);
    for (const t of threads) pool.set(t.id, t);
    for (const t of mpThreads) pool.set(t.id, t);
    return filterThreads
      .map((t) => {
        const pooled = pool.get(t.id);
        const full = pooled ?? (t.participants ? t : null);
        if (!full) return null;
        const overlaid = overlayLiveThreadFields(
          full.participants ? full : t.participants ? t : full,
          pooled
        );
        if (filter !== "unread") return overlaid;
        // Keep the unread-endpoint count. The All inbox is paged and can still
        // hold a stale 0, which previously hid every unread chat.
        if (locallyReadIds.has(t.id)) {
          return { ...overlaid, unread_count: 0 };
        }
        return {
          ...overlaid,
          unread_count: readUnreadCount(t.unread_count),
        };
      })
      .filter((t): t is ChatThread => Boolean(t))
      .filter((t) => !t.archived && !t.is_block && !t.is_locked)
      .filter((t) => (filter === "unread" ? (t.unread_count ?? 0) > 0 : true))
      .filter(matchesSearch)
      .sort(sortThreadsByPinnedRecency);
  }, [filter, filterThreads, contextThreads, threads, mpThreads, matchesSearch, overlayLiveThreadFields, locallyReadIds]);

  const unreadChatCount = unreadMessages;

  const dropdownLists = useMemo(
    () => chatLists.filter((list) => list.slug !== "unread"),
    [chatLists]
  );

  const visibleActive = useMemo(() => {
    if (query) {
      if (filter === "unread" || filter === "groups" || filter === "list") {
        return filteredFilterThreads;
      }
      return activeThreads
        .filter((thread) => {
          if (filter === "all") return true;
          if (filter === "favourites") return Boolean(thread.is_favourite);
          return true;
        })
        .filter(matchesSearch);
    }
    if (filter === "all") return filteredActive;
    if (filter === "favourites") return favouriteThreads;
    return filteredFilterThreads;
  }, [
    query,
    activeThreads,
    filter,
    filteredFilterThreads,
    matchesSearch,
    filteredActive,
    favouriteThreads,
  ]);

  const filteredMarketplace = useMemo(
    () => marketplaceThreads.filter(matchesSearch),
    [marketplaceThreads, matchesSearch]
  );

  const visibleLockedThreads = useMemo(() => {
    const ctxById = new Map(contextThreads.map((t) => [t.id, t]));
    return lockedThreads
      .map((t) => {
        const merged = ctxById.get(t.id) ?? t;
        if (!isThreadUnlocked(t.id)) {
          return { ...merged, last_message_preview: null };
        }
        return merged;
      })
      .filter((t) => t.is_locked !== false)
      .filter(matchesSearch)
      .sort(sortThreadsByPinnedRecency);
  }, [lockedThreads, contextThreads, matchesSearch, isThreadUnlocked]);

  const updateThreadState = useCallback((updated: ChatThread) => {
    setThreads((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
  }, []);

  const handleToggleArchive = useCallback(
    async (thread: ChatThread) => {
      if (!currentUser?.id) return;
      try {
        const updated = await supabaseMessagingService.setThreadArchived(
          thread.id,
          currentUser.id,
          !thread.archived
        );
        if (updated) {
          setThreads((prev) => {
            const next = prev.map((t) => (t.id === updated.id ? updated : t));
            if (thread.archived) {
              const stillArchived = next.some((t) => t.archived === true && !t.is_locked);
              if (!stillArchived) setView("chats");
            }
            return next;
          });
        }
        toast.success(thread.archived ? "Chat restored" : "Chat archived");
      } catch {
        toast.error("Could not update archive");
      } finally {
        setMenuThreadId(null);
      }
    },
    [currentUser?.id]
  );

  const handleToggleBlock = useCallback(
    async (thread: ChatThread) => {
      if (!currentUser?.id) return;
      const nextBlocked = !thread.is_block;
      if (nextBlocked) {
        const name =
          thread.participants.find((p) => p.id !== currentUser.id)?.name ||
          thread.name ||
          "this contact";
        const confirmed = await confirm({
          title: "Block contact",
          message: `Block ${name}? They will not be able to call or message you in this chat.`,
          confirmLabel: "Block",
        });
        if (!confirmed) {
          setMenuThreadId(null);
          return;
        }
      }
      try {
        const updated = await supabaseMessagingService.setThreadBlocked(
          thread.id,
          currentUser.id,
          nextBlocked
        );
        if (updated) updateThreadState(updated);
        toast.success(nextBlocked ? "Contact blocked" : "Contact unblocked");
      } catch {
        toast.error("Could not update block");
      } finally {
        setMenuThreadId(null);
      }
    },
    [currentUser?.id, updateThreadState, confirm]
  );

  const handleTogglePin = useCallback(
    async (thread: ChatThread) => {
      if (!currentUser?.id) return;
      try {
        const updated = await supabaseMessagingService.setThreadPinned(
          thread.id,
          currentUser.id,
          !thread.pinned
        );
        if (updated) updateThreadState(updated);
        toast.success(thread.pinned ? "Chat unpinned" : "Chat pinned");
      } catch {
        toast.error("Could not update pin");
      } finally {
        setMenuThreadId(null);
      }
    },
    [currentUser?.id, updateThreadState]
  );

  const handleLockChat = useCallback(
    async (thread: ChatThread) => {
      setMenuThreadId(null);
      const confirmed = await confirm({
        title: "Secure with PIN",
        message:
          "This conversation will move to Locked Chats. All locked chats use the same PIN.",
        confirmLabel: "Secure",
        variant: "primary",
      });
      if (!confirmed) return;
      try {
        const updated = await lockThread(thread.id, thread.name || undefined);
        if (updated) toast.success("Conversation secured");
      } catch {
        toast.error("Could not secure conversation");
      }
    },
    [confirm, lockThread]
  );

  const handleUnlockChat = useCallback(
    async (thread: ChatThread) => {
      setMenuThreadId(null);
      const confirmed = await confirm({
        title: "Remove PIN lock",
        message: "This conversation will return to your regular chat list. You will need your chat lock PIN to open locked chats.",
        confirmLabel: "Remove lock",
        variant: "primary",
      });
      if (!confirmed) return;
      try {
        await unlockThread(thread.id, thread.name || undefined);
        toast.success("PIN lock removed");
      } catch {
        toast.error("Could not remove PIN lock");
      }
    },
    [confirm, unlockThread]
  );

  const openLockedConversation = useCallback(
    async (thread: ChatThread, displayName: string) => {
      const ok = await unlockChat(thread.id, displayName);
      if (!ok) return;
      let seed = thread;
      if (currentUser?.id) {
        try {
          const detail = await supabaseMessagingService.fetchThreadDetail(currentUser.id, thread.id);
          if (detail) {
            seed = detail;
            setLockedThreads((prev) =>
              prev.map((row) => (row.id === detail.id ? { ...row, ...detail } : row))
            );
          }
        } catch {
          /* names stay; messages load in the chat window */
        }
      }
      onOpenThread(thread.id, seed);
    },
    [currentUser?.id, onOpenThread, unlockChat]
  );

  const handleClear = useCallback(
    async (thread: ChatThread) => {
      if (!currentUser?.id) return;
      try {
        await supabaseMessagingService.clearThreadMessagesForMe(thread.id, currentUser.id);
        toast.success("Chat cleared");
      } catch {
        toast.error("Failed to clear chat");
      } finally {
        setMenuThreadId(null);
      }
    },
    [currentUser?.id]
  );

  const onMenuAction = useCallback(
    (
      event: React.MouseEvent<HTMLButtonElement>,
      thread: ChatThread,
      action: "toggle-pin" | "toggle-archive" | "toggle-block" | "clear" | "lock" | "unlock" | "change-pin"
    ) => {
      event.stopPropagation();
      if (action === "toggle-pin") void handleTogglePin(thread);
      if (action === "toggle-archive") void handleToggleArchive(thread);
      if (action === "toggle-block") void handleToggleBlock(thread);
      if (action === "clear") void handleClear(thread);
      if (action === "lock") void handleLockChat(thread);
      if (action === "unlock") void handleUnlockChat(thread);
      if (action === "change-pin") {
        setMenuThreadId(null);
        void changePin(thread.id, thread.name || undefined).then((ok) => {
          if (ok) toast.success("Chat lock PIN updated");
        });
      }
    },
    [handleClear, handleLockChat, handleToggleArchive, handleToggleBlock, handleTogglePin, handleUnlockChat, changePin]
  );

  const setSidebarFilter = useCallback((next: SidebarFilter, list?: ChatListRow | null) => {
    setFilter(next);
    if (next === "list" && list) {
      setActiveListId(list.id);
      setActiveListName(list.name);
    } else {
      setActiveListId(null);
      setActiveListName("");
    }
    setListsMenuOpen(false);
    setCreatingList(false);
    setNewListName("");
  }, []);

  const createSidebarList = useCallback(async () => {
    const name = newListName.trim();
    if (!name || listBusy) return;
    setListBusy(true);
    try {
      const res = await apiClient.post<{ data: ChatListRow }>("/api/chat/lists", { name });
      const created = res.data;
      setChatLists((prev) => [...prev, { ...created, member_count: 0 }]);
      setSidebarFilter("list", created);
      toast.success(`Created ${created.name}`);
    } catch (e: unknown) {
      const msg =
        e && typeof e === "object" && "message" in e
          ? String((e as { message: string }).message)
          : "Could not create list";
      toast.error(msg);
    } finally {
      setListBusy(false);
    }
  }, [newListName, listBusy, setSidebarFilter]);

  const chipClass = (active: boolean) =>
    `inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm transition ${
      active
        ? "bg-surface-tertiary font-semibold text-content"
        : "font-medium text-content-secondary hover:bg-surface-secondary/80 hover:text-content"
    }`;

  return (
    <aside
      className={`flex h-full w-full border-r border-gray-200 flex-col sm:w-[310px] sm:shrink-0 ${selectedThreadId ? "hidden sm:flex" : "flex"
        }`}
    >
      <header className="relative shrink-0 border-b border-border bg-surface">
        <div className="flex items-center justify-between gap-2 px-4 pt-1 sm:pt-1">
          {view === "marketplace" ? (
            <button
              type="button"
              onClick={() => {
                setView("chats");
                setSearch("");
              }}
              className="-ml-1 flex items-center gap-2 text-xl font-semibold text-content"
            >
              <ArrowLeft className="h-5 w-5 shrink-0" aria-hidden />
              TradeHub
            </button>
          ) : view === "archived" ? (
            <button
              type="button"
              onClick={() => {
                setView("chats");
                setSearch("");
                setMenuThreadId(null);
              }}
              className="-ml-1 flex items-center gap-2 text-xl font-semibold text-content"
            >
              <ArrowLeft className="h-5 w-5 shrink-0" aria-hidden />
              Archived
            </button>
          ) : view === "blocked" ? (
            <button
              type="button"
              onClick={() => {
                setView("chats");
                setSearch("");
                setMenuThreadId(null);
              }}
              className="-ml-1 flex items-center gap-2 text-xl font-semibold text-content"
            >
              <ArrowLeft className="h-5 w-5 shrink-0" aria-hidden />
              Blocked chats
            </button>
          ) : view === "locked" ? (
            <button
              type="button"
              onClick={() => {
                closeLockedFolder();
                setView("chats");
                setSearch("");
              }}
              className="-ml-1 flex items-center gap-2 text-xl font-semibold text-content"
            >
              <ArrowLeft className="h-5 w-5 shrink-0" aria-hidden />
              Locked Chats
            </button>
          ) : (
            <h1 className="text-xl font-semibold text-content">Chats</h1>
          )}
          {view === "chats" ? (
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                popoverTarget="chat-sidebar-header-menu"
                aria-controls="chat-sidebar-header-menu"
                aria-label="Menu"
                className="flex h-9 w-9 items-center justify-center rounded-full text-content-secondary transition hover:bg-surface-hover hover:text-content [anchor-name:--chat-sidebar-header-menu]"
              >
                <MoreVertical className="h-5 w-5" aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => router.push("/friends")}
                aria-label="New chat"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-orange-500 text-white transition hover:bg-orange-600"
              >
                <SquarePen className="h-4 w-4" aria-hidden />
              </button>
              <div
                id="chat-sidebar-header-menu"
                popover="auto"
                className="fixed inset-auto m-0 mt-2 w-56 overflow-hidden rounded-2xl border border-border/70 bg-surface-elevated p-1.5 text-content shadow-[0_12px_40px_rgba(11,20,26,0.14)] animate-[chatFadeIn_140ms_ease-out] [position-anchor:--chat-sidebar-header-menu] [top:anchor(bottom)] [right:anchor(right)]"
              >
                <button
                  type="button"
                  popoverTarget="chat-sidebar-header-menu"
                  popoverTargetAction="hide"
                  onClick={() => setCreateGroupOpen(true)}
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-content hover:bg-surface-hover"
                >
                  <Users className="h-4 w-4 text-content-secondary" aria-hidden />
                  <span>New group</span>
                </button>
                <button
                  type="button"
                  popoverTarget="chat-sidebar-header-menu"
                  popoverTargetAction="hide"
                  onClick={() => router.push("/friends")}
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-content hover:bg-surface-hover"
                >
                  <UserPlus className="h-4 w-4 text-content-secondary" aria-hidden />
                  <span>New contact</span>
                </button>
                <button
                  type="button"
                  popoverTarget="chat-sidebar-header-menu"
                  popoverTargetAction="hide"
                  onClick={() => {
                    setView("marketplace");
                    setSearch("");
                  }}
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-content hover:bg-surface-hover"
                >
                  <Store className="h-4 w-4 text-content-secondary" aria-hidden />
                  <span>TradeHub messages</span>
                </button>
                <div className="my-1 border-t border-border" />
                <button
                  type="button"
                  popoverTarget="chat-sidebar-header-menu"
                  popoverTargetAction="hide"
                  onClick={() => {
                    setView("blocked");
                    setSearch("");
                    setMenuThreadId(null);
                  }}
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-content hover:bg-surface-hover"
                >
                  <Ban className="h-4 w-4 text-content-secondary" aria-hidden />
                  <span>Blocked chats</span>
                  <span className="ml-auto text-xs text-content-tertiary">{blockedThreads.length}</span>
                </button>
                <button
                  type="button"
                  popoverTarget="chat-sidebar-header-menu"
                  popoverTargetAction="hide"
                  onClick={() => {
                    setView("archived");
                    setSearch("");
                    setMenuThreadId(null);
                  }}
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-content hover:bg-surface-hover"
                >
                  <Archive className="h-4 w-4 text-content-secondary" aria-hidden />
                  <span>Archived chats</span>
                  <span className="ml-auto text-xs text-content-tertiary">{archivedThreads.length}</span>
                  {archivedUnread > 0 ? (
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary-500 px-1 text-[11px] font-semibold text-white">
                      {archivedUnread > 99 ? "99+" : archivedUnread}
                    </span>
                  ) : null}
                </button>
                <button
                  type="button"
                  popoverTarget="chat-sidebar-header-menu"
                  popoverTargetAction="hide"
                  onClick={() => {
                    setSearch("");
                    openLockedFolder();
                  }}
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-content hover:bg-surface-hover"
                >
                  <Lock className="h-4 w-4 text-content-secondary" aria-hidden />
                  <span>Locked chats</span>
                  <span className="ml-auto text-xs text-content-tertiary">{lockedCount}</span>
                  {lockedUnread > 0 ? (
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary-500 px-1 text-[11px] font-semibold text-white">
                      {lockedUnread > 99 ? "99+" : lockedUnread}
                    </span>
                  ) : null}
                </button>
              </div>
            </div>
          ) : null}
        </div>

        <div className="px-4 py-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-content-tertiary" />
            <input
              ref={searchInputRef}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                view === "marketplace"
                  ? "Search marketplace"
                  : view === "archived"
                    ? "Search archived"
                    : view === "blocked"
                      ? "Search blocked chats"
                    : view === "locked"
                      ? "Search locked chats"
                      : "Search or start a new chat"
              }
              className="w-full rounded-full border border-gray-300 py-2.5 pl-10 pr-9 text-sm text-content placeholder:text-content-secondary outline-none transition focus-visible:border-border focus-visible:bg-surface focus-visible:ring-0"
            />
            {search ? (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-content-tertiary transition hover:bg-surface-hover hover:text-content"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            ) : null}
          </div>
        </div>

        {view === "chats" ? (
          <div className="relative flex items-center gap-2 px-4 py-3">
            <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <button
                type="button"
                onClick={() => setSidebarFilter("all")}
                className={chipClass(filter === "all")}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setSidebarFilter("unread")}
                className={chipClass(filter === "unread")}
              >
                Unread{unreadChatCount > 0 ? ` ${unreadChatCount}` : ""}
              </button>
              <button
                type="button"
                onClick={() => setSidebarFilter("favourites")}
                className={chipClass(filter === "favourites")}
              >
                Favourites
              </button>
              {filter === "groups" ? (
                <button
                  type="button"
                  onClick={() => setSidebarFilter("groups")}
                  className={chipClass(true)}
                >
                  Groups
                </button>
              ) : null}
              {filter === "list" && activeListName ? (
                <button
                  type="button"
                  onClick={() => setSidebarFilter("list", { id: activeListId!, name: activeListName } as ChatListRow)}
                  className={chipClass(true)}
                >
                  {activeListName}
                </button>
              ) : null}
            </div>
            <div className="relative shrink-0" data-chat-lists-menu>
              <button
                type="button"
                aria-label="More filters"
                aria-expanded={listsMenuOpen}
                onClick={() => {
                  setListsMenuOpen((open) => !open);
                  if (!listsMenuOpen) void loadChatLists();
                }}
                className={`inline-flex h-8 w-8 items-center justify-center rounded-full transition ${
                  listsMenuOpen || filter === "groups" || filter === "list"
                    ? "bg-surface-tertiary text-content"
                    : "text-content-secondary hover:bg-surface-secondary/80 hover:text-content"
                }`}
              >
                <ChevronDown className="h-4 w-4" aria-hidden />
              </button>
              {listsMenuOpen ? (
                <div className="absolute right-0 top-[calc(100%+0.35rem)] z-40 w-52 overflow-hidden rounded-2xl border border-border/70 bg-surface-elevated py-1.5 shadow-[0_12px_40px_rgba(11,20,26,0.14)] animate-[chatFadeIn_140ms_ease-out]">
                  <button
                    type="button"
                    onClick={() => setSidebarFilter("groups")}
                    className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-sm text-content hover:bg-surface-hover"
                  >
                    <span>Groups</span>
                  </button>
                  {dropdownLists.map((list) => (
                    <button
                      key={list.id}
                      type="button"
                      onClick={() => setSidebarFilter("list", list)}
                      className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-sm text-content hover:bg-surface-hover"
                    >
                      <span className="min-w-0 truncate">{list.name}</span>
                      {(list.member_count ?? 0) > 0 ? (
                        <span className="shrink-0 text-xs text-content-tertiary">
                          {list.member_count}
                        </span>
                      ) : null}
                    </button>
                  ))}
                  <div className="my-1 border-t border-border" />
                  {creatingList ? (
                    <div className="flex items-center gap-1.5 px-2.5 py-2">
                      <input
                        value={newListName}
                        onChange={(e) => setNewListName(e.target.value)}
                        placeholder="List name"
                        maxLength={64}
                        autoFocus
                        className="min-w-0 flex-1 rounded-lg border border-border bg-surface-secondary px-2 py-1.5 text-sm text-content outline-none focus:border-emerald-500"
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void createSidebarList();
                          }
                          if (e.key === "Escape") {
                            setCreatingList(false);
                            setNewListName("");
                          }
                        }}
                      />
                      <button
                        type="button"
                        disabled={!newListName.trim() || listBusy}
                        onClick={() => void createSidebarList()}
                        className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
                      >
                        Add
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setCreatingList(true)}
                      className="flex w-full items-center gap-2 px-3.5 py-2.5 text-left text-sm text-content hover:bg-surface-hover"
                    >
                      <Plus className="h-4 w-4 text-content-secondary" aria-hidden />
                      <span>New list</span>
                    </button>
                  )}
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </header>

      {view === "blocked" ? (
        <div className="flex-1 overflow-y-auto">
          {filteredBlocked.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <Ban className="mx-auto mb-3 h-10 w-10 text-content-tertiary" aria-hidden />
              <p className="text-sm font-semibold text-content">
                {query ? "No blocked chats match your search" : "No blocked chats"}
              </p>
            </div>
          ) : (
            filteredBlocked.map((thread) => {
              const others = thread.participants.filter(
                (participant: ChatParticipant) => participant.id !== currentUser?.id
              );
              const primary = others[0] ?? thread.participants[0];
              const displayName = primary?.name || thread.name || "Chat";
              const avatarUrl = primary?.avatarUrl;
              const selected = selectedThreadId === thread.id;

              return (
                <div
                  key={`blocked-${thread.id}`}
                  onClick={() => onOpenThread(thread.id, thread)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      onOpenThread(thread.id, thread);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  className={`group relative flex w-full cursor-pointer items-start gap-3 border-b border-border-subtle px-3 py-3 text-left opacity-80 transition ${selected ? "bg-surface-secondary text-content hover:bg-surface-hover" : "hover:bg-surface-hover"
                    }`}
                >
                  <ChatListStoryAvatar
                    name={displayName}
                    imageUrl={avatarUrl}
                    storyId={primary?.storyId}
                    userId={primary?.id}
                    isGroup={isGroupThread(thread, currentUser?.id)}
                    onOpenStory={openStoryViewer}
                  />
                  <div className="min-w-0 flex-1">
                    <p className={`truncate text-[14px] ${selected ? "text-content" : "text-content"}`}>{displayName}</p>
                    <p className="truncate text-xs text-content-secondary">Blocked · tap to manage</p>
                  </div>
                  <button
                    type="button"
                    data-chat-menu-trigger
                    aria-label="Chat actions"
                    onClick={(event) => {
                      event.stopPropagation();
                      setMenuThreadId((previous) => (previous === thread.id ? null : thread.id));
                    }}
                    className="rounded-full p-1.5 text-content-tertiary hover:bg-surface-hover dark:hover:bg-surface-hover"
                  >
                    <MoreVertical className="h-4 w-4" />
                  </button>
                  {menuThreadId === thread.id ? (
                    <div
                      data-chat-menu
                      onClick={(event) => event.stopPropagation()}
                      className="absolute right-4 top-10 z-20 w-44 overflow-hidden rounded-2xl border border-border/70 bg-surface-elevated p-1.5 shadow-[0_12px_40px_rgba(11,20,26,0.14)] animate-[chatFadeIn_140ms_ease-out]"
                    >
                      <button
                        type="button"
                        onClick={(event) => onMenuAction(event, thread, "toggle-block")}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-content hover:bg-surface-hover"
                      >
                        <Ban className="h-4 w-4" />
                        <span>Unblock contact</span>
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </div>
      ) : view === "locked" ? (
        <div className="flex-1 overflow-y-auto">
          {lockedLoading && visibleLockedThreads.length === 0 ? (
            <div className="p-4 text-sm text-content-secondary">Loading locked chats…</div>
          ) : visibleLockedThreads.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <Lock className="mx-auto mb-3 h-10 w-10 text-content-tertiary" aria-hidden />
              <p className="text-sm font-semibold text-content">No locked chats</p>
              <p className="mt-1 text-sm text-content-secondary">
                Lock a conversation from its menu to move it here. All locked chats use the same PIN.
              </p>
            </div>
          ) : (
            visibleLockedThreads.map((thread) => {
              const others = thread.participants.filter(
                (participant: ChatParticipant) => participant.id !== currentUser?.id
              );
              const primary = others[0] ?? thread.participants[0];
              const isGroup = isGroupThread(thread, currentUser?.id);
              const displayName = isGroup && thread.name ? thread.name : primary?.name || thread.name || "Chat";
              const avatarUrl = isGroup && thread.banner_url ? thread.banner_url : primary?.avatarUrl;
              const selected = selectedThreadId === thread.id;
              const sessionUnlocked = isThreadUnlocked(thread.id);
              return (
                <div
                  key={thread.id}
                  onClick={() => void openLockedConversation(thread, displayName)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      void openLockedConversation(thread, displayName);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  className={`group relative flex w-full cursor-pointer items-center gap-3 px-3 py-2 text-left transition ${selected ? "bg-surface-secondary text-content hover:bg-surface-hover" : "bg-transparent hover:bg-surface-hover"
                    }`}
                >
                  <ChatListStoryAvatar
                    name={displayName}
                    imageUrl={avatarUrl}
                    storyId={primary?.storyId}
                    userId={primary?.id}
                    isGroup={isGroup}
                    onOpenStory={openStoryViewer}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`min-w-0 truncate text-base ${selected ? "text-content" : "text-content"}`}>{displayName}</span>
                        <span className="flex shrink-0 items-center gap-1.5">
                        <Lock className="h-3.5 w-3.5 text-content-tertiary" aria-hidden />
                        {thread.unread_count > 0 ? (
                          <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary-500 px-1 text-[11px] font-semibold text-white">
                            {thread.unread_count > 99 ? "99+" : thread.unread_count}
                          </span>
                        ) : null}
                        <div className="relative">
                          <button
                            type="button"
                            data-chat-menu-trigger
                            aria-label="Chat actions"
                            onClick={(e) => {
                              e.stopPropagation();
                              setMenuThreadId((prev) => (prev === thread.id ? null : thread.id));
                            }}
                            className="rounded-full p-1.5 text-content-tertiary opacity-60 transition hover:bg-surface-hover hover:text-content dark:hover:bg-surface-hover sm:opacity-0 sm:group-hover:opacity-100"
                          >
                            <MoreVertical className="h-4 w-4" />
                          </button>
                          {menuThreadId === thread.id ? (
                            <div
                              data-chat-menu
                              onClick={(e) => e.stopPropagation()}
                              className="absolute right-0 top-8 z-20 w-40 overflow-hidden rounded-2xl border border-border/70 bg-surface-elevated p-1.5 shadow-[0_12px_40px_rgba(11,20,26,0.14)] animate-[chatFadeIn_140ms_ease-out]"
                            >
                              <button
                                type="button"
                                onClick={(e) => onMenuAction(e, thread, "change-pin")}
                                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-content hover:bg-surface-hover"
                              >
                                <Lock className="h-4 w-4" />
                                <span>Change PIN</span>
                              </button>
                              <button
                                type="button"
                                onClick={(e) => onMenuAction(e, thread, "unlock")}
                                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-content hover:bg-surface-hover"
                              >
                                <Unlock className="h-4 w-4" />
                                                                <span>Remove PIN lock</span>
                              </button>
                            </div>
                          ) : null}
                        </div>
                      </span>
                    </div>
                      <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
                      
                        <p className="truncate text-sm text-content-secondary">
                          {sessionUnlocked ? (
                            <ThreadPreview
                              content={thread.last_message_preview || ""}
                              threadId={thread.id}
                              userId={currentUser?.id}
                              activeThreadId={selectedThreadId}
                              emptyText="Locked chat"
                            />
                          ) : (
                            "Locked chat"
                          )}
                        </p>

                          <span className="shrink-0 text-xs tabular-nums text-content-tertiary">
                          {formatThreadListTime(thread.last_message_at)}
                        </span>
                      </div>
                    
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : view === "archived" ? (
        <div className="flex-1 overflow-y-auto">
          {filteredArchived.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <Archive className="mx-auto mb-3 h-10 w-10 text-content-tertiary" aria-hidden />
              <p className="text-sm font-semibold text-content">
                {query ? "No archived chats match your search" : "No archived chats"}
              </p>
              <p className="mt-1 text-sm text-content-secondary">
                Archive a chat from its menu to move it here.
              </p>
            </div>
          ) : (
            filteredArchived.map((thread) => {
              const others = thread.participants.filter(
                (participant: ChatParticipant) => participant.id !== currentUser?.id
              );
              const primary = others[0] ?? thread.participants[0];
              const isGroup = isGroupThread(thread, currentUser?.id);
              const displayName =
                isGroup && thread.name ? thread.name : primary?.name || thread.name || "Chat";
              const avatarUrl = isGroup && thread.banner_url ? thread.banner_url : primary?.avatarUrl;
              const selected = selectedThreadId === thread.id;
              const canBlock = isDirectBlockableThread(thread, currentUser?.id);
              const activeCall = activeCallsByThread[thread.id];

              return (
                <div
                  key={thread.id}
                  onClick={() => onOpenThread(thread.id, thread)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onOpenThread(thread.id, thread);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  className={`group relative flex w-full cursor-pointer items-center gap-3 px-3 py-2 text-left transition ${selected ? "bg-surface-secondary text-content hover:bg-surface-hover" : "bg-transparent hover:bg-surface-hover"
                    }`}
                >
                  <ChatListStoryAvatar
                    name={displayName}
                    imageUrl={avatarUrl}
                    storyId={primary?.storyId}
                    userId={primary?.id}
                    isGroup={isGroup}
                    onOpenStory={openStoryViewer}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-[15px] font-medium ${selected ? "text-content" : "text-content"}`}>
                        {thread.pinned ? (
                          <Pin className="h-3.5 w-3.5 shrink-0 text-content-tertiary" aria-hidden />
                        ) : null}
                        <span className="truncate">{displayName}</span>
                      </span>
                      <div className="flex items-center gap-1.5">
                        <div className="relative self-center">
                          <button
                            type="button"
                            data-chat-menu-trigger
                            aria-label="Chat actions"
                            onClick={(e) => {
                              e.stopPropagation();
                              setMenuThreadId((prev) => (prev === thread.id ? null : thread.id));
                            }}
                            className="rounded-full  text-content-tertiary opacity-60 transition hover:bg-surface-hover hover:text-content sm:opacity-0 sm:group-hover:opacity-100"
                          >
                            <MoreVertical className="h-4 w-4" />
                          </button>
                          {menuThreadId === thread.id ? (
                            <div
                              data-chat-menu
                              onClick={(e) => e.stopPropagation()}
                              className="absolute right-0 top-8 z-20 w-44 overflow-hidden rounded-2xl border border-border/70 bg-surface-elevated p-1.5 shadow-[0_12px_40px_rgba(11,20,26,0.14)] animate-[chatFadeIn_140ms_ease-out]"
                            >
                              <button
                                type="button"
                                onClick={(e) => onMenuAction(e, thread, "toggle-archive")}
                                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-content hover:bg-surface-hover"
                              >
                                <Archive className="h-4 w-4" />
                                <span>Unarchive chat</span>
                              </button>
                              <button
                                type="button"
                                onClick={(e) => onMenuAction(e, thread, "toggle-pin")}
                                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-content hover:bg-surface-hover"
                              >
                                {thread.pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
                                <span>{thread.pinned ? "Unpin chat" : "Pin chat"}</span>
                              </button>
                              {canBlock ? (
                                <button
                                  type="button"
                                  onClick={(e) => onMenuAction(e, thread, "toggle-block")}
                                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-content hover:bg-surface-hover"
                                >
                                  <Ban className="h-4 w-4" />
                                  <span>{thread.is_block ? "Unblock contact" : "Block contact"}</span>
                                </button>
                              ) : null}
                              <button
                                type="button"
                                onClick={(e) => onMenuAction(e, thread, "lock")}
                                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-content hover:bg-surface-hover"
                              >
                                <Lock className="h-4 w-4" />
                                <span>Secure with PIN</span>
                              </button>
                              <button
                                type="button"
                                onClick={(e) => onMenuAction(e, thread, "clear")}
                                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                              >
                                <Trash2 className="h-4 w-4" />
                                <span>Delete chat</span>
                              </button>
                            </div>
                          ) : null}
                        </div>
                     {thread.unread_count > 0 ? (
                        <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary-500 px-1 text-[11px] font-semibold text-white">
                          {thread.unread_count > 99 ? "99+" : thread.unread_count}
                        </span>
                      ) : null}
                      </div>


                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2">
                      <p
                        className={`truncate text-sm ${activeCall ? "font-medium text-orange-500" : "text-content-secondary"
                          }`}
                      >
                        {activeCall ? (
                          `● ${activeCall.callType === "video" ? "Video" : "Audio"} call · ${activeCall.participantCount} in call`
                        ) : (
                          <ThreadPreview
                            content={thread.last_message_preview || ""}
                            threadId={thread.id}
                            userId={currentUser?.id}
                            activeThreadId={selectedThreadId}
                            emptyText="Tap to open chat"
                          />
                        )}
                      </p>

                      <span
                        className={`shrink-0 text-xs tabular-nums ${thread.unread_count > 0 ? "text-orange-500" : "text-content-tertiary"
                          }`}
                      >
                        {formatThreadListTime(thread.last_message_at)}
                      </span>


                    </div>
                  </div>

                </div>
              );
            })
          )}
        </div>
      ) : view === "marketplace" ? (
        <div className="flex-1 overflow-y-auto">
          {mpLoading && marketplaceThreads.length === 0 ? (
            <div className="p-4 text-sm text-content-secondary">Loading marketplace…</div>
          ) : marketplaceThreads.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <Store className="mx-auto mb-3 h-10 w-10 text-content-tertiary" aria-hidden />
              <p className="text-sm font-semibold text-content">No marketplace messages</p>
              <p className="mt-1 text-sm text-content-secondary">
                Conversations about listings appear here.
              </p>
            </div>
          ) : filteredMarketplace.length === 0 ? (
            <div className="p-4 text-sm text-content-secondary">No conversations found.</div>
          ) : (
            filteredMarketplace.map((thread) => {
              const others = thread.participants.filter(
                (participant: ChatParticipant) => participant.id !== currentUser?.id
              );
              const primary = others[0] ?? thread.participants[0];
              const displayName =
                thread.product_title || primary?.name || thread.name || "TradeHub chat";
              const avatarUrl = thread.product_image || primary?.avatarUrl;
              const selected = selectedThreadId === thread.id;
              const activeCall = activeCallsByThread[thread.id];

              return (
                <div
                  key={thread.id}
                  onClick={() => onOpenThread(thread.id, thread)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onOpenThread(thread.id, thread);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  className={`group relative flex w-full cursor-pointer items-center gap-3 px-3 py-3 text-left transition ${selected ? "bg-surface-secondary text-content hover:bg-surface-hover" : "bg-transparent hover:bg-surface-hover"
                    }`}
                >
                  <UserAvatar
                    name={displayName}
                    imageUrl={avatarUrl}
                    className="h-12 w-12"
                    roundedClassName="rounded-lg"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className={`min-w-0 truncate text-[15px] ${selected ? "text-content" : "text-content"}`}>{displayName}</p>
                      <span
                        className={`shrink-0 text-xs tabular-nums ${thread.unread_count > 0 ? "text-orange-500" : "text-content-tertiary"
                          }`}
                      >
                        {formatThreadListTime(thread.last_message_at)}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2">
                      <p
                        className={`truncate text-sm ${activeCall ? "font-medium text-orange-500" : "text-content-secondary"
                          }`}
                      >
                        {activeCall ? (
                          `● ${activeCall.callType === "video" ? "Video" : "Audio"} call · ${activeCall.participantCount} in call`
                        ) : (
                          <ThreadPreview
                            content={thread.last_message_preview || ""}
                            threadId={thread.id}
                            userId={currentUser?.id}
                            activeThreadId={selectedThreadId}
                            emptyText="Tap to open chat"
                          />
                        )}
                      </p>
                      {thread.unread_count > 0 ? (
                        <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary-500 px-1 text-[11px] font-semibold text-white">
                          {thread.unread_count > 99 ? "99+" : thread.unread_count}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <span className="pointer-events-none absolute bottom-0 left-[4.5rem] right-0 h-px bg-border-subtle" />
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div
          className="flex-1 overflow-y-auto [scrollbar-gutter:stable]"
          onScroll={filter === "all" && !query ? handleThreadsScroll : undefined}
        >
          {query && searchLoading && visibleActive.length === 0 ? (
            <div className="p-4 text-sm text-content-secondary">Searching chats...</div>
          ) : (filter === "all" || filter === "favourites"
            ? isLoading
            : filterLoading && visibleActive.length === 0) ? (
            <div className="p-4 text-sm text-content-secondary">Loading chats...</div>
          ) : visibleActive.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-content-secondary">
              {filter === "unread"
                ? "No unread chats."
                : filter === "favourites"
                  ? "No favourite chats."
                  : filter === "groups"
                    ? "No group chats."
                    : filter === "list"
                      ? `No chats in ${activeListName || "this list"}.`
                      : "No conversations found."}
            </div>
          ) : (
            <>
              {filter === "all" && !query && favouriteThreads.length > 0 ? (
                <div className="px-4 pb-1 pt-3 text-[12px] font-semibold uppercase tracking-wide text-content-tertiary">
                  Favourites
                </div>
              ) : null}
              {filter === "all" && !query
                ? favouriteThreads.map((thread) => {
                    const others = thread.participants.filter(
                      (participant: ChatParticipant) => participant.id !== currentUser?.id
                    );
                    const primary = others[0] ?? thread.participants[0];
                    const isGroup = isGroupThread(thread, currentUser?.id);
                    const displayName =
                      isGroup && thread.name ? thread.name : primary?.name || thread.name || "Chat";
                    const avatarUrl =
                      isGroup && thread.banner_url ? thread.banner_url : primary?.avatarUrl;
                    const selected = selectedThreadId === thread.id;
                    return (
                      <div
                        key={`fav-${thread.id}`}
                        onClick={() => onOpenThread(thread.id, thread)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            onOpenThread(thread.id, thread);
                          }
                        }}
                        role="button"
                        tabIndex={0}
                        className={`group relative flex w-full cursor-pointer items-center gap-3 px-3 py-2 text-left transition ${
                          selected
                            ? "bg-surface-secondary text-content hover:bg-surface-hover"
                            : "bg-transparent hover:bg-surface-hover"
                        }`}
                      >
                        <ChatListStoryAvatar
                          name={displayName}
                          imageUrl={avatarUrl}
                          storyId={primary?.storyId}
                          userId={primary?.id}
                          isGroup={isGroup}
                          onOpenStory={openStoryViewer}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-[15px] font-medium text-content">
                              {displayName}
                            </span>
                            {readUnreadCount(thread.unread_count) > 0 ? (
                              <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary-500 px-1 text-[11px] font-semibold text-white">
                                {readUnreadCount(thread.unread_count) > 99
                                  ? "99+"
                                  : readUnreadCount(thread.unread_count)}
                              </span>
                            ) : null}
                          </div>
                          <p className="truncate text-sm text-content-secondary">
                            <ThreadPreview
                              content={thread.last_message_preview || ""}
                              threadId={thread.id}
                              userId={currentUser?.id}
                              activeThreadId={selectedThreadId}
                              emptyText="Favourite chat"
                            />
                          </p>
                        </div>
                      </div>
                    );
                  })
                : null}
              {filter === "all" && !query && favouriteThreads.length > 0 ? (
                <div className="px-4 pb-1 pt-3 text-[12px] font-semibold uppercase tracking-wide text-content-tertiary">
                  Chats
                </div>
              ) : null}
              {visibleActive.map((thread) => {
                const others = thread.participants.filter(
                  (participant: ChatParticipant) => participant.id !== currentUser?.id
                );
                const primary = others[0] ?? thread.participants[0];
                const isGroup = isGroupThread(thread, currentUser?.id);
                const displayName = isGroup && thread.name ? thread.name : primary?.name || thread.name || "Chat";
                const avatarUrl = isGroup && thread.banner_url ? thread.banner_url : primary?.avatarUrl;
                const selected = selectedThreadId === thread.id;
                const canBlock = isDirectBlockableThread(thread, currentUser?.id);
                const activeCall = activeCallsByThread[thread.id];

                return (
                  <div
                    key={thread.id}
                    onClick={() => onOpenThread(thread.id, thread)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onOpenThread(thread.id, thread);
                      }
                    }}
                    role="button"
                    tabIndex={0}
                    className={`group cursor-pointer relative flex w-full items-center gap-3 px-3 py-2 text-left transition ${selected ? "bg-surface-secondary text-content hover:bg-surface-hover" : "bg-transparent hover:bg-surface-hover"
                      }`}
                  >
                    <ChatListStoryAvatar
                      name={displayName}
                      imageUrl={avatarUrl}
                      storyId={primary?.storyId}
                      userId={primary?.id}
                      isGroup={isGroup}
                      onOpenStory={openStoryViewer}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`min-w-0 truncate text-[15px] ${selected ? "text-content" : "text-content"}`}>{displayName}</span>
                        <div className="flex gap-1 items-center">
                          <div>
                            <button
                              type="button"
                              data-chat-menu-trigger
                              aria-label="Chat actions"
                              onClick={(e) => {
                                e.stopPropagation();
                                setMenuThreadId((prev) => (prev === thread.id ? null : thread.id));
                              }}
                              className="rounded-full m-0 text-content-tertiary opacity-60 transition hover:bg-surface-hover hover:text-content dark:hover:bg-surface-hover sm:opacity-0 sm:group-hover:opacity-100"
                            >
                              <MoreVertical className="h-4 w-4" />
                            </button>
                            {menuThreadId === thread.id ? (
                              <div
                                data-chat-menu
                                onClick={(e) => e.stopPropagation()}
                                className="absolute right-0 top-8 z-20 w-40 overflow-hidden rounded-2xl border border-border/70 bg-surface-elevated p-1.5 shadow-[0_12px_40px_rgba(11,20,26,0.14)] animate-[chatFadeIn_140ms_ease-out]"
                              >
                                <button
                                  type="button"
                                  onClick={(e) => onMenuAction(e, thread, "toggle-archive")}
                                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-content hover:bg-surface-hover"
                                >
                                  <Archive className="h-4 w-4" />
                                  <span>{thread.archived ? "Unarchive chat" : "Archive chat"}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => onMenuAction(e, thread, "toggle-pin")}
                                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-content hover:bg-surface-hover"
                                >
                                  {thread.pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
                                  <span>{thread.pinned ? "Unpin chat" : "Pin chat"}</span>
                                </button>
                                {canBlock ? (
                                  <button
                                    type="button"
                                    onClick={(e) => onMenuAction(e, thread, "toggle-block")}
                                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-content hover:bg-surface-hover"
                                  >
                                    <Ban className="h-4 w-4" />
                                    <span>{thread.is_block ? "Unblock contact" : "Block contact"}</span>
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  onClick={(e) => onMenuAction(e, thread, "lock")}
                                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-content hover:bg-surface-hover"
                                >
                                  <Lock className="h-4 w-4" />
                                  <span>Secure with PIN</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => onMenuAction(e, thread, "clear")}
                                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                                >
                                  <Trash2 className="h-4 w-4" />
                                  <span>Delete chat</span>
                                </button>
                              </div>
                            ) : null}
                          </div>
                          <span className="flex shrink-0 items-center gap-1.5">
                            {thread.pinned ? <Pin className="h-3.5 w-3.5 text-content-tertiary" aria-label="Pinned" /> : null}
                            {thread.unread_count > 0 ? (
                              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary-500 px-1 text-[11px] font-semibold text-white">
                                {thread.unread_count > 99 ? "99+" : thread.unread_count}
                              </span>
                            ) : null}
                          </span>
                        </div>

                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        <p className={`truncate text-sm ${activeCall ? 'text-orange-500 font-medium' : 'text-content-secondary'}`}>
                          {activeCall ? (
                            `● ${activeCall.callType === 'video' ? 'Video' : 'Audio'} call · ${activeCall.participantCount} in call`
                          ) : thread.last_message_preview ? (
                            <ThreadPreview
                              content={thread.last_message_preview}
                              threadId={thread.id}
                              userId={currentUser?.id}
                              activeThreadId={selectedThreadId}
                            />
                          ) : (
                            <ThreadPreview
                              content=""
                              threadId={thread.id}
                              userId={currentUser?.id}
                              activeThreadId={selectedThreadId}
                              emptyText="Tap to open chat"
                            />
                          )}
                        </p>
                        <span
                          className={`shrink-0 text-xs tabular-nums ${thread.unread_count > 0 ? "text-orange-500" : "text-content-tertiary"
                            }`}
                        >
                          {formatThreadListTime(thread.last_message_at)}
                        </span>

                      </div>
                    </div>

                    {/* <span className="pointer-events-none absolute bottom-0 left-[4.5rem] right-0 h-px bg-border-subtle" /> */}
                  </div>
                );
              })}
            </>
          )}
          {filter === "all" && !isLoading && hasMore ? (
            <div className="flex justify-center py-3 text-sm text-content-secondary">
              {isLoadingMore ? (
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  Loading more…
                </span>
              ) : (
                <span className="text-content-tertiary">Scroll for more</span>
              )}
            </div>
          ) : null}
        </div>
      )}
      {dialog}
      <CreateChatGroupModal
        open={createGroupOpen}
        onClose={() => setCreateGroupOpen(false)}
        onCreated={(threadId) => onOpenThread(threadId)}
      />
      <UserStoryViewerModal
        userId={storyViewer?.userId ?? null}
        currentUserId={currentUser?.id}
        storyId={storyViewer?.storyId}
        onClose={closeStoryViewer}
      />
    </aside>
  );
}
