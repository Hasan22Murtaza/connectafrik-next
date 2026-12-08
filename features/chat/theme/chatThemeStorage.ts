/**
 * Device-local chat theme persistence.
 *
 * CribsTalk runs as Next.js + Capacitor (web), so preferences use
 * `localStorage` — the browser equivalent of React Native AsyncStorage.
 * Values never sync to Supabase / account / other devices.
 */

import {
  CHAT_THEME_STORAGE_KEY,
  CUSTOM_WALLPAPER_ID,
  DEFAULT_CHAT_THEME_PREFERENCES,
  getThemeById,
  getWallpaperById,
  type ChatThemePreferences,
} from "./chatThemeConfig";

function isHexColor(value: unknown): value is string {
  return typeof value === "string" && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value);
}

function isDataUrlImage(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.startsWith("data:image/") &&
    value.includes(";base64,") &&
    value.length < 2_500_000
  );
}

export function sanitizeChatThemePreferences(
  raw: unknown
): ChatThemePreferences {
  const base = { ...DEFAULT_CHAT_THEME_PREFERENCES };
  if (!raw || typeof raw !== "object") return base;

  const obj = raw as Record<string, unknown>;
  const themeId =
    typeof obj.themeId === "string" &&
    (obj.themeId === "custom" || getThemeById(obj.themeId))
      ? obj.themeId
      : base.themeId;

  const outgoingBubble = isHexColor(obj.outgoingBubble)
    ? obj.outgoingBubble
    : base.outgoingBubble;
  const incomingBubble = isHexColor(obj.incomingBubble)
    ? obj.incomingBubble
    : base.incomingBubble;

  const customWallpaperDataUrl = isDataUrlImage(obj.customWallpaperDataUrl)
    ? obj.customWallpaperDataUrl
    : null;

  let wallpaperId = base.wallpaperId;
  if (typeof obj.wallpaperId === "string") {
    if (obj.wallpaperId === CUSTOM_WALLPAPER_ID && customWallpaperDataUrl) {
      wallpaperId = CUSTOM_WALLPAPER_ID;
    } else if (getWallpaperById(obj.wallpaperId)) {
      wallpaperId = obj.wallpaperId;
    }
  }

  const doodlesEnabled = Boolean(obj.doodlesEnabled);

  return {
    themeId,
    outgoingBubble,
    incomingBubble,
    wallpaperId,
    doodlesEnabled,
    customWallpaperDataUrl,
  };
}

export function loadChatThemePreferences(): ChatThemePreferences {
  if (typeof window === "undefined") {
    return { ...DEFAULT_CHAT_THEME_PREFERENCES };
  }
  try {
    const raw = window.localStorage.getItem(CHAT_THEME_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CHAT_THEME_PREFERENCES };
    return sanitizeChatThemePreferences(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_CHAT_THEME_PREFERENCES };
  }
}

export function saveChatThemePreferences(prefs: ChatThemePreferences): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      CHAT_THEME_STORAGE_KEY,
      JSON.stringify(sanitizeChatThemePreferences(prefs))
    );
  } catch {
    // Quota / private mode — try again without custom wallpaper payload.
    try {
      const slim = sanitizeChatThemePreferences({
        ...prefs,
        wallpaperId:
          prefs.wallpaperId === CUSTOM_WALLPAPER_ID
            ? DEFAULT_CHAT_THEME_PREFERENCES.wallpaperId
            : prefs.wallpaperId,
        customWallpaperDataUrl: null,
      });
      window.localStorage.setItem(CHAT_THEME_STORAGE_KEY, JSON.stringify(slim));
    } catch {
      // ignore
    }
  }
}

export function clearChatThemePreferences(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(CHAT_THEME_STORAGE_KEY);
  } catch {
    // ignore
  }
}
