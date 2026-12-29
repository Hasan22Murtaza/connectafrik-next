export const HOLD_ATTRIBUTE = 'hold';

export type CallHoldParticipantState = {
  userId: string;
  identity: string;
  onHold: boolean;
};

export type CallHoldState = {
  callId: string;
  roomId: string;
  status: string;
  held: boolean;
  participants: CallHoldParticipantState[];
};

export function isHoldAttributeTrue(value: unknown): boolean {
  return String(value ?? '')
    .trim()
    .toLowerCase() === 'true';
}

export function participantHoldFromAttributes(
  attributes: Record<string, string> | undefined | null,
): boolean {
  return isHoldAttributeTrue(attributes?.[HOLD_ATTRIBUTE]);
}

export function anyParticipantOnHold(
  identities: Array<{ identity?: string; attributes?: Record<string, string> | null }>,
): boolean {
  return identities.some((participant) => participantHoldFromAttributes(participant.attributes));
}
