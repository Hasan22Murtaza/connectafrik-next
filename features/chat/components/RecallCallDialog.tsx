"use client";

import React, { useEffect, useId, useRef } from "react";
import { Phone, Video, X } from "@/shared/icons";

interface RecallCallDialogProps {
  isOpen: boolean;
  canStartAudioCall: boolean;
  canStartVideoCall: boolean;
  onClose: () => void;
  onSelectCallType: (type: "audio" | "video") => void;
}

export function RecallCallDialog({
  isOpen,
  canStartAudioCall,
  canStartVideoCall,
  onClose,
  onSelectCallType,
}: RecallCallDialogProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const frame = window.requestAnimationFrame(() => dialogRef.current?.focus());
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="w-full max-w-[22rem] overflow-hidden rounded-t-2xl bg-surface shadow-[0_8px_28px_rgba(11,20,26,0.18)] outline-none sm:rounded-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start gap-3 px-4 pb-3 pt-4">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-orange-50 text-orange-500 dark:bg-orange-500/15">
            <Phone className="h-5 w-5" aria-hidden />
          </div>
          <div className="min-w-0 flex-1 pt-1">
            <h2 id={titleId} className="text-[17px] font-semibold leading-tight text-content">
              Call back
            </h2>
            <p className="mt-1 text-[13px] text-content-secondary">
              Choose audio or video call.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-content-tertiary transition-colors hover:bg-surface-hover hover:text-content"
            aria-label="Close"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-3 px-4 pb-4">
          <button
            type="button"
            disabled={!canStartAudioCall}
            onClick={() => onSelectCallType("audio")}
            className="flex items-center justify-center gap-2 rounded-xl border border-border px-3 py-3 text-sm font-medium text-content transition-colors hover:bg-primary-700 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Phone className="h-4 w-4" aria-hidden />
            Audio call
          </button>

          <button
            type="button"
            disabled={!canStartVideoCall}
            onClick={() => onSelectCallType("video")}
            className="flex items-center justify-center gap-2 rounded-xl border border-border px-3 py-3 text-sm font-medium text-content transition-colors hover:bg-primary-700 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Video className="h-4 w-4" aria-hidden />
            Video call
          </button>
        </div>
      </div>
    </div>
  );
}
