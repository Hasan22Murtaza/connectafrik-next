'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  LocalAudioTrack,
  RoomEvent,
  Track,
  type LocalTrackPublication,
} from 'livekit-client';
import { useLocalParticipant, useRoomContext } from '@livekit/components-react';
import type { KrispNoiseFilterProcessor } from '@livekit/krisp-noise-filter';

export type KrispSupportStatus = 'checking' | 'supported' | 'unsupported';

export type KrispNoiseCancellationState = {
  /** Browser/device can run the Krisp track processor. */
  supportStatus: KrispSupportStatus;
  /** User preference (default ON when supported). */
  preferredEnabled: boolean;
  /** Processor is actively filtering outbound audio. */
  isFilterEnabled: boolean;
  /** Init / enable / disable in flight. */
  isPending: boolean;
  /** Human-readable status for the settings UI. */
  statusLabel: string;
  /** Unsupported / init failure message for the settings UI. */
  fallbackMessage: string | null;
  setNoiseCancellationEnabled: (enabled: boolean) => Promise<void>;
};

type UseKrispNoiseCancellationOptions = {
  /** When false, skip attach/cleanup work (e.g. modal closed). */
  active?: boolean;
  /** Mic publish state - filter pauses while muted to save CPU. */
  microphoneEnabled?: boolean;
  /** Default preference when supported. */
  defaultEnabled?: boolean;
};

const PROCESSOR_NAME = 'livekit-noise-filter';
const UNSUPPORTED_MESSAGE =
  'Noise cancellation is not supported on this browser or device. Using the standard microphone.';

/**
 * Phones and tablets keep the browser's own noise suppression instead (see CALL_AUDIO_CAPTURE).
 * Krisp reports itself supported on almost every browser, but it is a 6 MB download that rebuilds
 * the voice in real time, and a phone that cannot keep up sends broken, scratchy sound.
 */
export function isPhoneOrTabletBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)) return true;
  // iPadOS Safari calls itself a Mac.
  return /Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
}

function resolveLocalMicTrack(
  publication: { track?: Track | null } | undefined,
): LocalAudioTrack | null {
  const track = publication?.track;
  return track instanceof LocalAudioTrack ? track : null;
}

/**
 * Attaches LiveKit Krisp AI noise cancellation to the local microphone track.
 * Safe across mute/unmute, device switches, reconnect, and call teardown.
 */
export function useKrispNoiseCancellation(
  options: UseKrispNoiseCancellationOptions = {},
): KrispNoiseCancellationState {
  const { active = true, microphoneEnabled = true, defaultEnabled = true } = options;
  const room = useRoomContext();
  const { microphoneTrack } = useLocalParticipant();

  const [supportStatus, setSupportStatus] = useState<KrispSupportStatus>('checking');
  const [preferredEnabled, setPreferredEnabled] = useState(defaultEnabled);
  const [isFilterEnabled, setIsFilterEnabled] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [fallbackMessage, setFallbackMessage] = useState<string | null>(null);

  const processorRef = useRef<KrispNoiseFilterProcessor | null>(null);
  const attachedTrackRef = useRef<LocalAudioTrack | null>(null);
  const preferredEnabledRef = useRef(preferredEnabled);
  preferredEnabledRef.current = preferredEnabled;
  const microphoneEnabledRef = useRef(microphoneEnabled);
  microphoneEnabledRef.current = microphoneEnabled;
  const supportStatusRef = useRef(supportStatus);
  supportStatusRef.current = supportStatus;
  /** Bumped only for attach/detach cancellation - not for mute sync. */
  const attachEpochRef = useRef(0);
  const supportCheckedRef = useRef(false);
  const syncInFlightRef = useRef(false);
  const syncQueuedRef = useRef(false);

  const applyEnabledState = useCallback(async () => {
    const processor = processorRef.current;
    if (!processor) return;
    if (syncInFlightRef.current) {
      syncQueuedRef.current = true;
      return;
    }

    syncInFlightRef.current = true;
    setIsPending(true);
    try {
      do {
        syncQueuedRef.current = false;
        const shouldRun = preferredEnabledRef.current && microphoneEnabledRef.current;
        await processor.setEnabled(shouldRun);
        setIsFilterEnabled(processor.isEnabled());
      } while (syncQueuedRef.current && processorRef.current === processor);
    } catch (err) {
      console.warn('[Krisp] failed to update filter enabled state', err);
      setIsFilterEnabled(false);
    } finally {
      syncInFlightRef.current = false;
      setIsPending(false);
    }
  }, []);

  const ensureProcessorOnTrack = useCallback(
    async (track: LocalAudioTrack) => {
      if (!active || supportStatusRef.current === 'unsupported' || isPhoneOrTabletBrowser()) return;

      // Already attached to this track instance - only refresh enable state.
      if (attachedTrackRef.current === track && processorRef.current) {
        await applyEnabledState();
        return;
      }

      const epoch = ++attachEpochRef.current;
      setIsPending(true);
      try {
        const { KrispNoiseFilter, isKrispNoiseFilterSupported } = await import(
          '@livekit/krisp-noise-filter'
        );
        if (epoch !== attachEpochRef.current) return;

        if (!isKrispNoiseFilterSupported()) {
          supportCheckedRef.current = true;
          setSupportStatus('unsupported');
          setFallbackMessage(UNSUPPORTED_MESSAGE);
          setPreferredEnabled(false);
          setIsFilterEnabled(false);
          return;
        }

        supportCheckedRef.current = true;
        setSupportStatus('supported');

        const existing = track.getProcessor();
        if (existing?.name === PROCESSOR_NAME) {
          processorRef.current = existing as KrispNoiseFilterProcessor;
          attachedTrackRef.current = track;
          setFallbackMessage(null);
          await applyEnabledState();
          return;
        }

        if (!processorRef.current) {
          // NC model (not BVC): preserves multiple legitimate voices in group calls.
          processorRef.current = KrispNoiseFilter({ quality: 'medium', useBVC: false });
        }

        await track.setProcessor(processorRef.current);
        if (epoch !== attachEpochRef.current) {
          await track.stopProcessor().catch(() => undefined);
          return;
        }

        attachedTrackRef.current = track;
        setFallbackMessage(null);
        await applyEnabledState();
      } catch (err) {
        if (epoch !== attachEpochRef.current) return;
        console.warn('[Krisp] failed to attach noise filter; using raw mic track', err);
        setFallbackMessage(
          'Noise cancellation could not start. Using the standard microphone.',
        );
        setIsFilterEnabled(false);
      } finally {
        if (epoch === attachEpochRef.current) setIsPending(false);
      }
    },
    [active, applyEnabledState],
  );

  const detachProcessor = useCallback(async () => {
    attachEpochRef.current += 1;
    const track = attachedTrackRef.current;
    attachedTrackRef.current = null;
    try {
      if (track) {
        const current = track.getProcessor();
        if (current?.name === PROCESSOR_NAME) {
          await track.stopProcessor();
        }
      }
    } catch (err) {
      console.warn('[Krisp] failed to stop processor', err);
    } finally {
      processorRef.current = null;
      setIsFilterEnabled(false);
      setIsPending(false);
    }
  }, []);

  // Probe support once when the call becomes active (dynamic import keeps models out of the main bundle).
  useEffect(() => {
    if (!active || supportCheckedRef.current) return;
    let cancelled = false;

    (async () => {
      try {
        const supported =
          !isPhoneOrTabletBrowser() &&
          (await import('@livekit/krisp-noise-filter')).isKrispNoiseFilterSupported();
        if (cancelled) return;
        supportCheckedRef.current = true;
        if (supported) {
          setSupportStatus('supported');
          setFallbackMessage(null);
          setPreferredEnabled(defaultEnabled);
        } else {
          setSupportStatus('unsupported');
          setFallbackMessage(UNSUPPORTED_MESSAGE);
          setPreferredEnabled(false);
        }
      } catch {
        if (cancelled) return;
        supportCheckedRef.current = true;
        setSupportStatus('unsupported');
        setFallbackMessage(UNSUPPORTED_MESSAGE);
        setPreferredEnabled(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [active, defaultEnabled]);

  // Attach / re-attach when the local mic publication changes.
  useEffect(() => {
    if (!active || supportStatus === 'unsupported') return;

    const track = resolveLocalMicTrack(microphoneTrack);
    if (!track) return;

    void ensureProcessorOnTrack(track);
  }, [active, supportStatus, microphoneTrack, ensureProcessorOnTrack]);

  // Re-attach after reconnect / republish without relying solely on React pub identity.
  useEffect(() => {
    if (!active || !room || supportStatus === 'unsupported') return;

    const onLocalTrackPublished = (publication: LocalTrackPublication) => {
      if (publication.source !== Track.Source.Microphone) return;
      const track = resolveLocalMicTrack(publication);
      if (track) void ensureProcessorOnTrack(track);
    };

    room.on(RoomEvent.LocalTrackPublished, onLocalTrackPublished);
    return () => {
      room.off(RoomEvent.LocalTrackPublished, onLocalTrackPublished);
    };
  }, [active, room, supportStatus, ensureProcessorOnTrack]);

  // Pause processing while muted; resume when unmuted if still preferred.
  useEffect(() => {
    if (!active || !processorRef.current || !attachedTrackRef.current) return;
    void applyEnabledState();
  }, [active, microphoneEnabled, preferredEnabled, applyEnabledState]);

  // Full cleanup when call ends / container unmounts.
  useEffect(() => {
    if (!active) {
      void detachProcessor();
      return;
    }
    return () => {
      void detachProcessor();
    };
  }, [active, detachProcessor]);

  const setNoiseCancellationEnabled = useCallback(
    async (enabled: boolean) => {
      if (supportStatusRef.current === 'unsupported') {
        setFallbackMessage(UNSUPPORTED_MESSAGE);
        setPreferredEnabled(false);
        return;
      }

      setPreferredEnabled(enabled);
      preferredEnabledRef.current = enabled;

      if (!enabled) {
        if (processorRef.current) {
          setIsPending(true);
          try {
            await processorRef.current.setEnabled(false);
            setIsFilterEnabled(false);
          } catch (err) {
            console.warn('[Krisp] failed to disable filter', err);
          } finally {
            setIsPending(false);
          }
        }
        return;
      }

      const track =
        attachedTrackRef.current ?? resolveLocalMicTrack(microphoneTrack) ?? null;
      if (track) {
        await ensureProcessorOnTrack(track);
      }
    },
    [microphoneTrack, ensureProcessorOnTrack],
  );

  const statusLabel = (() => {
    if (supportStatus === 'checking') return 'Checking…';
    if (supportStatus === 'unsupported') return 'Unavailable';
    if (isPending) return preferredEnabled ? 'Starting…' : 'Updating…';
    if (!preferredEnabled) return 'Off';
    if (!microphoneEnabled) return 'Paused (muted)';
    if (isFilterEnabled) return 'On';
    if (fallbackMessage) return 'Unavailable';
    return 'Starting…';
  })();

  return {
    supportStatus,
    preferredEnabled,
    isFilterEnabled,
    isPending,
    statusLabel,
    fallbackMessage: supportStatus === 'unsupported' ? UNSUPPORTED_MESSAGE : fallbackMessage,
    setNoiseCancellationEnabled,
  };
}
