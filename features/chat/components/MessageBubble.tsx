"use client";

import MessageStatusIndicator from "@/features/chat/components/MessageStatusIndicator";
import type {
  ChatHeaderOptionsMenuItem,
  ChatHeaderOptionsMenuSection,
} from "@/features/chat/types/chatHeaderOptionsMenu";
import type { ChatMessage } from "@/features/chat/services/supabaseMessagingService";
import { getChatMessageAuthorId, supabaseMessagingService } from "@/features/chat/services/supabaseMessagingService";
import { ApiError } from "@/lib/api-client";
import {
  isViewOnceMessage,
  viewOnceKindFromMessage,
} from "@/features/chat/viewOnce";
import { toCallSessionStatusMessageType } from "@/features/chat/services/callSessionRealtime";
import {
  differenceInCalendarDays,
  format,
  isThisYear,
  isToday,
  isYesterday,
  startOfDay,
} from "date-fns";
import {
  Check,
  ChevronDown,
  ChevronsRight,
  Copy,
  Download,
  ExternalLink,
  Forward,
  Info,
  Languages,
  Loader2,
  Pencil,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  Pin,
  Reply,
  Share2,
  Smile,
  Square,
  Star,
  Timer,
  Trash2,
  UserPlus,
  Video,
  MessageSquare,
  Calendar,
  Phone,
} from '@/shared/icons';
import {
  disappearingSystemContentForViewer,
  normalizeDisappearingDurationSec,
} from "@/lib/chat/chatDisappearingMessages";
import {
  pinSystemContentForViewer,
} from "@/lib/chat/chatPinnedMessages";
import { formatScheduledCallWhen } from "@/lib/chat/scheduledCallMessages";
import {
  isScheduledCallEnded,
  isScheduledCallJoinWindow,
} from "@/lib/chat/scheduledCallTiming";
import React, { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-hot-toast";
import ReactionIcon, {
  KIND_TO_EMOJI,
  PICKER_REACTIONS,
  REACTION_CONFIG,
  type ReactionKind,
} from "@/shared/components/ReactionIcon";
import { TbMoodPlus } from "react-icons/tb";
import { useRouter } from "next/navigation";
import ChatMessageReactionsModal from "./ChatMessageReactionsModal";
import { type MessageTranslationTargetCode } from "@/features/chat/constants/messageTranslationLanguages";
import MessageAttachments from "./MessageAttachments";
import ViewOncePlaceholder from "./ViewOncePlaceholder";
import ChatMediaViewer, { type ChatMediaViewerItem } from "./ChatMediaViewer";
import {
  extractCribsTalkPostId,
  extractStickerUrl,
  isEmojiOnlyMessage,
  isVoiceNoteAttachment,
  participantNameColor,
  stickerStillFallbackUrl,
  stripCribsTalkPostUrls,
} from "./messageMediaUtils";
import { ChatRichTextRenderer } from "@/features/chat/richtext";
import { stripMarkdown } from "@/features/chat/richtext/markdown";
import PostLinkPreview from "@/features/social/components/PostLinkPreview";
import {
  resolvePreviewUrl,
  storedPreviewFromMessageMetadata,
} from "@/shared/utils/linkPreview";
import ChatLocationCard, {
  tryParseChatLocationContent,
} from "./ChatLocationCard";
import ChatPostCard from "./ChatPostCard";

const WA_QUICK_REACTION_EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🙏"] as const;
const CHAT_EXTRA_REACTIONS: ReactionKind[] = [...PICKER_REACTIONS, "idea", "clap"];

export function formatChatDateDividerLabel(date: Date): string {
  if (isToday(date)) return "Today";
  if (isYesterday(date)) return "Yesterday";
  const todayStart = startOfDay(new Date());
  const dStart = startOfDay(date);
  const daysAgo = differenceInCalendarDays(todayStart, dStart);
  if (daysAgo >= 2 && daysAgo <= 6) {
    return format(date, "EEEE");
  }
  return isThisYear(date) ? format(date, "MMMM d") : format(date, "MMMM d, yyyy");
}

export function ChatDateDivider({ dateIso }: { dateIso: string }) {
  const label = formatChatDateDividerLabel(new Date(dateIso));
  return (
    <div className="flex justify-center py-2">
      <span className="chat-date-chip rounded-[7px] border border-[#e9edef] bg-white px-3 py-[5px] text-[12.5px] font-medium text-[#54656f] shadow-[0_1px_0.5px_rgba(11,20,26,0.08)] dark:border-border dark:bg-surface dark:text-content-secondary">
        {label}
      </span>
    </div>
  );
}

export function ChatUnreadDivider() {
  return (
    <div className="relative my-2.5 flex items-center justify-center px-2" role="separator" aria-label="Unread messages">
      <div className="absolute inset-x-3 top-1/2 h-px bg-[#e9edef] dark:bg-border sm:inset-x-6" />
      <span className="chat-date-chip relative z-[1] rounded-[7px] border border-[#e9edef] bg-white px-2.5 py-[3px] text-[11px] font-medium uppercase tracking-wide text-[#54656f] dark:border-border dark:bg-surface dark:text-content-secondary">
        Unread messages
      </span>
    </div>
  );
}

function ScheduledCallMessageCard({
  message,
  canJoinScheduledCall = false,
  onJoinScheduledCall,
  onViewScheduledCall,
}: {
  message: ChatMessage;
  canJoinScheduledCall?: boolean;
  onJoinScheduledCall?: (opts?: {
    callType?: "audio" | "video";
    scheduledCallId?: string | null;
  }) => void;
  onViewScheduledCall?: (scheduledCallId: string | null) => void;
}) {
  const meta = (message.metadata || {}) as {
    call_type?: string | null;
    scheduled_at?: string | null;
    timezone?: string | null;
    title?: string | null;
    scheduled_call_id?: string | null;
  };
  const callType = meta.call_type === "video" ? "video" : "audio";
  const scheduledAt =
    typeof meta.scheduled_at === "string" && meta.scheduled_at
      ? meta.scheduled_at
      : message.created_at;
  const scheduledCallId =
    typeof meta.scheduled_call_id === "string" && meta.scheduled_call_id
      ? meta.scheduled_call_id
      : null;

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const ended = isScheduledCallEnded(scheduledAt, null, now);
  const inJoinWindow = isScheduledCallJoinWindow(scheduledAt, null, now);
  const canJoinNow = !ended && (canJoinScheduledCall || inJoinWindow);
  const whenLabel = formatScheduledCallWhen(scheduledAt, meta.timezone);
  const title =
    typeof meta.title === "string" && meta.title.trim() ? meta.title.trim() : null;

  return (
    <div className="mb-2 flex justify-center animate-[chatMsgIn_200ms_ease-out]">
      <div className="w-full max-w-[min(92%,22rem)] overflow-hidden rounded-[8px] border border-[#e9edef] bg-white text-left shadow-[0_1px_0.5px_rgba(11,20,26,0.08)] dark:border-border dark:bg-surface">
        <div className="flex items-start gap-2.5 px-3.5 pt-2.5 pb-2">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-secondary text-content-secondary">
            <Calendar className="h-4 w-4" aria-hidden />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-content">
              {title ||
                (callType === "video"
                  ? "Scheduled video call"
                  : "Scheduled voice call")}
            </p>
            <p className="mt-0.5 text-[12px] leading-snug text-[#54656f] dark:text-content-secondary">
              {whenLabel}
            </p>
            <p className="mt-1 text-[11px] text-content-tertiary">
              {callType === "video" ? "Video call" : "Voice call"}
            </p>
          </div>
          {canJoinNow ? (
            <button
              type="button"
              onClick={() =>
                onJoinScheduledCall?.({
                  callType,
                  scheduledCallId,
                })
              }
              className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-full bg-green-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-green-700"
            >
              <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden />
              Join
            </button>
          ) : null}
        </div>
        <div className="border-t border-[#e9edef] dark:border-border">
          {ended ? (
            <div className="px-3.5 py-2.5 text-center text-[13px] font-medium text-content-tertiary">
              Event has ended
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onViewScheduledCall?.(scheduledCallId)}
              className="w-full px-2 py-2.5 text-center text-[13px] font-semibold text-primary-600 transition hover:bg-surface-hover"
            >
              View schedule
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function isEditableTextMessage(m: ChatMessage): boolean {
  if (m.is_deleted) return false;
  if (isViewOnceMessage(m)) return false;
  const t = m.message_type || "text";
  return t === "text";
}

function isForwardableChatMessage(m: ChatMessage): boolean {
  if (m.is_deleted) return false;
  if (isViewOnceMessage(m)) return false;
  const hasText = Boolean(m.content?.trim());
  const hasAtt = Boolean(m.attachments && m.attachments.length > 0);
  return hasText || hasAtt;
}

function formatReplyQuote(message: ChatMessage | null | undefined): {
  senderName: string;
  preview: string;
} {
  if (!message) {
    return { senderName: "Reply", preview: "Original message" };
  }

  const senderName = message.sender?.name || "Unknown";
  if (message.is_deleted) {
    return { senderName, preview: "This message was deleted" };
  }
  if (isViewOnceMessage(message)) {
    const kind = viewOnceKindFromMessage(message);
    if (message.view_once_opened) {
      return { senderName, preview: kind === "video" ? "Opened video" : "Opened photo" };
    }
    return { senderName, preview: kind === "video" ? "Video · View once" : "Photo · View once" };
  }
  if (message.attachments?.length) {
    const att = message.attachments[0];
    if (att.type === "image") return { senderName, preview: "Photo" };
    if (att.type === "video") return { senderName, preview: "Video" };
    return { senderName, preview: att.name || "Attachment" };
  }

  const mt = (message.message_type || "text").toLowerCase();
  if (mt === "location") return { senderName, preview: "Location" };
  if (mt === "audio" || mt === "voice") return { senderName, preview: "Voice message" };

  const text = stripMarkdown(message.content || "").replace(/\s+/g, " ").trim();
  return { senderName, preview: text || "Message" };
}

/** WhatsApp-style voice / missed call row inside a bubble */
function getCallBubblePresentation(
  message: ChatMessage,
): { variant: "missed" | "voice" | "video"; title: string; subtitle: string } | null {
  const mt = (message.message_type || "").toLowerCase();
  const content = (message.content || "").trim();
  const contentLower = content.toLowerCase();
  const callType =
    typeof message.metadata?.callType === "string"
      ? message.metadata.callType.toLowerCase()
      : typeof message.metadata?.call_type === "string"
        ? message.metadata.call_type.toLowerCase()
        : "audio";

  if (mt === "accepted_on_another_device") {
    return {
      variant: callType === "video" ? "video" : "voice",
      title: callType === "video" ? "Video call" : "Voice call",
      subtitle: "Accepted on another device",
    };
  }

  if (mt === "missed" || contentLower === "missed call") {
    const isVideo = callType === "video";
    return {
      variant: "missed",
      title: isVideo ? "Missed video call" : "Missed voice call",
      subtitle: "Click to call back",
    };
  }
  if (mt === "declined") {
    const isVideo = callType === "video";
    return {
      variant: isVideo ? "video" : "voice",
      title: isVideo ? "Video call" : "Voice call",
      subtitle: content || "No answer",
    };
  }
  return null;
}

function getCallStatusChip(message: ChatMessage): "missed" | "ended" | null {
  const messageType = toCallSessionStatusMessageType(message.message_type || "").toLowerCase();
  const content = (message.content || "").trim().toLowerCase();
  if (messageType === "missed" || content === "missed call") return "missed";
  if (messageType === "ended" || content === "call ended") return "ended";
  return null;
}

function getCallType(message: ChatMessage): "audio" | "video" {
  const metadata = message.metadata;
  const callType =
    typeof metadata?.callType === "string"
      ? metadata.callType
      : typeof metadata?.call_type === "string"
        ? metadata.call_type
        : "";
  return callType.toLowerCase() === "video" ? "video" : "audio";
}

function CallStatusChip({
  status,
  callType,
  onRecallCall,
}: {
  status: "missed" | "ended";
  callType: "audio" | "video";
  onRecallCall?: (callType: "audio" | "video") => void;
}) {
  const label = status === "missed" ? "Missed call" : "Call ended";
  const CallIcon = status === "missed" ? PhoneMissed : PhoneIncoming;
  return (
    <div className="mb-2 flex justify-center animate-[chatMsgIn_200ms_ease-out]">
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          onRecallCall?.(callType);
        }}
        disabled={!onRecallCall}
        aria-label={`${label}. Call back`}
        className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-medium text-content-secondary  transition  hover:bg-gray-50 hover:text-primary-700 disabled:cursor-default disabled:hover:border-border disabled:hover:bg-surface disabled:hover:text-content-secondary dark:hover:bg-primary-500/10 dark:hover:text-primary-300"
      >
        <CallIcon
          className={`h-3.5 w-3.5 ${status === "missed" ? "text-red-600" : "text-primary-600"}`}
          aria-hidden
        />
        <span>{label}</span>
        <span className="text-primary-600">Call back</span>
      </button>
    </div>
  );
}

interface MessageBubbleProps {
  message: ChatMessage;
  threadId: string;
  isOwnMessage: boolean;
  currentUserId: string;
  currentUserAvatarUrl?: string;
  threadParticipants?: string[];
  participantPresence?: Record<string, "online" | "offline">;
  onReply?: (message: ChatMessage) => void;
  onForward?: (message: ChatMessage) => void;
  onDelete?: (
    messageId: string,
    deleteForEveryone: boolean,
    attachmentId?: string
  ) => void | Promise<void>;
  onBeginEdit?: (message: ChatMessage) => void;
  onScrollToMessage?: (messageId: string) => void;
  repliedToMessage?: ChatMessage | null;
  highlighted?: boolean;
  composerEditingMessageId?: string | null;
  onReact?: (messageId: string, emoji: string) => void;
  onShowInfo?: (message: ChatMessage) => void;
  selectionMode?: boolean;
  isMessageSelected?: boolean;
  onEnterSelection?: (message: ChatMessage) => void;
  onToggleSelect?: (message: ChatMessage) => void;
  onToggleStar?: (message: ChatMessage) => void;
  /** When set, show Pin/Unpin in the overflow menu. */
  onTogglePin?: (message: ChatMessage) => void;
  /** Group chats: start a 1:1 reply quoting this message */
  onReplyPrivately?: (message: ChatMessage) => void;
  /** Group chats: open a 1:1 chat with the sender */
  onMessageSender?: (message: ChatMessage) => void;
  /** Group chats only: show avatar + name above inbound bubbles */
  showSenderHeader?: boolean;
  /** Group chats only: tap a reaction chip to see who reacted. */
  isGroupChat?: boolean;
  translationDisplay?: {
    text: string;
    isTranslated: boolean;
    language: MessageTranslationTargetCode | null;
  };
  isTranslating?: boolean;
  activeTranslationLanguage?: MessageTranslationTargetCode | null;
  showOriginalOverride?: boolean;
  defaultTranslateLanguage?: MessageTranslationTargetCode;
  /** When a receive language is chosen, each message can be translated on its own. */
  perMessageTranslateEnabled?: boolean;
  onTranslateMessage?: (language: MessageTranslationTargetCode) => void;
  onToggleShowOriginal?: () => void;
  isUploading?: boolean;
  uploadProgressById?: Record<string, number>;
  onCancelUpload?: () => void;
  /** First bubble in a consecutive same-sender cluster - shows the WhatsApp tail */
  // showTail?: boolean;
  /** Last bubble in a consecutive same-sender cluster */
  isClusterEnd?: boolean;
  readOnly?: boolean;
  canJoinScheduledCall?: boolean;
  onJoinScheduledCall?: (opts?: {
    callType?: "audio" | "video";
    scheduledCallId?: string | null;
  }) => void;
  onViewScheduledCall?: (scheduledCallId: string | null) => void;
  onRecallCall?: (callType: "audio" | "video") => void;
}

export const MessageBubble: React.FC<MessageBubbleProps> = ({
  message,
  threadId,
  isOwnMessage,
  currentUserId,
  currentUserAvatarUrl,
  threadParticipants = [],
  participantPresence = {},
  onReply,
  onForward,
  onDelete,
  onBeginEdit,
  onScrollToMessage,
  repliedToMessage = null,
  highlighted = false,
  composerEditingMessageId = null,
  onReact,
  onShowInfo,
  selectionMode = false,
  isMessageSelected = false,
  onEnterSelection,
  onToggleSelect,
  onToggleStar,
  onTogglePin,
  onReplyPrivately,
  onMessageSender,
  showSenderHeader = false,
  isGroupChat = false,
  translationDisplay,
  isTranslating = false,
  activeTranslationLanguage = null,
  showOriginalOverride = false,
  defaultTranslateLanguage = "en",
  perMessageTranslateEnabled = false,
  onTranslateMessage,
  onToggleShowOriginal,
  isUploading = false,
  uploadProgressById,
  onCancelUpload,
  // showTail = true,
  isClusterEnd = true,
  canJoinScheduledCall = false,
  onJoinScheduledCall,
  onViewScheduledCall,
  onRecallCall,
  readOnly = false,
}) => {
  // Declare early - handlers below must not hit TDZ on `isDeleted`.
  const isDeleted = Boolean(message.is_deleted);
  const isDeletedForMe = message.deleted_for?.includes(currentUserId) ?? false;

  const [showMenu, setShowMenu] = useState(false);
  const [showReactionPicker, setShowReactionPicker] = useState(false);
  const [showQuickReactions, setShowQuickReactions] = useState(false);
  const [menuPlacement, setMenuPlacement] = useState<"above" | "below" | "side">("below");
  const [touchStart, setTouchStart] = useState<number | null>(null);
  const [touchEnd, setTouchEnd] = useState<number | null>(null);
  const reactionPickerCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const quickReactionsRef = useRef<HTMLDivElement | null>(null);
  const bubbleBlockRef = useRef<HTMLDivElement | null>(null);
  const messageMenuRef = useRef<HTMLDivElement | null>(null);
  const [expandedMessages, setExpandedMessages] = useState<Record<string, boolean>>({});
  const [replyQuoteExpanded, setReplyQuoteExpanded] = useState(false);
  const [showReactionsModal, setShowReactionsModal] = useState(false);
  const [mediaViewer, setMediaViewer] = useState<{
    items: ChatMediaViewerItem[];
    index: number;
    viewOnce?: boolean;
    messageId?: string;
  } | null>(null);
  const [viewOnceOpening, setViewOnceOpening] = useState(false);
  const [viewOnceOpenedLocal, setViewOnceOpenedLocal] = useState(false);
  const viewOnceBlobUrlsRef = useRef<string[]>([]);

  const router = useRouter();
  const MENU_VIEWPORT_GAP = 8;
  /** Conservative height for reactions + overflow menu so we pick above/below before paint. */
  const ESTIMATED_MENU_HEIGHT = 320;
  const MESSAGE_PREVIEW_LIMIT = 220;
  const REPLY_QUOTE_PREVIEW_LIMIT = 120;

  const computeMenuPlacement = useCallback((): "above" | "below" | "side" => {
    const el = bubbleBlockRef.current;
    if (!el) return "below";
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - MENU_VIEWPORT_GAP;
    const spaceAbove = rect.top - MENU_VIEWPORT_GAP;
    const spaceRight = window.innerWidth - rect.right - MENU_VIEWPORT_GAP;
    const spaceLeft = rect.left - MENU_VIEWPORT_GAP;

    if (spaceBelow >= ESTIMATED_MENU_HEIGHT) return "below";
    if (spaceAbove >= ESTIMATED_MENU_HEIGHT) return "above";

    if (spaceRight >= 220 && spaceLeft >= 220) return "side";
    return spaceBelow >= spaceAbove ? "below" : "above";
  }, []);

  const toggleMessageMenu = useCallback(() => {
    setShowQuickReactions(false);
    setShowMenu((open) => {
      if (open) return false;
      setMenuPlacement(computeMenuPlacement());
      return true;
    });
  }, [computeMenuPlacement]);

  const openMessageMenu = useCallback(() => {
    setShowQuickReactions(false);
    setMenuPlacement(computeMenuPlacement());
    setShowMenu(true);
  }, [computeMenuPlacement]);

  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTriggeredRef = useRef(false);

  const clearLongPressTimer = useCallback(() => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  const handleContextMenu = useCallback(
    (e: React.MouseEvent) => {
      if (readOnly || selectionMode || isDeleted) return;
      e.preventDefault();
      openMessageMenu();
    },
    [readOnly, selectionMode, isDeleted, openMessageMenu]
  );

  useLayoutEffect(() => {
    if (!showMenu) return;
    const el = bubbleBlockRef.current;
    const menuEl = messageMenuRef.current;
    if (!el || !menuEl) return;

    const rect = el.getBoundingClientRect();
    const menuHeight = menuEl.getBoundingClientRect().height;
    const spaceBelow = window.innerHeight - rect.bottom - MENU_VIEWPORT_GAP;
    const spaceAbove = rect.top - MENU_VIEWPORT_GAP;
    const spaceRight = window.innerWidth - rect.right - MENU_VIEWPORT_GAP;
    const spaceLeft = rect.left - MENU_VIEWPORT_GAP;
    const fitsBelow = spaceBelow >= menuHeight;
    const fitsAbove = spaceAbove >= menuHeight;

    setMenuPlacement((prev) => {
      if (fitsBelow) return "below";
      if (fitsAbove) return "above";
      if (spaceRight >= 220 && spaceLeft >= 220) return "side";
      return prev === "below" ? "above" : prev === "above" ? "below" : "below";
    });
  }, [showMenu, showReactionPicker]);

  useLayoutEffect(() => {
    if (!showQuickReactions) return;
    setMenuPlacement(computeMenuPlacement());
    const el = bubbleBlockRef.current;
    const quickEl = quickReactionsRef.current;
    if (!el || !quickEl) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - MENU_VIEWPORT_GAP;
    const spaceAbove = rect.top - MENU_VIEWPORT_GAP;
    // prefer below if there's room, otherwise above
    setMenuPlacement((prev) => (spaceBelow >= 120 ? "below" : spaceAbove >= 120 ? "above" : prev));
  }, [showQuickReactions, computeMenuPlacement]);

  const handleReactionPickerEnter = useCallback(() => {
    if (reactionPickerCloseTimer.current) {
      clearTimeout(reactionPickerCloseTimer.current);
      reactionPickerCloseTimer.current = null;
    }
  }, []);

  const handleReactionPickerLeave = useCallback(() => {
    reactionPickerCloseTimer.current = setTimeout(() => {
      setShowReactionPicker(false);
    }, 280);
  }, []);

  const minSwipeDistance = 50;

  const handleTouchStart = (e: React.TouchEvent) => {
    setTouchEnd(null);
    setTouchStart(e.targetTouches[0].clientX);
    longPressTriggeredRef.current = false;
    clearLongPressTimer();
    if (readOnly || selectionMode || isDeleted) return;
    longPressTimerRef.current = setTimeout(() => {
      longPressTriggeredRef.current = true;
      openMessageMenu();
    }, 480);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    setTouchEnd(e.targetTouches[0].clientX);
    // Cancel long-press if the finger moves (swipe-to-reply path).
    if (touchStart != null) {
      const dx = Math.abs(e.targetTouches[0].clientX - touchStart);
      if (dx > 12) clearLongPressTimer();
    }
  };

  const handleTouchEnd = () => {
    clearLongPressTimer();
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      setTouchStart(null);
      setTouchEnd(null);
      return;
    }
    if (!touchStart || !touchEnd) return;
    const distance = touchStart - touchEnd;
    const isRightSwipe = distance < -minSwipeDistance;
    if (isRightSwipe && onReply && !selectionMode) onReply(message);
  };

  const handleDelete = (deleteForEveryone: boolean) => {
    onDelete?.(message.id, deleteForEveryone);
    setShowMenu(false);
  };

  const handleViewerDelete = async (deleteForEveryone: boolean, attachmentId: string) => {
    const viewerItems = mediaViewer?.items ?? [];
    const attachmentCount = message.attachments?.length ?? viewerItems.length;
    try {
      await onDelete?.(
        message.id,
        deleteForEveryone,
        attachmentCount > 1 ? attachmentId : undefined
      );
    } catch {
      return;
    }
    const remaining = viewerItems.filter((item) => item.id !== attachmentId);
    if (remaining.length === 0) {
      closeMediaViewer();
      return;
    }
    const nextIndex = Math.min(mediaViewer?.index ?? 0, remaining.length - 1);
    setMediaViewer({
      items: remaining,
      index: nextIndex,
      viewOnce: mediaViewer?.viewOnce,
      messageId: mediaViewer?.messageId,
    });
  };

  const startComposerEdit = () => {
    if (!isOwnMessage || !onBeginEdit || !isEditableTextMessage(message)) return;
    onBeginEdit(message);
    setShowMenu(false);
  };

  const handleReply = () => {
    onReply?.(message);
    setShowMenu(false);
  };

  const handleCopyText = async () => {
    const txt = (translationDisplay?.text || message.content || "").trim();
    if (!txt) return;
    try {
      await navigator.clipboard.writeText(stripMarkdown(txt));
      toast.success("Copied");
    } catch {
      toast.error("Could not copy");
    }
    setShowMenu(false);
  };

  React.useEffect(() => {
    if (!showMenu && !showQuickReactions && !showReactionPicker) return;
    const handlePointerDown = (e: PointerEvent) => {
      const el = bubbleBlockRef.current;
      if (el && e.target instanceof Node && el.contains(e.target)) return;
      setShowMenu(false);
      setShowQuickReactions(false);
      setShowReactionPicker(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [showMenu, showQuickReactions, showReactionPicker]);

  React.useEffect(() => {
    return () => clearLongPressTimer();
  }, [clearLongPressTimer]);

  const canEditMessage = isOwnMessage && Boolean(onBeginEdit) && isEditableTextMessage(message);
  const canDeleteForEveryone = isOwnMessage && Boolean(onDelete);
  const canDeleteForMe = Boolean(onDelete);
  const canForward = Boolean(onForward) && isForwardableChatMessage(message);
  const canShowInfo = isOwnMessage && Boolean(onShowInfo) && !isDeleted;
  const canCopy = Boolean((message.content || "").trim());
  const hasAttachments = Boolean(message.attachments && message.attachments.length > 0);
  const isViewOnce = isViewOnceMessage(message);
  // Sender: reflect claim/opened from server. Recipient: only mark opened after a
  // successful view (close) or a definitive "gone" response - so failed loads stay tappable.
  const viewOnceOpened = isOwnMessage
    ? Boolean(message.view_once_opened) || viewOnceOpenedLocal
    : viewOnceOpenedLocal;
  const viewOnceKind = viewOnceKindFromMessage(message);
  const canSaveOrOpen = hasAttachments && !isDeleted && !isUploading && !isViewOnce;
  const canSelect = Boolean(onEnterSelection) && !isDeleted;
  const senderId = getChatMessageAuthorId(message);
  const senderName = (message.sender?.name || "User").trim() || "User";
  const canReplyPrivately =
    Boolean(onReplyPrivately) && !isOwnMessage && !isDeleted && Boolean(senderId);
  const canMessageSender =
    Boolean(onMessageSender) && !isOwnMessage && !isDeleted && Boolean(senderId);
  const messageSenderLabel =
    senderName.length > 28 ? `Message ${senderName.slice(0, 26)}...` : `Message ${senderName}`;
  const canTranslate =
    Boolean(onTranslateMessage) &&
    perMessageTranslateEnabled &&
    !isDeleted &&
    (message.message_type || "text") === "text" &&
    Boolean((message.content || "").trim());
  const offerTranslateLink = canTranslate;
  const translateActionClass = `inline-flex items-center gap-1 text-[11px] font-medium hover:underline ${
    isOwnMessage ? "text-[#c45a18] dark:text-orange-300" : "text-primary-600"
  }`;
  const showOverflowMenu =
    canEditMessage ||
    canDeleteForMe ||
    canForward ||
    canShowInfo ||
    canCopy ||
    canSaveOrOpen ||
    canSelect ||
    canReplyPrivately ||
    canMessageSender ||
    Boolean(onReply) ||
    Boolean(onToggleStar) ||
    Boolean(onTogglePin);

  // const handleContextMenu = (e: React.MouseEvent) => {
  //   e.preventDefault();
  //   if (!showOverflowMenu && !onReact) return;
  //   openMessageMenu();
  // };

  const handleForwardClick = () => {
    if (onForward && isForwardableChatMessage(message)) onForward(message);
    setShowMenu(false);
  };

  const firstAttachment = message.attachments?.[0];

  const handleSaveAs = () => {
    if (isViewOnceMessage(message) || !firstAttachment?.url) return;
    setShowMenu(false);
    const toastId = toast.loading("Downloading…");
    void import("@/shared/lib/cdnDownload")
      .then(({ downloadCdnFile, isDownloadCancelledError }) =>
        downloadCdnFile(firstAttachment.url, {
          fileName: firstAttachment.name || "file",
          mimeType: firstAttachment.mimeType,
          onProgress: ({ percent }) => {
            toast.loading(`Downloading… ${percent}%`, { id: toastId });
          },
        }).then(
          () => toast.success("Download complete", { id: toastId }),
          (error) => {
            if (isDownloadCancelledError(error)) {
              toast.dismiss(toastId);
              return;
            }
            console.error("Attachment download failed:", error);
            toast.error("Could not download file", { id: toastId });
          }
        )
      )
      .catch((error) => {
        console.error("Attachment download failed:", error);
        toast.error("Could not download file", { id: toastId });
      });
  };

  const handleOpenWith = () => {
    if (isViewOnceMessage(message) || !firstAttachment?.url) return;
    window.open(firstAttachment.url, "_blank", "noopener,noreferrer");
    setShowMenu(false);
  };

  const handleShareAttachment = async () => {
    if (isViewOnceMessage(message) || !firstAttachment?.url) return;
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({
          title: firstAttachment.name || "Attachment",
          url: firstAttachment.url,
        });
      } else {
        await navigator.clipboard.writeText(firstAttachment.url);
        toast.success("Link copied");
      }
    } catch {
      /* user cancelled share */
    }
    setShowMenu(false);
  };

  const revokeViewOnceBlobs = useCallback(() => {
    viewOnceBlobUrlsRef.current.forEach((url) => {
      try {
        URL.revokeObjectURL(url);
      } catch {
        /* ignore */
      }
    });
    viewOnceBlobUrlsRef.current = [];
  }, []);

  const closeMediaViewer = useCallback(() => {
    const wasViewOnce = Boolean(mediaViewer?.viewOnce);
    const viewOnceMessageId = mediaViewer?.messageId;
    revokeViewOnceBlobs();
    setMediaViewer(null);
    if (wasViewOnce && viewOnceMessageId) {
      setViewOnceOpenedLocal(true);
      void supabaseMessagingService.completeViewOnce(threadId, viewOnceMessageId);
    }
  }, [mediaViewer, revokeViewOnceBlobs, threadId]);

  const handleOpenViewOnce = useCallback(async () => {
    if (!isViewOnceMessage(message) || isOwnMessage || viewOnceOpening) return;
    if (viewOnceOpenedLocal) {
      toast.error("This message is no longer available");
      return;
    }
    setViewOnceOpening(true);
    revokeViewOnceBlobs();
    try {
      const claimed = await supabaseMessagingService.claimViewOnce(threadId, message.id);
      const sealedByOrder = (message.attachments || []).filter((a) => a.sealed);
      const items: ChatMediaViewerItem[] = [];
      for (const att of claimed.attachments) {
        const mime = (att.mimeType || "").toLowerCase();
        const name = (att.name || "").toLowerCase();
        const mediaType: "image" | "video" | null =
          att.type === "image" || mime.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif|bmp|avif)$/i.test(name)
            ? "image"
            : att.type === "video" || mime.startsWith("video/") || /\.(mp4|webm|mov|m4v|mkv|m3u8)$/i.test(name)
              ? "video"
              : null;
        if (!mediaType) continue;

        let blob = await supabaseMessagingService.fetchViewOnceMedia(
          threadId,
          message.id,
          att.id,
          claimed.token
        );
        const sealed =
          message.attachments?.find((a) => a.id === att.id)?.sealed ||
          sealedByOrder[items.length]?.sealed;
        if (message.e2ee_version === 2 || message.e2ee_version === 3) {
          if (!sealed?.key || !sealed.sha256) {
            throw new Error("This message can't be read on this device");
          }
          const { openAttachment } = await import("@/lib/message-e2ee/attachment-seal");
          const opened = await openAttachment(new Uint8Array(await blob.arrayBuffer()), sealed.key, sealed.sha256);
          blob = opened.type
            ? opened
            : new Blob([await opened.arrayBuffer()], { type: sealed.plainMime || att.mimeType });
        }
        const objectUrl = URL.createObjectURL(blob);
        viewOnceBlobUrlsRef.current.push(objectUrl);
        items.push({
          id: att.id,
          url: objectUrl,
          name: att.name,
          type: mediaType,
          mimeType: att.mimeType || (mediaType === "video" ? "video/mp4" : "image/jpeg"),
        });
      }
      if (!items.length) {
        // Do not call completeViewOnce here - that would delete storage after a type/fetch glitch.
        toast.error("Could not load View Once media. Tap to try again.");
        return;
      }
      setMediaViewer({ items, index: 0, viewOnce: true, messageId: message.id });
    } catch (error) {
      revokeViewOnceBlobs();
      const status = error instanceof ApiError ? error.status : 0;
      if (status === 409 || status === 410) {
        setViewOnceOpenedLocal(true);
        toast.error("This message is no longer available");
      } else if (status === 403) {
        toast.error("You cannot open this View Once message");
      } else {
        // Keep placeholder tappable so reclaim can retry while storage exists.
        toast.error(error instanceof Error ? error.message : "Could not open View Once message");
      }
    } finally {
      setViewOnceOpening(false);
    }
  }, [isOwnMessage, message, revokeViewOnceBlobs, threadId, viewOnceOpenedLocal, viewOnceOpening]);

  React.useEffect(() => {
    setViewOnceOpenedLocal(false);
  }, [message.id]);

  React.useEffect(() => {
    return () => {
      viewOnceBlobUrlsRef.current.forEach((url) => {
        try {
          URL.revokeObjectURL(url);
        } catch {
          /* ignore */
        }
      });
    };
  }, []);

  const handleSelect = () => {
    onEnterSelection?.(message);
    setShowMenu(false);
  };

  const messageOverflowMenuSections = useMemo((): ChatHeaderOptionsMenuSection[] => {
    const primary: ChatHeaderOptionsMenuItem[] = [
      ...(canShowInfo
        ? [
          {
            id: "message-info",
            label: "Message info",
            Icon: Info,
            onClick: () => {
              onShowInfo?.(message);
              setShowMenu(false);
            },
          },
        ]
        : []),
      ...(onReply
        ? [
          {
            id: "reply",
            label: "Reply",
            Icon: Reply,
            onClick: () => {
              handleReply();
            },
          },
        ]
        : []),
      ...(canReplyPrivately
        ? [
          {
            id: "reply-privately",
            label: "Reply privately",
            Icon: UserPlus,
            onClick: () => {
              onReplyPrivately?.(message);
              setShowMenu(false);
            },
          },
        ]
        : []),
      ...(canMessageSender
        ? [
          {
            id: "message-sender",
            label: messageSenderLabel,
            Icon: MessageSquare,
            onClick: () => {
              onMessageSender?.(message);
              setShowMenu(false);
            },
          },
        ]
        : []),
      ...(canCopy
        ? [
          {
            id: "copy",
            label: "Copy",
            Icon: Copy,
            onClick: () => {
              void handleCopyText();
            },
          },
        ]
        : []),
      ...(canForward
        ? [
          {
            id: "forward",
            label: "Forward",
            Icon: Forward,
            onClick: () => {
              handleForwardClick();
            },
          },
        ]
        : []),
      ...(onToggleStar && !isDeleted
        ? [
          {
            id: "star",
            label: message.is_starred ? "Unstar" : "Star",
            Icon: Star,
            onClick: () => {
              onToggleStar(message);
              setShowMenu(false);
            },
          },
        ]
        : []),
      ...(onTogglePin && !isDeleted && !isViewOnce
        ? [
          {
            id: "pin",
            label: message.is_pinned ? "Unpin" : "Pin",
            Icon: Pin,
            onClick: () => {
              onTogglePin(message);
              setShowMenu(false);
            },
          },
        ]
        : []),
      ...(canEditMessage
        ? [
          {
            id: "edit",
            label: "Edit",
            Icon: Pencil,
            onClick: () => {
              startComposerEdit();
            },
          },
        ]
        : []),
    ];

    const media: ChatHeaderOptionsMenuItem[] = [
      ...(canSelect
        ? [
          {
            id: "select",
            label: "Select",
            Icon: Square,
            onClick: handleSelect,
          },
        ]
        : []),
      ...(canSaveOrOpen
        ? [
          {
            id: "save-as",
            label: "Save as",
            Icon: Download,
            onClick: handleSaveAs,
          },
          {
            id: "share",
            label: "Share",
            Icon: Share2,
            onClick: () => {
              void handleShareAttachment();
            },
          },
          {
            id: "open-with",
            label: "Open with",
            Icon: ExternalLink,
            onClick: handleOpenWith,
          },
        ]
        : []),
    ];

    const destructive: ChatHeaderOptionsMenuItem[] = [
      ...(canDeleteForMe
        ? [
            {
              id: "delete-for-me",
              label: "Delete for me",
              Icon: Trash2,
              onClick: () => handleDelete(false),
            },
          ]
        : []),
      ...(canDeleteForEveryone
        ? [
            {
              id: "delete-for-everyone",
              label: "Delete for everyone",
              Icon: Trash2,
              tone: "danger" as const,
              onClick: () => handleDelete(true),
            },
          ]
        : []),
    ];

    return [
      { id: "primary", items: primary },
      ...(media.length > 0 ? [{ id: "media", items: media }] : []),
      ...(destructive.length > 0 ? [{ id: "destructive", items: destructive }] : []),
    ];
  }, [
    message,
    onReply,
    onForward,
    onBeginEdit,
    onDelete,
    onShowInfo,
    onToggleStar,
    onTogglePin,
    onReplyPrivately,
    onMessageSender,
    canReplyPrivately,
    canMessageSender,
    messageSenderLabel,
    canCopy,
    canForward,
    canEditMessage,
    canShowInfo,
    canDeleteForMe,
    canDeleteForEveryone,
    canSaveOrOpen,
    canSelect,
    isDeleted,
    isViewOnce,
    handleReply,
    handleCopyText,
    handleForwardClick,
    startComposerEdit,
    handleDelete,
    handleSelect,
    handleSaveAs,
    handleShareAttachment,
    handleOpenWith,
  ]);

  if (isDeletedForMe) return null;

  const callStatusChip = !isDeleted ? getCallStatusChip(message) : null;
  if (callStatusChip) {
    return (
      <CallStatusChip
        status={callStatusChip}
        callType={getCallType(message)}
        onRecallCall={onRecallCall}
      />
    );
  }

  if (message.message_type === "group_member_joined" || message.message_type === "group_member_left") {
    return (
      <div className="mb-2 flex justify-center animate-[chatMsgIn_200ms_ease-out]">
        <div className="flex items-center gap-2 rounded-[7px] border border-[#e9edef] bg-white px-3.5 py-1.5 text-xs font-medium text-[#54656f] shadow-[0_1px_0.5px_rgba(11,20,26,0.08)] dark:border-border dark:bg-surface dark:text-content-secondary">
          <span>{message.content}</span>
        </div>
      </div>
    );
  }

  if (message.message_type === "disappearing_messages") {
    const meta = (message.metadata || {}) as {
      disappearing_duration_sec?: number | null
      actor_name?: string | null
    }
    const durationSec = normalizeDisappearingDurationSec(meta.disappearing_duration_sec)
    const actorName =
      typeof meta.actor_name === "string" && meta.actor_name.trim()
        ? meta.actor_name.trim()
        : message.sender?.name || null
    const systemText = disappearingSystemContentForViewer({
      actorName,
      durationSec,
      isOwnMessage,
    })
    return (
      <div className="mb-2 flex justify-center animate-[chatMsgIn_200ms_ease-out]">
        <div className="flex max-w-[min(92%,22rem)] items-start gap-2 rounded-[8px] border border-[#e9edef] bg-[#fff5eb] px-3 py-2 text-left text-[12px] leading-snug text-[#54656f] shadow-[0_1px_0.5px_rgba(11,20,26,0.08)] dark:border-border dark:bg-orange-500/10 dark:text-content-secondary">
          <Timer className="mt-0.5 h-3.5 w-3.5 shrink-0 text-orange-500" aria-hidden />
          <span>{systemText}</span>
        </div>
      </div>
    );
  }

  if (message.message_type === "message_pinned") {
    const meta = (message.metadata || {}) as {
      event?: string | null
      actor_name?: string | null
      pinned_message_id?: string | null
    }
    const actorName =
      typeof meta.actor_name === "string" && meta.actor_name.trim()
        ? meta.actor_name.trim()
        : message.sender?.name || null
    const pinned = meta.event !== "unpinned"
    const systemText = pinSystemContentForViewer({
      actorName,
      pinned,
      isOwnMessage,
    })
    const targetId =
      typeof meta.pinned_message_id === "string" && meta.pinned_message_id.trim()
        ? meta.pinned_message_id.trim()
        : null
    return (
      <div className="mb-2 flex justify-center animate-[chatMsgIn_200ms_ease-out]">
        <button
          type="button"
          disabled={!targetId || !onScrollToMessage}
          onClick={() => {
            if (targetId && onScrollToMessage) onScrollToMessage(targetId);
          }}
          className="flex max-w-[min(92%,22rem)] items-start gap-2 rounded-[8px] border border-[#e9edef] bg-white px-3 py-2 text-left text-[12px] leading-snug text-[#54656f] shadow-[0_1px_0.5px_rgba(11,20,26,0.08)] transition-colors hover:bg-surface-secondary disabled:cursor-default dark:border-border dark:bg-surface dark:text-content-secondary dark:hover:bg-surface-hover"
        >
          <Pin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary-600" aria-hidden />
          <span>{systemText}</span>
        </button>
      </div>
    );
  }

  if (message.message_type === "scheduled_call") {
    return (
      <ScheduledCallMessageCard
        message={message}
        canJoinScheduledCall={canJoinScheduledCall}
        onJoinScheduledCall={onJoinScheduledCall}
        onViewScheduledCall={onViewScheduledCall}
      />
    );
  }

  if (message.message_type === "marketplace_system") {
    return (
      <div className="mb-2 flex justify-center animate-[chatMsgIn_200ms_ease-out]">
        <div className="flex items-center gap-2 rounded-full bg-amber-50 px-3.5 py-1.5 text-xs font-medium text-amber-900 shadow-[0_1px_0.5px_rgba(11,20,26,0.13)] dark:bg-amber-950/50 dark:text-amber-100">
          <span>{message.content}</span>
        </div>
      </div>
    );
  }

  const systemMessageTypes = [
    "initiated",
    "ringing",
    "active",
    "ended",
    "failed",
    "call_notification",
    "hand_raised",
    "reaction",
    "screen_share_started",
    "screen_share_stopped",
  ];

  if (systemMessageTypes.includes(message.message_type ?? "")) return null;

  const getMessageStatus = (): "sending" | "sent" | "delivered" | "read" => {
    if (!isOwnMessage) return "sent";
    if (message.id.startsWith("optimistic:")) return "sending";
    const otherParticipants = threadParticipants.filter((id) => id !== currentUserId);
    if (otherParticipants.length === 0) return "sent";

    if (message.read_by && Array.isArray(message.read_by)) {
      const otherParticipantsWhoRead = otherParticipants.filter((id) => message.read_by!.includes(id));
      if (otherParticipantsWhoRead.length > 0) return "read";
    }

    // Match Message Info semantics: once persisted, treat as delivered to other
    // participants who have not read yet. Fall back to presence only when the
    // participant list is empty/unknown on the client.
    if (otherParticipants.length > 0) return "delivered";
    const presenceIds = Object.keys(participantPresence || {});
    const hasOnlineRecipient = presenceIds.some(
      (id) => id !== currentUserId && participantPresence[id] === "online"
    );
    return hasOnlineRecipient ? "delivered" : "sent";
  };

  const messageStatus = getMessageStatus();
  const stickerUrl = !isDeleted
    ? extractStickerUrl(message.content, message.message_type, message.metadata)
    : null;
  const showEditedBadge = Boolean(message.is_edited);
  const showForwardBadge = Boolean(message.is_forward);
  const isComposerEditingThis =
    Boolean(composerEditingMessageId) && composerEditingMessageId === message.id && !isDeleted;

  const callPresentation =
    !isDeleted && !(message.attachments && message.attachments.length > 0)
      ? getCallBubblePresentation(message)
      : null;

  const locationPayload =
    !isDeleted &&
      (message.message_type === "location" ||
        Boolean(tryParseChatLocationContent(message.content)))
      ? tryParseChatLocationContent(message.content) ||
      (message.message_type === "location"
        ? {
          display_name:
            message.content?.trim() || "Location",
        }
        : null)
      : null;

  /** Outgoing / incoming bubble fill - WhatsApp-inspired, tokenized for themes */
  const bubbleBg = isOwnMessage ? "chat-bubble-own" : "chat-bubble-in";
  const bubbleShape = isOwnMessage
    ? "rounded-[18px] rounded-tr-none border"
    : "rounded-[18px] rounded-tl-none border";
  const forwardAccent =
    showForwardBadge && isOwnMessage ? "border-l-[3px] border-gray-100 pl-[9px]" : "";
  const emojiOnly =
    !isDeleted &&
    !stickerUrl &&
    !locationPayload &&
    !(message.attachments && message.attachments.length > 0) &&
    isEmojiOnlyMessage(stripMarkdown(message.content || ""));
  const metadataPostId = [
    message.metadata?.post_id,
    message.metadata?.postId,
    message.metadata?.shared_post_id,
    message.metadata?.sharedPostId,
  ].find(
    (value): value is string => typeof value === "string" && value.trim().length > 0
  );
  const sharedPostId =
    !isDeleted && !locationPayload
      ? metadataPostId?.trim() ||
        (message.content
          ? extractCribsTalkPostId(stripMarkdown(message.content))
          : null)
      : null;
  const sourceContent = translationDisplay?.text ?? message.content ?? "";
  const displayContent = sharedPostId
    ? stripCribsTalkPostUrls(sourceContent)
    : sourceContent;
  const storedLinkPreview = storedPreviewFromMessageMetadata(message.metadata);
  const linkPreviewUrl =
    !isDeleted &&
      !emojiOnly &&
      !stickerUrl &&
      !locationPayload &&
      !sharedPostId &&
      message.content
      ? resolvePreviewUrl(stripMarkdown(message.content), storedLinkPreview)
      : storedLinkPreview && !storedLinkPreview.dismissed && !isDeleted
        ? storedLinkPreview.url
        : null;
  const toggleExpanded = (messageId: string) => {
    setExpandedMessages((prev) => ({
      ...prev,
      [messageId]: !prev[messageId],
    }));
  };

  const isExpanded = expandedMessages[message.id];
  const plainContent = stripMarkdown(
    stickerUrl ? "" : sharedPostId ? displayContent : message.content || ""
  );
  const shouldTruncate = plainContent.length > MESSAGE_PREVIEW_LIMIT;

  const activeReactions = (message.reactions ?? [])
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count - a.count);
  const reactionTotal = activeReactions.reduce((sum, r) => sum + r.count, 0);
  const hasReactions = activeReactions.length > 0;

  const reactionsEndpoint = `/api/chat/threads/${threadId}/messages/${message.id}/reactions`;

  const openReactionsModal = () => {
    if (!isGroupChat) return;
    setShowReactionsModal(true);
  };

  const replyQuote = formatReplyQuote(repliedToMessage);
  const replyQuoteIsLong = replyQuote.preview.length > REPLY_QUOTE_PREVIEW_LIMIT;
  const mediaOnly =
    !isDeleted &&
    !callPresentation &&
    !locationPayload &&
    !emojiOnly &&
    Boolean(message.attachments && message.attachments.length > 0) &&
    !displayContent.trim() &&
    !sharedPostId &&
    !linkPreviewUrl;
  /** Images/videos can overlay the timestamp; file cards have Open/Save and need it below. */
  const visualMediaOnly =
    mediaOnly &&
    (message.attachments ?? []).every(
      (att) => att.type === "image" || att.type === "video"
    );
  const voiceNoteOnly =
    mediaOnly &&
    message.attachments?.length === 1 &&
    isVoiceNoteAttachment(message.attachments[0]);

  if (message.message_type === "marketplace_inquiry") {
    const meta = message.metadata || {};
    const productId =
      typeof meta.product_id === "string" && meta.product_id.trim()
        ? meta.product_id.trim()
        : null;
    const productTitle =
      typeof meta.product_title === "string" && meta.product_title.trim()
        ? meta.product_title.trim()
        : null;
    const priceLabel =
      typeof meta.product_price_label === "string" && meta.product_price_label.trim()
        ? meta.product_price_label.trim()
        : null;
    const note =
      typeof meta.note === "string" && meta.note.trim()
        ? meta.note.trim()
        : (message.content || "").split("\n").filter(Boolean).slice(-1)[0] || "";

    return (
      <div
        className={`mb-2 flex animate-[chatMsgIn_200ms_ease-out] ${
          isOwnMessage ? "justify-end" : "justify-start"
        }`}
      >
        <div className="max-w-[min(100%,320px)] overflow-hidden rounded-2xl border border-border bg-surface text-content shadow-sm">
          <div className="border-b border-border-subtle bg-surface-secondary px-3 py-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-content-secondary">
              Marketplace listing
            </p>
          </div>
          <div className="px-3 py-2.5 space-y-1">
            {productTitle && (
              <p className="text-sm font-semibold text-content leading-snug">{productTitle}</p>
            )}
            {priceLabel && <p className="text-sm text-content">{priceLabel}</p>}
            {productId && (
              <p className="text-xs text-content-secondary break-all">Listing ID: {productId}</p>
            )}
            {productId && (
              <a
                href={`/marketplace/${productId}`}
                className="inline-flex mt-1 text-sm font-semibold text-primary-600 hover:text-orange-500"
              >
                Open listing
              </a>
            )}
            {note && <p className="pt-2 text-sm text-content whitespace-pre-wrap">{note}</p>}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      id={`chat-message-${message.id}`}
      className={`relative flex items-end gap-1.5 animate-[chatMsgIn_220ms_ease-out] sm:gap-2 ${hasReactions ? "mb-8" : isClusterEnd && "mb-2"
        } ${isOwnMessage ? "flex-row-reverse justify-end" : "justify-start"} ${highlighted ? "chat-message-jump-highlight rounded-xl" : ""} ${selectionMode ? "cursor-pointer pl-8" : ""
        }`}
      onClick={
        selectionMode
          ? () => onToggleSelect?.(message)
          : undefined
      }
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onContextMenu={handleContextMenu}
    >
      {selectionMode ? (
        <span
          className={`absolute left-0 top-1/2 z-10 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full border ${isMessageSelected
              ? "border-[#F97316] bg-[#e6a97e] text-white"
              : "border-[#8696a0] bg-white dark:bg-surface"
            }`}
          aria-hidden
        >
          {isMessageSelected ? <Check className="h-3 w-3" strokeWidth={3} /> : null}
        </span>
      ) : null}
      <div
        className={`relative w-fit min-w-0 ${
          message.reply_to_id && !isDeleted
            ? "max-w-[min(82%,320px)]"
            : "max-w-[82%] sm:max-w-[min(82%,400px)]"
        } ${isOwnMessage ? "ml-auto flex flex-col items-end" : "mr-auto flex flex-col items-start"}`}
      >
        {showSenderHeader && !isOwnMessage && message.sender ? (
          <div className="mb-0.5 flex max-w-full items-center gap-1.5 px-1">
           <div className="relative h-5 w-5 shrink-0">
              <span
                className="flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold text-white ring-1 ring-black/5"
                style={{
                  backgroundColor: participantNameColor(
                    message.sender?.id || message.sender_id
                  ),
                }}
              >
                {(message.sender?.name || "?").charAt(0).toUpperCase()}
              </span>

              {message.sender?.avatarUrl && (
                <img
                  src={message.sender.avatarUrl}
                  alt=""
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                  className="absolute inset-0 h-5 w-5 rounded-full object-cover ring-1 ring-black/5"
                />
              )}
            </div>
            <span
              className="truncate text-[12px] font-semibold cursor-pointer hover:underline"
              style={{
                color: participantNameColor(message.sender.id || message.sender_id),
              }}
              onClick={() => router.push(`/user/${message?.sender?.id}`)}
            >
              {message.sender?.name}
            </span>
          </div>
        ) : null}

        <div
          className="group/bubble relative"
          ref={bubbleBlockRef}
          onMouseLeave={() => {
            setShowReactionPicker(false);
          }}
        >
          <div
            className={`relative group inline-block max-w-full overflow-visible transition-shadow ${stickerUrl
                ? "bg-transparent shadow-none p-0"
                : emojiOnly
                ? "bg-transparent shadow-none px-1"
                : `shadow-sm  ${bubbleBg} ${bubbleShape} ${visualMediaOnly
                  ? "w-fit p-[3px] pb-1"
                  : mediaOnly
                    ? "w-fit p-1 pb-0.5"
                    : hasAttachments
                      ? "w-fit  p-1.5"
                      : "p-1.5"
                }`
              } ${forwardAccent} ${isComposerEditingThis
                ? "ring-2 ring-amber-400 ring-offset-1 ring-offset-transparent"
                : ""
              }`}
          >
            {!readOnly && !isDeleted && !isComposerEditingThis ? (
              <div className="absolute right-0 top-0 z-25 opacity-100 visible sm:opacity-0 sm:invisible sm:group-hover:opacity-100 sm:group-hover:visible [@media(pointer:coarse)]:opacity-100 [@media(pointer:coarse)]:visible">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleMessageMenu();
                  }}
                  className={`
                      relative flex h-6 w-8
                      items-start justify-end
                      overflow-hidden
                      ${isOwnMessage ? "rounded-bl-[50px]" : "rounded-tr-[18px] rounded-bl-[50px]"}
                      bg-gradient-to-bl from-black/20 via-black/10  via-black/5 to-transparent
                      text-white
                      backdrop-blur-sm
                      transition
                      hover:from-black/30 hover:via-black/15
                    `}
                  aria-label="Open message actions"
                >
                  <span className="flex h-6 w-6 items-center justify-center">
                    <ChevronDown className="h-4 w-4" />
                  </span>
                </button>
              </div>
            ) : null}

            {!isDeleted ? (
              <div
                className={`absolute top-1/2 z-30 flex -translate-y-1/2 items-center gap-1.5
                text-content-tertiary
                opacity-0 invisible
                transition-all duration-200 ease-out
                group-hover:opacity-100 group-hover:visible
                ${isOwnMessage
                  ? "right-full mr-1 group-hover:translate-x-0 translate-x-1"
                  : "left-full ml-1 group-hover:translate-x-0 -translate-x-1"
                }`}
              >
                {onReact ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowQuickReactions((s) => !s);
                      setShowMenu(false);
                    }}
                    className=""
                    aria-label="Add reaction"
                  >
                    <Smile className="h-4 w-4" />
                  </button>
                ) : null}
                {onReply ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleReply();
                    }}
                    className=""
                    aria-label="Reply"
                  >
                    <Reply className="h-4 w-4" />
                  </button>
                ) : null}
              </div>
              ) : null}
            {/* emojis */}
            <div>
              {onReact ? (
                <div
                  ref={quickReactionsRef}
                  className={`absolute z-40 flex max-w-[calc(100vw-1.5rem)] items-center gap-0.5 overflow-x-auto rounded-full bg-surface px-1.5 py-1 shadow-[0_6px_18px_rgba(11,20,26,0.18)] ring-1 ring-black/[0.06] transform-gpu transition-all duration-150 ease-out scrollbar-thin ${menuPlacement === "above"
                      ? "bottom-full mb-2"
                      : "top-full mt-2"
                    } left-1/2 -translate-x-1/2 sm:left-auto sm:translate-x-0 ${isOwnMessage ? "sm:right-0" : "sm:left-0"
                    } ${showQuickReactions && !showMenu
                      ? "pointer-events-auto scale-100 opacity-100"
                      : "pointer-events-none scale-95 opacity-0"
                    }`}
                  style={{ willChange: "transform, opacity" }}
                  onClick={(e) => e.stopPropagation()}
                >
                  {WA_QUICK_REACTION_EMOJIS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onReact(message.id, emoji);
                        setShowQuickReactions(false);
                      }}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[22px] transition hover:bg-surface-hover noto-color-emoji-regular"
                      aria-label={`React ${emoji}`}
                    >
                      {emoji}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowReactionPicker((prev) => !prev);
                      // keep quick reactions visible while picker is open
                    }}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-content-secondary hover:bg-surface-hover"
                    aria-label="More reactions"
                  >
                    <TbMoodPlus className="h-5 w-5" />
                  </button>
                </div>
              ) : null}
              {showReactionPicker && onReact ? (
                <div
                  className={`absolute z-50 noto-color-emoji-regular flex max-w-[calc(100vw-1.5rem)] items-center gap-0.5 overflow-x-auto rounded-full bg-surface px-1.5 py-1 shadow-[0_6px_18px_rgba(11,20,26,0.18)] ring-1 ring-black/[0.06] transform-gpu transition-all duration-150 ease-out scrollbar-thin ${menuPlacement === "above"
                      ? "bottom-full mb-2"
                      : "top-full mt-2"
                    } left-1/2 -translate-x-1/2 sm:left-auto sm:translate-x-0 ${isOwnMessage ? "sm:right-0" : "sm:left-0"
                    }`}
                  onClick={(e) => e.stopPropagation()}
                  onMouseEnter={handleReactionPickerEnter}
                  onMouseLeave={handleReactionPickerLeave}
                >
                  {CHAT_EXTRA_REACTIONS.map((kind) => (
                    <button
                      key={`extra-${kind}`}
                      type="button"
                      aria-label={`React with ${REACTION_CONFIG[kind].label}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowReactionPicker(false);
                        onReact(message.id, KIND_TO_EMOJI[kind]);
                        setShowMenu(false);
                      }}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[22px] transition hover:bg-surface-hover noto-color-emoji-regular"
                    >
                      {KIND_TO_EMOJI[kind]}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            {showMenu ? (
              <div
                ref={messageMenuRef}
                className={`absolute z-[9999] flex max-w-[calc(100vw-1rem)] 
                   flex-col  gap-1.5 
                   ${isOwnMessage ? "right-0 items-end" 
                    : "left-0 items-start sm:left-[70%] "}
                   ${menuPlacement === "above"
                    ? "bottom-full mb-2"
                    : menuPlacement === "side"
                      ? "top-4"
                      : "top-full mt-2 sm:top-5 sm:mt-0"
                  }`}
                onClick={(e) => e.stopPropagation()}
                onMouseEnter={handleReactionPickerEnter}
                onMouseLeave={handleReactionPickerLeave}
              >
                {onReact ? (
                  <div
                    className="flex max-w-[calc(100vw-1.5rem)] items-center gap-0.5 overflow-auto rounded-full bg-white px-1.5 py-1 shadow-[0_6px_18px_rgba(11,20,26,0.18)] ring-1 ring-black/[0.06] dark:bg-surface"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {WA_QUICK_REACTION_EMOJIS.map((emoji) => (
                      <button
                        key={`menu-${emoji}`}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onReact(message.id, emoji);
                          setShowMenu(false);
                        }}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[22px] transition hover:bg-surface-hover noto-color-emoji-regular"
                        aria-label={`React ${emoji}`}
                      >
                        {emoji}
                      </button>
                    ))}
                    
                  </div>
                ) : null}

                

                {(showOverflowMenu || onReact) && messageOverflowMenuSections.length > 0 ? (
                  <div
                    role="menu"
                    className="w-[220px] max-w-[calc(100vw-1.5rem)] max-h-[320px] overflow-y-auto scrollbar-hover rounded-xl bg-white p-1 shadow-[0_2px_5px_rgba(11,20,26,0.26)] ring-1 ring-black/[0.08] dark:bg-surface"
                  >
                    {messageOverflowMenuSections.map((section, sectionIdx) => (
                      <Fragment key={section.id}>
                        {sectionIdx > 0 ? <div role="separator" className="my-1 h-px bg-[#e9edef] dark:bg-border-subtle" /> : null}
                        {section.items.map((item) => {
                          const { id, label, Icon, tone = "default", trailing, disabled, onClick } = item;
                          const baseRow =
                            "flex w-full items-center gap-2.5 rounded-md px-3 py-1.5 text-left text-[14.5px] leading-snug transition-colors";
                          const rowClass = disabled
                            ? `${baseRow} cursor-not-allowed text-content-tertiary opacity-60`
                            : tone === "danger"
                              ? `${baseRow} text-red-600 hover:bg-red-50`
                              : `${baseRow} text-[#111b21] hover:bg-[#f0f2f5] dark:text-content dark:hover:bg-surface-hover`;
                          return (
                            <button
                              key={id}
                              type="button"
                              role="menuitem"
                              disabled={disabled}
                              onClick={(e) => {
                                e.stopPropagation();
                                onClick();
                              }}
                              className={rowClass}
                            >
                              <Icon
                                className={`h-5 w-5 shrink-0 ${disabled ? "text-content-tertiary" : tone === "danger" ? "text-red-600" : "text-[#54656f] dark:text-content-secondary"
                                  }`}
                                aria-hidden
                              />
                              <span className="min-w-0 flex-1 truncate">{label}</span>
                              {trailing ? <span className="shrink-0">{trailing}</span> : null}
                            </button>
                          );
                        })}
                      </Fragment>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            {showForwardBadge && !isDeleted ? (
              <div className="mb-1 flex items-center gap-1 pr-1">
                <ChevronsRight
                  className={`h-3.5 w-3.5 shrink-0 ${isOwnMessage ? "text-[#8b6b5b] dark:text-white/80" : "text-content-tertiary"}`}
                  strokeWidth={2}
                  aria-hidden
                />
                <span className={`text-[12px] italic leading-snug ${isOwnMessage ? "text-[#8b6b5b] dark:text-white/80" : "text-content-tertiary"}`}>Forwarded</span>
              </div>
            ) : null}

            {message.reply_to_id && !isDeleted ? (
              <div
                className={`mb-1.5 min-w-0 max-w-full overflow-hidden rounded-lg border-l-[3px] px-2 py-1.5 text-left ${
                  isOwnMessage ? "chat-reply-own" : "chat-reply-in"
                }`}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onScrollToMessage?.(message.reply_to_id!);
                  }}
                  className="block w-full text-left transition hover:opacity-90"
                  aria-label={`Jump to message from ${replyQuote.senderName}`}
                >
                  <div className="chat-reply-title min-w-0 truncate text-[13px] font-semibold">
                    {replyQuote.senderName}
                  </div>
                  <div
                    className={`chat-reply-body min-w-0 text-[12px] italic ${
                      replyQuoteExpanded
                        ? "break-words"
                        : "line-clamp-2 break-words"
                    }`}
                  >
                    {replyQuote.preview}
                  </div>
                </button>
                {replyQuoteIsLong ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setReplyQuoteExpanded((expanded) => !expanded);
                    }}
                    className="mt-1 text-[11px] font-semibold text-content-secondary underline-offset-2 hover:underline"
                    aria-expanded={replyQuoteExpanded}
                  >
                    {replyQuoteExpanded ? "Read less" : "Read more"}
                  </button>
                ) : null}
              </div>
            ) : null}

            {isDeleted ? (
              <p className={`chat-msg-text pr-1 text-sm italic ${isOwnMessage ? "text-[#292524] dark:text-white" : "text-content-secondary"}`}>This message was deleted</p>
            ) : callPresentation ? (
              <div className="flex min-w-0 items-center gap-2">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface shadow-[0_0.5px_1.5px_rgba(11,20,26,0.12)]">
                  {callPresentation.variant === "missed" ? (
                    <PhoneMissed className="h-4 w-4 text-[#ea0038]" strokeWidth={2} aria-hidden />
                  ) : callPresentation.variant === "video" ? (
                    <Video className="h-4 w-4 text-primary-600" strokeWidth={2} aria-hidden />
                  ) : isOwnMessage ? (
                    <PhoneOutgoing className="h-4 w-4 text-primary-600" strokeWidth={2} aria-hidden />
                  ) : (
                    <PhoneIncoming className="h-4 w-4 text-content" strokeWidth={2} aria-hidden />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className={`chat-msg-text text-[14px] font-medium leading-snug ${isOwnMessage ? "text-[#292524] dark:text-white" : "text-content"}`}>{callPresentation.title}</p>
                  <p className={`chat-msg-meta text-[12px] leading-snug ${isOwnMessage ? "text-[#667781] dark:text-white/80" : "text-content-tertiary"}`}>{callPresentation.subtitle}</p>
                </div>
                <div className="flex shrink-0 items-end gap-1 self-end pb-0.5">
                  {showEditedBadge ? (
                    <span className="text-[11px] lowercase leading-none text-content-tertiary">edited</span>
                  ) : null}
                  <span className={`chat-msg-meta shrink-0 text-[11px] tabular-nums ${isOwnMessage ? "text-[#667781] dark:text-white" : "text-content-tertiary"}`}>
                    {format(new Date(message.created_at), "h:mm a")}
                  </span>
                  <MessageStatusIndicator status={messageStatus} isOwnMessage={isOwnMessage} />
                </div>
              </div>
            ) : locationPayload ? (
              <ChatLocationCard location={locationPayload} isOwnMessage={isOwnMessage} />
            ) : stickerUrl ? (
              <img
                src={stickerUrl}
                alt="Sticker"
                onError={(event) => {
                  const fallbackUrl = stickerStillFallbackUrl(event.currentTarget.src);
                  if (fallbackUrl && event.currentTarget.src !== fallbackUrl) {
                    event.currentTarget.src = fallbackUrl;
                  }
                }}
                className="block max-h-50 max-w-[200px] object-contain sm:max-h-54"
                loading="lazy"
              />
            ) : emojiOnly ? (
              <div className="px-1 py-0.5">
                <p className="noto-color-emoji-regular text-[36px] leading-none tracking-wide sm:text-[42px]">
                  {plainContent.trim()}
                </p>
              </div>
            ) : (
              <>
                {isViewOnce && !isUploading ? (
                  <ViewOncePlaceholder
                    kind={viewOnceKind}
                    opened={viewOnceOpened}
                    isOwnMessage={isOwnMessage}
                    loading={viewOnceOpening}
                    onOpen={handleOpenViewOnce}
                  />
                ) : message.attachments && message.attachments.length > 0 ? (
                  <MessageAttachments
                    attachments={message.attachments}
                    isOwnMessage={isOwnMessage}
                    profileImageUrl={
                      message.sender?.avatarUrl ||
                      (isOwnMessage ? currentUserAvatarUrl : undefined)
                    }
                    messageMetadata={
                      voiceNoteOnly
                        ? { createdAt: message.created_at, status: messageStatus }
                        : undefined
                    }
                    isStarred={Boolean(message.is_starred)}
                    onOpenMedia={(items, index) => setMediaViewer({ items, index })}
                    isUploading={isUploading}
                    uploadProgressById={uploadProgressById}
                    onCancelUpload={onCancelUpload}
                  />
                ) : null}

                {sharedPostId ? (
                  <ChatPostCard
                    postId={sharedPostId}
                    isOwnMessage={isOwnMessage}
                    sharedMessage={displayContent}
                    createdAt={message.created_at}
                    messageStatus={messageStatus}
                    isStarred={message.is_starred}
                    isEdited={showEditedBadge}
                  />
                ) : null}

                {linkPreviewUrl ? (
                  <div className="mb-1.5 max-w-full" onClick={(e) => e.stopPropagation()}>
                    <PostLinkPreview
                      text={stripMarkdown(message.content || "")}
                      url={linkPreviewUrl}
                      stored={storedLinkPreview}
                      variant="compact"
                    />
                  </div>
                ) : null}

                {displayContent.trim() && !sharedPostId ? (
                  <ChatRichTextRenderer
                    content={displayContent}
                    isOwnMessage={isOwnMessage}
                    maxChars={MESSAGE_PREVIEW_LIMIT}
                    expanded={Boolean(isExpanded) || !shouldTruncate}
                    onToggleExpand={() => toggleExpanded(message.id)}
                  />
                ) : null}
                {canTranslate &&
                  !isDeleted &&
                  !locationPayload &&
                  (offerTranslateLink ||
                    isTranslating ||
                    translationDisplay?.isTranslated ||
                    (activeTranslationLanguage && showOriginalOverride) ||
                    (activeTranslationLanguage &&
                      !translationDisplay?.isTranslated &&
                      !showOriginalOverride)) ? (
                  <div className="mt-1 flex items-center gap-1.5">
                    {isTranslating ? (
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] ${
                        isOwnMessage ? "text-[#8b6b5b] dark:text-white/85" : "text-content-tertiary"
                        }`}
                      >
                        <Loader2 className="h-3 w-3 animate-spin" />
                        Translating…
                      </span>
                    ) : translationDisplay?.isTranslated ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleShowOriginal?.();
                        }}
                        className={translateActionClass}
                      >
                        <Languages className="h-3 w-3" />
                        Show original
                      </button>
                    ) : activeTranslationLanguage && showOriginalOverride ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleShowOriginal?.();
                        }}
                        className={translateActionClass}
                      >
                        <Languages className="h-3 w-3" />
                        Show translation
                      </button>
                    ) : offerTranslateLink ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onTranslateMessage?.(defaultTranslateLanguage);
                        }}
                        className={translateActionClass}
                      >
                        <Languages className="h-3 w-3" />
                        Translate
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </>
            )}

            {!callPresentation && !voiceNoteOnly && !sharedPostId ? (
              <div
                className={
                  visualMediaOnly
                    ? "pointer-events-none absolute bottom-1.5 right-1.5 z-10 flex items-end justify-end gap-1  rounded-[6px] bg-black/45 px-1.5 py-0.5"
                    : mediaOnly
                      ? "mt-0.5 flex items-end justify-end gap-1 px-0.5"
                      : "mt-0.5 flex items-end justify-end gap-1 pl-6"
                }
              >
                <div className="flex min-w-0 flex-wrap items-center justify-end gap-x-1 gap-y-0">
                  {message.is_pinned ? (
                    <Pin
                      className={`h-3 w-3 shrink-0 ${
                        visualMediaOnly ? "text-white/90" : "text-primary-600"
                      }`}
                      aria-label="Pinned"
                    />
                  ) : null}
                  {message.is_starred ? (
                    <Star
                      className={`h-3 w-3 shrink-0 ${
                        visualMediaOnly ? "text-amber-300" : "text-amber-500"
                      }`}
                      aria-label="Starred"
                    />
                  ) : null}
                  {showEditedBadge ? (
                    <span
                      className={`text-[11px] lowercase leading-none ${visualMediaOnly ? "text-white/90" : "text-content-secondary"
                        }`}
                    >
                      edited
                    </span>
                  ) : null}
                  <span
                    className={`shrink-0 text-[11px] tabular-nums ${
                      visualMediaOnly
                        ? "text-white"
                        : "chat-msg-meta text-content-tertiary"
                    }`}
                  >
                    {format(new Date(message.created_at), "h:mm a")}
                  </span>
                </div>
                <MessageStatusIndicator
                  status={messageStatus}
                  isOwnMessage={isOwnMessage}
                  light={visualMediaOnly}
                />
              </div>
            ) : null}

            {hasReactions && !isDeleted ? (
              isGroupChat ? (
                <button
                  type="button"
                  role="group"
                  aria-label="View message reactions"
                  onClick={(e) => {
                    e.stopPropagation();
                    openReactionsModal();
                  }}
                  className={`absolute z-10 flex max-w-[min(100%,200px)] cursor-pointer items-center rounded-full bg-surface p-1 shadow-[0_1px_3px_rgba(11,20,26,0.16)] ring-1 ring-border-subtle transition hover:bg-surface-hover hover:scale-105 noto-color-emoji-regular animate-[chatReactPop_280ms_ease-out] ${isOwnMessage
                    ? "-bottom-4 right-2 "
                    : "-bottom-4 left-2  "
                    }`}
                >
                  {activeReactions.slice(0, 3).map((reaction, index) => (
                    <span
                      key={reaction.emoji}
                      className={`flex shrink-0 items-center justify-center rounded-full p-px ${index > 0 ? "-ml-0.5" : ""
                        }`}
                      aria-hidden
                    >
                      <span className="text-[13px] leading-none">{reaction.emoji}</span>
                    </span>
                  ))}
                  {reactionTotal > 1 ? (
                    <span className="min-w-[10px] shrink-0 pl-0.5 text-[11px] font-normal tabular-nums leading-none text-content-tertiary">
                      {reactionTotal}
                    </span>
                  ) : null}
                </button>
              ) : (
                <div
                  role="group"
                  aria-label="Message reactions"
                  className={`absolute z-10 flex max-w-[min(100%,200px)] items-center rounded-full bg-surface p-1 shadow-[0_1px_3px_rgba(11,20,26,0.16)] ring-1 ring-border-subtle noto-color-emoji-regular animate-[chatReactPop_280ms_ease-out] ${isOwnMessage
                    ? "-bottom-4 right-2 "
                    : "-bottom-4 left-2  "
                    }`}
                >
                  {activeReactions.slice(0, 3).map((reaction, index) => (
                    <span
                      key={reaction.emoji}
                      className={`flex shrink-0 items-center justify-center rounded-full p-px ${index > 0 ? "-ml-0.5" : ""
                        }`}
                      aria-hidden
                    >
                      <span className="text-[13px] leading-none">{reaction.emoji}</span>
                    </span>
                  ))}
                  {reactionTotal > 1 ? (
                    <span className="min-w-[10px] shrink-0 pl-0.5 text-[11px] font-normal tabular-nums leading-none text-content-tertiary">
                      {reactionTotal}
                    </span>
                  ) : null}
                </div>
              )
            ) : null}
          </div>
        </div>
      </div>

      {isGroupChat && showReactionsModal ? (
        <ChatMessageReactionsModal
          isOpen
          onClose={() => setShowReactionsModal(false)}
          reactionsEndpoint={reactionsEndpoint}
          onUserClick={(userId) => router.push(`/user/${userId}`)}
        />
      ) : null}

      <ChatMediaViewer
        open={Boolean(mediaViewer)}
        items={mediaViewer?.items ?? []}
        initialIndex={mediaViewer?.index ?? 0}
        restrictActions={Boolean(mediaViewer?.viewOnce)}
        onClose={closeMediaViewer}
        onReply={
          onReply && !mediaViewer?.viewOnce
            ? () => {
                handleReply();
              }
            : undefined
        }
        onDeleteForMe={
          canDeleteForMe && !mediaViewer?.viewOnce
            ? (attachmentId) => {
                void handleViewerDelete(false, attachmentId);
              }
            : undefined
        }
        onDeleteForEveryone={
          canDeleteForEveryone && !mediaViewer?.viewOnce
            ? (attachmentId) => {
                void handleViewerDelete(true, attachmentId);
              }
            : undefined
        }
      />
    </div>
  );
};
