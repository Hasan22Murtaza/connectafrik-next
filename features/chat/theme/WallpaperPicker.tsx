"use client";

import React, { useRef, useState } from "react";
import { Check, ImagePlus, Loader2, Trash2 } from "@/shared/icons";
import {
  CHAT_WALLPAPERS,
  CUSTOM_WALLPAPER_ID,
  DEFAULT_CHAT_THEME_PREFERENCES,
  type ChatWallpaper,
} from "./chatThemeConfig";

type WallpaperPickerProps = {
  selectedId: string;
  customWallpaperDataUrl?: string | null;
  uploading?: boolean;
  onSelect: (wallpaperId: string) => void;
  onUploadFile: (file: File) => Promise<{ ok: boolean; error?: string }>;
  onClearCustom?: () => void;
  onResetDefault?: () => void;
  className?: string;
};

function wallpaperStyle(wall: ChatWallpaper): React.CSSProperties {
  if (wall.kind === "solid") {
    return { backgroundColor: wall.value };
  }
  return {
    backgroundImage: wall.preview,
    backgroundSize: "cover",
    backgroundPosition: "center",
  };
}

export function WallpaperPicker({
  selectedId,
  customWallpaperDataUrl,
  uploading = false,
  onSelect,
  onUploadFile,
  onClearCustom,
  onResetDefault,
  className = "",
}: WallpaperPickerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const solids = CHAT_WALLPAPERS.filter((w) => w.kind === "solid");
  const gradients = CHAT_WALLPAPERS.filter((w) => w.kind === "gradient");
  const photos = CHAT_WALLPAPERS.filter((w) => w.kind === "image");

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setUploadError(null);
    const result = await onUploadFile(file);
    if (!result.ok) {
      setUploadError(result.error || "Upload failed");
    }
  };

  const renderGrid = (items: ChatWallpaper[]) => (
    <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
      {items.map((wall) => {
        const selected = wall.id === selectedId;
        return (
          <button
            key={wall.id}
            type="button"
            onClick={() => onSelect(wall.id)}
            aria-pressed={selected}
            aria-label={wall.label}
            className={`group relative aspect-[3/4] overflow-hidden rounded-xl transition duration-200 ${
              selected
                ? "ring-[3px] ring-content ring-offset-2 ring-offset-surface"
                : "ring-1 ring-border hover:ring-content/40"
            }`}
            style={wallpaperStyle(wall)}
          >
            {wall.kind === "solid" && wall.id === "default-light" ? (
              <span className="absolute inset-0 flex items-center justify-center text-[10px] font-medium text-content-tertiary">
                Default
              </span>
            ) : null}
            {selected ? (
              <span className="absolute bottom-1.5 left-1/2 flex h-5 w-5 -translate-x-1/2 items-center justify-center rounded-full bg-content text-surface shadow">
                <Check className="h-3 w-3" strokeWidth={3} aria-hidden />
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );

  const customSelected = selectedId === CUSTOM_WALLPAPER_ID && Boolean(customWallpaperDataUrl);

  return (
    <div className={className}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h3 className="text-[15px] font-semibold text-content">Wallpaper</h3>
          <p className="text-[12px] text-content-secondary">
            HD photos, colors, or upload your own
          </p>
        </div>
        {onResetDefault ? (
          <button
            type="button"
            onClick={onResetDefault}
            className="shrink-0 rounded-full border border-border px-3 py-1 text-[12px] font-medium text-content-secondary transition hover:bg-surface-hover hover:text-content"
          >
            Reset default
          </button>
        ) : null}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          void handleFile(file);
        }}
      />

      <div className="mb-4 flex gap-2">
        <button
          type="button"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
          className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-dashed border-orange-300 bg-orange-50/70 px-3 py-3 text-[13px] font-semibold text-orange-600 transition hover:bg-orange-50 disabled:opacity-60 dark:border-orange-500/40 dark:bg-orange-500/10 dark:text-orange-300"
        >
          {uploading ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <ImagePlus className="h-4 w-4" aria-hidden />
          )}
          {uploading ? "Processing…" : "Upload photo"}
        </button>
        {customWallpaperDataUrl ? (
          <button
            type="button"
            onClick={onClearCustom}
            className="flex h-auto items-center justify-center rounded-xl border border-border px-3 text-content-secondary transition hover:bg-surface-hover hover:text-red-600"
            aria-label="Remove custom wallpaper"
            title="Remove custom wallpaper"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        ) : null}
      </div>
      {uploadError ? (
        <p className="mb-3 text-[12px] text-red-600">{uploadError}</p>
      ) : null}

      {customWallpaperDataUrl ? (
        <div className="mb-4">
          <p className="mb-2 text-[12px] font-medium text-content-secondary">
            Your photo
          </p>
          <button
            type="button"
            onClick={() => onSelect(CUSTOM_WALLPAPER_ID)}
            aria-pressed={customSelected}
            className={`relative aspect-[16/9] w-full overflow-hidden rounded-xl transition ${
              customSelected
                ? "ring-[3px] ring-content ring-offset-2 ring-offset-surface"
                : "ring-1 ring-border"
            }`}
            style={{
              backgroundImage: `url("${customWallpaperDataUrl}")`,
              backgroundSize: "cover",
              backgroundPosition: "center",
            }}
          >
            {customSelected ? (
              <span className="absolute bottom-2 left-1/2 flex h-5 w-5 -translate-x-1/2 items-center justify-center rounded-full bg-content text-surface shadow">
                <Check className="h-3 w-3" strokeWidth={3} aria-hidden />
              </span>
            ) : null}
          </button>
        </div>
      ) : null}

      <section className="mb-4">
        <p className="mb-2 text-[12px] font-medium text-content-secondary">
          Photos
        </p>
        {renderGrid(photos)}
      </section>

      <section className="mb-4">
        <p className="mb-2 text-[12px] font-medium text-content-secondary">
          Gradients
        </p>
        {renderGrid(gradients)}
      </section>

      <section className="mb-3">
        <p className="mb-2 text-[12px] font-medium text-content-secondary">
          Colors
        </p>
        {renderGrid(solids)}
      </section>

      <button
        type="button"
        onClick={() => onSelect(DEFAULT_CHAT_THEME_PREFERENCES.wallpaperId)}
        className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-left text-[13px] font-medium text-content transition hover:bg-surface-hover"
      >
        Use default wallpaper
      </button>
    </div>
  );
}

export default WallpaperPicker;
