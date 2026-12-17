"use client";

import React from "react";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";

export type ChatActionConfirmation = "clear" | "block" | "unblock" | "delete";

interface ChatActionConfirmationDialogProps {
  action: ChatActionConfirmation | null;
  contactName: string;
  onCancel: () => void;
  onConfirm: (action: ChatActionConfirmation) => void;
}

export function ChatActionConfirmationDialog({
  action,
  contactName,
  onCancel,
  onConfirm,
}: ChatActionConfirmationDialogProps) {
  if (!action) return null;

  const content: Record<ChatActionConfirmation, { title: string; message: string }> = {
    clear: {
      title: "Clear chat?",
      message:
        "Are you sure you want to clear all messages in this chat? This will only clear them for you.",
    },
    block: {
      title: "Block contact?",
      message: `Block ${contactName}? They will not be able to call or message you in this chat.`,
    },
    unblock: {
      title: "Unblock contact?",
      message: `Unblock ${contactName}? They will be able to call and message you again.`,
    },
    delete: {
      title: "Delete chat?",
      message:
        "Delete this chat? It will be removed from your chats list and your message history will be cleared. The other person will not be affected.",
    },
  };
  const { title, message } = content[action];

  return (
    <ConfirmDialog
      open
      title={title}
      message={message}
      confirmLabel="Yes"
      cancelLabel="No"
      variant="danger"
      onConfirm={() => onConfirm(action)}
      onCancel={onCancel}
    />
  );
}
