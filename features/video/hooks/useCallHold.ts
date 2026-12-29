'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LocalParticipant, Participant, Room } from 'livekit-client';
import { RoomEvent, RemoteTrackPublication } from 'livekit-client';
import { apiClient } from '@/lib/api-client';
import {
  anyParticipantOnHold,
  participantHoldFromAttributes,
  type CallHoldState,
} from '@/features/video/core/callHold';

type SavedMedia = {
  micEnabled: boolean;
  cameraEnabled: boolean;
  screenShareEnabled: boolean;
};

export function useCallHold(options: {
  room: Room | null;
  localParticipant: LocalParticipant | null;
  participants: Participant[];
  callId: string;
  enabled: boolean;
}) {
  const { room, localParticipant, participants, callId, enabled } = options;
  const [serverHeldIds, setServerHeldIds] = useState<Record<string, boolean>>({});
  const savedMediaRef = useRef<SavedMedia | null>(null);
  const appliedHoldRef = useRef(false);
  const localId = (localParticipant?.identity || '').trim().toLowerCase();

  const attributeHeld = useMemo(
    () => anyParticipantOnHold(participants),
    [participants],
  );
  const serverHeld = useMemo(
    () => Object.values(serverHeldIds).some(Boolean),
    [serverHeldIds],
  );
  const held = enabled && (attributeHeld || serverHeld);

  const holderName = useMemo(() => {
    const holder = participants.find((participant) => {
      const id = (participant.identity || '').trim().toLowerCase();
      return (
        participantHoldFromAttributes(participant.attributes) ||
        Boolean(id && serverHeldIds[id])
      );
    });
    if (!holder) return '';
    if ((holder.identity || '').trim().toLowerCase() === localId) return 'You';
    return holder.name || 'The other person';
  }, [localId, participants, serverHeldIds]);

  const refreshFromServer = useCallback(async () => {
    const id = callId.trim();
    if (!enabled || !id) return;
    try {
      const state = await apiClient.get<CallHoldState>(
        `/api/calls/${encodeURIComponent(id)}`,
        undefined,
        { bypassCache: true },
      );
      const next: Record<string, boolean> = {};
      for (const participant of state.participants || []) {
        const key = (participant.identity || participant.userId || '').trim().toLowerCase();
        if (key) next[key] = participant.onHold === true;
      }
      setServerHeldIds(next);
    } catch {
      // Attribute events remain the live source; GET is restore-only.
    }
  }, [callId, enabled]);

  const applyHoldMedia = useCallback(async () => {
    if (!room || !localParticipant) return;
    if (!savedMediaRef.current) {
      savedMediaRef.current = {
        micEnabled: localParticipant.isMicrophoneEnabled,
        cameraEnabled: localParticipant.isCameraEnabled,
        screenShareEnabled: localParticipant.isScreenShareEnabled,
      };
    }
    await localParticipant.setMicrophoneEnabled(false).catch(() => undefined);
    await localParticipant.setCameraEnabled(false).catch(() => undefined);
    if (localParticipant.isScreenShareEnabled) {
      await localParticipant.setScreenShareEnabled(false).catch(() => undefined);
    }
    for (const remote of room.remoteParticipants.values()) {
      for (const publication of remote.trackPublications.values()) {
        if (publication instanceof RemoteTrackPublication) {
          try {
            publication.setSubscribed(false);
          } catch {
            /* ignore */
          }
        }
      }
    }
    appliedHoldRef.current = true;
  }, [localParticipant, room]);

  const restoreHoldMedia = useCallback(async () => {
    if (!room || !localParticipant) return;
    const saved = savedMediaRef.current;
    savedMediaRef.current = null;
    appliedHoldRef.current = false;
    for (const remote of room.remoteParticipants.values()) {
      for (const publication of remote.trackPublications.values()) {
        if (publication instanceof RemoteTrackPublication) {
          try {
            publication.setSubscribed(true);
          } catch {
            /* ignore */
          }
        }
      }
    }
    if (!saved) return;
    await localParticipant.setMicrophoneEnabled(saved.micEnabled).catch(() => undefined);
    if (saved.cameraEnabled) {
      await localParticipant.setCameraEnabled(true).catch(() => undefined);
    }
    if (saved.screenShareEnabled) {
      await localParticipant.setScreenShareEnabled(true).catch(() => undefined);
    }
  }, [localParticipant, room]);

  useEffect(() => {
    if (!enabled) return;
    if (held) {
      void applyHoldMedia();
    } else if (appliedHoldRef.current) {
      void restoreHoldMedia();
    }
  }, [applyHoldMedia, enabled, held, restoreHoldMedia]);

  useEffect(() => {
    if (!room || !enabled) return;
    const syncFromRoom = () => {
      const next: Record<string, boolean> = {};
      const all = [room.localParticipant, ...room.remoteParticipants.values()];
      for (const participant of all) {
        const id = (participant.identity || '').trim().toLowerCase();
        if (id) next[id] = participantHoldFromAttributes(participant.attributes);
      }
      setServerHeldIds((prev) => ({ ...prev, ...next }));
    };
    const onAttributes = () => syncFromRoom();
    const onJoin = () => {
      syncFromRoom();
      void refreshFromServer();
    };
    const onTrackSubscribed = () => {
      if (!appliedHoldRef.current) return;
      for (const remote of room.remoteParticipants.values()) {
        for (const publication of remote.trackPublications.values()) {
          if (publication instanceof RemoteTrackPublication) {
            try {
              publication.setSubscribed(false);
            } catch {
              /* ignore */
            }
          }
        }
      }
    };
    room.on(RoomEvent.ParticipantAttributesChanged, onAttributes);
    room.on(RoomEvent.Connected, onJoin);
    room.on(RoomEvent.Reconnected, onJoin);
    room.on(RoomEvent.ParticipantConnected, onJoin);
    room.on(RoomEvent.ParticipantDisconnected, onJoin);
    room.on(RoomEvent.TrackSubscribed, onTrackSubscribed);
    if (room.state === 'connected') onJoin();
    return () => {
      room.off(RoomEvent.ParticipantAttributesChanged, onAttributes);
      room.off(RoomEvent.Connected, onJoin);
      room.off(RoomEvent.Reconnected, onJoin);
      room.off(RoomEvent.ParticipantConnected, onJoin);
      room.off(RoomEvent.ParticipantDisconnected, onJoin);
      room.off(RoomEvent.TrackSubscribed, onTrackSubscribed);
    };
  }, [enabled, refreshFromServer, room]);

  const participantOnHold = useCallback(
    (identity: string, attributes?: Record<string, string>) => {
      const id = identity.trim().toLowerCase();
      return participantHoldFromAttributes(attributes) || Boolean(id && serverHeldIds[id]);
    },
    [serverHeldIds],
  );

  return {
    held,
    holderName,
    refreshFromServer,
    participantOnHold,
  };
}

export function holdBannerText(options: {
  held: boolean;
  holderName: string;
}): string | null {
  if (!options.held) return null;
  const name = options.holderName.trim();
  if (name && name !== 'You') return `${name} put you on hold`;
  return 'The other person put you on hold';
}