"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { Pin, X } from "@/shared/icons";
import {
  PIN_DURATION_OPTIONS,
  type PinDurationSec,
} from "@/lib/chat/chatPinnedMessages";

interface PinDurationModalProps {
  isOpen: boolean;
  saving?: boolean;
  defaultDurationSec?: PinDurationSec;
  onClose: () => void;
  onConfirm: (durationSec: PinDurationSec) => void | Promise<void>;
}

export default function PinDurationModal({
  isOpen,
  saving = false,
  defaultDurationSec = 7 * 24 * 60 * 60,
  onClose,
  onConfirm,
}: PinDurationModalProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<PinDurationSec>(defaultDurationSec);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSelected(defaultDurationSec);
    setPending(false);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const frame = window.requestAnimationFrame(() => {
      dialogRef.current?.focus();
    });
    return () => {
      window.cancelAnimationFrame(frame);
      document.body.style.overflow = prev;
    };
  }, [isOpen, defaultDurationSec]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving && !pending) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, saving, pending, onClose]);

  if (!isOpen) return null;

  const busy = saving || pending;

  const handlePin = async () => {
    if (busy) return;
    setPending(true);
    try {
      await onConfirm(selected);
    } finally {
      setPending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={(e) => {
        e.stopPropagation();
        if (!busy && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="w-full max-w-[22rem] overflow-hidden rounded-t-2xl bg-surface shadow-[0_8px_28px_rgba(11,20,26,0.18)] outline-none sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3 px-4 pb-2 pt-4">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-orange-50 text-orange-500 dark:bg-orange-500/15">
            <Pin className="h-5 w-5" aria-hidden />
          </div>
          <div className="min-w-0 flex-1 pt-1">
            <h2
              id={titleId}
              className="text-[17px] font-semibold leading-tight text-content"
            >
              Choose how long your pin lasts
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-full p-1.5 text-content-tertiary transition-colors hover:bg-surface-hover hover:text-content disabled:opacity-40"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="px-4 pb-3 text-[13px] leading-relaxed text-content-secondary">
          You can unpin at any time.
        </p>

        <div
          role="radiogroup"
          aria-labelledby={titleId}
          className="mx-4 mb-4 overflow-hidden rounded-xl border border-border bg-surface"
        >
          {PIN_DURATION_OPTIONS.map((opt, index) => {
            const isSelected = selected === opt.value;
            return (
              <React.Fragment key={opt.value}>
                {index > 0 ? (
                  <div className="border-t border-border" role="separator" />
                ) : null}
                <button
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  disabled={busy}
                  onClick={() => setSelected(opt.value)}
                  className="flex w-full items-center gap-3 px-4 py-3.5 text-left text-[15px] text-content transition-colors hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
                      isSelected
                        ? "border-primary-600"
                        : "border-content-tertiary/50"
                    }`}
                    aria-hidden
                  >
                    {isSelected ? (
                      <span className="h-2.5 w-2.5 rounded-full bg-primary-600" />
                    ) : null}
                  </span>
                  <span className="min-w-0 flex-1 font-medium">{opt.label}</span>
                </button>
              </React.Fragment>
            );
          })}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border px-4 py-3">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-full px-4 py-2 text-[14px] font-semibold text-primary-600 transition-colors hover:bg-primary-50 disabled:opacity-40 dark:hover:bg-primary-500/10"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handlePin()}
            className="rounded-full bg-primary-600 px-5 py-2 text-[14px] font-semibold text-white transition-colors hover:bg-primary-700 disabled:opacity-60"
          >
            {busy ? "Pinning…" : "Pin"}
          </button>
        </div>
      </div>
    </div>
  );
}
