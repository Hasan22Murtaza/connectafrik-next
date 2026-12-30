"use client";

import {
  ChevronLeft,
  ChevronRight,
  Download,
  Reply,
  Share2,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from '@/shared/icons';
import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import toast from 'react-hot-toast';
import {
  downloadCdnFile,
  isDownloadCancelledError,
} from '@/shared/lib/cdnDownload';
import { retryVideoLoad } from '@/shared/lib/cdnVideo';
import CdnVideoPlayer from '@/shared/components/ui/CdnVideoPlayer';

export interface ChatMediaViewerItem {
  id: string;
  url: string;
  name: string;
  type: "image" | "video";
  mimeType?: string;
}

interface ChatMediaViewerProps {
  items: ChatMediaViewerItem[];
  initialIndex?: number;
  open: boolean;
  onClose: () => void;
  restrictActions?: boolean;
  onReply?: () => void;
  onDeleteForMe?: (attachmentId: string) => void;
  onDeleteForEveryone?: (attachmentId: string) => void;
}

const ChatMediaViewer: React.FC<ChatMediaViewerProps> = ({
  items,
  initialIndex = 0,
  open,
  onClose,
  restrictActions = false,
  onReply,
  onDeleteForMe,
  onDeleteForEveryone,
}) => {
  const [index, setIndex] = useState(initialIndex);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadPercent, setDownloadPercent] = useState<number | null>(null);
  const [showDeleteMenu, setShowDeleteMenu] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const downloadAbortRef = useRef<AbortController | null>(null);
  const videoRetryRef = useRef(0);
  const dragStartRef = useRef<{
    pointerId: number;
    clientX: number;
    clientY: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  useEffect(() => {
    if (open) {
      setIndex(Math.min(Math.max(0, initialIndex), Math.max(0, items.length - 1)));
      setScale(1);
      setOffset({ x: 0, y: 0 });
      setIsDragging(false);
      setShowDeleteMenu(false);
    }
  }, [open, initialIndex, items.length]);

  const current = items[index];

  const goPrev = useCallback(() => {
    setIndex((i) => (i > 0 ? i - 1 : items.length - 1));
    setScale(1);
    setOffset({ x: 0, y: 0 });
    setIsDragging(false);
    setShowDeleteMenu(false);
  }, [items.length]);

  const goNext = useCallback(() => {
    setIndex((i) => (i < items.length - 1 ? i + 1 : 0));
    setScale(1);
    setOffset({ x: 0, y: 0 });
    setIsDragging(false);
    setShowDeleteMenu(false);
  }, [items.length]);

  const handleImagePointerDown = (event: React.PointerEvent<HTMLImageElement>) => {
    if (scale <= 1) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setIsDragging(true);
    dragStartRef.current = {
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY,
      offsetX: offset.x,
      offsetY: offset.y,
    };
  };

  const handleImagePointerMove = (event: React.PointerEvent<HTMLImageElement>) => {
    const dragStart = dragStartRef.current;
    const stage = stageRef.current;
    const image = imageRef.current;
    if (!dragStart || dragStart.pointerId !== event.pointerId || !stage || !image) return;

    const maxX = Math.max(0, (image.offsetWidth * scale - stage.clientWidth) / 2);
    const maxY = Math.max(0, (image.offsetHeight * scale - stage.clientHeight) / 2);
    const nextX = dragStart.offsetX + event.clientX - dragStart.clientX;
    const nextY = dragStart.offsetY + event.clientY - dragStart.clientY;
    setOffset({
      x: Math.min(maxX, Math.max(-maxX, nextX)),
      y: Math.min(maxY, Math.max(-maxY, nextY)),
    });
  };

  const handleImagePointerUp = (event: React.PointerEvent<HTMLImageElement>) => {
    if (dragStartRef.current?.pointerId !== event.pointerId) return;
    dragStartRef.current = null;
    setIsDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const changeZoom = (requestedScale: number) => {
    const nextScale = Math.min(4, Math.max(1, requestedScale));
    setScale(nextScale);
    if (nextScale === 1) {
      setOffset({ x: 0, y: 0 });
      return;
    }

    const stage = stageRef.current;
    const image = imageRef.current;
    if (!stage || !image) return;
    const maxX = Math.max(0, (image.offsetWidth * nextScale - stage.clientWidth) / 2);
    const maxY = Math.max(0, (image.offsetHeight * nextScale - stage.clientHeight) / 2);
    setOffset((previous) => ({
      x: Math.min(maxX, Math.max(-maxX, previous.x)),
      y: Math.min(maxY, Math.max(-maxY, previous.y)),
    }));
  };

  const zoomOut = () => changeZoom(scale - 0.5);
  const zoomIn = () => changeZoom(scale + 0.5);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") goPrev();
      if (e.key === "ArrowRight") goNext();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, goPrev, goNext]);

  useEffect(() => {
    if (!open || !current) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open, current]);

  useEffect(() => {
    return () => {
      downloadAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    videoRetryRef.current = 0;
  }, [current?.id]);

  if (!open || !current || typeof document === "undefined") return null;

  const handleDownload = async () => {
    if (isDownloading) return;
    downloadAbortRef.current?.abort();
    const controller = new AbortController();
    downloadAbortRef.current = controller;
    setIsDownloading(true);
    setDownloadPercent(0);
    const toastId = toast.loading('Downloading…');
    try {
      await downloadCdnFile(current.url, {
        fileName: current.name || 'media',
        mimeType: current.mimeType,
        signal: controller.signal,
        onProgress: ({ percent }) => {
          setDownloadPercent(percent);
          toast.loading(`Downloading… ${percent}%`, { id: toastId });
        },
      });
      toast.success('Download complete', { id: toastId });
    } catch (error) {
      if (isDownloadCancelledError(error)) {
        toast.dismiss(toastId);
      } else {
        console.error('Download failed:', error);
        toast.error('Could not download file', { id: toastId });
      }
    } finally {
      setIsDownloading(false);
      setDownloadPercent(null);
      if (downloadAbortRef.current === controller) {
        downloadAbortRef.current = null;
      }
    }
  };

  const handleShare = async () => {
    try {
      if (navigator.share) {
        await navigator.share({
          title: current.name,
          url: current.url,
        });
      } else {
        await navigator.clipboard.writeText(current.url);
      }
    } catch {
      /* user cancelled or share unavailable */
    }
  };

  const handleReply = () => {
    if (!onReply) return;
    onClose();
    onReply();
  };

  const handleDelete = (forEveryone: boolean) => {
    if (!current?.id) return;
    if (forEveryone) onDeleteForEveryone?.(current.id);
    else onDeleteForMe?.(current.id);
    setShowDeleteMenu(false);
  };

  const handleDeleteClick = () => {
    setShowDeleteMenu((open) => !open);
  };

  const canDelete = Boolean(onDeleteForMe || onDeleteForEveryone);
  const showMessageActions = !restrictActions && Boolean(onReply || canDelete);

  return createPortal(
    <div
      className="fixed inset-0 z-[11000] flex flex-col bg-black/95 animate-[chatFadeIn_180ms_ease-out] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
      role="dialog"
      aria-modal="true"
      aria-label="Media viewer"
    >
      <div className="relative flex shrink-0 items-center justify-between gap-1 px-2 py-2 text-white sm:gap-2 sm:px-5 sm:py-3">
        <span className="h-9 w-9 shrink-0 sm:h-10 sm:w-10" aria-hidden />
        <div className="min-w-0 flex-1 truncate px-1 text-center text-xs font-medium sm:text-sm">
          <span className="hidden truncate sm:inline">{current.name}</span>
          <span className="sm:hidden">
            {items.length > 1 ? `${index + 1} / ${items.length}` : "Media"}
          </span>
          {items.length > 1 ? (
            <span className="ml-2 hidden text-white/60 sm:inline">
              {index + 1}/{items.length}
            </span>
          ) : null}
        </div>
        <div className="flex max-w-[min(100%,22rem)] shrink-0 items-center gap-0.5 overflow-x-auto sm:max-w-none sm:gap-1">
          {current.type === "image" ? (
            <>
              <button
                type="button"
                onClick={zoomOut}
                disabled={scale <= 1}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40 sm:h-10 sm:w-10"
                aria-label="Zoom out"
              >
                <ZoomOut className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={zoomIn}
                disabled={scale >= 4}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40 sm:h-10 sm:w-10"
                aria-label="Zoom in"
              >
                <ZoomIn className="h-5 w-5" />
              </button>
            </>
          ) : null}
          {restrictActions ? (
            <span className="hidden text-[11px] text-white/70 sm:inline">View once</span>
          ) : (
            <>
              <button
                type="button"
                onClick={() => void handleShare()}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 transition hover:bg-white/20 sm:h-10 sm:w-10"
                aria-label="Share"
              >
                <Share2 className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => void handleDownload()}
                disabled={isDownloading}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-50 sm:h-10 sm:w-10"
                aria-label={
                  isDownloading
                    ? `Downloading${downloadPercent != null ? ` ${downloadPercent}%` : ''}`
                    : 'Download'
                }
                title={
                  isDownloading && downloadPercent != null
                    ? `Downloading ${downloadPercent}%`
                    : 'Download'
                }
              >
                <Download className="h-5 w-5" />
              </button>
              {showMessageActions && onReply ? (
                <button
                  type="button"
                  onClick={handleReply}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 transition hover:bg-white/20 sm:h-10 sm:w-10"
                  aria-label="Reply"
                  title="Reply"
                >
                  <Reply className="h-5 w-5" />
                </button>
              ) : null}
              {showMessageActions && canDelete ? (
                <button
                  type="button"
                  onClick={handleDeleteClick}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 transition hover:bg-white/20 sm:h-10 sm:w-10"
                  aria-label="Delete"
                  title="Delete"
                >
                  <Trash2 className="h-5 w-5" />
                </button>
              ) : null}
            </>
          )}
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-white/15 text-white shadow-md transition hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            aria-label="Close image preview"
            title="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {showDeleteMenu && canDelete ? (
          <div className="absolute right-2 top-full z-20 mt-1 w-48 overflow-hidden rounded-xl bg-white py-1 text-sm text-[#111827] shadow-lg sm:right-5">
            {onDeleteForMe ? (
              <button
                type="button"
                onClick={() => handleDelete(false)}
                className="flex w-full px-3 py-2 text-left hover:bg-black/5"
              >
                Delete for me
              </button>
            ) : null}
            {onDeleteForEveryone ? (
              <button
                type="button"
                onClick={() => handleDelete(true)}
                className="flex w-full px-3 py-2 text-left text-red-600 hover:bg-black/5"
              >
                Delete for everyone
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <div
        ref={stageRef}
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden px-1 sm:px-2"
        onClick={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        {items.length > 1 ? (
          <button
            type="button"
            onClick={goPrev}
            className="absolute left-1 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-black/40 text-white transition hover:bg-black/60 sm:left-4 sm:h-11 sm:w-11"
            aria-label="Previous"
          >
            <ChevronLeft className="h-6 w-6 sm:h-7 sm:w-7" />
          </button>
        ) : null}

        {current.type === "video" ? (
          <CdnVideoPlayer
            key={current.id}
            ref={videoRef}
            src={current.url}
            controls
            autoPlay
            fill
            surface="chat"
            restrictActions={restrictActions}
            className="max-h-full max-w-full rounded-lg shadow-2xl animate-[chatMediaIn_220ms_ease-out]"
            style={{ width: 'min(100%, 960px)', height: 'min(100%, 80dvh)', aspectRatio: 'auto' }}
            onError={() => {
              const video = videoRef.current
              if (!video || videoRetryRef.current >= 2) return
              videoRetryRef.current += 1
              void retryVideoLoad(video, { maxAttempts: 1 })
            }}
          />
        ) : (
          <img
            ref={imageRef}
            key={current.id}
            src={current.url}
            alt={current.name}
            className={`max-h-full max-w-full select-none object-contain transition-transform duration-200 ease-out animate-[chatMediaIn_220ms_ease-out] ${
              scale > 1 ? (isDragging ? "cursor-grabbing" : "cursor-grab") : ""
            }`}
            style={{
              transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
              touchAction: scale > 1 ? "none" : "pan-y",
              transition: isDragging ? "none" : undefined,
            }}
            draggable={false}
            onPointerDown={handleImagePointerDown}
            onPointerMove={handleImagePointerMove}
            onPointerUp={handleImagePointerUp}
            onPointerCancel={handleImagePointerUp}
            onContextMenu={restrictActions ? (e) => e.preventDefault() : undefined}
          />
        )}

        {items.length > 1 ? (
          <button
            type="button"
            onClick={goNext}
            className="absolute right-1 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-black/40 text-white transition hover:bg-black/60 sm:right-4 sm:h-11 sm:w-11"
            aria-label="Next"
          >
            <ChevronRight className="h-6 w-6 sm:h-7 sm:w-7" />
          </button>
        ) : null}

      </div>
    </div>,
    document.body
  );
};

export default ChatMediaViewer;
