"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  Image as ImageIcon,
  MessageCircle,
  RefreshCw,
  Sparkles,
  X,
} from "@/shared/icons";
import {
  BUBBLE_COLOR_PRESETS,
  CHAT_THEMES,
  contrastingTextColor,
  type ChatThemePreferences,
} from "./chatThemeConfig";
import { useChatTheme } from "./ChatThemeProvider";
import { ChatThemePreview } from "./ChatThemePreview";
import { WallpaperPicker } from "./WallpaperPicker";

type PanelView = "main" | "themes" | "wallpaper" | "bubble";

type ChatThemeScreenProps = {
  isOpen: boolean;
  onClose: () => void;
};

function ThemeThumb({
  prefs,
  selected,
  label,
  onClick,
}: {
  prefs: ChatThemePreferences;
  selected: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      aria-label={label}
      className={`relative h-[112px] w-[84px] shrink-0 overflow-hidden rounded-2xl transition duration-200 ${
        selected
          ? "ring-[3px] ring-content ring-offset-2 ring-offset-surface"
          : "ring-1 ring-border hover:ring-content/35"
      }`}
    >
      <ChatThemePreview preferences={prefs} variant="thumb" />
      {selected ? (
        <span className="absolute bottom-1.5 left-1/2 z-[2] flex h-5 w-5 -translate-x-1/2 items-center justify-center rounded-full bg-content text-surface shadow">
          <Check className="h-3 w-3" strokeWidth={3} aria-hidden />
        </span>
      ) : null}
    </button>
  );
}

function ColorSwatch({
  color,
  selected,
  onClick,
  label,
}: {
  color: string;
  selected: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      aria-label={label}
      className={`relative h-10 w-10 rounded-full transition ${
        selected
          ? "ring-2 ring-content ring-offset-2 ring-offset-surface"
          : "ring-1 ring-black/10 hover:scale-105"
      }`}
      style={{ backgroundColor: color }}
    >
      {selected ? (
        <Check
          className="absolute inset-0 m-auto h-4 w-4"
          style={{ color: contrastingTextColor(color) }}
          strokeWidth={3}
          aria-hidden
        />
      ) : null}
    </button>
  );
}

export function ChatThemeScreen({ isOpen, onClose }: ChatThemeScreenProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<PanelView>("main");
  const [bubbleTarget, setBubbleTarget] = useState<"outgoing" | "incoming">(
    "outgoing"
  );
  const {
    preferences,
    selectTheme,
    setOutgoingBubble,
    setIncomingBubble,
    setWallpaperId,
    setCustomWallpaperFromFile,
    clearCustomWallpaper,
    setDoodlesEnabled,
    resetToDefault,
    uploadingWallpaper,
  } = useChatTheme();

  useEffect(() => {
    if (!isOpen) return;
    setView("main");
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const frame = window.requestAnimationFrame(() => {
      dialogRef.current?.focus();
    });
    return () => {
      window.cancelAnimationFrame(frame);
      document.body.style.overflow = prev;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (view !== "main") {
          setView("main");
          return;
        }
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose, view]);

  const featuredThemes = useMemo(() => CHAT_THEMES.slice(0, 8), []);

  if (!isOpen) return null;

  const title =
    view === "themes"
      ? "All themes"
      : view === "wallpaper"
        ? "Wallpaper"
        : view === "bubble"
          ? "Chat bubble"
          : "Chat theme";

  return (
    <div
      className="absolute inset-0 z-[100] flex justify-end bg-black/35 backdrop-blur-[1px] animate-[chatFadeIn_160ms_ease-out]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="flex h-full w-full max-w-[26rem] flex-col bg-surface shadow-[-8px_0_28px_rgba(11,20,26,0.16)] outline-none animate-[chatSlideInRight_220ms_ease-out] sm:border-l sm:border-border"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center gap-1 border-b border-border px-2 py-2">
          <button
            type="button"
            onClick={() => {
              if (view !== "main") {
                setView("main");
                return;
              }
              onClose();
            }}
            className="flex h-10 w-10 items-center justify-center rounded-full text-content-secondary transition hover:bg-surface-hover hover:text-content"
            aria-label={view === "main" ? "Close" : "Back"}
          >
            {view === "main" ? (
              <X className="h-5 w-5" />
            ) : (
              <ArrowLeft className="h-5 w-5" />
            )}
          </button>
          <h2
            id={titleId}
            className="min-w-0 flex-1 truncate text-[17px] font-semibold text-content"
          >
            {title}
          </h2>
          {view === "main" ? (
            <button
              type="button"
              onClick={resetToDefault}
              className="flex h-10 w-10 items-center justify-center rounded-full text-content-secondary transition hover:bg-surface-hover hover:text-content"
              aria-label="Reset to default theme"
              title="Reset to default"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {view === "main" ? (
            <div className="space-y-5 p-4 pb-8">
              {/* Live preview */}
              <ChatThemePreview
                preferences={preferences}
                className="h-[200px] shadow-sm ring-1 ring-border transition-[background,background-image] duration-300"
              />

              {/* Themes strip */}
              <section>
                <div className="mb-2 flex items-end justify-between gap-2">
                  <div>
                    <h3 className="text-[15px] font-semibold text-content">
                      Themes
                    </h3>
                    <p className="text-[12px] text-content-secondary">
                      Chat color and wallpaper both change.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setView("themes")}
                    className="shrink-0 rounded-full border border-border px-3 py-1 text-[12px] font-medium text-content-secondary transition hover:bg-surface-hover hover:text-content"
                  >
                    See all
                  </button>
                </div>
                <div className="flex gap-2.5 overflow-x-auto pb-1 scrollbar-thin">
                  {featuredThemes.map((theme) => (
                    <ThemeThumb
                      key={theme.id}
                      label={theme.label}
                      selected={preferences.themeId === theme.id}
                      prefs={{
                        themeId: theme.id,
                        outgoingBubble: theme.outgoingBubble,
                        incomingBubble: theme.incomingBubble,
                        wallpaperId: theme.wallpaperId,
                        doodlesEnabled: preferences.doodlesEnabled,
                      }}
                      onClick={() => selectTheme(theme.id)}
                    />
                  ))}
                </div>
              </section>

              {/* Doodles toggle */}
              <button
                type="button"
                onClick={() => setDoodlesEnabled(!preferences.doodlesEnabled)}
                className="flex w-full items-center gap-3 rounded-xl border border-border bg-surface px-3 py-3 text-left transition hover:bg-surface-hover"
                aria-pressed={preferences.doodlesEnabled}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-orange-50 text-orange-500 dark:bg-orange-500/15">
                  <Sparkles className="h-5 w-5" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14.5px] font-medium text-content">
                    CribsTalk doodles
                  </span>
                  <span className="block text-[12px] text-content-secondary">
                    Soft pattern over your wallpaper
                  </span>
                </span>
                <span
                  className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                    preferences.doodlesEnabled
                      ? "bg-orange-500"
                      : "bg-border"
                  }`}
                >
                  <span
                    className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                      preferences.doodlesEnabled
                        ? "translate-x-[22px]"
                        : "translate-x-0.5"
                    }`}
                  />
                </span>
              </button>

              {/* Customize */}
              <section>
                <h3 className="mb-2 text-[15px] font-semibold text-content">
                  Customize
                </h3>
                <div className="overflow-hidden rounded-xl border border-border">
                  <button
                    type="button"
                    onClick={() => {
                      setBubbleTarget("outgoing");
                      setView("bubble");
                    }}
                    className="flex w-full items-center gap-3 border-b border-border px-3 py-3 text-left transition hover:bg-surface-hover"
                  >
                    <MessageCircle
                      className="h-5 w-5 shrink-0 text-content-secondary"
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 text-[14.5px] font-medium text-content">
                      Chat bubble
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span
                        className="h-6 w-6 rounded-full ring-1 ring-black/10"
                        style={{
                          backgroundColor: preferences.incomingBubble,
                        }}
                        title="Incoming"
                      />
                      <span
                        className="h-6 w-6 rounded-full ring-1 ring-black/10"
                        style={{
                          backgroundColor: preferences.outgoingBubble,
                        }}
                        title="Outgoing"
                      />
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setView("wallpaper")}
                    className="flex w-full items-center gap-3 px-3 py-3 text-left transition hover:bg-surface-hover"
                  >
                    <ImageIcon
                      className="h-5 w-5 shrink-0 text-content-secondary"
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 text-[14.5px] font-medium text-content">
                      Wallpaper
                    </span>
                    <span
                      className="h-8 w-8 overflow-hidden rounded-lg ring-1 ring-border"
                      style={{
                        backgroundColor: "var(--chat-wallpaper-color, #f0f2f5)",
                        backgroundImage:
                          "var(--chat-wallpaper, none)",
                        backgroundSize: "cover",
                        backgroundPosition: "center",
                      }}
                    />
                  </button>
                </div>
              </section>

              <button
                type="button"
                onClick={onClose}
                className="w-full rounded-xl bg-orange-500 px-4 py-3 text-[15px] font-semibold text-white transition hover:bg-orange-600"
              >
                Done
              </button>
            </div>
          ) : null}

          {view === "themes" ? (
            <div className="p-4">
              <p className="mb-3 text-[12px] text-content-secondary">
                Pick a look — bubble color and wallpaper update together.
              </p>
              <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
                {CHAT_THEMES.map((theme) => (
                  <ThemeThumb
                    key={theme.id}
                    label={theme.label}
                    selected={preferences.themeId === theme.id}
                    prefs={{
                      themeId: theme.id,
                      outgoingBubble: theme.outgoingBubble,
                      incomingBubble: theme.incomingBubble,
                      wallpaperId: theme.wallpaperId,
                      doodlesEnabled: preferences.doodlesEnabled,
                    }}
                    onClick={() => selectTheme(theme.id)}
                  />
                ))}
              </div>
            </div>
          ) : null}

          {view === "wallpaper" ? (
            <div className="p-4">
              <WallpaperPicker
                selectedId={preferences.wallpaperId}
                customWallpaperDataUrl={preferences.customWallpaperDataUrl}
                uploading={uploadingWallpaper}
                onSelect={setWallpaperId}
                onUploadFile={setCustomWallpaperFromFile}
                onClearCustom={clearCustomWallpaper}
                onResetDefault={() => setWallpaperId("default-light")}
              />
            </div>
          ) : null}

          {view === "bubble" ? (
            <div className="space-y-5 p-4">
              <ChatThemePreview
                preferences={preferences}
                className="h-[160px] shadow-sm ring-1 ring-border"
              />

              <div className="flex gap-2 rounded-xl bg-surface-secondary p-1">
                <button
                  type="button"
                  onClick={() => setBubbleTarget("outgoing")}
                  className={`flex-1 rounded-lg px-3 py-2 text-[13px] font-medium transition ${
                    bubbleTarget === "outgoing"
                      ? "bg-surface text-content shadow-sm"
                      : "text-content-secondary"
                  }`}
                >
                  Outgoing
                </button>
                <button
                  type="button"
                  onClick={() => setBubbleTarget("incoming")}
                  className={`flex-1 rounded-lg px-3 py-2 text-[13px] font-medium transition ${
                    bubbleTarget === "incoming"
                      ? "bg-surface text-content shadow-sm"
                      : "text-content-secondary"
                  }`}
                >
                  Incoming
                </button>
              </div>

              <div>
                <p className="mb-2 text-[12px] text-content-secondary">
                  {bubbleTarget === "outgoing"
                    ? "Color for your messages"
                    : "Color for received messages"}
                </p>
                <div className="flex flex-wrap gap-2.5">
                  {BUBBLE_COLOR_PRESETS.map((color) => (
                    <ColorSwatch
                      key={`${bubbleTarget}-${color}`}
                      color={color}
                      label={`Set ${bubbleTarget} bubble to ${color}`}
                      selected={
                        bubbleTarget === "outgoing"
                          ? preferences.outgoingBubble.toLowerCase() ===
                            color.toLowerCase()
                          : preferences.incomingBubble.toLowerCase() ===
                            color.toLowerCase()
                      }
                      onClick={() => {
                        if (bubbleTarget === "outgoing") {
                          setOutgoingBubble(color);
                        } else {
                          setIncomingBubble(color);
                        }
                      }}
                    />
                  ))}
                </div>
              </div>

              <label className="block">
                <span className="mb-1.5 block text-[12px] font-medium text-content-secondary">
                  Custom hex
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={
                      bubbleTarget === "outgoing"
                        ? preferences.outgoingBubble
                        : preferences.incomingBubble
                    }
                    onChange={(e) => {
                      const hex = e.target.value;
                      if (bubbleTarget === "outgoing") setOutgoingBubble(hex);
                      else setIncomingBubble(hex);
                    }}
                    className="h-10 w-12 cursor-pointer rounded-lg border border-border bg-surface p-1"
                    aria-label="Custom bubble color"
                  />
                  <input
                    type="text"
                    value={
                      bubbleTarget === "outgoing"
                        ? preferences.outgoingBubble
                        : preferences.incomingBubble
                    }
                    onChange={(e) => {
                      const hex = e.target.value.trim();
                      if (!/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(hex)) {
                        return;
                      }
                      if (bubbleTarget === "outgoing") setOutgoingBubble(hex);
                      else setIncomingBubble(hex);
                    }}
                    className="min-w-0 flex-1 rounded-xl border border-border bg-surface px-3 py-2.5 font-mono text-[13px] text-content outline-none focus:border-orange-400"
                    spellCheck={false}
                  />
                </div>
              </label>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export default ChatThemeScreen;
