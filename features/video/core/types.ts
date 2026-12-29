export type CallStatus =
  | 'connecting'
  | 'ringing'
  | 'connecting_media'
  | 'connected'
  | 'reconnecting'
  | 'ended';
export type SpeakerLevel = 'normal' | 'low' | 'loud';

/** In-call chrome (tiles, controls, PiP) should stay mounted through these. */
export function isInCallUiStatus(status: CallStatus): boolean {
  return status === 'connected' || status === 'connecting_media' || status === 'reconnecting';
}

/** Props for the call entry surface (`features/video/CallModal.tsx`). */
export interface CallModalProps {
  isOpen: boolean;
  onClose: () => void;
  callType: 'audio' | 'video';
  callerName: string;
  recipientName: string;
  callerAvatarUrl?: string;
  recipientAvatarUrl?: string;
  isGroupCallHint?: boolean;
  isIncoming?: boolean;
  onAccept?: () => void;
  onReject?: () => void;
  onCallEnd?: () => void;
  threadId?: string;
  currentUserId?: string;
  roomIdHint?: string;
  tokenHint?: string;
  callIdHint?: string;
  /** This person started the call (not somebody joining by link or from the chat). */
  startedByMe?: boolean;
  /** Staged from `/api/videosdk/room` when using LiveKit. */
  mediaProviderHint?: 'livekit' | 'videosdk';
  wsUrlHint?: string;
  e2eeKeyHint?: string;
  /** Outgoing sealed calls keep the media key in this tab. Incoming calls open their own seal. */
  e2eeSealedHint?: boolean;
}

/** @deprecated Use `CallModalProps` */
export type VideoSDKCallModalProps = CallModalProps;

export const SPEAKER_VOLUMES: Record<SpeakerLevel, number> = {
  normal: 0.85,
  loud: 1,
  low: 0.3,
};
