/**
 * Predefined CribsTalk chat themes (WhatsApp-inspired).
 * Colors + wallpaper ids only — no backend / account sync.
 */

export type ChatWallpaperKind = "solid" | "gradient" | "image";

export type ChatWallpaper = {
  id: string;
  label: string;
  kind: ChatWallpaperKind;
  /** CSS background-image / background-color value */
  value: string;
  /** Thumbnail swatch for pickers */
  preview: string;
};

export type ChatThemeDefinition = {
  id: string;
  label: string;
  /** Outgoing bubble fill */
  outgoingBubble: string;
  /** Incoming bubble fill */
  incomingBubble: string;
  wallpaperId: string;
  /** Optional: force light/dark-ish preview chrome */
  previewTone?: "light" | "dark";
};

export type ChatThemePreferences = {
  /** Selected preset theme id, or "custom" when user overrides */
  themeId: string;
  outgoingBubble: string;
  incomingBubble: string;
  wallpaperId: string;
  /** Subtle pattern overlay (CribsTalk doodles) */
  doodlesEnabled: boolean;
  /**
   * Device-local custom wallpaper (compressed data URL).
   * Used when wallpaperId === CUSTOM_WALLPAPER_ID.
   */
  customWallpaperDataUrl?: string | null;
};

export const CHAT_THEME_STORAGE_KEY = "cribstalk-chat-theme";
export const CUSTOM_WALLPAPER_ID = "custom";

/** Doodle SVG overlay (subtle line-art, brand-neutral) */
export const CHAT_DOODLE_PATTERN = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120' viewBox='0 0 120 120'>
    <g fill='none' stroke='%23000' stroke-opacity='0.07' stroke-width='1.2'>
      <circle cx='24' cy='28' r='6'/>
      <path d='M48 22c6 0 10 4 10 10s-4 10-10 10'/>
      <path d='M78 20l8 14H70z'/>
      <rect x='18' y='68' width='14' height='10' rx='2'/>
      <path d='M52 72c8-6 16-2 18 6'/>
      <circle cx='92' cy='78' r='5'/>
      <path d='M30 100c4-8 14-8 18 0'/>
      <path d='M70 98h18'/>
    </g>
  </svg>`
)}")`;

export const CHAT_WALLPAPERS: ChatWallpaper[] = [
  {
    id: "default-light",
    label: "Default",
    kind: "solid",
    value: "#ffffff",
    preview: "#ffffff",
  },
  {
    id: "default-dark",
    label: "Dark canvas",
    kind: "solid",
    value: "#0b0b0b",
    preview: "#0b0b0b",
  },
  {
    id: "soft-cream",
    label: "Soft cream",
    kind: "solid",
    value: "#f5ebe0",
    preview: "#f5ebe0",
  },
  {
    id: "mist",
    label: "Mist",
    kind: "solid",
    value: "#e8eef2",
    preview: "#e8eef2",
  },
  {
    id: "sage",
    label: "Sage",
    kind: "solid",
    value: "#dce8df",
    preview: "#dce8df",
  },
  {
    id: "lavender",
    label: "Lavender",
    kind: "solid",
    value: "#ebe4f5",
    preview: "#ebe4f5",
  },
  {
    id: "sunset-wash",
    label: "Sunset wash",
    kind: "gradient",
    value: "linear-gradient(160deg, #ffe8d6 0%, #ffd0e0 45%, #e8d4ff 100%)",
    preview: "linear-gradient(160deg, #ffe8d6, #e8d4ff)",
  },
  {
    id: "ocean-wash",
    label: "Ocean wash",
    kind: "gradient",
    value: "linear-gradient(160deg, #d4f1f9 0%, #c8e6ff 50%, #dce8ff 100%)",
    preview: "linear-gradient(160deg, #d4f1f9, #dce8ff)",
  },
  {
    id: "ember-wash",
    label: "Ember wash",
    kind: "gradient",
    value: "linear-gradient(160deg, #ffecd2 0%, #fcb69f 55%, #ff9a9e 100%)",
    preview: "linear-gradient(160deg, #ffecd2, #ff9a9e)",
  },
  {
    id: "night-glow",
    label: "Night glow",
    kind: "gradient",
    value: "linear-gradient(160deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%)",
    preview: "linear-gradient(160deg, #1a1a2e, #0f3460)",
  },
  {
    id: "peach-waves",
    label: "Peach waves",
    kind: "image",
    value: "url(/assets/chat-wallpapers/peach-waves.jpg)",
    preview: "url(/assets/chat-wallpapers/peach-waves.jpg)",
  },
  {
    id: "soft-lavender",
    label: "Soft lavender",
    kind: "image",
    value: "url(/assets/chat-wallpapers/soft-lavender.jpg)",
    preview: "url(/assets/chat-wallpapers/soft-lavender.jpg)",
  },
  {
    id: "mint-haze",
    label: "Mint haze",
    kind: "image",
    value: "url(/assets/chat-wallpapers/mint-haze.jpg)",
    preview: "url(/assets/chat-wallpapers/mint-haze.jpg)",
  },
  {
    id: "ocean-mist",
    label: "Ocean mist",
    kind: "image",
    value: "url(/assets/chat-wallpapers/ocean-mist.jpg)",
    preview: "url(/assets/chat-wallpapers/ocean-mist.jpg)",
  },
  {
    id: "coral-bloom",
    label: "Coral bloom",
    kind: "image",
    value: "url(/assets/chat-wallpapers/coral-bloom.jpg)",
    preview: "url(/assets/chat-wallpapers/coral-bloom.jpg)",
  },
  {
    id: "sunset-glow-photo",
    label: "Sunset glow",
    kind: "image",
    value: "url(/assets/chat-wallpapers/sunset-glow.jpg)",
    preview: "url(/assets/chat-wallpapers/sunset-glow.jpg)",
  },
  {
    id: "paper-doodle",
    label: "Paper doodle",
    kind: "image",
    value: "url(/assets/chat-wallpapers/paper-doodle.jpg)",
    preview: "url(/assets/chat-wallpapers/paper-doodle.jpg)",
  },
  {
    id: "night-aurora",
    label: "Night aurora",
    kind: "image",
    value: "url(/assets/chat-wallpapers/night-aurora.jpg)",
    preview: "url(/assets/chat-wallpapers/night-aurora.jpg)",
  },
  {
    id: "warm-sand",
    label: "Warm sand",
    kind: "image",
    value: "url(/assets/chat-wallpapers/warm-sand.jpg)",
    preview: "url(/assets/chat-wallpapers/warm-sand.jpg)",
  },
  {
    id: "soft-clouds",
    label: "Soft clouds",
    kind: "image",
    value: "url(/assets/chat-wallpapers/soft-clouds.jpg)",
    preview: "url(/assets/chat-wallpapers/soft-clouds.jpg)",
  },
  {
    id: "violet-mesh",
    label: "Violet mesh",
    kind: "image",
    value: "url(/assets/chat-wallpapers/violet-mesh.jpg)",
    preview: "url(/assets/chat-wallpapers/violet-mesh.jpg)",
  },
  {
    id: "leaf-light",
    label: "Leaf light",
    kind: "image",
    value: "url(/assets/chat-wallpapers/leaf-light.jpg)",
    preview: "url(/assets/chat-wallpapers/leaf-light.jpg)",
  },
];

export const CHAT_THEMES: ChatThemeDefinition[] = [
  {
    id: "cribstalk-default",
    label: "CribsTalk",
    outgoingBubble: "#FFF3E9",
    incomingBubble: "#ffffff",
    wallpaperId: "default-light",
    previewTone: "light",
  },
  {
    id: "peach-violet",
    label: "Peach violet",
    outgoingBubble: "#9B5DE5",
    incomingBubble: "#ffffff",
    wallpaperId: "peach-waves",
    previewTone: "light",
  },
  {
    id: "classic-green",
    label: "Classic green",
    outgoingBubble: "#D9FDD3",
    incomingBubble: "#ffffff",
    wallpaperId: "paper-doodle",
    previewTone: "light",
  },
  {
    id: "sky-blue",
    label: "Sky blue",
    outgoingBubble: "#53BDEB",
    incomingBubble: "#ffffff",
    wallpaperId: "soft-clouds",
    previewTone: "light",
  },
  {
    id: "indigo-clouds",
    label: "Indigo clouds",
    outgoingBubble: "#5B4B8A",
    incomingBubble: "#ffffff",
    wallpaperId: "violet-mesh",
    previewTone: "light",
  },
  {
    id: "magenta-bloom",
    label: "Magenta bloom",
    outgoingBubble: "#C2185B",
    incomingBubble: "#ffffff",
    wallpaperId: "coral-bloom",
    previewTone: "light",
  },
  {
    id: "coral-ember",
    label: "Coral ember",
    outgoingBubble: "#FF6B4A",
    incomingBubble: "#ffffff",
    wallpaperId: "warm-sand",
    previewTone: "light",
  },
  {
    id: "mint-fresh",
    label: "Mint fresh",
    outgoingBubble: "#1FAF7A",
    incomingBubble: "#ffffff",
    wallpaperId: "mint-haze",
    previewTone: "light",
  },
  {
    id: "ocean-deep",
    label: "Ocean deep",
    outgoingBubble: "#0EA5E9",
    incomingBubble: "#ffffff",
    wallpaperId: "ocean-mist",
    previewTone: "light",
  },
  {
    id: "sunset-glow",
    label: "Sunset glow",
    outgoingBubble: "#F97316",
    incomingBubble: "#ffffff",
    wallpaperId: "sunset-glow-photo",
    previewTone: "light",
  },
  {
    id: "lavender-soft",
    label: "Lavender soft",
    outgoingBubble: "#A78BFA",
    incomingBubble: "#ffffff",
    wallpaperId: "soft-lavender",
    previewTone: "light",
  },
  {
    id: "midnight",
    label: "Midnight",
    outgoingBubble: "#3b2a22",
    incomingBubble: "#1f1f1f",
    wallpaperId: "default-dark",
    previewTone: "dark",
  },
  {
    id: "night-neon",
    label: "Night neon",
    outgoingBubble: "#7C3AED",
    incomingBubble: "#1e293b",
    wallpaperId: "night-aurora",
    previewTone: "dark",
  },
  {
    id: "minimal-ink",
    label: "Minimal ink",
    outgoingBubble: "#111827",
    incomingBubble: "#f3f4f6",
    wallpaperId: "leaf-light",
    previewTone: "light",
  },
];

/** Curated bubble color chips for the color picker */
export const BUBBLE_COLOR_PRESETS = [
  "#FFF3E9",
  "#D9FDD3",
  "#53BDEB",
  "#9B5DE5",
  "#5B4B8A",
  "#C2185B",
  "#FF6B4A",
  "#F97316",
  "#1FAF7A",
  "#0EA5E9",
  "#A78BFA",
  "#7C3AED",
  "#3b2a22",
  "#111827",
  "#ffffff",
  "#1f1f1f",
] as const;

export const DEFAULT_CHAT_THEME_PREFERENCES: ChatThemePreferences = {
  themeId: "cribstalk-default",
  outgoingBubble: "#FFF3E9",
  incomingBubble: "#ffffff",
  wallpaperId: "default-light",
  doodlesEnabled: false,
  customWallpaperDataUrl: null,
};

export function getThemeById(id: string): ChatThemeDefinition | undefined {
  return CHAT_THEMES.find((t) => t.id === id);
}

export function getWallpaperById(id: string): ChatWallpaper | undefined {
  return CHAT_WALLPAPERS.find((w) => w.id === id);
}

export function resolveWallpaperForPrefs(
  prefs: Pick<ChatThemePreferences, "wallpaperId" | "customWallpaperDataUrl">
): ChatWallpaper | undefined {
  if (
    prefs.wallpaperId === CUSTOM_WALLPAPER_ID &&
    prefs.customWallpaperDataUrl
  ) {
    const css = `url("${prefs.customWallpaperDataUrl}")`;
    return {
      id: CUSTOM_WALLPAPER_ID,
      label: "Custom photo",
      kind: "image",
      value: css,
      preview: css,
    };
  }
  return getWallpaperById(prefs.wallpaperId);
}

export function preferencesFromTheme(theme: ChatThemeDefinition): ChatThemePreferences {
  return {
    themeId: theme.id,
    outgoingBubble: theme.outgoingBubble,
    incomingBubble: theme.incomingBubble,
    wallpaperId: theme.wallpaperId,
    doodlesEnabled: false,
    customWallpaperDataUrl: null,
  };
}

/** Relative luminance 0–1 (sRGB) */
export function relativeLuminance(hex: string): number {
  const raw = hex.replace("#", "").trim();
  const full =
    raw.length === 3
      ? raw
          .split("")
          .map((c) => c + c)
          .join("")
      : raw.padEnd(6, "0").slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  const lin = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastingTextColor(bgHex: string): string {
  return relativeLuminance(bgHex) > 0.45 ? "#111b21" : "#ffffff";
}

export function contrastingMetaColor(bgHex: string): string {
  return relativeLuminance(bgHex) > 0.45 ? "#667781" : "rgba(255,255,255,0.75)";
}

export function softBorderForBubble(bgHex: string): string {
  const lum = relativeLuminance(bgHex);
  if (lum > 0.85) return "rgba(0,0,0,0.08)";
  if (lum > 0.45) return "rgba(0,0,0,0.12)";
  return "rgba(255,255,255,0.14)";
}

export function replySurfaceForBubble(bgHex: string): {
  bg: string;
  border: string;
  title: string;
  body: string;
} {
  const dark = relativeLuminance(bgHex) <= 0.45;
  if (dark) {
    return {
      bg: "rgba(255,255,255,0.12)",
      border: "rgba(255,255,255,0.45)",
      title: "#ffffff",
      body: "rgba(255,255,255,0.8)",
    };
  }
  return {
    bg: "rgba(0,0,0,0.05)",
    border: "rgba(0,0,0,0.18)",
    title: "#111b21",
    body: "#667781",
  };
}

export function resolveWallpaperCss(wallpaperId: string): string {
  const wall = getWallpaperById(wallpaperId);
  if (!wall) return "#ffffff";
  if (wall.kind === "solid") return wall.value;
  return wall.value;
}

export type ResolvedChatThemeCssVars = Record<string, string>;

export function buildChatThemeCssVars(
  prefs: ChatThemePreferences
): ResolvedChatThemeCssVars {
  const out = prefs.outgoingBubble;
  const inn = prefs.incomingBubble;
  const outText = contrastingTextColor(out);
  const inText = contrastingTextColor(inn);
  const outMeta = contrastingMetaColor(out);
  const inMeta = contrastingMetaColor(inn);
  const outBorder = softBorderForBubble(out);
  const inBorder = softBorderForBubble(inn);
  const outReply = replySurfaceForBubble(out);
  const inReply = replySurfaceForBubble(inn);
  const wallMeta = resolveWallpaperForPrefs(prefs);
  const wallpaperIsDark =
    wallMeta?.id === "default-dark" ||
    wallMeta?.id === "night-glow" ||
    wallMeta?.id === "night-aurora" ||
    (wallMeta?.kind === "solid" && relativeLuminance(wallMeta.value) < 0.35);

  const dateBg = wallpaperIsDark ? "rgba(30,30,30,0.92)" : "rgba(255,255,255,0.92)";
  const dateText = wallpaperIsDark ? "#e5e5e5" : "#54656f";
  const dateBorder = wallpaperIsDark ? "rgba(255,255,255,0.12)" : "#e9edef";

  const wallpaperColor =
    wallMeta?.kind === "solid" ? wallMeta.value : "transparent";
  const wallpaperImage =
    wallMeta && wallMeta.kind !== "solid" ? wallMeta.value : "none";

  return {
    "--chat-bubble-own": out,
    "--chat-bubble-in": inn,
    "--chat-bubble-own-file": out,
    "--chat-bubble-own-file-hover": out,
    "--chat-bubble-own-text": outText,
    "--chat-bubble-in-text": inText,
    "--chat-bubble-own-meta": outMeta,
    "--chat-bubble-in-meta": inMeta,
    "--chat-bubble-own-border": outBorder,
    "--chat-bubble-in-border": inBorder,
    "--chat-bubble-own-reply-bg": outReply.bg,
    "--chat-bubble-own-reply-border": outReply.border,
    "--chat-bubble-own-reply-title": outReply.title,
    "--chat-bubble-own-reply-body": outReply.body,
    "--chat-bubble-in-reply-bg": inReply.bg,
    "--chat-bubble-in-reply-border": inReply.border,
    "--chat-bubble-in-reply-title": inReply.title,
    "--chat-bubble-in-reply-body": inReply.body,
    "--chat-wallpaper-color": wallpaperColor,
    "--chat-wallpaper": wallpaperImage,
    "--chat-wallpaper-size":
      wallMeta?.kind === "image" || wallMeta?.kind === "gradient"
        ? "cover"
        : "auto",
    "--chat-wallpaper-position": "center",
    "--chat-doodle-pattern": CHAT_DOODLE_PATTERN,
    "--chat-doodle-opacity": prefs.doodlesEnabled ? "1" : "0",
    "--chat-date-bg": dateBg,
    "--chat-date-text": dateText,
    "--chat-date-border": dateBorder,
    "--chat-composer-bg": wallpaperIsDark ? "#1a1a1a" : "#f0f2f5",
    "--chat-composer-input-bg": wallpaperIsDark ? "#2a2a2a" : "#ffffff",
    "--chat-composer-icon": wallpaperIsDark ? "#aebac1" : "#54656f",
  };
}
