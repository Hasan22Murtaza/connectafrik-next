"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  BUBBLE_COLOR_PRESETS,
  buildChatThemeCssVars,
  CUSTOM_WALLPAPER_ID,
  DEFAULT_CHAT_THEME_PREFERENCES,
  getThemeById,
  preferencesFromTheme,
  type ChatThemePreferences,
  type ResolvedChatThemeCssVars,
} from "./chatThemeConfig";
import {
  clearChatThemePreferences,
  loadChatThemePreferences,
  saveChatThemePreferences,
} from "./chatThemeStorage";
import { compressWallpaperFile } from "./chatWallpaperUpload";

type ChatThemeContextValue = {
  preferences: ChatThemePreferences;
  cssVars: ResolvedChatThemeCssVars;
  /** Apply a preset theme (bubble + wallpaper). */
  selectTheme: (themeId: string) => void;
  setOutgoingBubble: (hex: string) => void;
  setIncomingBubble: (hex: string) => void;
  setWallpaperId: (wallpaperId: string) => void;
  /** Compress + store a user photo as the chat wallpaper (device-local). */
  setCustomWallpaperFromFile: (file: File) => Promise<{ ok: boolean; error?: string }>;
  clearCustomWallpaper: () => void;
  setDoodlesEnabled: (enabled: boolean) => void;
  /** Persist current draft (already auto-saved; exposed for Apply UX). */
  applyPreferences: (prefs?: ChatThemePreferences) => void;
  resetToDefault: () => void;
  bubbleColorPresets: readonly string[];
  hydrated: boolean;
  uploadingWallpaper: boolean;
};

const ChatThemeContext = createContext<ChatThemeContextValue | null>(null);

export function ChatThemeProvider({ children }: { children: React.ReactNode }) {
  const [preferences, setPreferences] = useState<ChatThemePreferences>(
    DEFAULT_CHAT_THEME_PREFERENCES
  );
  const [hydrated, setHydrated] = useState(false);
  const [uploadingWallpaper, setUploadingWallpaper] = useState(false);

  useEffect(() => {
    setPreferences(loadChatThemePreferences());
    setHydrated(true);
  }, []);

  const persist = useCallback((next: ChatThemePreferences) => {
    setPreferences(next);
    saveChatThemePreferences(next);
  }, []);

  const selectTheme = useCallback(
    (themeId: string) => {
      const theme = getThemeById(themeId);
      if (!theme) return;
      persist({
        ...preferencesFromTheme(theme),
        doodlesEnabled: preferences.doodlesEnabled,
        // Keep custom photo on device even if a preset wallpaper is selected
        customWallpaperDataUrl: preferences.customWallpaperDataUrl ?? null,
      });
    },
    [persist, preferences.doodlesEnabled, preferences.customWallpaperDataUrl]
  );

  const setOutgoingBubble = useCallback(
    (hex: string) => {
      persist({
        ...preferences,
        themeId: "custom",
        outgoingBubble: hex,
      });
    },
    [persist, preferences]
  );

  const setIncomingBubble = useCallback(
    (hex: string) => {
      persist({
        ...preferences,
        themeId: "custom",
        incomingBubble: hex,
      });
    },
    [persist, preferences]
  );

  const setWallpaperId = useCallback(
    (wallpaperId: string) => {
      persist({
        ...preferences,
        themeId: "custom",
        wallpaperId,
      });
    },
    [persist, preferences]
  );

  const setCustomWallpaperFromFile = useCallback(
    async (file: File) => {
      setUploadingWallpaper(true);
      try {
        const result = await compressWallpaperFile(file);
        if (!result.ok) {
          return { ok: false, error: result.error };
        }
        persist({
          ...preferences,
          themeId: "custom",
          wallpaperId: CUSTOM_WALLPAPER_ID,
          customWallpaperDataUrl: result.dataUrl,
        });
        return { ok: true };
      } finally {
        setUploadingWallpaper(false);
      }
    },
    [persist, preferences]
  );

  const clearCustomWallpaper = useCallback(() => {
    const nextId =
      preferences.wallpaperId === CUSTOM_WALLPAPER_ID
        ? DEFAULT_CHAT_THEME_PREFERENCES.wallpaperId
        : preferences.wallpaperId;
    persist({
      ...preferences,
      themeId: "custom",
      wallpaperId: nextId,
      customWallpaperDataUrl: null,
    });
  }, [persist, preferences]);

  const setDoodlesEnabled = useCallback(
    (enabled: boolean) => {
      persist({
        ...preferences,
        doodlesEnabled: enabled,
      });
    },
    [persist, preferences]
  );

  const applyPreferences = useCallback(
    (prefs?: ChatThemePreferences) => {
      persist(prefs ?? preferences);
    },
    [persist, preferences]
  );

  const resetToDefault = useCallback(() => {
    clearChatThemePreferences();
    setPreferences({ ...DEFAULT_CHAT_THEME_PREFERENCES });
  }, []);

  const cssVars = useMemo(
    () => buildChatThemeCssVars(preferences),
    [preferences]
  );

  const value = useMemo<ChatThemeContextValue>(
    () => ({
      preferences,
      cssVars,
      selectTheme,
      setOutgoingBubble,
      setIncomingBubble,
      setWallpaperId,
      setCustomWallpaperFromFile,
      clearCustomWallpaper,
      setDoodlesEnabled,
      applyPreferences,
      resetToDefault,
      bubbleColorPresets: BUBBLE_COLOR_PRESETS,
      hydrated,
      uploadingWallpaper,
    }),
    [
      preferences,
      cssVars,
      selectTheme,
      setOutgoingBubble,
      setIncomingBubble,
      setWallpaperId,
      setCustomWallpaperFromFile,
      clearCustomWallpaper,
      setDoodlesEnabled,
      applyPreferences,
      resetToDefault,
      hydrated,
      uploadingWallpaper,
    ]
  );

  return (
    <ChatThemeContext.Provider value={value}>
      {children}
    </ChatThemeContext.Provider>
  );
}

export function useChatTheme(): ChatThemeContextValue {
  const ctx = useContext(ChatThemeContext);
  if (!ctx) {
    throw new Error("useChatTheme must be used within ChatThemeProvider");
  }
  return ctx;
}

/** Safe hook for components that may render outside the provider (falls back to defaults). */
export function useChatThemeOptional(): ChatThemeContextValue | null {
  return useContext(ChatThemeContext);
}
