/**
 * Covers the caller's side of a call from the moment the call screen opens until the browser is
 * in the room.
 *
 * Everything that tells the other person "this call is over" lives in the MeetingContainer, which
 * only mounts once the room is connected. Before that, a microphone prompt nobody answers, a
 * failed connection or a closed tab went unreported, and whoever had answered sat in an empty
 * call (seen live on 29 Dec 2026).
 *
 * Callee side needs none of this: a browser only reports `accept` after it has connected.
 */
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { patchCallSessionWithRetry } from '@/features/chat/services/callSessionRealtime';

/** Same as the ring timeout: by then nobody is still waiting for this browser. */
export const OUTGOING_JOIN_LIMIT_MS = 45_000;
/** The call screen retries once sign-in has loaded, so an error has to last before it counts. */
export const FAILED_JOIN_SETTLE_MS = 3_000;
/** The call screen can drop out for a moment while the page re-renders; that is not leaving. */
export const UNMOUNT_SETTLE_MS = 1_000;

/** Call ids with a call screen on this page right now, and how many. */
const openCallScreens = new Map<string, number>();

export interface UseOutgoingJoinGuardOptions {
  /** True while this person's own new call is starting and the browser is not in the room yet. */
  joining: boolean;
  isGroupCall?: boolean;
  /** The error screen is showing. */
  failed: boolean;
  threadId?: string;
  callId?: string;
  /** Still not in the room after OUTGOING_JOIN_LIMIT_MS. */
  onTimeout: () => void;
}

export function useOutgoingJoinGuard({
  joining,
  isGroupCall = false,
  failed,
  threadId,
  callId,
  onTimeout,
}: UseOutgoingJoinGuardOptions): void {
  const latest = useRef({ joining, isGroupCall, threadId, callId, onTimeout });
  useEffect(() => {
    latest.current = { joining, isGroupCall, threadId, callId, onTimeout };
  });
  const reportedCallRef = useRef('');

  // One-to-one: `missed` is right whether or not they answered, because the server ends an
  // answered call and marks an unanswered one missed. Group: `end` stops the ringing, and the
  // server keeps the call going if two or more others are already talking.
  const report = useCallback((keepalive: boolean) => {
    const { joining: stillJoining, isGroupCall: group, threadId: tid, callId: rawCallId } = latest.current;
    const cid = (rawCallId || '').trim();
    if (!stillJoining || !tid || !cid || reportedCallRef.current === cid) return;
    reportedCallRef.current = cid;
    void patchCallSessionWithRetry(
      tid,
      { call_id: cid, event: group ? 'end' : 'missed' },
      keepalive ? { keepalive: true } : undefined,
    );
  }, []);

  useEffect(() => {
    if (!joining || !failed) return;
    const timer = setTimeout(() => report(false), FAILED_JOIN_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [joining, failed, report]);

  useEffect(() => {
    if (!joining || failed) return;
    const timer = setTimeout(() => latest.current.onTimeout(), OUTGOING_JOIN_LIMIT_MS);
    return () => clearTimeout(timer);
  }, [joining, failed]);

  useEffect(() => {
    const onPageHide = (event: PageTransitionEvent) => {
      if (!event.persisted) report(true);
    };
    window.addEventListener('pagehide', onPageHide);
    return () => window.removeEventListener('pagehide', onPageHide);
  }, [report]);

  // Leaving by in-app navigation fires no pagehide.
  useEffect(() => {
    const cid = (callId || '').trim();
    if (!cid) return;
    openCallScreens.set(cid, (openCallScreens.get(cid) ?? 0) + 1);
    return () => {
      const left = (openCallScreens.get(cid) ?? 1) - 1;
      if (left > 0) openCallScreens.set(cid, left);
      else openCallScreens.delete(cid);
      setTimeout(() => {
        if (!openCallScreens.has(cid)) report(true);
      }, UNMOUNT_SETTLE_MS);
    };
  }, [callId, report]);
}

/** True while the browser is still asking the person whether this site may use the microphone. */
export function useMicrophonePromptPending(enabled: boolean): boolean {
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!enabled || !navigator.permissions?.query) return;
    let cancelled = false;
    let status: PermissionStatus | null = null;
    const update = () => {
      if (!cancelled && status) setPending(status.state === 'prompt');
    };
    navigator.permissions
      .query({ name: 'microphone' as PermissionName })
      .then((result) => {
        status = result;
        result.addEventListener('change', update);
        update();
      })
      .catch(() => {
        /* Not every browser can be asked; the hint is optional. */
      });
    return () => {
      cancelled = true;
      status?.removeEventListener('change', update);
    };
  }, [enabled]);

  return enabled && pending;
}

/** Plain words for the errors a person can do something about. */
export function describeJoinError(err: unknown): string {
  const name = err && typeof err === 'object' && 'name' in err ? String(err.name) : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return "CribsTalk can't use your microphone. Allow the microphone for this site in your browser settings, then call again.";
  }
  if (name === 'NotFoundError') {
    return 'No microphone was found. Connect one, then call again.';
  }
  if (name === 'NotReadableError') {
    return 'Another app is using your microphone. Close it, then call again.';
  }
  return err instanceof Error && err.message ? err.message : 'Failed to connect';
}
