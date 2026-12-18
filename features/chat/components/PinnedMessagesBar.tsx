"use client";

import type { ChatMessage } from "@/features/chat/services/supabaseMessagingService";
import { ChevronDown, ChevronUp, Pin, X } from "@/shared/icons";
import { format, isToday, isYesterday } from "date-fns";
import React, { useMemo, useState } from "react";

function formatPinnedDate(iso: string | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  if (isToday(date)) return format(date, "h:mm a");
  if (isYesterday(date)) return "Yesterday";
  return format(date, "MMM d, yyyy");
}

function formatPinExpiry(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) return null;
  if (isToday(date)) return `until ${format(date, "h:mm a")}`;
  return `until ${format(date, "MMM d")}`;
}

function previewForPinnedMessage(message: ChatMessage): string {
  if (message.e2ee_version === 2 || message.e2ee_version === 3) {
    if (message.e2ee_locked || !message.content?.trim() || message.content === "Encrypted message") {
      return "Encrypted message";
    }
  }
  const text = (message.content || "").trim();
  if (text) return text.length > 80 ? `${text.slice(0, 77)}…` : text;
  const attachments = message.attachments || [];
  if (attachments.some((a) => a.type === "image")) return "Photo";
  if (attachments.some((a) => a.type === "video")) return "Video";
  if (
    attachments.some(
      (a) =>
        a.mimeType?.startsWith("audio/") ||
        a.name?.match(/\.(webm|ogg|m4a|mp3)$/i)
    )
  ) {
    return "Voice message";
  }
  if (attachments.length > 0) return "Attachment";
  const mt = (message.message_type || "").toLowerCase();
  if (mt === "image") return "Photo";
  if (mt === "video") return "Video";
  if (mt === "audio" || mt === "voice") return "Voice message";
  if (mt === "file" || mt === "document") return "Document";
  if (mt === "location") return "Location";
  return "Message";
}

export interface PinnedMessagesBarProps {
  pinnedMessages: ChatMessage[];
  loading?: boolean;
  error?: string | null;
  onOpenMessage: (messageId: string) => void;
  onRetry?: () => void;
  canPin?: boolean;
  onUnpin?: (message: ChatMessage) => void;
}

export default function PinnedMessagesBar({
  pinnedMessages,
  loading = false,
  error = null,
  onOpenMessage,
  onRetry,
  canPin = false,
  onUnpin,
}: PinnedMessagesBarProps) {
  const [listOpen, setListOpen] = useState(false);
  const [browseIndex, setBrowseIndex] = useState(0);

  const ordered = useMemo(
    () =>
      [...pinnedMessages].sort((a, b) => {
        const ta = new Date(a.pinned_at || a.created_at).getTime();
        const tb = new Date(b.pinned_at || b.created_at).getTime();
        return tb - ta;
      }),
    [pinnedMessages]
  );

  if (!loading && !error && ordered.length === 0) return null;

  const safeIndex = ordered.length
    ? Math.min(browseIndex, ordered.length - 1)
    : 0;
  const latest = ordered[safeIndex] || ordered[0];
  const senderName = (() => {
    const name = latest?.sender?.name?.trim();
    if (name && name !== "Loading...") return name;
    return "Someone";
  })();
  const preview = latest ? previewForPinnedMessage(latest) : "";
  const dateLabel = formatPinnedDate(latest?.created_at);
  const expiryLabel = formatPinExpiry(latest?.pin_expires_at);
  const multi = ordered.length > 1;

  return (
    <div className="shrink-0 border-b border-[#e9edef] bg-surface/95 dark:border-border dark:bg-surface">
      {loading && ordered.length === 0 ? (
        <div className="flex items-center gap-2 px-3 py-2 text-xs text-content-secondary">
          <Pin className="h-3.5 w-3.5 shrink-0 text-primary-600" aria-hidden />
          <span>Loading pinned messages…</span>
        </div>
      ) : error && ordered.length === 0 ? (
        <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs text-content-secondary">
          <span className="truncate">{error}</span>
          {onRetry ? (
            <button
              type="button"
              onClick={onRetry}
              className="shrink-0 font-medium text-primary-600 hover:underline"
            >
              Retry
            </button>
          ) : null}
        </div>
      ) : latest ? (
        <>
          <div className="flex items-stretch">
            <button
              type="button"
              onClick={() => onOpenMessage(latest.id)}
              className="flex min-w-0 flex-1 items-center gap-2.5 px-3 py-2 text-left transition-colors hover:bg-surface-hover/70"
              aria-label="Jump to pinned message"
            >
              <span className="flex h-8 w-1 shrink-0 self-stretch rounded-full bg-primary-500" aria-hidden />
              <Pin className="h-3.5 w-3.5 shrink-0 text-primary-600" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-primary-700 dark:text-primary-400">
                  <span className="truncate">
                    {multi
                      ? `Pinned · ${safeIndex + 1} of ${ordered.length}`
                      : "Pinned message"}
                  </span>
                  {dateLabel ? (
                    <span className="shrink-0 font-normal text-content-tertiary">
                      · {dateLabel}
                    </span>
                  ) : null}
                  {expiryLabel ? (
                    <span className="shrink-0 font-normal text-content-tertiary">
                      · {expiryLabel}
                    </span>
                  ) : null}
                </span>
                <span className="mt-0.5 block truncate text-[12px] leading-snug text-content">
                  <span className="font-medium text-content-secondary">
                    {senderName}:{" "}
                  </span>
                  {preview}
                </span>
              </span>
            </button>

            {multi ? (
              <div className="flex shrink-0 items-center gap-0.5 border-l border-[#e9edef] px-1 dark:border-border">
                <button
                  type="button"
                  aria-label="Previous pinned message"
                  disabled={safeIndex <= 0}
                  onClick={() => setBrowseIndex((i) => Math.max(0, i - 1))}
                  className="rounded-lg p-1.5 text-content-tertiary hover:bg-surface-hover hover:text-content disabled:opacity-30"
                >
                  <ChevronUp className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Next pinned message"
                  disabled={safeIndex >= ordered.length - 1}
                  onClick={() =>
                    setBrowseIndex((i) => Math.min(ordered.length - 1, i + 1))
                  }
                  className="rounded-lg p-1.5 text-content-tertiary hover:bg-surface-hover hover:text-content disabled:opacity-30"
                >
                  <ChevronDown className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-expanded={listOpen}
                  aria-label={listOpen ? "Hide all pinned" : "Show all pinned"}
                  onClick={() => setListOpen((open) => !open)}
                  className="rounded-lg px-2 py-1.5 text-[11px] font-medium text-primary-600 hover:bg-surface-hover"
                >
                  All
                </button>
              </div>
            ) : null}
          </div>

          {listOpen && multi ? (
            <ul className="max-h-48 overflow-y-auto border-t border-[#e9edef] dark:border-border">
              {ordered.map((message, index) => {
                const rawName = message.sender?.name?.trim();
                const name =
                  rawName && rawName !== "Loading..." ? rawName : "Someone";
                const itemPreview = previewForPinnedMessage(message);
                const itemDate = formatPinnedDate(message.created_at);
                return (
                  <li
                    key={message.id}
                    className="flex items-center border-b border-[#e9edef]/70 last:border-b-0 dark:border-border/70"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setBrowseIndex(index);
                        setListOpen(false);
                        onOpenMessage(message.id);
                      }}
                      className={`flex min-w-0 flex-1 items-center gap-2 px-3 py-2 text-left text-[12px] hover:bg-surface-hover/70 ${
                        index === safeIndex ? "bg-primary-50/60 dark:bg-primary-500/10" : ""
                      }`}
                    >
                      <Pin className="h-3 w-3 shrink-0 text-primary-600" aria-hidden />
                      <span className="min-w-0 flex-1 truncate">
                        <span className="font-medium text-content-secondary">
                          {name}
                        </span>
                        {itemDate ? (
                          <span className="text-content-tertiary"> · {itemDate}</span>
                        ) : null}
                        <span className="mt-0.5 block truncate text-content">
                          {itemPreview}
                        </span>
                      </span>
                    </button>
                    {canPin && onUnpin ? (
                      <button
                        type="button"
                        aria-label="Unpin message"
                        onClick={() => onUnpin(message)}
                        className="mr-1.5 shrink-0 rounded-lg p-1.5 text-content-tertiary hover:bg-surface-hover hover:text-content"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
