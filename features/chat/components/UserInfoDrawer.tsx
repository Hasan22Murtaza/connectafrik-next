"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  Ban,
  ChevronRight,
  Download,
  Flag,
  Headphones,
  List,
  Lock,
  Phone,
  Star,
  Trash2,
  Unlock,
  UserRound,
  Video,
  X,
} from "@/shared/icons";
import { apiClient } from "@/lib/api-client";
import UserAvatar from "@/shared/components/ui/UserAvatar";
import StoryAvatar from "@/features/social/components/story/StoryAvatar";
import { getStreamThumbnailUrl } from "@/shared/lib/mediaUrl";
import { ArrowLeft } from "lucide-react";
import type { ChatMessage } from "@/features/chat/services/supabaseMessagingService";
import { MessageBubble } from "./MessageBubble";

type Contact = {
  id: string;
  name: string;
  avatarUrl?: string;
  storyId?: string | null;
};

type StarredMessage = Pick<
  ChatMessage,
  | "id"
  | "thread_id"
  | "sender_id"
  | "content"
  | "created_at"
  | "message_type"
  | "metadata"
  | "read_by"
  | "attachments"
  | "sender"
  | "is_starred"
> & {
  starred_at: string;
};

type MediaPreview = {
  id: string;
  url: string;
  thumbnail_url?: string | null;
  kind?: string;
};

interface UserInfoDrawerProps {
  open: boolean;
  threadId: string;
  contact: Contact | null;
  currentUserId?: string;
  presence?: string | null;
  variant?: "page" | "dock";
  canStartAudioCall: boolean;
  canStartVideoCall: boolean;
  canBlockContact: boolean;
  canReport: boolean;
  isBlocked: boolean;
  isLocked: boolean;
  onClose: () => void;
  onVoiceCall: () => void;
  onVideoCall: () => void;
  onOpenMediaGallery: () => void;
  onOpenProfile: (userId?: string) => void;
  onOpenStory?: () => void;
  onOpenMessage: (messageId: string) => void;
  onDeleteChat: () => void;
  onToggleBlock: () => void;
  onReport: () => void;
  onSaveChatHistory: () => void;
  onOrganizeInList: () => void;
  onToggleLock: () => void;
  onChangePin: () => void;
}

export default function UserInfoDrawer({
  open,
  threadId,
  contact,
  currentUserId,
  presence,
  variant = "page",
  canStartAudioCall,
  canStartVideoCall,
  canBlockContact,
  canReport,
  isBlocked,
  isLocked,
  onClose,
  onVoiceCall,
  onVideoCall,
  onOpenMediaGallery,
  onOpenProfile,
  onOpenStory,
  onOpenMessage,
  onDeleteChat,
  onToggleBlock,
  onReport,
  onSaveChatHistory,
  onOrganizeInList,
  onToggleLock,
  onChangePin,
}: UserInfoDrawerProps) {
  const activeThreadIdRef = useRef(threadId);
  const [starredMessages, setStarredMessages] = useState<StarredMessage[]>([]);
  const [starredLoading, setStarredLoading] = useState(false);
  const [loadingMoreStarred, setLoadingMoreStarred] = useState(false);
  const [starredHasMore, setStarredHasMore] = useState(false);
  const [starredPage, setStarredPage] = useState(0);
  const [starredError, setStarredError] = useState<string | null>(null);
  const [unstarringMessageId, setUnstarringMessageId] = useState<string | null>(null);
  const [mediaPreview, setMediaPreview] = useState<MediaPreview[]>([]);
  const [mediaCount, setMediaCount] = useState(0);
  const [mediaHasMore, setMediaHasMore] = useState(false);
  const [mediaLoading, setMediaLoading] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [view, setView] = useState<"overview" | "starred">("overview");

  useEffect(() => {
    activeThreadIdRef.current = threadId;
    if (!open || !threadId) return;
    let cancelled = false;

    setView("overview");
    setStarredMessages([]);
    setStarredLoading(true);
    setLoadingMoreStarred(false);
    setStarredPage(0);
    setStarredHasMore(false);
    setStarredError(null);
    setUnstarringMessageId(null);
    setMediaPreview([]);
    setMediaCount(0);
    setMediaHasMore(false);
    setMediaLoading(true);
    setMediaError(null);

    void apiClient
      .get<{ data?: StarredMessage[]; hasMore?: boolean }>(
        `/api/chat/threads/${threadId}/starred-messages`,
        { limit: 50, page: 0 },
        { bypassCache: true }
      )
      .then((stars) => {
        if (!cancelled) {
          setStarredMessages(Array.isArray(stars?.data) ? stars.data : []);
          setStarredHasMore(Boolean(stars?.hasMore));
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setStarredMessages([]);
          setStarredHasMore(false);
          setStarredError(
            error instanceof Error ? error.message : "Could not load starred messages"
          );
        }
      })
      .finally(() => {
        if (!cancelled) setStarredLoading(false);
      });

    void apiClient
      .get<{ items?: MediaPreview[]; hasMore?: boolean }>(
        `/api/chat/threads/${threadId}/media`,
        { tab: "media", limit: 8, page: 0 },
        { bypassCache: true }
      )
      .then((media) => {
        if (cancelled) return;
        const items = Array.isArray(media?.items) ? media.items : [];
        setMediaPreview(items.slice(0, 4));
        setMediaCount(items.length);
        setMediaHasMore(Boolean(media?.hasMore));
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setMediaPreview([]);
        setMediaCount(0);
        setMediaHasMore(false);
        setMediaError(
          error instanceof Error ? error.message : "Could not load chat media"
        );
      })
      .finally(() => {
        if (!cancelled) setMediaLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, threadId]);

  const loadMoreStarred = async () => {
    if (loadingMoreStarred || !starredHasMore) return;
    setLoadingMoreStarred(true);
    setStarredError(null);
    try {
      const requestThreadId = threadId;
      const nextPage = starredPage + 1;
      const result = await apiClient.get<{
        data?: StarredMessage[];
        hasMore?: boolean;
      }>(
        `/api/chat/threads/${requestThreadId}/starred-messages`,
        { limit: 50, page: nextPage },
        { bypassCache: true }
      );
      if (activeThreadIdRef.current !== requestThreadId) return;
      const nextMessages = Array.isArray(result?.data) ? result.data : [];
      setStarredMessages((current) => {
        const existingIds = new Set(current.map((message) => message.id));
        return [
          ...current,
          ...nextMessages.filter((message) => !existingIds.has(message.id)),
        ];
      });
      setStarredPage(nextPage);
      setStarredHasMore(Boolean(result?.hasMore));
    } catch (error: unknown) {
      setStarredError(
        error instanceof Error ? error.message : "Could not load more starred messages"
      );
    } finally {
      setLoadingMoreStarred(false);
    }
  };

  const unstarMessage = async (messageId: string) => {
    if (unstarringMessageId) return;
    const requestThreadId = threadId;
    setUnstarringMessageId(messageId);
    setStarredError(null);
    try {
      await apiClient.post(
        `/api/chat/threads/${requestThreadId}/messages/${messageId}/star`,
        { starred: false }
      );
      if (activeThreadIdRef.current !== requestThreadId) return;
      setStarredMessages((current) =>
        current.filter((message) => message.id !== messageId)
      );
    } catch (error: unknown) {
      if (activeThreadIdRef.current !== requestThreadId) return;
      setStarredError(
        error instanceof Error ? error.message : "Could not unstar message"
      );
    } finally {
      if (activeThreadIdRef.current === requestThreadId) {
        setUnstarringMessageId(null);
      }
    }
  };

  if (!open) return null;

  const actionButton = (
    label: string,
    Icon: typeof Phone,
    onClick: () => void,
    disabled = false
  ) => (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex flex-col items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-[13px] font-medium text-content-secondary transition hover:bg-surface-hover hover:text-content disabled:cursor-not-allowed disabled:opacity-40"
    >
      <Icon className="h-4 w-4" aria-hidden />
      {label}
    </button>
  );
  const menuAction = (
    label: string,
    Icon: typeof Trash2,
    onClick: () => void,
    danger = false
  ) => (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center gap-3 px-5 py-3.5 text-left text-[14px] font-medium transition hover:bg-surface-hover ${
        danger ? "text-red-600 dark:text-red-400" : "text-content"
      }`}
    >
      <Icon className="h-[18px] w-[18px]" aria-hidden />
      {label}
    </button>
  );

  return (
    <aside
      className={
        variant === "page"
          ? "absolute inset-0 z-40 flex h-full w-full flex-col border-l border-border/70 bg-surface sm:static sm:z-auto sm:w-[380px] sm:max-w-[380px] sm:shrink-0"
          : "absolute inset-0 z-40 flex h-full w-full flex-col bg-surface"
      }
      role="dialog"
      aria-label="User info"
    >
      <div className="flex shrink-0 items-center gap-3 border-b border-border/70 px-4 py-2.5">
        {view === "starred" ? (
          <button
            type="button"
            onClick={() => setView("overview")}
            className="rounded-full p-2 text-base font-medium text-content-tertiary transition hover:bg-surface-hover hover:text-content"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden />
          </button>
        ) : null}
        <h2 className="min-w-0 flex-1 truncate text-[17px] font-semibold tracking-tight text-content">
          {view === "starred" ? "Starred messages" : "Contact info"}
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-content-tertiary transition hover:bg-surface-hover hover:text-content"
          aria-label="Close"
        >
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto bg-surface-secondary/60 dark:bg-surface-secondary/30">
        {view === "overview" ? (
          <>
        <div className="flex flex-col items-center bg-surface px-5 pb-4 pt-6 text-center">
          {contact?.storyId ? (
            <StoryAvatar
              name={contact?.name || "User"}
              imageUrl={contact?.avatarUrl}
              storyId={contact.storyId}
              sizeClassName="h-[112px] w-[112px] text-4xl"
              className="mx-auto"
              onOpenStory={onOpenStory}
            />
          ) : (
            <UserAvatar
              name={contact?.name || "User"}
              imageUrl={contact?.avatarUrl}
              className="mx-auto h-[112px] w-[112px] shrink-0 text-4xl"
            />
          )}

          <button
            type="button"
            onClick={() => onOpenProfile(contact?.id)}
            className="mx-auto mt-4 block max-w-full truncate text-center text-[20px] font-semibold tracking-tight text-content hover:text-orange-500"
          >
            {contact?.name || "User"}
          </button>

          {presence && (
            <p className="mt-1 text-center text-[13px] text-content-secondary">
              {presence}
            </p>
          )}

          <div className="mt-5 flex items-center justify-center gap-1.5">
            {actionButton("Voice call", Phone, onVoiceCall, !canStartAudioCall)}
            {actionButton("Video call", Video, onVideoCall, !canStartVideoCall)}
            {actionButton("Profile", UserRound, onOpenProfile)}
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenMediaGallery}
          className="mt-2 w-full bg-surface px-5 py-3.5 text-left"
        >
          <div className="flex items-center gap-3">
            <span className="flex-1 text-[15px] font-medium text-content">
              Media, links and docs
            </span>
            <span className="text-[13px] text-content-tertiary">
              {mediaLoading
                ? "…"
                : mediaCount
                  ? `${mediaCount}${mediaHasMore ? "+" : ""}`
                  : ""}
            </span>
          </div>
          {mediaError ? (
            <p role="alert" className="mt-2 text-sm text-red-600">
              {mediaError}
            </p>
          ) : null}
          {mediaPreview.length ? (
            <div className="mt-3 flex gap-1.5 overflow-hidden">
              {mediaPreview.map((item) => (
                <div
                  key={item.id}
                  className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-surface-secondary"
                >
                  {item.kind === "image" || item.kind === "video" ? (
                    <Image
                      src={
                        item.kind === "video"
                          ? getStreamThumbnailUrl(item.url) || item.thumbnail_url || item.url
                          : item.thumbnail_url || item.url
                      }
                      alt=""
                      width={64}
                      height={64}
                      unoptimized
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <Headphones className="h-6 w-6 text-content-tertiary" aria-hidden />
                  )}
                </div>
              ))}
            </div>
          ) : null}
        </button>

        <button
          type="button"
          onClick={() => setView("starred")}
          className="mt-2 flex w-full items-center gap-3 bg-surface px-5 py-3.5 text-left"
        >
          <Star className="h-4 w-4 text-amber-500" aria-hidden />
          <span className="flex-1 text-[15px] font-medium text-content">
            View starred messages
          </span>
          <span className="text-[13px] text-content-tertiary">
            {starredLoading
              ? "…"
              : `${starredMessages.length}${starredHasMore ? "+" : ""}`}
          </span>
          <ChevronRight className="h-4 w-4 text-content-tertiary" aria-hidden />
        </button>

        <section className="mb-4 mt-2 bg-surface">
          <h4 className="px-5 py-3.5 text-[14px] font-semibold text-content-secondary">
            Chat actions
          </h4>
          {menuAction("Save chat history", Download, onSaveChatHistory)}
          {menuAction("Organize in list", List, onOrganizeInList)}
          {menuAction(
            isLocked ? "Remove PIN lock" : "Secure with PIN",
            isLocked ? Unlock : Lock,
            onToggleLock
          )}
          {isLocked ? menuAction("Update PIN", Lock, onChangePin) : null}
          {canReport ? menuAction("Report", Flag, onReport) : null}
          {canBlockContact
            ? menuAction(
                isBlocked ? "Unblock" : "Block",
                Ban,
                onToggleBlock,
                !isBlocked
              )
            : null}
          {menuAction("Delete chat", Trash2, onDeleteChat, true)}
        </section>
          </>
        ) : (
          <section className=" h-full px-2">
            {starredLoading ? (
              <p className="px-5 py-6 text-center text-sm text-content-tertiary">
                Loading starred messages…
              </p>
            ) : starredError && starredMessages.length === 0 ? (
              <>
                <p role="alert" className="px-5 py-6 text-center text-sm text-red-600">
                  {starredError}
                </p>
                {starredHasMore ? (
                  <button
                    type="button"
                    onClick={() => void loadMoreStarred()}
                    disabled={loadingMoreStarred}
                    className="w-full px-5 py-3 text-left text-sm font-medium text-primary-600 transition hover:bg-surface-hover disabled:opacity-50 dark:text-primary-400"
                  >
                    {loadingMoreStarred ? "Loading…" : "Load more"}
                  </button>
                ) : null}
              </>
            ) : starredMessages.length ? (
              <>
                <ul className="overflow-y-auto">
                  {starredMessages.map((message) => {
                    const isOwnMessage = message.sender_id === currentUserId;
                    return (
                      <li
                        key={message.id}
                        role="button"
                        tabIndex={0}
                        aria-label="Show starred message in chat"
                        onClick={() => onOpenMessage(message.id)}
                        onKeyDown={(event) => {
                          if (
                            event.target === event.currentTarget &&
                            (event.key === "Enter" || event.key === " ")
                          ) {
                            event.preventDefault();
                            onOpenMessage(message.id);
                          }
                        }}
                        className="cursor-pointer py-2"
                      >
                        <MessageBubble
                          message={{
                            ...message,
                            content: message.content,
                            attachments: message.attachments ?? [],
                            is_starred: true,
                          }}
                          threadId={threadId}
                          isOwnMessage={isOwnMessage}
                          currentUserId={currentUserId || ""}
                          readOnly
                        />
                        <div
                          className={`flex px-1 ${
                            isOwnMessage ? "justify-end" : "justify-start"
                          }`}
                        >
                          <button
                            type="button"
                            disabled={unstarringMessageId !== null}
                            onClick={(event) => {
                              event.stopPropagation();
                              void unstarMessage(message.id);
                            }}
                            className="mt-1 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-amber-600 transition hover:bg-amber-500/10 disabled:cursor-not-allowed disabled:opacity-50 dark:text-amber-400"
                            aria-label="Unstar message"
                            title="Unstar message"
                          >
                            <Star className="h-3.5 w-3.5 fill-current" aria-hidden />
                            {unstarringMessageId === message.id
                              ? "Unstarring…"
                              : "Unstar"}
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                {starredError ? (
                  <p role="alert" className="px-5 py-3 text-sm text-red-600">
                    {starredError}
                  </p>
                ) : null}
                {starredHasMore ? (
                  <button
                    type="button"
                    onClick={() => void loadMoreStarred()}
                    disabled={loadingMoreStarred}
                    className="w-full px-5 py-3 text-left text-sm font-medium text-primary-600 transition hover:bg-surface-hover disabled:opacity-50 dark:text-primary-400"
                  >
                    {loadingMoreStarred ? "Loading…" : "Load more"}
                  </button>
                ) : null}
              </>
            ) : (
              <>
                <p className="px-5 py-6 text-center text-sm text-content-tertiary">
                  {starredHasMore
                    ? "No starred messages on this page."
                    : "No starred messages in this chat."}
                </p>
                {starredHasMore ? (
                  <button
                    type="button"
                    onClick={() => void loadMoreStarred()}
                    disabled={loadingMoreStarred}
                    className="w-full px-5 py-3 text-left text-sm font-medium text-primary-600 transition hover:bg-surface-hover disabled:opacity-50 dark:text-primary-400"
                  >
                    {loadingMoreStarred ? "Loading…" : "Load more"}
                  </button>
                ) : null}
              </>
            )}
          </section>
        )}
      </div>
    </aside>
  );
}
