/**
 * Compress a user-picked wallpaper for device-local storage.
 * Keeps data URLs small enough for localStorage quotas.
 */

const MAX_EDGE = 1400;
const JPEG_QUALITY = 0.78;
const MAX_OUTPUT_CHARS = 1_800_000; // ~1.8MB string safety

export type WallpaperUploadResult =
  | { ok: true; dataUrl: string }
  | { ok: false; error: string };

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read that image"));
    };
    img.src = url;
  });
}

export async function compressWallpaperFile(
  file: File
): Promise<WallpaperUploadResult> {
  if (!file.type.startsWith("image/")) {
    return { ok: false, error: "Please choose an image file" };
  }
  // 12MB raw file cap before compress
  if (file.size > 12 * 1024 * 1024) {
    return { ok: false, error: "Image is too large (max 12MB)" };
  }

  try {
    const img = await loadImageFromFile(file);
    const scale = Math.min(1, MAX_EDGE / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return { ok: false, error: "Could not process image" };
    }
    ctx.drawImage(img, 0, 0, width, height);

    let quality = JPEG_QUALITY;
    let dataUrl = canvas.toDataURL("image/jpeg", quality);
    while (dataUrl.length > MAX_OUTPUT_CHARS && quality > 0.45) {
      quality -= 0.08;
      dataUrl = canvas.toDataURL("image/jpeg", quality);
    }
    if (dataUrl.length > MAX_OUTPUT_CHARS) {
      return {
        ok: false,
        error: "Image is still too large after compression",
      };
    }
    return { ok: true, dataUrl };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Could not process image",
    };
  }
}
