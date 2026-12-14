"use client";

import { apiClient } from "@/lib/api-client";
import { ExternalLink, Play, Star } from "@/shared/icons";
import { format } from "date-fns";
import Image from "next/image";
import { useRouter } from "next/navigation";
import React, { useEffect, useState } from "react";
import MessageStatusIndicator from "./MessageStatusIndicator";
import {
  getStreamThumbnailUrl,
  isBunnyStreamVideoUrl,
} from "@/shared/lib/mediaUrl";

type ChatPostPreview = {
  id: string;
  content?: string | null;
  media_urls?: string[] | null;
  media_type?: string | null;
  author?: {
    id?: string;
    username?: string | null;
    full_name?: string | null;
    avatar_url?: string | null;
  } | null;
};

type ChatPostApiResponse = {
  data: ChatPostPreview;
};

interface ChatPostCardProps {
  postId: string;
  isOwnMessage?: boolean;
  sharedMessage?: string;
  createdAt: string;
  messageStatus: "sending" | "sent" | "delivered" | "read";
  isStarred?: boolean;
  isEdited?: boolean;
}

function firstMediaUrl(post: ChatPostPreview | null): string | null {
  const urls = post?.media_urls;
  if (!Array.isArray(urls) || !urls.length) return null;
  const url = urls[0];
  return typeof url === "string" && url.trim() ? url.trim() : null;
}

function isVideoPost(post: ChatPostPreview | null, mediaUrl: string | null): boolean {
  if (!mediaUrl) return false;
  const mediaType = (post?.media_type || "").toLowerCase();
  if (mediaType.includes("video")) return true;
  return isBunnyStreamVideoUrl(mediaUrl);
}

const ChatPostCard: React.FC<ChatPostCardProps> = ({
  postId,
  isOwnMessage = false,
  sharedMessage = "",
  createdAt,
  messageStatus,
  isStarred = false,
  isEdited = false,
}) => {
  const router = useRouter();
  const [post, setPost] = useState<ChatPostPreview | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    void (async () => {
      try {
        const response = await apiClient.get<ChatPostApiResponse>(`/api/posts/${postId}`);
        const data = response?.data;
        if (cancelled) return;
        if (!data?.id) {
          setFailed(true);
          return;
        }
        setPost(data);
      } catch {
        if (!cancelled) setFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [postId]);

  const mediaUrl = firstMediaUrl(post);
  const video = isVideoPost(post, mediaUrl);
  const authorName =
    post?.author?.full_name?.trim() ||
    post?.author?.username?.trim() ||
    "CribsTalk";
  const username = post?.author?.username?.trim();
  const authorAvatar = post?.author?.avatar_url || null;
  const contentParts = (post?.content || "")
    .trim()
    .split(/\n+/)
    .filter(Boolean);
  const title = contentParts[0] || "";
  const body = contentParts.slice(1).join(" ").trim();

  const openPost = (event: React.MouseEvent) => {
    event.stopPropagation();
    router.push(`/post/${postId}`);
  };

  const cardClass =
    "mx-auto  w-[min(100%,400px)] overflow-hidden rounded-xl border border-[#f1d4c6] bg-white text-left text-[#202124] shadow-[0_1px_2px_rgba(11,20,26,0.08)] dark:border-border dark:bg-surface dark:text-content";

  const header = (
    <header className="flex items-center justify-between gap-2 border-b border-[#f3e5de] px-3 py-2 dark:border-border">
      <span className="flex min-w-0 items-center gap-2">
        <Image
          src="/assets/logo.png"
          alt=""
          width={20}
          height={20}
          className="h-5 w-5 shrink-0 object-contain"
          aria-hidden="true"
        />
        <span className="truncate text-xs font-semibold">CribsTalk</span>
      </span>
      <span className="shrink-0 rounded-full border border-[#f4d0bd] bg-[#fff7f2] px-2 py-0.5 text-[10px] font-medium text-[#c2410c] dark:border-orange-900 dark:bg-orange-950/30 dark:text-orange-300">
        Shared Post
      </span>
    </header>
  );

  const footer = (
    <footer className="flex items-center justify-between gap-2 border-t border-[#f3e5de] bg-[#fffaf7] px-3 py-2 dark:border-border dark:bg-surface-secondary">
      <button
        type="button"
        onClick={openPost}
        className="flex min-w-0 items-center gap-1 text-xs font-medium text-[#c2410c] hover:underline dark:text-orange-300"
      >
        <span className="truncate">View Original Post</span>
        <ExternalLink className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
      </button>
      <span className="flex shrink-0 items-center gap-1 text-[10px] tabular-nums text-[#667781] dark:text-content-tertiary">
        {isStarred ? <Star className="h-3 w-3 fill-amber-400 text-amber-500" aria-label="Starred" /> : null}
        {isEdited ? <span>edited</span> : null}
        <time dateTime={createdAt}>{format(new Date(createdAt), "h:mm a")}</time>
        <MessageStatusIndicator status={messageStatus} isOwnMessage={isOwnMessage} />
      </span>
    </footer>
  );

  if (loading) {
    return (
      <article className={cardClass} aria-label="Loading shared post">
        {header}
        <div className="space-y-2 p-2.5">
          <div className="h-3 w-24 animate-pulse rounded bg-surface-secondary" />
          <div className="h-3 w-full animate-pulse rounded bg-surface-secondary" />
          <div className="h-[180px] animate-pulse rounded-lg bg-surface-secondary" />
        </div>
        {footer}
      </article>
    );
  }

  if (failed || !post) {
    return (
      <article className={cardClass}>
        {header}
        <button
          type="button"
          onClick={openPost}
          className="flex w-full items-center gap-3 px-3 py-4 text-left"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-orange-100 text-orange-600 dark:bg-orange-950/40 dark:text-orange-300">
            <Image
              src="/assets/logo.png"
              alt=""
              width={24}
              height={24}
              className="h-6 w-6 object-contain"
              aria-hidden="true"
            />
          </span>
          <span className="text-sm text-content-secondary">This post is unavailable.</span>
        </button>
        {footer}
      </article>
    );
  }

  return (
    <article className={cardClass} aria-label={`Shared post by ${authorName}`}>
      {header}
      <button
        type="button"
        onClick={openPost}
        className="block w-full text-left"
        aria-label={`Open post by ${authorName}`}
      >
        <div className="flex items-center gap-2 px-3 py-2">
          {authorAvatar ? (
            <Image
              src={authorAvatar}
              alt=""
              width={20}
              height={20}
              unoptimized
              className="h-5 w-5 shrink-0 rounded-full object-cover"
            />
          ) : (
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-orange-100 text-[9px] font-bold text-orange-700 dark:bg-orange-950/40 dark:text-orange-300">
              {authorName.charAt(0).toUpperCase()}
            </span>
          )}
          <span className="min-w-0 truncate text-xs">
            <span className="font-medium">{authorName}</span>
            {username ? (
              <span className="ml-1 text-[#667781] dark:text-content-tertiary">
                @{username}
              </span>
            ) : null}
          </span>
        </div>

        {sharedMessage.trim() ? (
          <p className="px-3 pb-2 text-xs leading-snug text-content-secondary">
            {sharedMessage.trim()}
          </p>
        ) : null}

        <div className="px-3 pb-3">
          {title ? (
            <p className="line-clamp-2 text-sm font-semibold leading-snug">
              {title}
            </p>
          ) : null}
          {body ? (
            <p className="mt-1 line-clamp-3 text-xs leading-snug text-content-secondary">
              {body}
            </p>
          ) : null}
          {!title && !body ? (
            <p className="text-xs text-content-tertiary">View this post on CribsTalk</p>
          ) : null}
        </div>

        {mediaUrl ? (
          <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#eee5e1]">
            {video ? (
              <>
                <Image
                  src={getStreamThumbnailUrl(mediaUrl) || mediaUrl}
                  alt=""
                  fill
                  unoptimized
                  sizes="(max-width: 640px) 100vw, 360px"
                  className="h-full w-full object-cover"
                />
                <span className="absolute inset-0 flex items-center justify-center bg-black/10">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#c2410c] shadow">
                    <Play className="ml-0.5 h-4 w-4 fill-current" aria-hidden="true" />
                  </span>
                </span>
                <span className="absolute bottom-2 left-2 rounded bg-black/65 px-1.5 py-0.5 text-[10px] font-medium text-white">
                  Video
                </span>
              </>
            ) : (
              <Image
                src={mediaUrl}
                alt=""
                fill
                unoptimized
                sizes="(max-width: 640px) 100vw, 360px"
                className="h-full w-full object-cover"
              />
            )}
          </div>
        ) : null}
      </button>
      {footer}
    </article>
  );
};

export default ChatPostCard;
