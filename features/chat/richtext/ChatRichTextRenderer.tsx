"use client";

import React, { useMemo } from "react";
import { markdownToHtml, stripMarkdown } from "./markdown";

interface ChatRichTextRendererProps {
  content: string;
  isOwnMessage?: boolean;
  className?: string;
  /** Truncate long messages for preview */
  maxChars?: number;
  expanded?: boolean;
  onToggleExpand?: () => void;
  inheritColor?: boolean;
  contentClassName?: string;
}

const ChatRichTextRenderer: React.FC<ChatRichTextRendererProps> = ({
  content,
  isOwnMessage = false,
  className = "",
  maxChars,
  expanded = true,
  onToggleExpand,
  inheritColor = false,
  contentClassName,
}) => {
  const plain = stripMarkdown(content || "");
  const shouldTruncate = Boolean(maxChars && plain.length > maxChars && !expanded);

  const displayMd = useMemo(() => {
    if (!shouldTruncate || !maxChars) return content || "";
    // Soft truncate on raw md (display-side only)
    let cut = content.slice(0, maxChars);
    const lastBreak = Math.max(cut.lastIndexOf("\n"), cut.lastIndexOf(" "));
    if (lastBreak > maxChars * 0.5) cut = cut.slice(0, lastBreak);
    return cut + "…";
  }, [content, shouldTruncate, maxChars]);

  const html = useMemo(() => markdownToHtml(displayMd), [displayMd]);

  if (!content?.trim()) return null;

  return (
    <div className={`chat-rt-body ${isOwnMessage ? "chat-rt-own" : ""} ${className}`}>
      <div
        className={`chat-rt-content chat-msg-text break-words inline leading-[1.45] ${
          inheritColor ? "" : isOwnMessage ? "text-[#292524] dark:text-white" : "text-content"
        } ${contentClassName ?? "text-[14px] sm:text-[14.5px]"}`}
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {maxChars && plain.length > maxChars && onToggleExpand ? (
        <button
          type="button"
          onClick={onToggleExpand}
          className={`inline ml-1 text-[12px] font-medium hover:underline ${
            isOwnMessage
              ? "text-gray-100 hover:text-gray-200"
              : "text-orange-500 hover:text-orange-500"
          }`}
        >
          {expanded ? "Read less" : "Read more"}
        </button>
      ) : null}
    </div>
  );
};

export default ChatRichTextRenderer;
