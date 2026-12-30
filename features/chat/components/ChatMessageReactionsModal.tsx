"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "@/shared/icons";
import { apiClient } from "@/lib/api-client";

export interface ChatMessageReactionUser {
  id: string;
  full_name?: string | null;
  username?: string | null;
  avatar_url?: string | null;
}

interface ChatMessageReactionGroup {
  emoji?: string;
  type?: string;
  users?: ChatMessageReactionUser[];
}

interface ChatMessageReactionRow {
  key: string;
  user: ChatMessageReactionUser;
  emoji: string;
}

interface ChatMessageReactionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  reactionsEndpoint: string;
  onUserClick?: (userId: string) => void;
}

function flattenReactionRows(groups: ChatMessageReactionGroup[]): ChatMessageReactionRow[] {
  const rows: ChatMessageReactionRow[] = [];
  for (const group of groups) {
    const emoji = (group.type ?? group.emoji ?? "").trim();
    if (!emoji) continue;
    for (const user of group.users ?? []) {
      if (!user?.id) continue;
      rows.push({
        key: `${user.id}:${emoji}`,
        user,
        emoji,
      });
    }
  }
  return rows;
}

function normalizeReactionGroups(payload: unknown): ChatMessageReactionGroup[] {
  if (Array.isArray(payload)) return payload as ChatMessageReactionGroup[];
  if (payload && typeof payload === "object" && Array.isArray((payload as { data?: unknown }).data)) {
    return (payload as { data: ChatMessageReactionGroup[] }).data;
  }
  return [];
}

const ChatMessageReactionsModal: React.FC<ChatMessageReactionsModalProps> = ({
  isOpen,
  onClose,
  reactionsEndpoint,
  onUserClick,
}) => {
  const [rows, setRows] = useState<ChatMessageReactionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;

    void apiClient
      .get<unknown>(reactionsEndpoint)
      .then((payload) => {
        if (cancelled) return;
        setRows(flattenReactionRows(normalizeReactionGroups(payload)));
        setError(null);
      })
      .catch(() => {
        if (cancelled) return;
        setRows([]);
        setError("Could not load reactions");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, reactionsEndpoint]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[12000] flex items-end justify-center bg-black/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[70vh] w-full flex-col overflow-hidden rounded-t-2xl bg-surface shadow-[0_20px_56px_rgba(11,20,26,0.22)] sm:w-[400px] sm:rounded-2xl"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="chat-message-reactions-title"
      >
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
          <div className="min-w-0">
            <h2
              id="chat-message-reactions-title"
              className="text-[16px] font-semibold text-content"
            >
              Reactions
            </h2>
            <p className="text-[12px] text-content-secondary">
              {loading ? "Loading..." : `${rows.length} ${rows.length === 1 ? "person" : "people"}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-content-tertiary transition-colors hover:bg-surface-hover hover:text-content"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex justify-center py-10">
              <div className="h-5 w-5 animate-spin rounded-full border-2 border-border border-t-orange-500" />
            </div>
          ) : error ? (
            <div className="px-4 py-10 text-center text-sm text-content-secondary">{error}</div>
          ) : rows.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-content-secondary">
              No reactions yet
            </div>
          ) : (
            rows.map((row) => {
              const displayName = row.user.full_name || row.user.username || "User";
              return (
                <button
                  key={row.key}
                  type="button"
                  className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-hover"
                  onClick={() => {
                    if (row.user.id && onUserClick) onUserClick(row.user.id);
                    onClose();
                  }}
                >
                  {row.user.avatar_url ? (
                    <img
                      src={row.user.avatar_url}
                      alt={displayName}
                      className="h-10 w-10 rounded-full object-cover"
                    />
                  ) : (
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-surface-secondary">
                      <span className="text-sm font-semibold text-content-secondary">
                        {displayName.charAt(0).toUpperCase()}
                      </span>
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[15px] font-semibold text-content">
                      {displayName}
                    </div>
                    {row.user.username ? (
                      <div className="truncate text-[13px] text-content-secondary">
                        @{row.user.username}
                      </div>
                    ) : null}
                  </div>
                  <span
                    className="noto-color-emoji-regular shrink-0 text-[22px] leading-none"
                    aria-label={`Reacted with ${row.emoji}`}
                    title={`Reacted with ${row.emoji}`}
                  >
                    {row.emoji}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

export default ChatMessageReactionsModal;
