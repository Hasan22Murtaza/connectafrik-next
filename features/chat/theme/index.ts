export {
  BUBBLE_COLOR_PRESETS,
  CHAT_DOODLE_PATTERN,
  CHAT_THEME_STORAGE_KEY,
  CHAT_THEMES,
  CHAT_WALLPAPERS,
  CUSTOM_WALLPAPER_ID,
  DEFAULT_CHAT_THEME_PREFERENCES,
  buildChatThemeCssVars,
  contrastingMetaColor,
  contrastingTextColor,
  getThemeById,
  getWallpaperById,
  preferencesFromTheme,
  resolveWallpaperForPrefs,
  type ChatThemeDefinition,
  type ChatThemePreferences,
  type ChatWallpaper,
  type ResolvedChatThemeCssVars,
} from "./chatThemeConfig";

export {
  clearChatThemePreferences,
  loadChatThemePreferences,
  saveChatThemePreferences,
  sanitizeChatThemePreferences,
} from "./chatThemeStorage";

export {
  ChatThemeProvider,
  useChatTheme,
  useChatThemeOptional,
} from "./ChatThemeProvider";

export { ChatThemePreview } from "./ChatThemePreview";
export { ChatThemeScreen } from "./ChatThemeScreen";
export { WallpaperPicker } from "./WallpaperPicker";
export { compressWallpaperFile } from "./chatWallpaperUpload";
