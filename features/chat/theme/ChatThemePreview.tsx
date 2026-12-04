"use client";

import React from "react";
import {
  buildChatThemeCssVars,
  CHAT_DOODLE_PATTERN,
  contrastingTextColor,
  type ChatThemePreferences,
} from "./chatThemeConfig";

type ChatThemePreviewProps = {
  preferences: ChatThemePreferences;
  className?: string;
  /** Compact card used inside theme thumbnails */
  variant?: "live" | "thumb";
};

function PreviewBubble({
  side,
  color,
  children,
  compact,
}: {
  side: "in" | "out";
  color: string;
  children: React.ReactNode;
  compact?: boolean;
}) {
  const text = contrastingTextColor(color);
  return (
    <div
      className={`max-w-[78%] shadow-sm ${
        side === "out" ? "ml-auto rounded-[14px] rounded-tr-sm" : "mr-auto rounded-[14px] rounded-tl-sm"
      } ${compact ? "px-2 py-1 text-[9px] leading-tight" : "px-2.5 py-1.5 text-[12px] leading-snug"}`}
      style={{ backgroundColor: color, color: text }}
    >
      {children}
    </div>
  );
}

export function ChatThemePreview({
  preferences,
  className = "",
  variant = "live",
}: ChatThemePreviewProps) {
  const vars = buildChatThemeCssVars(preferences);
  const isThumb = variant === "thumb";

  return (
    <div
      className={`relative overflow-hidden ${
        isThumb ? "h-full w-full" : "min-h-[220px] rounded-xl"
      } ${className}`}
      style={
        {
          ...vars,
          backgroundColor: String(
            vars["--chat-wallpaper-color"] || "#e8e8e8"
          ),
          backgroundImage:
            vars["--chat-wallpaper"] === "none"
              ? undefined
              : String(vars["--chat-wallpaper"]),
          backgroundSize: String(vars["--chat-wallpaper-size"] || "cover"),
          backgroundPosition: "center",
          backgroundRepeat: "no-repeat",
        } as React.CSSProperties
      }
      aria-hidden={isThumb}
    >
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={{
          opacity: preferences.doodlesEnabled ? 1 : 0,
          backgroundImage: CHAT_DOODLE_PATTERN,
          backgroundSize: "120px 120px",
        }}
      />

      <div
        className={`relative z-[1] flex h-full flex-col justify-end gap-1.5 ${
          isThumb ? "p-1.5" : "gap-2 p-3 sm:p-4"
        }`}
      >
        <PreviewBubble
          side="in"
          color={preferences.incomingBubble}
          compact={isThumb}
        >
          {isThumb ? "Hi" : "Hey! How are you?"}
        </PreviewBubble>
        <PreviewBubble
          side="out"
          color={preferences.outgoingBubble}
          compact={isThumb}
        >
          {isThumb ? "Ok" : "Doing great — love this look!"}
        </PreviewBubble>
        {!isThumb ? (
          <PreviewBubble side="in" color={preferences.incomingBubble}>
            Perfect, theme applied ✨
          </PreviewBubble>
        ) : null}
      </div>
    </div>
  );
}

export default ChatThemePreview;
