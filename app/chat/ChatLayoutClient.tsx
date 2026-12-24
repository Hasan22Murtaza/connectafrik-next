"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import ChatPageView from "@/features/chat/components/ChatPageView";

export default function ChatLayoutClient({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const parts = pathname.split("/").filter(Boolean);
  const selectedThreadId =
    parts[0] === "chat" && parts[1] ? decodeURIComponent(parts[1]) : undefined;

  return (
    <div className="">
      <ChatPageView selectedThreadId={selectedThreadId} />
      {children}
    </div>
  );
}
