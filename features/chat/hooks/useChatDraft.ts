"use client";

import { useCallback, useSyncExternalStore } from "react";

const STORAGE_KEY = "cribstalk.chat.messageDrafts.v1";
const DRAFT_CHANGE_EVENT = "cribstalk:chat-draft-change";
type DraftStore = Record<string, string>;

let draftStore: DraftStore | null = null;
let storageListenerAttached = false;
let storageFailureReported = false;
const subscribers = new Map<string, Set<() => void>>();

function readDraftStore(): DraftStore {
  if (draftStore) return draftStore;
  if (typeof window === "undefined") return {};

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      draftStore = {};
      return draftStore;
    }

    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      throw new Error("Stored chat drafts have an invalid format");
    }

    draftStore = Object.fromEntries(
      Object.entries(parsed).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string"
      )
    );
    return draftStore;
  } catch (error) {
    console.error("Could not read saved chat drafts", error);
    draftStore = {};
    return draftStore;
  }
}

function notifySubscribers(key?: string) {
  const targets = key ? [subscribers.get(key)] : Array.from(subscribers.values());
  targets.forEach((listeners) => listeners?.forEach((listener) => listener()));
}

function handleStorageChange(event: StorageEvent) {
  if (event.key !== STORAGE_KEY) return;
  draftStore = null;
  readDraftStore();
  notifySubscribers();
}

function handleDraftChange(event: Event) {
  const detail = (event as CustomEvent<{ key?: unknown; value?: unknown }>).detail;
  if (
    !detail ||
    typeof detail.key !== "string" ||
    typeof detail.value !== "string"
  ) {
    return;
  }

  draftStore = null;
  const store = readDraftStore();
  if (detail.value.trim()) {
    store[detail.key] = detail.value;
  } else {
    delete store[detail.key];
  }
  draftStore = store;
  notifySubscribers(detail.key);
}

function subscribe(key: string, listener: () => void) {
  let listeners = subscribers.get(key);
  if (!listeners) {
    listeners = new Set();
    subscribers.set(key, listeners);
  }
  listeners.add(listener);

  if (!storageListenerAttached && typeof window !== "undefined") {
    window.addEventListener("storage", handleStorageChange);
    window.addEventListener(DRAFT_CHANGE_EVENT, handleDraftChange);
    storageListenerAttached = true;
  }

  return () => {
    listeners?.delete(listener);
    if (listeners?.size === 0) subscribers.delete(key);
    if (subscribers.size === 0 && storageListenerAttached) {
      window.removeEventListener("storage", handleStorageChange);
      window.removeEventListener(DRAFT_CHANGE_EVENT, handleDraftChange);
      storageListenerAttached = false;
    }
  };
}

function makeDraftKey(userId: string, threadId: string) {
  return `${userId}:${threadId}`;
}

export function useChatDraft(threadId: string, userId?: string | null) {
  const key = userId && threadId ? makeDraftKey(userId, threadId) : null;
  const subscribeToDraft = useCallback(
    (listener: () => void) => (key ? subscribe(key, listener) : () => {}),
    [key]
  );
  const getDraftSnapshot = useCallback(
    () => (key ? readDraftStore()[key] || "" : ""),
    [key]
  );
  const draft = useSyncExternalStore(subscribeToDraft, getDraftSnapshot, () => "");

  const saveDraft = useCallback(
    (value: string) => {
      if (!key) return;
      const store = readDraftStore();
      if (value.trim()) {
        store[key] = value;
      } else {
        delete store[key];
      }

      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
      } catch (error) {
        if (!storageFailureReported) {
          console.error("Could not save chat draft", error);
          storageFailureReported = true;
        }
      }
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent(DRAFT_CHANGE_EVENT, {
            detail: { key, value },
          })
        );
      } else {
        notifySubscribers(key);
      }
    },
    [key]
  );

  const clearDraftIfMatches = useCallback(
    (expectedValue: string) => {
      if (!key || readDraftStore()[key] !== expectedValue) return;
      saveDraft("");
    },
    [key, saveDraft]
  );

  return [draft, saveDraft, clearDraftIfMatches] as const;
}
