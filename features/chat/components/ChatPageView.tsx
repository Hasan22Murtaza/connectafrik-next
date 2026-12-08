"use client";

import React, { useCallback, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useProductionChat } from "@/contexts/ProductionChatContext";
import ChatCloseView from "@/features/chat/components/ChatCloseView";
import ChatWindow from "@/features/chat/components/ChatWindow";
import ChatSidebar from "@/features/chat/components/ChatSidebar";
import { CH } from "@/features/chat/constants/chatLayout";
import type { ChatThread } from "@/features/chat/services/supabaseMessagingService";

interface ChatPageViewProps {
  selectedThreadId?: string;
}

export default function ChatPageView({ selectedThreadId }: ChatPageViewProps) {
  const router = useRouter();
  const { openThread, closeThread } = useProductionChat();
  const sidebarSearchRef = useRef<HTMLInputElement>(null);
  const previousThreadIdRef = useRef<string | undefined>(undefined);
  const openThreadRef = useRef(openThread);
  const closeThreadRef = useRef(closeThread);

  useEffect(() => {
    openThreadRef.current = openThread;
    closeThreadRef.current = closeThread;
  }, [openThread, closeThread]);

  const focusSidebarSearch = useCallback(() => {
    sidebarSearchRef.current?.focus();
    sidebarSearchRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, []);

  useEffect(() => {
    const previous = previousThreadIdRef.current;
    if (previous && previous !== selectedThreadId) {
      closeThreadRef.current(previous);
    }
    previousThreadIdRef.current = selectedThreadId;
    if (!selectedThreadId) return;
    openThreadRef.current(selectedThreadId);
  }, [selectedThreadId]);

  const openOnPage = useCallback(
    (threadId: string, seedThread?: ChatThread) => {
      openThread(threadId, seedThread ?? null);
      router.push(`/chat/${encodeURIComponent(threadId)}`);
    },
    [openThread, router]
  );

  return (
    <div className={CH.pageShell}>
      <ChatSidebar
        selectedThreadId={selectedThreadId}
        onOpenThread={openOnPage}
        searchInputRef={sidebarSearchRef}
      />

      <main
        className={`min-w-0 flex-1  ${
          selectedThreadId ? "flex" : "hidden sm:flex"
        }`}
      >
        {selectedThreadId ? (
          <ChatWindow threadId={selectedThreadId} variant="page" />
        ) : (
          <ChatCloseView onFocusSearch={focusSidebarSearch} />
        )}
      </main>
    </div>
  );
}
