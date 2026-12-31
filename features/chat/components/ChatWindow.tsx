"use client";
// @ts-nocheck

import { useProductionChat } from "@/contexts/ProductionChatContext";
import {
  chatUserIdsEqual,
  getChatMessageAuthorId,
  getThreadPinnedMeta,
  supabaseMessagingService,
  type ChatMessage,
} from "@/features/chat/services/supabaseMessagingService";
import type {
  ChatHeaderOptionsMenuItem,
  ChatHeaderOptionsMenuSection,
} from "@/features/chat/types/chatHeaderOptionsMenu";
import type { ChatAttachment } from "@/features/chat/services/supabaseMessagingService";
import { apiClient } from "@/lib/api-client";
import { supabase } from "@/lib/supabase";
import { useMembers, type Member } from "@/shared/hooks/useMembers";
import {
  deriveUserPresence,
  formatContactPresenceLine,
} from "@/shared/hooks/usePresence";
import { useTypingIndicator } from "@/shared/hooks/useTypingIndicator";
import {
  getPresentUserIds,
  subscribeChatPresenceSync,
  trackPresence,
} from "@/shared/services/chatPresenceRealtime";
import {
  FileUploadResult,
  fileUploadService,
} from "@/shared/services/fileUploadService";
import { canEnableViewOnce } from "@/features/chat/viewOnce";
import {
  isUploadCancelledError,
  uploadFileToBunny,
} from "@/shared/lib/uploadClient";
import type { ChatParticipant, PresenceStatus } from "@/shared/types/chat";
import { shouldShowAcceptedOnAnotherDeviceMessage } from "@/shared/types/callPush";
import { getSessionIdFromAccessToken } from "@/shared/utils/sessionDeviceLabel";
import { useAuth } from "@/contexts/AuthContext";
import { useParentalControls } from "@/features/family/hooks/useParentalControls";
import { isSameDay } from "date-fns";
import {
  Ban,
  BellOff,
  Calendar,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileText,
  Flag,
  Forward,
  Heart,
  Image as ImageIcon,
  Info,
  Link2,
  List,
  Loader2,
  Lock,
  LogOut,
  Mic,
  MinusCircle,
  MoreVertical,
  Palette,
  Paperclip,
  Pause,
  Pencil,
  Phone,
  Play,
  Reply,
  Search,
  Send,
  Share2,
  Square,
  Star,
  Sticker,
  Timer,
  Trash2,
  Unlock,
  UserMinus,
  UserPlus,
  Video,
  X,
  XCircle,
} from '@/shared/icons';
import { usePathname, useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { createPortal } from "react-dom";
import React, {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { toast } from "react-hot-toast";
import { useConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { useChatLock } from "@/contexts/ChatLockContext";
import {
  formatChatParticipantRoleLabel,
  isChatAdminRole,
} from "@/lib/chat/chatThreadAdmin";
import {
  isPinnableMessageType,
  type PinDurationSec,
} from "@/lib/chat/chatPinnedMessages";
import ChatAttachmentMenu from "./ChatAttachmentMenu";
import GroupInfoDrawer from "./GroupInfoDrawer";
import PinDurationModal from "./PinDurationModal";
import PinnedMessagesBar from "./PinnedMessagesBar";
import UserInfoDrawer from "./UserInfoDrawer";
import AddChatGroupMembersModal from "./AddChatGroupMembersModal";
import ChatLocationPicker, {
  type ChatLocationSelection,
} from "./ChatLocationPicker";
import ChatMediaGallery from "./ChatMediaGallery";
import ChatMediaViewer, { type ChatMediaViewerItem } from "./ChatMediaViewer";
import ChatTranslationMenu from "./ChatTranslationMenu";
import ChatWebcamCapture from "./ChatWebcamCapture";
import ChatMediaComposer from "./ChatMediaComposer";
import MessageAttachments from "./MessageAttachments";
import MssgsStickerPicker from "./MssgsStickerPicker";
import { ChatDateDivider, ChatUnreadDivider, MessageBubble } from "./MessageBubble";
import { ReportChatUserModal } from "./ReportChatUserModal";
import { DisappearingMessagesModal } from "./DisappearingMessagesModal";
import { MuteNotificationsModal } from "./MuteNotificationsModal";
import UserAvatar from "@/shared/components/ui/UserAvatar";
import StoryAvatar from "@/features/social/components/story/StoryAvatar";
import UserStoryViewerModal from "@/features/social/components/story/UserStoryViewerModal";
import { ChatListsModal } from "./ChatListsModal";
import { ExportChatModal } from "./ExportChatModal";
import { ScheduleCallModal } from "./ScheduleCallModal";
import {
  ViewScheduleModal,
  type ScheduledCallRow,
} from "./ViewScheduleModal";
import { SendCallLinkModal } from "./SendCallLinkModal";
import { RecallCallDialog } from "./RecallCallDialog";
import {
  ChatActionConfirmationDialog,
  type ChatActionConfirmation,
} from "./ChatActionConfirmationDialog";
import { useUpcomingScheduledCall } from "@/features/chat/hooks/useUpcomingScheduledCall";
import { ChatThemeScreen, useChatTheme } from "@/features/chat/theme";
import { isThreadMuted } from "@/lib/chat/chatMute";
import {
  buildChatExportText,
  downloadOrShareTextFile,
} from "@/lib/chat/chatExport";
import { stripMarkdown } from "@/features/chat/richtext/markdown";
import TypingIndicator from "./TypingIndicator";
import {
  disappearingDurationLabel,
  type DisappearingDurationSec,
} from "@/lib/chat/chatDisappearingMessages";
import type { ChatReportedMessageSnapshot } from "@/lib/reports/types";
import {
  fileExtensionLabel,
  formatMediaDuration,
  isVoiceNoteAttachment,
} from "./messageMediaUtils";
import {
  ChatRichTextEditor,
  type ChatRichTextEditorHandle,
  richTextIsEmpty,
} from "@/features/chat/richtext";
import { serializePostLocation } from "@/features/social/utils/postLocation";
import PostLinkPreview from "@/features/social/components/PostLinkPreview";
import type { StoredLinkPreview } from "@/shared/utils/linkPreview";
import {
  isDirectBlockableThread,
  isThreadMessagingBlocked,
} from "@/features/chat/utils/threadHelpers";
import { useActiveCallSession } from "@/features/chat/hooks/useActiveCallSession";
import { useMessageTranslations } from "@/features/chat/hooks/useMessageTranslations";
import { messageTranslationLanguageLabel } from "@/features/chat/constants/messageTranslationLanguages";
import { useChatDraft } from "@/features/chat/hooks/useChatDraft";

function getDocumentReplyAttachment(message: ChatMessage | null): ChatAttachment | null {
  return (
    message?.attachments?.find(
      (attachment) => attachment.type === "file" && !isVoiceNoteAttachment(attachment)
    ) || null
  );
}

function getReplyMediaAttachment(
  message: ChatMessage | null,
  type: "image" | "video"
): ChatAttachment | null {
  return message?.attachments?.find((attachment) => attachment.type === type) || null;
}

interface ChatWindowProps {
  threadId: string;
  onClose?: (threadId: string) => void;
  onMinimize?: (threadId: string) => void;
  variant?: "dock" | "page";
}

interface MessageInfoUser {
  id: string;
  username?: string | null;
  full_name?: string | null;
  avatar_url?: string | null;
  display_name?: string | null;
}

interface MessageReceipt {
  user_id: string;
  read_at?: string | null;
  delivered_at?: string | null;
  user?: MessageInfoUser | null;
}

interface MessageInfoData {
  id: string;
  content?: string | null;
  created_at?: string | null;
  sent_at?: string | null;
  read_count?: number;
  delivered_count?: number;
  read_receipts?: MessageReceipt[];
  delivered_receipts?: MessageReceipt[];
  attachments?: unknown[];
}

function normalizeMessageInfoAttachments(
  raw: unknown[] | ChatAttachment[] | null | undefined
): ChatAttachment[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  return raw
    .map((att: any) => {
      const mime = String(att?.file_type ?? att?.mimeType ?? att?.mime_type ?? "");
      const type: ChatAttachment["type"] = mime.startsWith("image/")
        ? "image"
        : mime.startsWith("video/")
          ? "video"
          : att?.type === "image" || att?.type === "video" || att?.type === "file"
            ? att.type
            : "file";
      const url = String(att?.file_url ?? att?.url ?? "");
      if (!url) return null;
      return {
        id: String(att?.id ?? url),
        name: String(att?.file_name ?? att?.name ?? "file"),
        url,
        type,
        size: Number(att?.file_size ?? att?.size ?? 0) || 0,
        mimeType: mime || String(att?.mimeType ?? ""),
      } satisfies ChatAttachment;
    })
    .filter(Boolean) as ChatAttachment[];
}

const formatMessageInfoDate = (ts?: string | null): string => {
  if (!ts) return "";
  const d = new Date(ts);
  if (!Number.isFinite(d.getTime())) return "";
  return d.toLocaleString();
};

const formatMessageInfoDateLabel = (ts?: string | null): string => {
  if (!ts) return "";
  const d = new Date(ts);
  if (!Number.isFinite(d.getTime())) return "";
  return d.toLocaleDateString(undefined, { month: "long", day: "numeric" });
};

const formatMessageInfoTimeLabel = (ts?: string | null): string => {
  if (!ts) return "";
  const d = new Date(ts);
  if (!Number.isFinite(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};

const receiptDisplayName = (r: MessageReceipt): string =>
  r.user?.display_name || r.user?.full_name || r.user?.username || "Unknown";

const receiptInitial = (name: string): string => {
  const trimmed = name.trim();
  return trimmed ? trimmed.charAt(0).toUpperCase() : "?";
};

const ReceiptAvatar: React.FC<{
  receipt: MessageReceipt;
  tone?: "read" | "delivered";
}> = ({ receipt, tone = "read" }) => {
  const name = receiptDisplayName(receipt);
  const avatarUrl = receipt.user?.avatar_url?.trim() || "";
  const [imgFailed, setImgFailed] = React.useState(false);
  const fallbackClass =
    tone === "delivered"
      ? "bg-amber-100 text-amber-700"
      : "bg-fuchsia-100 text-fuchsia-700";

  if (avatarUrl && !imgFailed) {
    return (
      <span className="relative h-8 w-8 shrink-0 overflow-hidden rounded-full bg-surface-secondary">
        <img
          src={avatarUrl}
          alt=""
          className="h-full w-full object-cover"
          onError={() => setImgFailed(true)}
        />
      </span>
    );
  }

  return (
    <span
      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${fallbackClass}`}
    >
      {receiptInitial(name)}
    </span>
  );
};

function buildForwardPayload(message: ChatMessage): {
  text: string;
  attachments?: {
    id: string;
    name: string;
    url: string;
    type: "image" | "video" | "file";
    size: number;
    mimeType: string;
  }[];
} {
  const body = message.content?.trim() || "";
  const att = message.attachments ?? [];
  let main = body;
  if (!main && att.length > 0) {
    main = att.map((a) => `📎 ${a.name}`).join("\n");
  }
  if (!main) main = "Message";
  const text = main;
  if (!att.length) return { text };
  return {
    text,
    attachments: att.map((a) => ({
      id: a.id,
      name: a.name,
      url: a.url,
      type: a.type,
      size: a.size,
      mimeType: a.mimeType,
    })),
  };
}

function newChatClientSendId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `cs_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
}

function sortChatWindowMessages(msgs: ChatMessage[]): ChatMessage[] {
  return [...msgs].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );
}

const MESSAGES_PAGE_SIZE = 20;
const PRIVATE_REPLY_STORAGE_KEY = "cribstalk.chat.privateReply";

const ComposerEmojiPicker = dynamic(() => import("emoji-picker-react"), {
  ssr: false,
});

const ChatWindow: React.FC<ChatWindowProps> = ({
  threadId,
  onClose,
  onMinimize,
  variant = "dock",
}) => {
  const {
    getThreadById,
    getMessagesForThread,
    isMessagesLoadingForThread,
    getThreadHasOlderMessages,
    sendMessage,
    currentUser,
    callRequests,
    minimizedThreadIds,
    openThread,
    startCall,
    joinCall,
    activeCallsByThread,
    markThreadRead,
    clearMessagesForUser,
    markMessageDeletedForUser,
    setMessagesForThread,
    setThreadPinned,
    setThreadBlocked,
    setThreadMuted,
    setThreadFavourite,
    setThreadDisappearingDuration,
    threads,
    startChatWithMembers,
    closeThread,
  } = useProductionChat();

  const { isThreadUnlocked, unlockedThreadKey, unlockChat, lockThread, unlockThread, changePin } = useChatLock();

  const { session } = useAuth();
  const parental = useParentalControls();
  const localAuthSessionId = React.useMemo(
    () => getSessionIdFromAccessToken(session?.access_token ?? null),
    [session?.access_token],
  );

  const router = useRouter();
  const pathname = usePathname();
  const { confirm, dialog } = useConfirmDialog();
  const {
    cssVars: chatThemeCssVars,
    preferences: chatThemePreferences,
  } = useChatTheme();

  const [forwardingMessage, setForwardingMessage] = useState<ChatMessage | null>(
    null
  );
  // Members list is only needed for forward-to-contact; do not fetch on every chat render.
  const { members } = useMembers(Boolean(forwardingMessage));

  const [presentUserIds, setPresentUserIds] = useState<Set<string>>(() => new Set());
  const [peerPresence, setPeerPresence] = useState<{
    status: string | null;
    last_seen: string | null;
  } | null>(null);

  useEffect(() => {
    if (!currentUser?.id) return;
    const tick = () => setPresentUserIds(new Set(getPresentUserIds()));
    tick();
    const unsub = subscribeChatPresenceSync(tick);
    // Re-assert own presence when tab becomes visible so peer clients see join/sync.
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      tick();
      void trackPresence(currentUser.id);
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onVisible);
    return () => {
      unsub();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onVisible);
    };
  }, [currentUser?.id]);

  // Typing indicator
  const { typingUserIds, handleTyping, stopTyping } = useTypingIndicator(
    threadId,
    currentUser?.id ?? null
  );

  const thread = getThreadById(threadId);
  const messages = getMessagesForThread(threadId);
  const isMessagesLoading = isMessagesLoadingForThread(threadId);
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const hasExpiring = messages.some(
      (m) => typeof m.expires_at === "string" && m.expires_at && !m.is_deleted
    );
    if (!hasExpiring) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, [messages]);

  const visibleMessages = useMemo(() => {
    if (!currentUser) return messages;
    return messages.filter((message: ChatMessage) => {
      if (message.deleted_for?.includes(currentUser.id)) return false;
      if (
        typeof message.expires_at === "string" &&
        message.expires_at &&
        new Date(message.expires_at).getTime() <= nowMs
      ) {
        return false;
      }
      return shouldShowAcceptedOnAnotherDeviceMessage(
        message,
        currentUser.id,
        localAuthSessionId,
      );
    });
  }, [messages, currentUser, localAuthSessionId, nowMs]);

  const [showMessageSearch, setShowMessageSearch] = useState(false);
  const [messageSearchDraft, setMessageSearchDraft] = useState("");
  const [messageSearchKeyword, setMessageSearchKeyword] = useState("");
  const [searchMessages, setSearchMessages] = useState<ChatMessage[]>([]);
  const [searchPage, setSearchPage] = useState(0);
  const [searchHasOlder, setSearchHasOlder] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);

  const searchVisibleMessages = useMemo(() => {
    if (!currentUser) return searchMessages;
    return searchMessages.filter((message: ChatMessage) => {
      if (message.deleted_for?.includes(currentUser.id)) return false;
      if (
        typeof message.expires_at === "string" &&
        message.expires_at &&
        new Date(message.expires_at).getTime() <= nowMs
      ) {
        return false;
      }
      return shouldShowAcceptedOnAnotherDeviceMessage(
        message,
        currentUser.id,
        localAuthSessionId,
      );
    });
  }, [searchMessages, currentUser, localAuthSessionId, nowMs]);

  const displayMessages = messageSearchKeyword.trim()
    ? searchVisibleMessages
    : visibleMessages;

  const {
    receiveLanguage,
    setReceiveLanguage,
    getDisplayContent,
    translateOneMessage,
    showOriginalForMessage,
    isTranslating,
    getMessageLanguage,
    overrides,
    defaultOneClickLanguage,
  } = useMessageTranslations(threadId, displayMessages, currentUser?.id);

  const [translateHintLanguage, setTranslateHintLanguage] = useState<string | null>(null);
  const translateHintTimerRef = useRef<number | null>(null);

  const showTranslateHint = useCallback((label: string) => {
    setTranslateHintLanguage(label);
    if (translateHintTimerRef.current) window.clearTimeout(translateHintTimerRef.current);
    translateHintTimerRef.current = window.setTimeout(() => {
      setTranslateHintLanguage(null);
      translateHintTimerRef.current = null;
    }, 6500);
  }, []);

  useEffect(() => {
    return () => {
      if (translateHintTimerRef.current) window.clearTimeout(translateHintTimerRef.current);
    };
  }, []);

  const forwardCandidateThreads = useMemo(() => {
    return threads
      .filter((t) => t.id !== threadId)
      .slice()
      .sort(
        (a, b) =>
          new Date(b.last_message_at).getTime() -
          new Date(a.last_message_at).getTime()
      );
  }, [threads, threadId]);

  const directChatPeerIds = useMemo(() => {
    const set = new Set();
    if (!currentUser?.id) return set;
    for (const t of threads) {
      const others = t.participants.filter(
        (p: ChatParticipant) => p.id !== currentUser.id
      );
      const isGroup =
        t.type === "group" ||
        Boolean(t.group_id) ||
        others.length > 1;
      if (!isGroup && others.length === 1) {
        set.add(others[0].id);
      }
    }
    return set;
  }, [threads, currentUser?.id]);

  const pendingCall = callRequests[threadId];
  const pendingCallType = pendingCall?.type;
  const pendingRoomId = pendingCall?.roomId;
  const pendingCallerId = pendingCall?.callerId;
  const currentUserId = currentUser?.id || null;
  const { activeSession, canJoin, isInCall } = useActiveCallSession(threadId, currentUserId ?? undefined);
  const {
    nextCall: upcomingScheduledCall,
    canJoinScheduled,
    refresh: refreshScheduledCalls,
  } = useUpcomingScheduledCall(threadId);
  const threadActiveCall = activeCallsByThread[threadId];

  const otherParticipants = useMemo(
    () =>
      thread?.participants?.filter((p: any) => p.id !== currentUser?.id) || [],
    [thread?.participants, currentUser?.id]
  );
  const primaryParticipant = otherParticipants[0];

  const isSelfChat = useMemo(() => {
    return (
      thread?.participants?.length === 1 &&
      thread?.participants[0]?.id === currentUser?.id
    );
  }, [thread?.participants, currentUser?.id]);

  const isGroupThread =
    thread?.type === "group" ||
    Boolean(thread?.group_id) ||
    (thread?.participants?.length ?? 0) > 2 ||
    Boolean((thread as any)?.isGroup);

  const isMarketplaceThread = thread?.type === "marketplace";

  const [threadMetaOverride, setThreadMetaOverride] = useState<{
    name?: string;
    banner_url?: string | null;
  } | null>(null);
  const [enrichedBanner, setEnrichedBanner] = useState<{
    threadId: string;
    url: string;
  } | null>(null);

  useEffect(() => {
    setThreadMetaOverride(null);
  }, [threadId]);

  const displayThreadName = useMemo(() => {
    if (isSelfChat) {
      return `${currentUser?.name || "You"} (Notes)`;
    }
    if (isMarketplaceThread) {
      return primaryParticipant?.name || thread?.name || "TradeHub chat";
    }
    if (isGroupThread) {
      return (
        threadMetaOverride?.name?.trim() ||
        thread?.name ||
        "Group"
      );
    }
    return primaryParticipant?.name || thread?.name || "Chat";
  }, [
    isSelfChat,
    isMarketplaceThread,
    isGroupThread,
    primaryParticipant?.name,
    thread?.name,
    currentUser?.name,
    threadMetaOverride?.name,
  ]);

  const marketplaceProductTitle = thread?.product_title || thread?.name || null;

  useEffect(() => {
    if (!threadId || !currentUser?.id || !thread) return;
    if (!isGroupThread) return;
    const existing =
      (typeof thread.banner_url === "string" && thread.banner_url.trim()) || "";
    if (existing) {
      setEnrichedBanner(null);
      return;
    }
    let cancelled = false;
    (async () => {
      const detail = await supabaseMessagingService.fetchThreadDetail(
        currentUser.id,
        threadId
      );
      const url =
        typeof detail?.banner_url === "string" ? detail.banner_url.trim() : "";
      if (!cancelled && url) setEnrichedBanner({ threadId, url });
    })();
    return () => {
      cancelled = true;
    };
  }, [
    threadId,
    currentUser?.id,
    thread?.id,
    isGroupThread,
    thread?.banner_url,
    thread?.type,
    thread?.group_id,
    thread?.participants?.length,
  ]);

  const groupBannerUrl =
    (typeof threadMetaOverride?.banner_url === "string" &&
      threadMetaOverride.banner_url.trim()) ||
    (typeof thread?.banner_url === "string" && thread.banner_url.trim()) ||
    (enrichedBanner?.threadId === threadId ? enrichedBanner.url : "") ||
    "";

  const headerAvatarUrl = useMemo(() => {
    if (isMarketplaceThread && thread?.product_image) {
      return thread.product_image;
    }
    if (isGroupThread && groupBannerUrl) {
      return groupBannerUrl;
    }
    if (isSelfChat) {
      const self = thread?.participants?.find((p: any) => p.id === currentUser?.id);
      return (self?.avatarUrl ?? (self as any)?.avatar_url) || undefined;
    }
    const p = primaryParticipant;
    return (p?.avatarUrl ?? (p as any)?.avatar_url) || undefined;
  }, [
    isMarketplaceThread,
    thread?.product_image,
    isGroupThread,
    groupBannerUrl,
    isSelfChat,
    thread?.participants,
    primaryParticipant,
    currentUser?.id,
  ]);

  const primaryMember = useMemo(() => {
    if (!primaryParticipant?.id) return null;
    return members.find((m) => m.id === primaryParticipant.id) ?? null;
  }, [primaryParticipant?.id, members]);

  // Keep "last seen today at …" fresh without refetching members.
  const [presenceClockMs, setPresenceClockMs] = useState(() => Date.now());
  useEffect(() => {
    if (isGroupThread || !primaryParticipant?.id) return;
    const id = window.setInterval(() => setPresenceClockMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, [isGroupThread, primaryParticipant?.id]);

  // Live peer status/last_seen (members list only loads for forward modal).
  useEffect(() => {
    if (isGroupThread || !primaryParticipant?.id) {
      setPeerPresence(null);
      return;
    }
    const peerId = primaryParticipant.id;
    let cancelled = false;

    const applyRow = (row: { status?: string | null; last_seen?: string | null }) => {
      if (cancelled) return;
      setPeerPresence({
        status: row.status ?? null,
        last_seen: row.last_seen ?? null,
      });
    };

    const fetchPeer = async () => {
      try {
        const res = await apiClient.get<{
          data?: { status?: string | null; last_seen?: string | null };
          status?: string | null;
          last_seen?: string | null;
        }>(`/api/users/${peerId}`);
        const row = (res as any)?.data ?? res;
        applyRow({
          status: row?.status ?? null,
          last_seen: row?.last_seen ?? null,
        });
      } catch {
        /* keep previous / thread participant fallback */
      }
    };

    void fetchPeer();

    const channel = supabase
      .channel(`peer-presence:${threadId}:${peerId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "profiles",
          filter: `id=eq.${peerId}`,
        },
        (payload) => {
          const row = payload.new as { status?: string | null; last_seen?: string | null };
          applyRow(row);
        }
      )
      .subscribe();

    const onVisible = () => {
      if (document.visibilityState === "visible") void fetchPeer();
    };
    document.addEventListener("visibilitychange", onVisible);

    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") void fetchPeer();
    }, 45_000);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(poll);
      try {
        supabase.removeChannel(channel);
      } catch {
        /* ignore */
      }
    };
  }, [isGroupThread, primaryParticipant?.id, threadId]);

  const participantPresenceById = useMemo(() => {
    const rec: Record<string, PresenceStatus> = {};
    thread?.participants?.forEach((p: ChatParticipant) => {
      if (presentUserIds.has(p.id)) {
        rec[p.id] = "online";
        return;
      }
      const m = members.find((mem) => mem.id === p.id);
      const isPeer = primaryParticipant?.id === p.id;
      const status =
        (isPeer ? peerPresence?.status : null) ?? m?.status ?? p.status ?? null;
      const lastSeen =
        (isPeer ? peerPresence?.last_seen : null) ?? m?.last_seen ?? p.last_seen ?? null;
      rec[p.id] =
        status || lastSeen
          ? deriveUserPresence({ status, last_seen: lastSeen })
          : "offline";
    });
    return rec;
  }, [thread?.participants, members, presentUserIds, primaryParticipant?.id, peerPresence]);

  const directSubtitle = useMemo(() => {
    if (isGroupThread) return null;
    if (!primaryParticipant?.id) return null;
    if (presentUserIds.has(primaryParticipant.id)) {
      return "Online";
    }
    // Prefer live peer presence, then members (forward picker), then thread participant snapshot.
    const status =
      peerPresence?.status ??
      primaryMember?.status ??
      primaryParticipant.status ??
      null;
    const lastSeen =
      peerPresence?.last_seen ??
      primaryMember?.last_seen ??
      primaryParticipant.last_seen ??
      null;
    return formatContactPresenceLine(status, lastSeen);
  }, [
    isGroupThread,
    primaryParticipant?.id,
    primaryParticipant?.status,
    primaryParticipant?.last_seen,
    primaryMember?.status,
    primaryMember?.last_seen,
    peerPresence?.status,
    peerPresence?.last_seen,
    presentUserIds,
    presenceClockMs,
  ]);

  /** `/user/[id]` is keyed by the peer's profile id. */
  const peerProfileRouteSegment = useMemo(() => {
    if (isGroupThread) return null;
    if (isSelfChat) return currentUser?.id ?? null;
    return primaryParticipant?.id ?? null;
  }, [isGroupThread, isSelfChat, currentUser?.id, primaryParticipant?.id]);

  const [savedDraft, setSavedDraft, clearSavedDraftIfMatches] = useChatDraft(
    threadId,
    currentUser?.id
  );
  const [editingDraft, setEditingDraft] = useState<string | null>(null);
  const [hiddenDraftThreadId, setHiddenDraftThreadId] = useState<string | null>(null);
  const draft =
    editingDraft ??
    (hiddenDraftThreadId === threadId ? "" : savedDraft);
  const setDraft = useCallback(
    (value: string) => {
      if (editingDraft !== null) {
        setEditingDraft(value);
      } else {
        setHiddenDraftThreadId((current) =>
          current === threadId ? null : current
        );
        setSavedDraft(value);
      }
    },
    [editingDraft, setSavedDraft, threadId]
  );

  const [attachmentMenuOpen, setAttachmentMenuOpen] = useState(false);
  const [webcamOpen, setWebcamOpen] = useState(false);
  const [locationPickerOpen, setLocationPickerOpen] = useState(false);
  const [voiceRecording, setVoiceRecording] = useState(false);
  const [voicePaused, setVoicePaused] = useState(false);
  const [voiceElapsedSec, setVoiceElapsedSec] = useState(0);
  const [voicePreview, setVoicePreview] = useState<{
    file: File;
    durationSeconds: number;
    url: string;
  } | null>(null);
  const [voicePreviewPlaying, setVoicePreviewPlaying] = useState(false);
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  const [composerPickerOpen, setComposerPickerOpen] = useState(false);
  const [composerPickerTab, setComposerPickerTab] = useState<"emoji" | "stickers">("emoji");
  const attachMenuRef = useRef<HTMLFormElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaChunksRef = useRef<Blob[]>([]);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const voiceRecordingSessionRef = useRef<{
    cancelled: boolean;
    startedAt: number;
    pausedAt: number | null;
    pausedDurationMs: number;
  } | null>(null);
  const voicePreviewAudioRef = useRef<HTMLAudioElement | null>(null);
  const voicePreviewUrlRef = useRef<string | null>(null);
  const initialUnreadCountRef = useRef(0);
  const [pendingFiles, setPendingFiles] = useState<FileUploadResult[]>([]);
  const [viewOnceEnabled, setViewOnceEnabled] = useState(false);
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const [forwardSearch, setForwardSearch] = useState("");
  /** WhatsApp-style: message loaded into composer for PATCH save on Send */
  const [editingMessage, setEditingMessage] = useState<ChatMessage | null>(
    null
  );
  const composerLinkPreviewRef = useRef<StoredLinkPreview | null>(null);
  const draftBeforeComposerEditRef = useRef("");
  const composerEditorRef = useRef<ChatRichTextEditorHandle>(null);
  const [showOptionsMenu, setShowOptionsMenu] = useState(false);
  /** WhatsApp-style: keep the first panel short; secondary actions live under More. */
  const [optionsMenuPanel, setOptionsMenuPanel] = useState<"main" | "more">("main");
  const [showReportUserModal, setShowReportUserModal] = useState(false);
  const [showDisappearingModal, setShowDisappearingModal] = useState(false);
  const [showChatThemePanel, setShowChatThemePanel] = useState(false);
  const [showMuteModal, setShowMuteModal] = useState(false);
  const [showListsModal, setShowListsModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showScheduleCallModal, setShowScheduleCallModal] = useState(false);
  const [showRecallCallDialog, setShowRecallCallDialog] = useState(false);
  const [pendingChatAction, setPendingChatAction] =
    useState<ChatActionConfirmation | null>(null);
  const [editingScheduledCall, setEditingScheduledCall] =
    useState<ScheduledCallRow | null>(null);
  const [showViewScheduleModal, setShowViewScheduleModal] = useState(false);
  const [focusScheduledCallId, setFocusScheduledCallId] = useState<
    string | null
  >(null);
  const [showCallLinkModal, setShowCallLinkModal] = useState(false);
  const [exportingChat, setExportingChat] = useState(false);
  const [savingDisappearing, setSavingDisappearing] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedMessageIds, setSelectedMessageIds] = useState<string[]>([]);
  const [pinnedMessages, setPinnedMessages] = useState<ChatMessage[]>([]);
  const [pinnedLoading, setPinnedLoading] = useState(false);
  const [pinnedError, setPinnedError] = useState<string | null>(null);
  const [serverCanPin, setServerCanPin] = useState<boolean | null>(null);
  const [pinDurationMessage, setPinDurationMessage] =
    useState<ChatMessage | null>(null);
  const [pinDurationSaving, setPinDurationSaving] = useState(false);
  const [showMediaGallery, setShowMediaGallery] = useState(false);
  const [showParticipantsList, setShowParticipantsList] = useState(false);
  const [showUserInfo, setShowUserInfo] = useState(false);
  const [storyViewer, setStoryViewer] = useState<{ userId: string; storyId: string } | null>(null);
  const [participantRolesById, setParticipantRolesById] = useState<
    Record<string, string>
  >({});
  const [groupInfoMembers, setGroupInfoMembers] = useState<
    Array<{
      id: string;
      name: string;
      avatarUrl?: string;
      role: string;
    }>
  >([]);
  const [groupInfoLoading, setGroupInfoLoading] = useState(false);
  const [groupMemberCount, setGroupMemberCount] = useState(0);
  const [keyboardInsetPx, setKeyboardInsetPx] = useState(0);
  const [showAddMembersModal, setShowAddMembersModal] = useState(false);
  const [removingMemberId, setRemovingMemberId] = useState<string | null>(null);
  const [memberMenuId, setMemberMenuId] = useState<string | null>(null);
  const [updatingRoleUserId, setUpdatingRoleUserId] = useState<string | null>(
    null
  );
  const [leavingGroup, setLeavingGroup] = useState(false);
  const [infoMessage, setInfoMessage] = useState<ChatMessage | null>(null);
  const [messageInfo, setMessageInfo] = useState<MessageInfoData | null>(null);
  const [messageInfoLoading, setMessageInfoLoading] = useState(false);
  const [infoMediaViewer, setInfoMediaViewer] = useState<{
    items: ChatMediaViewerItem[];
    index: number;
  } | null>(null);
  const [messageInfoError, setMessageInfoError] = useState<string | null>(null);
  const userInitiatedCall = useRef(false);
  const lastIncomingCallSyncKeyRef = useRef<string>("");
  const messagesScrollRef = useRef<HTMLDivElement>(null);
  const messagesTopSentinelRef = useRef<HTMLDivElement>(null);
  const isPrependingHistoryRef = useRef(false);
  const isLoadingOlderRef = useRef(false);
  const historyAnchorRef = useRef<{ id: string; top: number; threadId: string } | null>(null);
  const forceScrollToBottomRef = useRef(false);
  const prevScrollThreadRef = useRef(threadId);
  const [historyPage, setHistoryPage] = useState(0);
  const [isLoadingOlderMessages, setIsLoadingOlderMessages] = useState(false);
  // Start false so we never auto-request page=1 before page-0 hasMore is known.
  const [hasOlderMessages, setHasOlderMessages] = useState(false);
  const allowOlderLoadRef = useRef(false);
  const historyPageByThreadRef = useRef<Record<string, number>>({});
  const hasOlderByThreadLocalRef = useRef<Record<string, boolean>>({});
  const [isSending, setIsSending] = useState(false);
  const [uploadProgressByMessage, setUploadProgressByMessage] = useState<
    Record<string, Record<string, number>>
  >({});
  const uploadAbortByMessageRef = useRef<Map<string, AbortController>>(new Map());
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);
  const scrollHighlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const messagesById = useMemo(() => {
    const map = new Map<string, ChatMessage>();
    for (const msg of messages) {
      map.set(msg.id, msg);
    }
    return map;
  }, [messages]);

  useEffect(() => {
    return () => {
      if (scrollHighlightTimerRef.current) clearTimeout(scrollHighlightTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const cachedPage = historyPageByThreadRef.current[threadId];
    const cachedHasOlder = hasOlderByThreadLocalRef.current[threadId];
    setHistoryPage(typeof cachedPage === "number" ? cachedPage : 0);
    setHasOlderMessages(typeof cachedHasOlder === "boolean" ? cachedHasOlder : false);
    setIsLoadingOlderMessages(false);
    isPrependingHistoryRef.current = false;
    isLoadingOlderRef.current = false;
    allowOlderLoadRef.current = false;
    setHighlightedMessageId(null);
    setShowMessageSearch(false);
    setMessageSearchDraft("");
    setMessageSearchKeyword("");
    setSearchMessages([]);
    setSearchPage(0);
    setSearchHasOlder(false);
    setSearchLoading(false);
    setShowMediaGallery(false);
    setShowParticipantsList(false);
    setShowUserInfo(false);
    setParticipantRolesById({});
    setLeavingGroup(false);
    setEditingMessage(null);
    setEditingDraft(null);
    draftBeforeComposerEditRef.current = "";
    setReplyingTo(null);
    setForwardingMessage(null);
    setForwardSearch("");
    setInfoMessage(null);
    setMessageInfo(null);
    setMessageInfoLoading(false);
    setMessageInfoError(null);
    setPendingFiles((prev) => {
      fileUploadService.revokePreviews(prev);
      return [];
    });
    setViewOnceEnabled(false);
    setAttachmentMenuOpen(false);
    setComposerPickerOpen(false);
    historyAnchorRef.current = null;
    forceScrollToBottomRef.current = true;
    uploadAbortByMessageRef.current.forEach((controller) => controller.abort());
    uploadAbortByMessageRef.current.clear();
    setUploadProgressByMessage({});
    setSelectionMode(false);
    setSelectedMessageIds([]);
    setPinnedMessages([]);
    setPinnedError(null);
    setServerCanPin(null);
    setPinDurationMessage(null);
    setPinDurationSaving(false);
  }, [threadId]);

  // Sync hasMore from the initial page-0 load; never assume older pages exist.
  useEffect(() => {
    if (isMessagesLoading) return;
    if (Object.prototype.hasOwnProperty.call(hasOlderByThreadLocalRef.current, threadId)) {
      setHasOlderMessages(hasOlderByThreadLocalRef.current[threadId]);
      return;
    }
    const fromContext = getThreadHasOlderMessages(threadId);
    if (typeof fromContext === "boolean") {
      hasOlderByThreadLocalRef.current[threadId] = fromContext;
      setHasOlderMessages(fromContext);
    }
  }, [threadId, isMessagesLoading, getThreadHasOlderMessages, messages.length]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = sessionStorage.getItem(PRIVATE_REPLY_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { targetThreadId?: string; message?: ChatMessage };
      if (parsed?.targetThreadId !== threadId || !parsed.message) return;
      sessionStorage.removeItem(PRIVATE_REPLY_STORAGE_KEY);
      setReplyingTo(parsed.message);
    } catch {
      sessionStorage.removeItem(PRIVATE_REPLY_STORAGE_KEY);
    }
  }, [threadId]);

  useEffect(() => {
    if (forwardingMessage) setForwardSearch("");
  }, [forwardingMessage]);

  useEffect(() => {
    if (!isGroupThread || !threadId) {
      setGroupMemberCount(thread?.participants?.length ?? 0);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const res = await apiClient.get<
          | Array<{ user_id?: string; role?: string }>
          | { data?: Array<{ user_id?: string; role?: string }> }
        >(`/api/chat/threads/${threadId}/participants`);
        const rows = Array.isArray(res) ? res : (res?.data ?? []);
        if (!cancelled) {
          setGroupMemberCount(
            rows.length > 0 ? rows.length : thread?.participants?.length ?? 0
          );
          const map: Record<string, string> = {};
          for (const row of rows) {
            if (row.user_id) map[row.user_id] = (row.role || "member").toLowerCase();
          }
          if (thread?.group_id) {
            try {
              const groupMembers =
                await supabaseMessagingService.getGroupMembers(thread.group_id);
              for (const m of groupMembers) {
                if (m.user_id && m.role) {
                  map[m.user_id] = m.role.toLowerCase();
                }
              }
            } catch {
              /* ignore — participant roles still apply */
            }
          }
          setParticipantRolesById((prev) => ({ ...prev, ...map }));
        }
      } catch {
        if (!cancelled) {
          setGroupMemberCount(thread?.participants?.length ?? 0);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isGroupThread, threadId, thread?.participants?.length, thread?.group_id]);

  useEffect(() => {
    if (typeof window === "undefined" || !window.visualViewport) return;
    const vv = window.visualViewport;
    const syncKeyboardInset = () => {
      const inset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      setKeyboardInsetPx(inset > 40 ? Math.round(inset) : 0);
    };
    syncKeyboardInset();
    vv.addEventListener("resize", syncKeyboardInset);
    vv.addEventListener("scroll", syncKeyboardInset);
    return () => {
      vv.removeEventListener("resize", syncKeyboardInset);
      vv.removeEventListener("scroll", syncKeyboardInset);
    };
  }, []);

  useEffect(() => {
    if (!showParticipantsList || !threadId) return;
    let cancelled = false;
    void (async () => {
      setGroupInfoLoading(true);
      try {
        const map: Record<string, string> = {};
        const res = await apiClient.get<
          | Array<{
            user_id: string
            role?: string
            name?: string
            avatar_url?: string | null
          }>
          | {
            data?: Array<{
              user_id: string
              role?: string
              name?: string
              avatar_url?: string | null
            }>
          }
        >(`/api/chat/threads/${threadId}/participants`)
        const rows = Array.isArray(res) ? res : (res?.data ?? [])

        const membersFromApi = (rows ?? []).map((row) => {
          const role = (row.role || "member").toLowerCase();
          if (row.user_id) map[row.user_id] = role;
          const fromThread = (thread?.participants ?? []).find(
            (p) => p.id === row.user_id
          );
          return {
            id: row.user_id,
            name: row.name || fromThread?.name || "User",
            avatarUrl: row.avatar_url || fromThread?.avatarUrl || undefined,
            role,
          };
        });

        // Social groups store admin/co_admin/manager on group_memberships
        if (thread?.group_id) {
          const groupMembers =
            await supabaseMessagingService.getGroupMembers(thread.group_id);
          for (const m of groupMembers) {
            if (m.user_id && m.role) {
              map[m.user_id] = m.role.toLowerCase();
            }
          }
        }

        const merged = (
          membersFromApi.length > 0
            ? membersFromApi
            : (thread?.participants ?? []).map((p) => ({
              id: p.id,
              name: p.name || "User",
              avatarUrl: p.avatarUrl,
              role: map[p.id] || "member",
            }))
        ).map((m) => ({
          ...m,
          role: map[m.id] || m.role || "member",
        }));

        if (!cancelled) {
          setParticipantRolesById(map);
          setGroupInfoMembers(merged);
          setGroupMemberCount(merged.length);
        }
      } catch {
        if (!cancelled) {
          setParticipantRolesById({});
          setGroupInfoMembers(
            (thread?.participants ?? []).map((p) => ({
              id: p.id,
              name: p.name || "User",
              avatarUrl: p.avatarUrl,
              role: "member",
            }))
          );
        }
      } finally {
        if (!cancelled) setGroupInfoLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [showParticipantsList, threadId, thread?.group_id, thread?.participants]);

  useEffect(() => {
    if (!memberMenuId) return;
    const close = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("[data-group-member-menu]")) return;
      setMemberMenuId(null);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [memberMenuId]);

  useEffect(() => {
    if (!threadId || !messageSearchKeyword.trim()) {
      setSearchMessages([]);
      setSearchPage(0);
      setSearchHasOlder(false);
      setSearchLoading(false);
      return;
    }
    let cancelled = false;
    const kw = messageSearchKeyword.trim();
    setSearchLoading(true);
    void (async () => {
      try {
        const { messages: found, hasMore } = await supabaseMessagingService.getThreadMessages(threadId, {
          limit: MESSAGES_PAGE_SIZE,
          page: 0,
          keyword: kw,
        });
        if (cancelled) return;
        setSearchMessages(found);
        setSearchPage(0);
        setSearchHasOlder(hasMore);
      } catch (e) {
        console.error("Message search failed:", e);
        if (!cancelled) {
          setSearchMessages([]);
          setSearchHasOlder(false);
        }
      } finally {
        if (!cancelled) setSearchLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [threadId, messageSearchKeyword]);

  const loadOlderMessages = useCallback(async () => {
    if (!threadId || isLoadingOlderRef.current) return;
    const scrollEl = messagesScrollRef.current;
    if (!scrollEl) return;

    const keyword = messageSearchKeyword.trim();
    if (keyword) {
      if (!searchHasOlder) return;
    } else if (!hasOlderMessages) {
      return;
    }

    isLoadingOlderRef.current = true;
    setIsLoadingOlderMessages(true);
    const firstBubble = scrollEl.querySelector<HTMLElement>("[id^='chat-message-']");
    historyAnchorRef.current = firstBubble
      ? {
        id: firstBubble.id.replace(/^chat-message-/, ""),
        top: firstBubble.getBoundingClientRect().top,
        threadId,
      }
      : null;
    isPrependingHistoryRef.current = true;

    const unlockWithoutRestore = () => {
      historyAnchorRef.current = null;
      isPrependingHistoryRef.current = false;
      isLoadingOlderRef.current = false;
      setIsLoadingOlderMessages(false);
    };

    try {
      if (keyword) {
        const nextPage = searchPage + 1;
        const { messages: olderMessages, hasMore } = await supabaseMessagingService.getThreadMessages(threadId, {
          page: nextPage,
          limit: MESSAGES_PAGE_SIZE,
          keyword,
        });

        if (!olderMessages.length) {
          setSearchHasOlder(false);
          unlockWithoutRestore();
          return;
        }
        if (!hasMore) {
          setSearchHasOlder(false);
        }

        setSearchMessages((prev) => {
          const mergedMap = new Map<string, ChatMessage>();
          prev.forEach((msg) => mergedMap.set(msg.id, msg));
          olderMessages.forEach((msg) => mergedMap.set(msg.id, msg));
          return Array.from(mergedMap.values()).sort(
            (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
          );
        });
        setSearchPage(nextPage);
      } else {
        const currentMessages = getMessagesForThread(threadId);
        const oldest = currentMessages[0];
        if (!oldest?.created_at) {
          setHasOlderMessages(false);
          hasOlderByThreadLocalRef.current[threadId] = false;
          unlockWithoutRestore();
          return;
        }

        const { messages: olderMessages, hasMore } = await supabaseMessagingService.getThreadMessages(threadId, {
          limit: MESSAGES_PAGE_SIZE,
          before: oldest.created_at,
          beforeId: oldest.id,
        });

        if (!olderMessages.length) {
          setHasOlderMessages(false);
          hasOlderByThreadLocalRef.current[threadId] = false;
          unlockWithoutRestore();
          return;
        }

        const mergedMap = new Map<string, ChatMessage>();
        currentMessages.forEach((msg: ChatMessage) => mergedMap.set(msg.id, msg));
        let added = 0;
        olderMessages.forEach((msg: ChatMessage) => {
          if (!mergedMap.has(msg.id)) added += 1;
          const existing = mergedMap.get(msg.id);
          // Preserve pin flags if either side has them (pagination pages include is_pinned).
          mergedMap.set(msg.id, {
            ...existing,
            ...msg,
            is_pinned: Boolean(msg.is_pinned || existing?.is_pinned),
            pinned_at: msg.is_pinned
              ? msg.pinned_at ?? existing?.pinned_at ?? null
              : existing?.is_pinned
                ? existing.pinned_at ?? null
                : null,
            pinned_by: msg.is_pinned
              ? msg.pinned_by ?? existing?.pinned_by ?? null
              : existing?.is_pinned
                ? existing.pinned_by ?? null
                : null,
            is_starred:
              msg.is_starred !== undefined
                ? msg.is_starred
                : existing?.is_starred,
          });
        });

        // All rows already in cache (e.g. realtime raced): stop looping / unlock.
        if (added === 0) {
          setHasOlderMessages(hasMore);
          hasOlderByThreadLocalRef.current[threadId] = hasMore;
          unlockWithoutRestore();
          return;
        }

        const merged = Array.from(mergedMap.values()).sort(
          (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
        );

        const nextPage = historyPage + 1;
        setMessagesForThread(threadId, merged);
        setHistoryPage(nextPage);
        historyPageByThreadRef.current[threadId] = nextPage;
        setHasOlderMessages(hasMore);
        hasOlderByThreadLocalRef.current[threadId] = hasMore;
      }
    } catch (error) {
      console.error("Error loading older messages:", error);
      unlockWithoutRestore();
    }
  }, [
    threadId,
    hasOlderMessages,
    historyPage,
    messageSearchKeyword,
    searchHasOlder,
    searchPage,
    getMessagesForThread,
    setMessagesForThread,
  ]);

  const flashMessageHighlight = useCallback((messageId: string) => {
    setHighlightedMessageId(messageId);
    if (scrollHighlightTimerRef.current) clearTimeout(scrollHighlightTimerRef.current);
    scrollHighlightTimerRef.current = setTimeout(() => {
      setHighlightedMessageId(null);
      scrollHighlightTimerRef.current = null;
    }, 1800);
  }, []);

  const insertMessageIntoThread = useCallback(
    (message: ChatMessage) => {
      const current = getMessagesForThread(threadId);
      if (current.some((m) => m.id === message.id)) return;
      const next = [...current, message].sort(
        (a, b) =>
          new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      );
      setMessagesForThread(threadId, next);
    },
    [getMessagesForThread, setMessagesForThread, threadId]
  );

  const ensureMessageLoaded = useCallback(
    async (messageId: string): Promise<boolean> => {
      const hasMessage = () =>
        getMessagesForThread(threadId).some((msg) => msg.id === messageId);

      if (hasMessage()) return true;
      if (messageSearchKeyword.trim()) return false;

      // Fast path for pins / quote jumps: fetch the single message instead of
      // paging through months of history (which was failing with "unavailable").
      try {
        const direct = await supabaseMessagingService.getThreadMessage(
          threadId,
          messageId
        );
        if (
          direct &&
          !direct.is_deleted &&
          !(
            Array.isArray(direct.deleted_for) &&
            currentUser?.id &&
            direct.deleted_for.includes(currentUser.id)
          )
        ) {
          const pinMeta = getThreadPinnedMeta(threadId);
          const knownPinned = Boolean(
            pinMeta?.messages.some((m) => m.id === direct.id)
          );
          insertMessageIntoThread({
            ...direct,
            is_pinned: knownPinned || Boolean(direct.is_pinned),
          });
          return true;
        }
        if (direct?.is_deleted) return false;
      } catch {
        /* fall through to paging */
      }

      let page = historyPage;
      let canLoadMore = hasOlderMessages;
      isPrependingHistoryRef.current = true;

      try {
        while (canLoadMore && page < 40) {
          const currentMessages = getMessagesForThread(threadId);
          const oldest = currentMessages[0];
          if (!oldest?.created_at) {
            setHasOlderMessages(false);
            break;
          }

          page += 1;
          const { messages: olderMessages, hasMore } =
            await supabaseMessagingService.getThreadMessages(threadId, {
              limit: MESSAGES_PAGE_SIZE,
              before: oldest.created_at,
              beforeId: oldest.id,
            });

          if (!olderMessages.length) {
            setHasOlderMessages(false);
            break;
          }

          canLoadMore = hasMore;
          setHasOlderMessages(hasMore);
          const mergedMap = new Map<string, ChatMessage>();
          currentMessages.forEach((msg) => mergedMap.set(msg.id, msg));
          let added = 0;
          olderMessages.forEach((msg) => {
            if (!mergedMap.has(msg.id)) added += 1;
            const existing = mergedMap.get(msg.id);
            mergedMap.set(msg.id, {
              ...existing,
              ...msg,
              is_pinned: Boolean(msg.is_pinned || existing?.is_pinned),
              pinned_at: msg.is_pinned
                ? msg.pinned_at ?? existing?.pinned_at ?? null
                : existing?.is_pinned
                  ? existing.pinned_at ?? null
                  : null,
              pinned_by: msg.is_pinned
                ? msg.pinned_by ?? existing?.pinned_by ?? null
                : existing?.is_pinned
                  ? existing.pinned_by ?? null
                  : null,
              is_starred:
                msg.is_starred !== undefined
                  ? msg.is_starred
                  : existing?.is_starred,
            });
          });
          if (added === 0) {
            setHasOlderMessages(false);
            break;
          }
          const merged = Array.from(mergedMap.values()).sort(
            (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
          );
          setMessagesForThread(threadId, merged);
          setHistoryPage(page);
          historyPageByThreadRef.current[threadId] = page;

          if (hasMessage()) return true;
        }
      } finally {
        requestAnimationFrame(() => {
          isPrependingHistoryRef.current = false;
        });
      }

      return hasMessage();
    },
    [
      threadId,
      historyPage,
      hasOlderMessages,
      messageSearchKeyword,
      getMessagesForThread,
      setMessagesForThread,
      insertMessageIntoThread,
      currentUser?.id,
    ]
  );

  const scrollToMessageInFlightRef = useRef<string | null>(null);

  const scrollToMessage = useCallback(
    async (messageId: string) => {
      if (!messageId) return;
      if (scrollToMessageInFlightRef.current === messageId) return;
      scrollToMessageInFlightRef.current = messageId;

      try {
        const loaded = await ensureMessageLoaded(messageId);
        await new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        });

        const el = document.getElementById(`chat-message-${messageId}`);
        if (!el) {
          if (!loaded) toast.error("Original message is unavailable");
          else toast.error("Could not scroll to the original message");
          return;
        }

        const container = messagesScrollRef.current;
        if (container) {
          const elRect = el.getBoundingClientRect();
          const containerRect = container.getBoundingClientRect();
          const top =
            elRect.top -
            containerRect.top +
            container.scrollTop -
            container.clientHeight / 2 +
            elRect.height / 2;
          container.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
        } else {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        }

        flashMessageHighlight(messageId);
      } finally {
        if (scrollToMessageInFlightRef.current === messageId) {
          scrollToMessageInFlightRef.current = null;
        }
      }
    },
    [ensureMessageLoaded, flashMessageHighlight]
  );

  const menuRef = useRef<HTMLDivElement>(null);
  const clearChatInFlightRef = useRef(false);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const menu = menuRef.current;
      if (!menu) return;
      const target = event.target as Node | null;
      // Clicking "More" swaps the panel and unmounts the button mid-event;
      // composedPath still includes the menu even if the target was detached.
      const path =
        typeof event.composedPath === "function" ? event.composedPath() : [];
      if (
        (target && menu.contains(target)) ||
        path.includes(menu)
      ) {
        return;
      }
      setShowOptionsMenu(false);
    };

    if (showOptionsMenu) {
      document.addEventListener("click", handleClickOutside);
    } else {
      setOptionsMenuPanel("main");
    }

    return () => {
      document.removeEventListener("click", handleClickOutside);
    };
  }, [showOptionsMenu]);

  useEffect(() => {
    if (pendingCallType) {
      const initiatedByCurrentUser = Boolean(
        pendingCallerId && currentUserId && pendingCallerId === currentUserId
      );

      if (!initiatedByCurrentUser) {
        const syncKey = `${threadId}:${pendingCall?.callId || ""}:${pendingRoomId || ""}`;
        if (lastIncomingCallSyncKeyRef.current === syncKey) {
          return;
        }
        lastIncomingCallSyncKeyRef.current = syncKey;
      }
    }
  }, [
    pendingCallType,
    pendingRoomId,
    pendingCallerId,
    pendingCall?.callId,
    threadId,
    currentUserId,
  ]);

  useEffect(() => {
    if (thread && !minimizedThreadIds.includes(threadId) && !isMessagesLoading) {
      void markThreadRead(threadId);
    }
  }, [threadId, thread, minimizedThreadIds, messages.length, markThreadRead, isMessagesLoading]);

  // Capture unread count before markThreadRead clears it (render-phase snapshot on thread switch)
  const unreadThreadKeyRef = useRef(threadId);
  if (unreadThreadKeyRef.current !== threadId) {
    unreadThreadKeyRef.current = threadId;
    initialUnreadCountRef.current = Math.max(0, Number(thread?.unread_count) || 0);
  }

  useLayoutEffect(() => {
    const anchor = historyAnchorRef.current;
    if (!anchor || anchor.threadId !== threadId) return;
    const container = messagesScrollRef.current;
    const el = document.getElementById(`chat-message-${anchor.id}`);
    if (container && el) {
      const newTop = el.getBoundingClientRect().top;
      container.scrollTop += newTop - anchor.top;
      historyAnchorRef.current = {
        id: anchor.id,
        top: el.getBoundingClientRect().top,
        threadId: anchor.threadId,
      };
    }
    requestAnimationFrame(() => {
      const nextAnchor = historyAnchorRef.current;
      const node = messagesScrollRef.current;
      const bubble = nextAnchor
        ? document.getElementById(`chat-message-${nextAnchor.id}`)
        : null;
      if (node && bubble && nextAnchor && nextAnchor.threadId === threadId) {
        const newTop = bubble.getBoundingClientRect().top;
        node.scrollTop += newTop - nextAnchor.top;
      }
      if (historyAnchorRef.current?.threadId === threadId) {
        historyAnchorRef.current = null;
        isPrependingHistoryRef.current = false;
        isLoadingOlderRef.current = false;
        setIsLoadingOlderMessages(false);
      }
    });
  }, [displayMessages.length, historyPage, searchPage, threadId]);

  useEffect(() => {
    const el = messagesScrollRef.current;
    if (!el || displayMessages.length === 0) return;
    if (isPrependingHistoryRef.current || historyAnchorRef.current) return;

    const threadChanged = prevScrollThreadRef.current !== threadId;
    prevScrollThreadRef.current = threadId;

    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const shouldStickToBottom =
      threadChanged || forceScrollToBottomRef.current || distanceFromBottom < 160;
    if (!shouldStickToBottom) return;

    forceScrollToBottomRef.current = false;
    const scrollToBottom = () => {
      el.scrollTop = el.scrollHeight;
    };
    scrollToBottom();
    requestAnimationFrame(() => {
      scrollToBottom();
      // Allow older-page loads only after the initial stick-to-bottom settles.
      allowOlderLoadRef.current = true;
    });
    setShowScrollToBottom(false);
  }, [threadId, displayMessages.length]);

  useEffect(() => {
    const el = messagesScrollRef.current;
    if (!el) return;

    const handleScroll = () => {
      // Only load older messages when the user scrolls to the top - not on init.
      if (
        allowOlderLoadRef.current &&
        !isLoadingOlderRef.current &&
        !isPrependingHistoryRef.current &&
        el.scrollHeight > el.clientHeight + 24 &&
        el.scrollTop <= 80
      ) {
        void loadOlderMessages();
      }
      const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
      setShowScrollToBottom(distanceFromBottom > 120);
    };

    el.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", handleScroll);
    };
  }, [loadOlderMessages]);

  useEffect(() => {
    if (!voiceRecording || voicePaused) return;
    const id = window.setInterval(() => {
      setVoiceElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [voiceRecording, voicePaused]);

  const scrollMessagesToBottom = useCallback(() => {
    const el = messagesScrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    setShowScrollToBottom(false);
  }, []);

  const unreadDividerBeforeIndex = useMemo(() => {
    const n = initialUnreadCountRef.current;
    if (!n || messageSearchKeyword.trim() || displayMessages.length === 0) return -1;
    return Math.max(0, displayMessages.length - n);
  }, [displayMessages.length, messageSearchKeyword, threadId]);

  useEffect(() => {
    if (!attachmentMenuOpen && !composerPickerOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (attachMenuRef.current && !attachMenuRef.current.contains(e.target as Node)) {
        setAttachmentMenuOpen(false);
        setComposerPickerOpen(false);
      }
    };
    document.addEventListener("click", onDoc);
    return () => document.removeEventListener("click", onDoc);
  }, [attachmentMenuOpen, composerPickerOpen]);

  useEffect(() => {
    return () => {
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
      const mr = mediaRecorderRef.current;
      if (voiceRecordingSessionRef.current) {
        voiceRecordingSessionRef.current.cancelled = true;
      }
      if (mr && mr.state !== "inactive") {
        try {
          mr.stop();
        } catch {
          /* ignore */
        }
      }
      if (voicePreviewUrlRef.current) {
        URL.revokeObjectURL(voicePreviewUrlRef.current);
        voicePreviewUrlRef.current = null;
      }
    };
  }, []);

  const closeMessageSearch = () => {
    setShowMessageSearch(false);
    setMessageSearchDraft("");
    setMessageSearchKeyword("");
    setSearchMessages([]);
    setSearchPage(0);
    setSearchHasOlder(false);
    setSearchLoading(false);
  };

  const openMessageSearchFromMenu = () => {
    setShowMessageSearch(true);
    setShowOptionsMenu(false);
  };

  const clearMessageSearch = () => {
    setMessageSearchDraft("");
    setMessageSearchKeyword("");
    setSearchMessages([]);
    setSearchPage(0);
    setSearchHasOlder(false);
    setSearchLoading(false);
  };

  const applyMessageSearch = () => {
    const trimmed = messageSearchDraft.trim();
    setMessageSearchKeyword(trimmed);
    if (!trimmed) {
      setSearchMessages([]);
      setSearchHasOlder(false);
      setSearchLoading(false);
    }
  };

  const clearMessageUpload = useCallback((messageId: string) => {
    uploadAbortByMessageRef.current.delete(messageId);
    setUploadProgressByMessage((prev) => {
      if (!(messageId in prev)) return prev;
      const next = { ...prev };
      delete next[messageId];
      return next;
    });
  }, []);

  const beginMessageUpload = useCallback(
    (messageId: string, files: FileUploadResult[]) => {
      const controller = new AbortController();
      uploadAbortByMessageRef.current.set(messageId, controller);
      setUploadProgressByMessage((prev) => ({
        ...prev,
        [messageId]: Object.fromEntries(files.map((f) => [f.id, 0])),
      }));
      return controller;
    },
    []
  );

  const updateAttachmentProgress = useCallback(
    (messageId: string, fileId: string, percent: number) => {
      setUploadProgressByMessage((prev) => {
        const current = prev[messageId]?.[fileId];
        if (current === percent) return prev;
        return {
          ...prev,
          [messageId]: {
            ...prev[messageId],
            [fileId]: percent,
          },
        };
      });
    },
    []
  );

  const cancelMessageUpload = useCallback(
    (messageId: string) => {
      uploadAbortByMessageRef.current.get(messageId)?.abort();
      setMessagesForThread(
        threadId,
        getMessagesForThread(threadId).filter((m) => m.id !== messageId)
      );
      clearMessageUpload(messageId);
    },
    [threadId, getMessagesForThread, setMessagesForThread, clearMessageUpload]
  );

  const handleSend = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (isSending) return;
    if (messagingBlocked) {
      toast.error(
        blockedByMe
          ? "Unblock this contact to send messages"
          : parentalMessagingBlocked
            ? "Messaging is restricted by your parent."
            : "You cannot message this contact"
      );
      return;
    }

    if (editingMessage) {
      const text = draft.trim();
      if (richTextIsEmpty(text)) return;
      if (pendingFiles.length > 0) {
        toast.error("Remove attachments before saving an edited message.");
        return;
      }
      setIsSending(true);
      try {
        const updated = await supabaseMessagingService.updateMessage(
          threadId,
          editingMessage.id,
          text,
          composerLinkPreviewRef.current
        );
        const msgs = getMessagesForThread(threadId);
        setMessagesForThread(
          threadId,
          msgs.map((m) => (m.id === editingMessage.id ? updated : m))
        );
        setEditingMessage(null);
        setEditingDraft(null);
        draftBeforeComposerEditRef.current = "";
        setSavedDraft("");
        composerEditorRef.current?.clear();
        stopTyping();
      } catch {
        toast.error("Could not update message");
      } finally {
        setIsSending(false);
      }
      return;
    }

    const draftSnapshot = draft;
    const text = draftSnapshot.trim();
    if (richTextIsEmpty(text) && pendingFiles.length === 0) return;

    const filesSnapshot = [...pendingFiles];
    const emergencyOnly = parental.onlyEmergencyMessaging;
    if (emergencyOnly) {
      if (filesSnapshot.length > 0) {
        toast.error("Only emergency text messages are allowed.");
        return;
      }
      if (!parental.canSendEmergency) {
        toast.error("Messaging is restricted by your parent.");
        return;
      }
    } else if (parental.controlsActive) {
      if (filesSnapshot.length === 0 && !parental.canSendText) {
        toast.error("Text messages are restricted by your parent.");
        return;
      }
      const hasImage = filesSnapshot.some(
        (f) => f.type === "image" || (f.mimeType || "").startsWith("image/")
      );
      const hasVideo = filesSnapshot.some(
        (f) => f.type === "video" || (f.mimeType || "").startsWith("video/")
      );
      const hasAudio = filesSnapshot.some(
        (f) =>
          (f.mimeType || "").startsWith("audio/") ||
          (f.name || "").startsWith("voice-")
      );
      const hasDocument = filesSnapshot.some((f) => {
        const mime = (f.mimeType || "").toLowerCase();
        if (f.type === "file") return true;
        if (!mime) return f.type !== "image" && f.type !== "video";
        return (
          !mime.startsWith("image/") &&
          !mime.startsWith("video/") &&
          !mime.startsWith("audio/")
        );
      });
      if (hasAudio && !parental.canSendAudio) {
        toast.error("Audio messages are restricted by your parent.");
        return;
      }
      if (hasVideo && !parental.canSendVideo) {
        toast.error("Video messages are restricted by your parent.");
        return;
      }
      if (hasImage && !parental.canSendImage) {
        toast.error("Image messages are restricted by your parent.");
        return;
      }
      if (hasDocument && !parental.canSendDocuments) {
        toast.error("Document messages are restricted by your parent.");
        return;
      }
    }

    forceScrollToBottomRef.current = true;
    setComposerPickerOpen(false);

    const sendAsViewOnce = viewOnceEnabled && canEnableViewOnce(filesSnapshot);
    const replyTarget = replyingTo;
    let prependSendId: string | undefined;
    let optimisticId: string | undefined;

    if (filesSnapshot.length > 0 && currentUser) {
      prependSendId = newChatClientSendId();
      optimisticId = `optimistic:${prependSendId}`;
      const optimisticAttachments = filesSnapshot.map((f) => ({
        id: f.id,
        name: f.name,
        url: f.url,
        type: f.type,
        size: f.size,
        mimeType: f.mimeType,
      }));
      const optimisticMessage: ChatMessage = {
        id: optimisticId,
        thread_id: threadId,
        sender_id: currentUser.id,
        content: text,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        message_type: "text",
        metadata: { __clientSendId: prependSendId, ...(sendAsViewOnce ? { view_once: true } : {}) },
        read_by: [currentUser.id],
        is_deleted: false,
        is_edited: false,
        view_once: sendAsViewOnce,
        view_once_opened: false,
        attachments: optimisticAttachments,
        sender: {
          id: currentUser.id,
          name: currentUser.name || "You",
          avatarUrl: currentUser.avatarUrl,
        },
        reply_to_id: replyTarget?.thread_id === threadId ? replyTarget.id : undefined,
        reactions: [],
      };
      setMessagesForThread(
        threadId,
        sortChatWindowMessages([...getMessagesForThread(threadId), optimisticMessage])
      );
      beginMessageUpload(optimisticId, filesSnapshot);
    }

    setHiddenDraftThreadId(threadId);
    setPendingFiles([]);
    setViewOnceEnabled(false);
    setReplyingTo(null);
    stopTyping();

    setIsSending(true);
    try {
      let uploadedAttachments = filesSnapshot;

      if (filesSnapshot.length > 0) {
        try {
          uploadedAttachments = await fileUploadService.uploadFiles(filesSnapshot, {
            threadId,
            signal: optimisticId
              ? uploadAbortByMessageRef.current.get(optimisticId)?.signal
              : undefined,
            onProgress: (fileId, progress) => {
              if (!optimisticId) return;
              updateAttachmentProgress(optimisticId, fileId, progress.percent);
            },
          });
        } catch (uploadError: any) {
          if (!isUploadCancelledError(uploadError)) {
            toast.error(uploadError.message || "Failed to upload files");
          }
          if (prependSendId) {
            const msgs = getMessagesForThread(threadId).filter(
              (m) =>
                !(
                  m.id.startsWith("optimistic:") &&
                  (m.metadata as Record<string, unknown> | undefined)?.__clientSendId ===
                  prependSendId
                )
            );
            setMessagesForThread(threadId, msgs);
          }
          fileUploadService.revokePreviews(filesSnapshot);
          setHiddenDraftThreadId((current) =>
            current === threadId ? null : current
          );
          setIsSending(false);
          return;
        }
      }

      await sendMessage(threadId, text, {
        content: text,
        attachments: uploadedAttachments.map((f) => ({
          id: f.id,
          name: f.name,
          url: f.url,
          type: f.type,
          size: f.size,
          mimeType: f.mimeType,
        })),
        reply_to_id: replyTarget?.thread_id === threadId ? replyTarget.id : undefined,
        ...(emergencyOnly ? { message_type: "emergency" } : {}),
        ...(sendAsViewOnce ? { view_once: true } : {}),
        metadata: {
          ...(emergencyOnly ? { emergency: true } : {}),
          ...(prependSendId ? { __clientSendId: prependSendId } : {}),
          ...(composerLinkPreviewRef.current
            ? { linkPreview: composerLinkPreviewRef.current }
            : {}),
        },
        ...(prependSendId ? { skipContextOptimistic: true } : {}),
      });

      fileUploadService.revokePreviews(filesSnapshot);
      clearSavedDraftIfMatches(draftSnapshot);
      setHiddenDraftThreadId((current) =>
        current === threadId ? null : current
      );
    } catch (error: any) {
      if (!isUploadCancelledError(error)) {
        const msg =
          typeof error?.message === "string" && error.message.length > 0
            ? error.message
            : "Failed to send message";
        toast.error(msg);
      }
      if (prependSendId) {
        const msgs = getMessagesForThread(threadId).filter(
          (m) =>
            !(
              m.id.startsWith("optimistic:") &&
              (m.metadata as Record<string, unknown> | undefined)?.__clientSendId ===
              prependSendId
            )
        );
        setMessagesForThread(threadId, msgs);
      }
      fileUploadService.revokePreviews(filesSnapshot);
      setHiddenDraftThreadId((current) =>
        current === threadId ? null : current
      );
    } finally {
      if (optimisticId) clearMessageUpload(optimisticId);
      setIsSending(false);
    }
  };

  const handleStickerSelect = async (url: string) => {
    if (isSending || !url) return;
    if (messagingBlocked) {
      toast.error(
        blockedByMe
          ? "Unblock this contact to send messages"
          : parentalMessagingBlocked
            ? "Messaging is restricted by your parent."
            : "You cannot message this contact"
      );
      return;
    }
    if (!chatWithParent && parental.onlyEmergencyMessaging) {
      toast.error("Only emergency text messages are allowed.");
      return;
    }
    if (!chatWithParent && parental.controlsActive && !parental.canSendText) {
      toast.error("Text messages are restricted by your parent.");
      return;
    }
    if (editingMessage) {
      toast.error("Finish editing before sending a sticker.");
      return;
    }

    forceScrollToBottomRef.current = true;
    setComposerPickerOpen(false);
    setIsSending(true);
    try {
      await sendMessage(threadId, url, {
        content: url,
        reply_to_id: replyingTo?.thread_id === threadId ? replyingTo.id : undefined,
      });
      setReplyingTo(null);
      stopTyping();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to send sticker");
    } finally {
      setIsSending(false);
    }
  };

  const cancelComposerEdit = useCallback(() => {
    setEditingMessage(null);
    const restored = draftBeforeComposerEditRef.current;
    draftBeforeComposerEditRef.current = "";
    setEditingDraft(null);
    setSavedDraft(restored);
    composerEditorRef.current?.setMarkdown(restored);
  }, [setSavedDraft]);

  const beginComposerEdit = useCallback((message: ChatMessage) => {
    draftBeforeComposerEditRef.current = draft;
    setEditingMessage(message);
    setReplyingTo(null);
    setForwardingMessage(null);
    fileUploadService.revokePreviews(pendingFiles);
    setPendingFiles([]);
    setViewOnceEnabled(false);
    setAttachmentMenuOpen(false);
    const next = message.content ?? "";
    setEditingDraft(next);
    requestAnimationFrame(() => {
      composerEditorRef.current?.setMarkdown(next);
      composerEditorRef.current?.focus();
    });
  }, [draft, pendingFiles]);

  useEffect(() => {
    if (!editingMessage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        cancelComposerEdit();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editingMessage, cancelComposerEdit]);

  useEffect(() => {
    if (!forwardingMessage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setForwardingMessage(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [forwardingMessage]);

  const handleReply = (message: ChatMessage) => {
    if (editingMessage) {
      const restore = draftBeforeComposerEditRef.current;
      draftBeforeComposerEditRef.current = "";
      setEditingMessage(null);
      setEditingDraft(null);
      setSavedDraft(restore);
      composerEditorRef.current?.setMarkdown(restore);
    }
    setForwardingMessage(null);
    setReplyingTo(message);
  };

  const openDirectChatWithSender = useCallback(
    async (message: ChatMessage, withPrivateReply: boolean) => {
      const authorId = getChatMessageAuthorId(message);
      if (!authorId || chatUserIdsEqual(authorId, currentUser?.id)) return;
      try {
        const participant: ChatParticipant = {
          id: authorId,
          name: message.sender?.name || "User",
          avatarUrl: message.sender?.avatarUrl,
        };
        const newThreadId = await startChatWithMembers([participant], {
          participant_ids: [authorId],
          type: "direct",
          openInDock: variant !== "page",
        });
        if (!newThreadId) throw new Error("no thread");
        if (withPrivateReply && typeof window !== "undefined") {
          sessionStorage.setItem(
            PRIVATE_REPLY_STORAGE_KEY,
            JSON.stringify({ targetThreadId: newThreadId, message })
          );
        }
        void openThread(newThreadId);
        if (variant === "page") {
          router.push(`/chat/${encodeURIComponent(newThreadId)}`);
        }
      } catch {
        toast.error(
          withPrivateReply ? "Could not open private reply" : "Could not open chat"
        );
      }
    },
    [currentUser?.id, startChatWithMembers, variant, openThread, router]
  );

  const openForwardPicker = useCallback((message: ChatMessage) => {
    if (message.view_once) {
      toast.error("View Once messages can't be forwarded");
      return;
    }
    if (editingMessage) {
      const restore = draftBeforeComposerEditRef.current;
      draftBeforeComposerEditRef.current = "";
      setEditingMessage(null);
      setEditingDraft(null);
      setSavedDraft(restore);
      composerEditorRef.current?.setMarkdown(restore);
    }
    setReplyingTo(null);
    setForwardingMessage(message);
  }, [editingMessage, setSavedDraft]);

  const cancelForwardPicker = useCallback(() => {
    setForwardingMessage(null);
    setForwardSearch("");
  }, []);

  const sendForwardedToThread = useCallback(
    async (targetThreadId: string) => {
      if (!forwardingMessage) return;
      if (forwardingMessage.view_once) {
        toast.error("View Once messages can't be forwarded");
        setForwardingMessage(null);
        return;
      }
      const payload = buildForwardPayload(forwardingMessage);
      setForwardingMessage(null);
      setForwardSearch("");
      setIsSending(true);
      try {
        await sendMessage(targetThreadId, payload.text, {
          attachments: payload.attachments,
          is_forward: true,
        });
        toast.success("Message forwarded");
        void openThread(targetThreadId);
      } catch {
        toast.error("Could not forward message");
      } finally {
        setIsSending(false);
      }
    },
    [forwardingMessage, sendMessage, openThread]
  );

  const forwardSearchLower = forwardSearch.trim().toLowerCase();

  const filteredForwardThreads = useMemo(() => {
    if (!forwardSearchLower) return forwardCandidateThreads;
    return forwardCandidateThreads.filter((t) => {
      const otherParticipants = t.participants.filter(
        (p: ChatParticipant) => p.id !== currentUser?.id
      );
      const primary = otherParticipants[0] ?? t.participants[0];
      const isGroup =
        t.type === "group" ||
        Boolean(t.group_id) ||
        otherParticipants.length > 1;
      const label = (
        isGroup && t.name ? t.name : primary?.name || t.name || "Conversation"
      ).toLowerCase();
      const preview = (t.last_message_preview || "").toLowerCase();
      return (
        label.includes(forwardSearchLower) ||
        preview.includes(forwardSearchLower)
      );
    });
  }, [forwardCandidateThreads, forwardSearchLower, currentUser?.id]);

  const filteredForwardContacts = useMemo(() => {
    let list = members.filter(
      (m) => m.id !== currentUser?.id && !directChatPeerIds.has(m.id)
    );
    list = list.slice().sort((a, b) => a.name.localeCompare(b.name));
    if (forwardSearchLower) {
      list = list.filter((m) => {
        const n = m.name.toLowerCase();
        const u = (m.username || "").toLowerCase();
        return (
          n.includes(forwardSearchLower) || u.includes(forwardSearchLower)
        );
      });
    }
    return list;
  }, [members, currentUser?.id, directChatPeerIds, forwardSearchLower]);

  const forwardToMember = useCallback(
    async (member: Member) => {
      if (!forwardingMessage) return;
      if (forwardingMessage.view_once) {
        toast.error("View Once messages can't be forwarded");
        setForwardingMessage(null);
        return;
      }
      const payload = buildForwardPayload(forwardingMessage);
      setForwardingMessage(null);
      setForwardSearch("");
      setIsSending(true);
      try {
        const participant: ChatParticipant = {
          id: member.id,
          name: member.name,
          avatarUrl: member.avatar_url,
        };
        const newThreadId = await startChatWithMembers([participant], {
          participant_ids: [member.id],
          openInDock: false,
        });
        if (!newThreadId) throw new Error("no thread");
        await sendMessage(newThreadId, payload.text, {
          attachments: payload.attachments,
          is_forward: true,
        });
        toast.success("Message forwarded");
        void openThread(newThreadId);
      } catch {
        toast.error("Could not forward message");
      } finally {
        setIsSending(false);
      }
    },
    [forwardingMessage, startChatWithMembers, sendMessage, openThread]
  );

  const handleDelete = async (
    messageId: string,
    deleteForEveryone: boolean,
    attachmentId?: string
  ) => {
    if (!currentUser) return;

    try {
      const result = await supabaseMessagingService.deleteChatMessage(
        threadId,
        messageId,
        deleteForEveryone,
        attachmentId
      );

      if (attachmentId && result?.messageDeleted === false) {
        const remainingIds = new Set(
          (result.attachments || []).map((attachment) => attachment.id)
        );
        const latestMsgs = getMessagesForThread(threadId);
        setMessagesForThread(
          threadId,
          latestMsgs.map((message) =>
            message.id === messageId
              ? {
                  ...message,
                  attachments: (message.attachments || []).filter((attachment) =>
                    remainingIds.size > 0
                      ? remainingIds.has(attachment.id)
                      : attachment.id !== attachmentId
                  ),
                }
              : message
          )
        );
        toast.success(
          deleteForEveryone ? "Photo deleted for everyone" : "Photo deleted for you"
        );
        return;
      }

      if (deleteForEveryone) {
        toast.success("Message deleted for everyone");
      } else {
        markMessageDeletedForUser(threadId, messageId, currentUser.id);
        toast.success("Message deleted for you");
      }
    } catch (error) {
      toast.error(
        deleteForEveryone
          ? "Failed to delete message for everyone"
          : "Failed to delete message"
      );
      throw error;
    }
  };

  // const handleMessageReaction = async (messageId: string, emoji: string) => {
  //   if (!currentUser) return;
  //   try {
  //     const data = await apiClient.post<{
  //       action: string;
  //       emoji: string;
  //       reactions: { emoji: string; count: number; user_reacted: boolean }[];
  //       totalCount: number;
  //     }>(`/api/chat/threads/${threadId}/messages/${messageId}/reactions`, { emoji });
  //     const msgs = getMessagesForThread(threadId);
  //     setMessagesForThread(
  //       threadId,
  //       msgs.map((m) =>
  //         m.id === messageId ? { ...m, reactions: data.reactions } : m
  //       )
  //     );
  //   } catch {
  //     toast.error("Could not update reaction");
  //   }
  // };

  const handleMessageReaction = async (
    messageId: string,
    emoji: string
  ) => {
    if (!currentUser) return;

    const msgs = getMessagesForThread(threadId);
    const message = msgs.find((m) => m.id === messageId);

    if (!message) return;

    // Save old state for rollback
    const oldReactions = message.reactions ?? [];

    // Optimistic update
    const existingReaction = oldReactions.find(
      (r) => r.emoji === emoji
    );

    let optimisticReactions;

    if (existingReaction) {
      optimisticReactions = oldReactions.map((r) =>
        r.emoji === emoji
          ? {
            ...r,
            count: r.user_reacted
              ? r.count - 1
              : r.count + 1,
            user_reacted: !r.user_reacted,
          }
          : r
      );
    } else {
      optimisticReactions = [
        ...oldReactions,
        {
          emoji,
          count: 1,
          user_reacted: true,
        },
      ];
    }

    // Update UI immediately
    setMessagesForThread(
      threadId,
      msgs.map((m) =>
        m.id === messageId
          ? { ...m, reactions: optimisticReactions }
          : m
      )
    );

    try {
      // Backend
      const data = await apiClient.post<{
        action: string;
        emoji: string;
        reactions: {
          emoji: string;
          count: number;
          user_reacted: boolean;
        }[];
        totalCount: number;
      }>(
        `/api/chat/threads/${threadId}/messages/${messageId}/reactions`,
        { emoji }
      );

      // Use server state as final truth
      const latestMsgs = getMessagesForThread(threadId);

      setMessagesForThread(
        threadId,
        latestMsgs.map((m) =>
          m.id === messageId
            ? { ...m, reactions: data.reactions }
            : m
        )
      );
    } catch {
      // Rollback if API fails
      const latestMsgs = getMessagesForThread(threadId);

      setMessagesForThread(
        threadId,
        latestMsgs.map((m) =>
          m.id === messageId
            ? { ...m, reactions: oldReactions }
            : m
        )
      );

      toast.error("Could not update reaction");
    }
  };

  const handleToggleStar = useCallback(
    async (message: ChatMessage) => {
      if (!message?.id || message.id.startsWith("optimistic:")) return;
      const nextStarred = !message.is_starred;
      const msgs = getMessagesForThread(threadId);
      setMessagesForThread(
        threadId,
        msgs.map((m) =>
          m.id === message.id ? { ...m, is_starred: nextStarred } : m
        )
      );
      try {
        await supabaseMessagingService.setMessageStarred(
          threadId,
          message.id,
          nextStarred
        );
        toast.success(nextStarred ? "Message starred" : "Star removed");
      } catch {
        const latest = getMessagesForThread(threadId);
        setMessagesForThread(
          threadId,
          latest.map((m) =>
            m.id === message.id ? { ...m, is_starred: message.is_starred } : m
          )
        );
        toast.error("Could not update star");
      }
    },
    [getMessagesForThread, setMessagesForThread, threadId]
  );

  const applyPinnedMetaFromMessagesApi = useCallback(() => {
    const meta = getThreadPinnedMeta(threadId);
    if (meta) {
      setPinnedMessages(meta.messages);
      setServerCanPin(meta.can_pin);
      setPinnedError(null);
      setPinnedLoading(false);
      return true;
    }
    return false;
  }, [threadId]);

  const pinnedMessageIds = useMemo(
    () => new Set(pinnedMessages.map((m) => m.id)),
    [pinnedMessages]
  );

  // Pins arrive on the initial GET /messages only — do not re-apply on older-page loads.
  useEffect(() => {
    if (!threadId) return;
    if (isMessagesLoading) {
      setPinnedLoading(true);
      return;
    }
    if (applyPinnedMetaFromMessagesApi()) return;
    // Fallback once after initial load if meta is missing.
    const fromMessages = getMessagesForThread(threadId).filter((m) => m.is_pinned);
    setPinnedMessages(fromMessages);
    setPinnedLoading(false);
    // Intentionally omit getMessagesForThread: pagination must not reset the pin banner.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threadId, isMessagesLoading, applyPinnedMetaFromMessagesApi]);

  useEffect(() => {
    if (!threadId) return;
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    const channel = supabase
      .channel(`chat_pinned_messages:${threadId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "chat_pinned_messages",
          filter: `thread_id=eq.${threadId}`,
        },
        () => {
          if (refreshTimer) clearTimeout(refreshTimer);
          refreshTimer = setTimeout(() => {
            void supabaseMessagingService
              .getThreadMessages(threadId, { limit: 20, page: 0 })
              .then((result) => {
                if (result.pinned_messages) {
                  setPinnedMessages(result.pinned_messages);
                }
                if (typeof result.can_pin === "boolean") {
                  setServerCanPin(result.can_pin);
                }
              })
              .catch(() => {
                /* ignore realtime refresh errors */
              });
          }, 300);
        }
      )
      .subscribe();
    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      try {
        supabase.removeChannel(channel);
      } catch {
        /* ignore */
      }
    };
  }, [threadId]);

  const openMessageInfo = useCallback(
    async (message: ChatMessage) => {
      setInfoMessage(message);
      setMessageInfo(null);
      setMessageInfoError(null);
      setMessageInfoLoading(true);
      try {
        const data = await apiClient.get<MessageInfoData>(
          `/api/chat/threads/${threadId}/messages/${message.id}/info`
        );
        setMessageInfo(data);
      } catch (e: unknown) {
        const msg =
          e && typeof e === "object" && "message" in e
            ? String((e as { message: string }).message)
            : "Failed to load message info";
        setMessageInfoError(msg);
      } finally {
        setMessageInfoLoading(false);
      }
    },
    [threadId]
  );

  const handlePinToggle = async () => {
    if (!thread) return;
    const nextPinned = !thread.pinned;
    try {
      await setThreadPinned(threadId, nextPinned);
      toast.success(nextPinned ? "Chat pinned" : "Chat unpinned");
      setShowOptionsMenu(false);
    } catch {
      toast.error("Could not update pin");
    }
  };

  const chatWithParent = Boolean(thread?.is_parent);
  const canStartAudioCall = chatWithParent
    ? true
    : isGroupThread
      ? parental.canGroupAudioCall
      : parental.canAudioCall;
  const canStartVideoCall = chatWithParent
    ? true
    : isGroupThread
      ? parental.canGroupVideoCall
      : parental.canVideoCall;
  const parentalMessagingBlocked =
    !chatWithParent &&
    parental.controlsActive &&
    !parental.canSendText &&
    !parental.canSendImage &&
    !parental.canSendVideo &&
    !parental.canSendAudio &&
    !parental.canSendDocuments &&
    !parental.canSendEmergency;
  const canBlockContact = isDirectBlockableThread(thread, currentUser?.id);
  const reportableUserId = primaryParticipant?.id
    ? String(primaryParticipant.id)
    : thread?.participants?.find((p) => p.id && p.id !== currentUser?.id)?.id
      ? String(thread.participants.find((p) => p.id && p.id !== currentUser?.id)!.id)
      : null;
  const reportMessageSnapshot = useMemo((): ChatReportedMessageSnapshot[] => {
    return [...visibleMessages]
      .slice(-5)
      .reverse()
      .map((message) => ({
        id: message.id,
        sender_id: getChatMessageAuthorId(message),
        content:
          typeof message.content === "string"
            ? message.content.slice(0, 2000)
            : null,
        created_at: message.created_at,
        message_type: message.message_type || null,
        has_attachments: Boolean(message.attachments?.length),
      }));
  }, [visibleMessages]);
  const messagingBlocked = isThreadMessagingBlocked(thread) || parentalMessagingBlocked;
  const blockedByMe = Boolean(thread?.is_block);
  const blockedByOther = Boolean(thread?.blocked_by_other);

  const handleBlockToggle = () => {
    if (!thread || !canBlockContact) return;
    setPendingChatAction(thread.is_block ? "unblock" : "block");
  };

  const performBlockToggle = async (nextBlocked: boolean) => {
    if (!thread || !canBlockContact) return;
    try {
      await setThreadBlocked(threadId, nextBlocked);
      toast.success(nextBlocked ? "Contact blocked" : "Contact unblocked");
      setShowOptionsMenu(false);
    } catch {
      toast.error("Could not update block");
    }
  };

  const handleLockToggle = async () => {
    if (!thread) return;
    if (thread.is_locked) {
      const confirmed = await confirm({
        title: "Remove PIN lock",
        message: "This conversation will return to your regular chat list. You will need your chat lock PIN to open locked chats.",
        confirmLabel: "Remove lock",
        variant: "primary",
      });
      if (!confirmed) return;
      try {
        await unlockThread(threadId, thread.name || undefined);
        toast.success("PIN lock removed");
        setShowOptionsMenu(false);
      } catch {
        toast.error("Could not remove PIN lock");
      }
      return;
    }
    const confirmed = await confirm({
      title: "Secure with PIN",
      message:
        "This conversation will move to Locked Chats. All locked chats use the same PIN.",
      confirmLabel: "Secure",
      variant: "primary",
    });
    if (!confirmed) return;
    try {
      const updated = await lockThread(threadId, thread.name || undefined);
      if (!updated) return;
      toast.success("Conversation secured");
      setShowOptionsMenu(false);
      closeThread(threadId);
      if (variant === "page") router.push("/chat");
    } catch {
      toast.error("Could not secure conversation");
    }
  };

  const handleClearAllMessages = async () => {
    if (!currentUser) return;
    if (clearChatInFlightRef.current) return;

    clearChatInFlightRef.current = true;
    let prevMessagesForThread: ChatMessage[] | null = null;
    try {
      prevMessagesForThread = getMessagesForThread(threadId);

      clearMessagesForUser(threadId, currentUser.id);

      await supabaseMessagingService.clearThreadMessagesForMe(
        threadId,
        currentUser.id
      );

      toast.success("All messages cleared");
      setShowOptionsMenu(false);
    } catch {
      if (prevMessagesForThread) {
        setMessagesForThread(threadId, prevMessagesForThread);
      }
      toast.error("Failed to clear messages");
    } finally {
      clearChatInFlightRef.current = false;
    }
  };

  const handleStartCall = async (type: "audio" | "video") => {
    const allowed = type === "video" ? canStartVideoCall : canStartAudioCall;
    if (!allowed) {
      toast.error(
        type === "video"
          ? "Video calls are restricted by your parent."
          : "Audio calls are restricted by your parent."
      );
      return;
    }
    try {
      userInitiatedCall.current = true;
      await startCall(threadId, type, primaryParticipant?.id, primaryParticipant?.name, primaryParticipant?.avatarUrl);
    } catch (error) {
      userInitiatedCall.current = false;
    }
  };

  const handleJoinCall = async (
    preferredType?: "audio" | "video",
    options?: { scheduledCallId?: string | null; fromSchedule?: boolean }
  ) => {
    const fromSchedule = Boolean(
      options?.fromSchedule || options?.scheduledCallId || canJoinScheduled
    );
    try {
      userInitiatedCall.current = true;
      if (canJoin) {
        await joinCall(threadId);
        return;
      }
      const type =
        preferredType ||
        (upcomingScheduledCall?.call_type === "video"
          ? "video"
          : upcomingScheduledCall?.call_type === "audio"
            ? "audio"
            : canStartVideoCall
              ? "video"
              : "audio");
      const allowed = type === "video" ? canStartVideoCall : canStartAudioCall;
      if (!allowed) {
        toast.error(
          type === "video"
            ? "Video calls are restricted by your parent."
            : "Audio calls are restricted by your parent."
        );
        userInitiatedCall.current = false;
        return;
      }
      // WhatsApp-style scheduled Join: first joiner starts a room others can enter.
      await startCall(
        threadId,
        type,
        fromSchedule ? undefined : primaryParticipant?.id,
        fromSchedule ? undefined : primaryParticipant?.name,
        fromSchedule ? undefined : primaryParticipant?.avatarUrl,
        fromSchedule ? { forceGroupCall: true } : undefined
      );
    } catch {
      userInitiatedCall.current = false;
    }
  };

  const openViewSchedule = useCallback((scheduledCallId?: string | null) => {
    setFocusScheduledCallId(scheduledCallId || null);
    setShowViewScheduleModal(true);
  }, []);

  const handleFilesSelected = (files: FileUploadResult[]) => {
    setPendingFiles((prev) => [...prev, ...files]);
    setAttachmentMenuOpen(false);
  };

  const handlePasteFiles = useCallback(
    async (files: File[]) => {
      if (messagingBlocked || editingMessage || files.length === 0) return;
      if (!chatWithParent && parental.onlyEmergencyMessaging) {
        toast.error("Only emergency text messages are allowed.");
        return;
      }
      if (!chatWithParent && parental.controlsActive) {
        const blocked = files.some((file) => {
          const mime = (file.type || "").toLowerCase();
          if (mime.startsWith("image/")) return !parental.canSendImage;
          if (mime.startsWith("video/")) return !parental.canSendVideo;
          if (mime.startsWith("audio/")) return !parental.canSendAudio;
          return !parental.canSendDocuments;
        });
        if (blocked) {
          toast.error("Some file types are restricted by your parent.");
          return;
        }
      }
      const results = await fileUploadService.fromFiles(files);
      if (results.length) {
        setPendingFiles((prev) => [...prev, ...results]);
      }
    },
    [
      messagingBlocked,
      editingMessage,
      chatWithParent,
      parental.onlyEmergencyMessaging,
      parental.controlsActive,
      parental.canSendImage,
      parental.canSendVideo,
      parental.canSendAudio,
      parental.canSendDocuments,
    ]
  );

  const stopMediaStream = () => {
    mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    mediaStreamRef.current = null;
  };

  const clearVoicePreview = () => {
    const audio = voicePreviewAudioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    if (voicePreviewUrlRef.current) {
      URL.revokeObjectURL(voicePreviewUrlRef.current);
      voicePreviewUrlRef.current = null;
    }
    setVoicePreview(null);
    setVoicePreviewPlaying(false);
    setVoiceElapsedSec(0);
  };

  const startVoiceRecording = async () => {
    if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      toast.error("Voice recording is not supported here");
      return;
    }
    if (!chatWithParent && !parental.canSendAudio) {
      toast.error("Audio messages are restricted by your parent.");
      return;
    }
    if (voiceRecording || isSending) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      mediaChunksRef.current = [];
      setVoiceElapsedSec(0);
      setVoicePaused(false);
      const mime =
        typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
          ? "audio/webm;codecs=opus"
          : typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported("audio/webm")
            ? "audio/webm"
            : "";
      const mr = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      mediaRecorderRef.current = mr;
      const recordingSession = {
        cancelled: false,
        startedAt: performance.now(),
        pausedAt: null as number | null,
        pausedDurationMs: 0,
      };
      voiceRecordingSessionRef.current = recordingSession;
      mr.ondataavailable = (e) => {
        if (!recordingSession.cancelled && e.data.size) {
          mediaChunksRef.current.push(e.data);
        }
      };
      mr.onstop = () => {
        if (recordingSession.cancelled) return;
        const stoppedAt = performance.now();
        const pausedDurationMs =
          recordingSession.pausedDurationMs +
          (recordingSession.pausedAt === null ? 0 : stoppedAt - recordingSession.pausedAt);
        const voiceDurationSeconds = Math.max(
          0.01,
          (stoppedAt - recordingSession.startedAt - pausedDurationMs) / 1000
        );
        const mimeType = mr.mimeType || "audio/webm";
        stopMediaStream();
        mediaRecorderRef.current = null;
        voiceRecordingSessionRef.current = null;
        setVoiceRecording(false);
        setVoicePaused(false);
        const chunks = mediaChunksRef.current;
        mediaChunksRef.current = [];
        const blob = new Blob(chunks, { type: mimeType });
        if (blob.size < 400) {
          setVoiceElapsedSec(0);
          if (blob.size > 0) toast.error("Voice message too short");
          return;
        }
        const ext = mimeType.includes("webm") ? "webm" : mimeType.includes("mp4") ? "m4a" : "webm";
        const file = new File([blob], `voice-${Date.now()}.${ext}`, { type: mimeType });
        const url = URL.createObjectURL(blob);
        voicePreviewUrlRef.current = url;
        setVoiceElapsedSec(voiceDurationSeconds);
        setVoicePreview({ file, durationSeconds: voiceDurationSeconds, url });
      };
      mr.start(100);
      setVoiceRecording(true);
    } catch {
      toast.error("Microphone access denied or unavailable");
    }
  };

  const toggleVoiceRecording = () => {
    const mr = mediaRecorderRef.current;
    if (voiceRecording && mr && mr.state !== "inactive") {
      mr.stop();
      return;
    }
    void startVoiceRecording();
  };

  const toggleVoicePause = () => {
    const mr = mediaRecorderRef.current;
    const session = voiceRecordingSessionRef.current;
    if (!mr || !session) return;
    const now = performance.now();
    try {
      if (mr.state === "recording") {
        mr.pause();
        session.pausedAt = now;
        setVoiceElapsedSec(
          Math.floor((now - session.startedAt - session.pausedDurationMs) / 1000)
        );
        setVoicePaused(true);
      } else if (mr.state === "paused") {
        if (session.pausedAt !== null) {
          session.pausedDurationMs += now - session.pausedAt;
          session.pausedAt = null;
        }
        mr.resume();
        setVoicePaused(false);
      }
    } catch {
      toast.error("Unable to pause or resume this recording");
    }
  };

  const toggleVoicePreviewPlayback = () => {
    const audio = voicePreviewAudioRef.current;
    if (!audio) return;
    if (audio.paused) {
      void audio.play().catch(() => {
        setVoicePreviewPlaying(false);
        toast.error("Unable to play this voice recording");
      });
    } else {
      audio.pause();
    }
  };

  const cancelVoiceRecording = () => {
    const mr = mediaRecorderRef.current;
    const recordingSession = voiceRecordingSessionRef.current;
    if (recordingSession) recordingSession.cancelled = true;
    mediaChunksRef.current = [];
    mediaRecorderRef.current = null;
    voiceRecordingSessionRef.current = null;
    stopMediaStream();
    setVoiceRecording(false);
    setVoicePaused(false);
    if (mr && mr.state !== "inactive") mr.stop();
    clearVoicePreview();
  };

  const sendVoicePreview = async () => {
    if (!voicePreview || isSending) return;
    if (messagingBlocked) {
      toast.error(
        blockedByMe
          ? "Unblock this contact to send messages"
          : parentalMessagingBlocked
            ? "Messaging is restricted by your parent."
            : "You cannot message this contact"
      );
      return;
    }
    if (!chatWithParent && !parental.canSendAudio) {
      toast.error("Audio messages are restricted by your parent.");
      return;
    }

    const { file, durationSeconds: voiceDurationSeconds } = voicePreview;
    forceScrollToBottomRef.current = true;
    setIsSending(true);
    let prependSendId: string | undefined;
    let optimisticId: string | undefined;
    let results: FileUploadResult[] = [];
    let composerPreviewCleared = false;
    try {
      results = await fileUploadService.fromFiles([file]);
      if (currentUser) {
        prependSendId = newChatClientSendId();
        optimisticId = `optimistic:${prependSendId}`;
        const optimisticAttachments = results.map((f) => ({
          id: f.id,
          name: f.name,
          url: f.url,
          type: f.type,
          size: f.size,
          mimeType: f.mimeType,
          durationSeconds: voiceDurationSeconds,
        }));
        const optimisticMessage: ChatMessage = {
          id: optimisticId,
          thread_id: threadId,
          sender_id: currentUser.id,
          content: "",
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          message_type: "text",
          metadata: {
            __clientSendId: prependSendId,
            voiceDurationSeconds,
          },
          read_by: [currentUser.id],
          is_deleted: false,
          is_edited: false,
          attachments: optimisticAttachments,
          sender: {
            id: currentUser.id,
            name: currentUser.name || "You",
            avatarUrl: currentUser.avatarUrl,
          },
          reactions: [],
        };
        setMessagesForThread(
          threadId,
          sortChatWindowMessages([...getMessagesForThread(threadId), optimisticMessage])
        );
        beginMessageUpload(optimisticId, results);
        clearVoicePreview();
        composerPreviewCleared = true;
      }
      const uploadResult = await uploadFileToBunny(file, {
        folder: "chat-media",
        signal: optimisticId
          ? uploadAbortByMessageRef.current.get(optimisticId)?.signal
          : undefined,
        onProgress: (progress) => {
          if (!optimisticId) return;
          const percent =
            progress.total > 0
              ? Math.min(100, (progress.loaded / progress.total) * 100)
              : progress.percent;
          updateAttachmentProgress(optimisticId, results[0].id, percent);
        },
      });
      const uploaded = results.map((result) => ({
        ...result,
        url: uploadResult.publicUrl,
        file: undefined,
      }));
      const sent = await sendMessage(threadId, "", {
        content: "",
        attachments: uploaded.map((f) => ({
          id: f.id,
          name: f.name,
          url: f.url,
          type: f.type,
          size: f.size,
          mimeType: f.mimeType,
          durationSeconds: voiceDurationSeconds,
        })),
        metadata: {
          ...(prependSendId ? { __clientSendId: prependSendId } : {}),
          voiceDurationSeconds,
        },
        ...(prependSendId ? { skipContextOptimistic: true } : {}),
      });
      if (!sent) throw new Error("Failed to send voice message");
      fileUploadService.revokePreviews(results);
      clearVoicePreview();
      stopTyping();
    } catch (err: unknown) {
      if (!isUploadCancelledError(err)) {
        toast.error(
          err instanceof Error ? err.message : "Failed to send voice message"
        );
      }
      if (prependSendId) {
        const msgs = getMessagesForThread(threadId).filter(
          (m) =>
            !(
              m.id.startsWith("optimistic:") &&
              (m.metadata as Record<string, unknown> | undefined)?.__clientSendId ===
                prependSendId
            )
        );
        setMessagesForThread(threadId, msgs);
      }
      if (results.length > 0) {
        try {
          fileUploadService.revokePreviews(results);
        } catch {
          /* ignore */
        }
      }
      if (composerPreviewCleared) {
        const url = URL.createObjectURL(file);
        voicePreviewUrlRef.current = url;
        setVoicePreview({ file, durationSeconds: voiceDurationSeconds, url });
        setVoiceElapsedSec(voiceDurationSeconds);
      }
    } finally {
      if (optimisticId) clearMessageUpload(optimisticId);
      setIsSending(false);
    }
  };

  const handleSendLocation = useCallback(
    async (place: ChatLocationSelection) => {
      if (messagingBlocked || isSending) {
        toast.error(
          blockedByMe
            ? "Unblock this contact to send messages"
            : "You cannot message this contact"
        );
        return;
      }
      const content = serializePostLocation({
        name: place.name,
        address: place.address,
        lat: place.lat,
        lng: place.lng,
      });
      setLocationPickerOpen(false);
      setIsSending(true);
      try {
        await sendMessage(threadId, content, {
          content,
          message_type: "location",
        });
        stopTyping();
      } catch (error: any) {
        toast.error(error?.message || "Failed to send location");
      } finally {
        setIsSending(false);
      }
    },
    [
      messagingBlocked,
      isSending,
      blockedByMe,
      sendMessage,
      threadId,
      stopTyping,
    ]
  );

  const showSendButton =
    voicePreview !== null ||
    (editingMessage !== null
      ? true
      : !richTextIsEmpty(draft) || pendingFiles.length > 0);

  const mediaComposerOpen =
    pendingFiles.length > 0 && !editingMessage && !selectionMode;

  const composerSendDisabled =
    messagingBlocked || (editingMessage !== null && richTextIsEmpty(draft));

  const mentionCandidates = useMemo(
    () =>
      (thread?.participants || [])
        .filter((p: ChatParticipant) => p.id !== currentUser?.id)
        .map((p: ChatParticipant) => ({
          id: p.id,
          name: p.name || "User",
          username: (p as { username?: string }).username ?? null,
          avatarUrl: p.avatarUrl ?? null,
        })),
    [thread?.participants, currentUser?.id]
  );

  const removePendingFile = (index: number) => {
    setPendingFiles((prev) => {
      const target = prev[index];
      if (target) {
        fileUploadService.revokePreviews([target]);
      }
      return prev.filter((_, i) => i !== index);
    });
  };

  const discardPendingMedia = useCallback(() => {
    fileUploadService.revokePreviews(pendingFiles);
    setPendingFiles([]);
    setViewOnceEnabled(false);
    setAttachmentMenuOpen(false);
    setComposerPickerOpen(false);
  }, [pendingFiles]);

  useEffect(() => {
    if (viewOnceEnabled && !canEnableViewOnce(pendingFiles)) {
      setViewOnceEnabled(false);
    }
  }, [pendingFiles, viewOnceEnabled]);

  const handleOpenThreadDetailPage = useCallback(() => {
    if (!threadId?.trim()) return;
    openThread(threadId);

    const href = isGroupThread
      ? `/chat/${encodeURIComponent(threadId)}`
      : peerProfileRouteSegment
        ? `/user/${encodeURIComponent(peerProfileRouteSegment)}`
        : null;
    if (!href) return;

    const pathsEqual = (a: string, b: string) => {
      if (a === b) return true;
      try {
        return decodeURIComponent(a) === decodeURIComponent(b);
      } catch {
        return false;
      }
    };
    if (pathsEqual(pathname, href)) return;
    router.push(href);
  }, [
    threadId,
    openThread,
    pathname,
    router,
    isGroupThread,
    peerProfileRouteSegment,
  ]);

  const openUserInfoDrawer = useCallback(() => {
    if (!primaryParticipant?.id || isGroupThread || isSelfChat) return;
    setShowOptionsMenu(false);
    setShowUserInfo(true);
  }, [primaryParticipant?.id, isGroupThread, isSelfChat]);



  const handleCloseChatFromMenu = useCallback(() => {
    setShowOptionsMenu(false);
    closeThread(threadId);
    if (variant === "page") router.push("/chat");
  }, [threadId, closeThread, variant, router]);

  const handleLeaveGroup = useCallback(async () => {
    if (!isGroupThread || leavingGroup) return;
    const confirmed = await confirm({
      title: "Leave group",
      message: "Leave this group? You will no longer receive messages from this chat.",
      confirmLabel: "Leave",
    });
    if (!confirmed) {
      return;
    }
    setLeavingGroup(true);
    try {
      if (thread?.group_id) {
        const data = await apiClient.post<{ thread_id: string | null }>(
          `/api/groups/${thread.group_id}/leave`
        );
        const leftThreadId = data?.thread_id || threadId;
        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent("groupChatLeft", {
              detail: { threadId: leftThreadId },
            })
          );
        }
      } else {
        await apiClient.post(
          `/api/chat/threads/${threadId}/participants/leave`
        );
        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent("groupChatLeft", { detail: { threadId } })
          );
        }
      }
        void import("@/lib/message-e2ee/engine")
          .then((engine) =>
            currentUser?.id
              ? engine.rotateThreadSession(threadId, currentUser.id)
              : undefined
          )
          .catch(() => undefined);
        toast.success("Left group");
      setShowParticipantsList(false);
      if (variant === "page") router.push("/chat");
    } catch (error: any) {
      toast.error(error?.message || "Failed to leave group");
    } finally {
      setLeavingGroup(false);
    }
  }, [
    isGroupThread,
    leavingGroup,
    thread?.group_id,
    threadId,
    variant,
    router,
    confirm,
    currentUser?.id,
  ]);

  const isCurrentUserGroupAdmin = useMemo(() => {
    if (!currentUser?.id) return false;
    const fromList = groupInfoMembers.find((m) =>
      chatUserIdsEqual(m.id, currentUser.id)
    )?.role;
    const role =
      participantRolesById[currentUser.id] ||
      fromList ||
      "";
    if (isChatAdminRole(role)) return true;
    const r = role.toLowerCase();
    return r === "manager";
  }, [currentUser?.id, participantRolesById, groupInfoMembers]);

  const canPinMessages = useMemo(() => {
    if (serverCanPin !== null) return serverCanPin;
    if (!isGroupThread) return true;
    return isCurrentUserGroupAdmin;
  }, [serverCanPin, isGroupThread, isCurrentUserGroupAdmin]);

  const applyPinChange = useCallback(
    async (
      message: ChatMessage,
      nextPinned: boolean,
      durationSec: PinDurationSec = 0
    ) => {
      const nowIso = new Date().toISOString();
      const previousPinned = pinnedMessages;
      const expiresAt =
        nextPinned && durationSec > 0
          ? new Date(Date.now() + durationSec * 1000).toISOString()
          : null;

      setPinnedMessages((prev) => {
        if (nextPinned) {
          const existing = prev.find((m) => m.id === message.id);
          if (existing) {
            return [
              {
                ...existing,
                is_pinned: true,
                pinned_at: nowIso,
                pinned_by: currentUser?.id ?? null,
                pin_expires_at: expiresAt,
              },
              ...prev.filter((m) => m.id !== message.id),
            ];
          }
          return [
            {
              ...message,
              is_pinned: true,
              pinned_at: nowIso,
              pinned_by: currentUser?.id ?? null,
              pin_expires_at: expiresAt,
            },
            ...prev,
          ];
        }
        return prev.filter((m) => m.id !== message.id);
      });

      try {
        await supabaseMessagingService.setMessagePinned(
          threadId,
          message.id,
          nextPinned,
          nextPinned ? { durationSec } : undefined
        );
        toast.success(nextPinned ? "Message pinned" : "Message unpinned");
      } catch (error: unknown) {
        setPinnedMessages(previousPinned);
        toast.error(
          error instanceof Error ? error.message : "Could not update pin"
        );
        throw error;
      }
    },
    [pinnedMessages, currentUser?.id, threadId]
  );

  const handleTogglePin = useCallback(
    async (message: ChatMessage) => {
      if (!message?.id || message.id.startsWith("optimistic:")) return;
      if (!canPinMessages) {
        toast.error(
          isGroupThread
            ? "Only group admins can pin messages"
            : "You cannot pin messages here"
        );
        return;
      }
      const currentlyPinned = pinnedMessageIds.has(message.id);
      if (!currentlyPinned && !isPinnableMessageType(message.message_type)) {
        toast.error("This message cannot be pinned");
        return;
      }

      if (!currentlyPinned) {
        setPinDurationMessage(message);
        return;
      }

      const confirmed = await confirm({
        title: "Unpin message",
        message: "Remove this pin? The original message will stay in the chat.",
        confirmLabel: "Unpin",
        variant: "primary",
      });
      if (!confirmed) return;
      await applyPinChange(message, false);
    },
    [
      canPinMessages,
      isGroupThread,
      confirm,
      pinnedMessageIds,
      applyPinChange,
    ]
  );

  const handleRemoveGroupMember = useCallback(
    async (member: { id: string; name: string }) => {
      if (!isCurrentUserGroupAdmin || removingMemberId) return;
      if (member.id === currentUser?.id) return;
      const confirmed = await confirm({
        title: "Remove member",
        message: `Remove ${member.name} from this group?`,
        confirmLabel: "Remove",
      });
      if (!confirmed) return;
      setMemberMenuId(null);
      setRemovingMemberId(member.id);
      try {
        await apiClient.post(
          `/api/chat/threads/${threadId}/participants/remove`,
          { user_id: member.id }
        );
        setGroupInfoMembers((prev) => prev.filter((m) => m.id !== member.id));
        setParticipantRolesById((prev) => {
          const next = { ...prev };
          delete next[member.id];
          return next;
        });
        void import("@/lib/message-e2ee/engine")
          .then((engine) =>
            currentUser?.id
              ? engine.rotateThreadSession(threadId, currentUser.id)
              : undefined
          )
          .catch(() => undefined);
        toast.success(`${member.name} removed`);
      } catch (error: any) {
        toast.error(error?.message || "Failed to remove member");
      } finally {
        setRemovingMemberId(null);
      }
    },
    [
      isCurrentUserGroupAdmin,
      removingMemberId,
      currentUser?.id,
      confirm,
      threadId,
    ]
  );

  const handleChangeMemberRole = useCallback(
    async (
      member: { id: string; name: string; role: string },
      nextRole: "admin" | "member"
    ) => {
      if (!isCurrentUserGroupAdmin || updatingRoleUserId) return;
      const makingAdmin = nextRole === "admin";
      const confirmed = await confirm({
        title: makingAdmin ? "Make admin" : "Dismiss as admin",
        message: makingAdmin
          ? `Make ${member.name} a group admin? They will be able to add, remove, and manage members.`
          : `Dismiss ${member.name} as admin? They will become a regular member.`,
        confirmLabel: makingAdmin ? "Make admin" : "Dismiss",
      });
      if (!confirmed) return;
      setMemberMenuId(null);
      setUpdatingRoleUserId(member.id);
      try {
        await apiClient.post(
          `/api/chat/threads/${threadId}/participants/role`,
          { user_id: member.id, role: nextRole }
        );
        setGroupInfoMembers((prev) =>
          prev.map((m) =>
            m.id === member.id ? { ...m, role: nextRole } : m
          )
        );
        setParticipantRolesById((prev) => ({
          ...prev,
          [member.id]: nextRole,
        }));
        toast.success(
          makingAdmin
            ? `${member.name} is now an admin`
            : `${member.name} is no longer an admin`
        );
      } catch (error: any) {
        toast.error(error?.message || "Failed to update role");
      } finally {
        setUpdatingRoleUserId(null);
      }
    },
    [isCurrentUserGroupAdmin, updatingRoleUserId, confirm, threadId]
  );

  const handleMembersAdded = useCallback(async () => {
    try {
      const res = await apiClient.get<
        | Array<{
          user_id: string;
          role?: string;
          name?: string;
          avatar_url?: string | null;
        }>
        | {
          data?: Array<{
            user_id: string;
            role?: string;
            name?: string;
            avatar_url?: string | null;
          }>;
        }
      >(`/api/chat/threads/${threadId}/participants`);
      const rows = Array.isArray(res) ? res : (res?.data ?? []);
      const map: Record<string, string> = {};
      const members = (rows ?? []).map((row) => {
        const role = (row.role || "member").toLowerCase();
        if (row.user_id) map[row.user_id] = role;
        return {
          id: row.user_id,
          name: row.name || "User",
          avatarUrl: row.avatar_url || undefined,
          role,
        };
      });
      setParticipantRolesById(map);
      setGroupInfoMembers(members);
    } catch {
      /* list will refresh next open */
    }
  }, [threadId]);

  const handleDeleteChatFromMenu = useCallback(() => {
    if (!currentUser) return;
    setPendingChatAction("delete");
  }, [currentUser]);

  const performDeleteChat = useCallback(async () => {
    if (!currentUser) return;
    setShowOptionsMenu(false);
    const prevMessages = getMessagesForThread(threadId);
    try {
      clearMessagesForUser(threadId, currentUser.id);
      await supabaseMessagingService.deleteThreadForMe(threadId, currentUser.id);
      closeThread(threadId);
      if (variant === "page") router.push("/chat");
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("chatThreadDeleted", { detail: { threadId } })
        );
      }
      toast.success("Chat deleted");
    } catch {
      if (prevMessages.length > 0) {
        setMessagesForThread(threadId, prevMessages);
      }
      toast.error("Could not delete chat");
    }
  }, [
    currentUser,
    threadId,
    getMessagesForThread,
    clearMessagesForUser,
    closeThread,
    variant,
    router,
    setMessagesForThread,
  ]);

  const handleConfirmChatAction = (action: ChatActionConfirmation) => {
    setPendingChatAction(null);
    if (action === "clear") {
      void handleClearAllMessages();
    } else if (action === "block") {
      void performBlockToggle(true);
    } else if (action === "unblock") {
      void performBlockToggle(false);
    } else {
      void performDeleteChat();
    }
  };



  const chatHeaderOptionsMenu = useMemo((): {
    main: ChatHeaderOptionsMenuSection[];
    more: ChatHeaderOptionsMenuSection[];
  } => {
    const disappearingLabel = disappearingDurationLabel(
      thread?.disappearing_duration_sec ?? null
    );
    const muted = isThreadMuted(thread?.muted_until);
    const caret = <ChevronRight className="h-3.5 w-3.5 text-[#8696a0]" />;

    if (isGroupThread) {
      const groupPrimary: ChatHeaderOptionsMenuItem[] = [
        ...(isCurrentUserGroupAdmin
          ? [
              {
                id: "add-member",
                label: "Add member",
                Icon: UserPlus,
                onClick: () => {
                  setShowOptionsMenu(false);
                  setShowAddMembersModal(true);
                },
              } satisfies ChatHeaderOptionsMenuItem,
            ]
          : []),
        {
          id: "contact-info",
          label: "Group info",
          Icon: Info,
          onClick: () => {
            setShowOptionsMenu(false);
            setShowParticipantsList(true);
          },
        },
        {
          id: "search",
          label: "Search",
          Icon: Search,
          onClick: () => openMessageSearchFromMenu(),
        },
        {
          id: "select",
          label: "Select messages",
          Icon: Square,
          onClick: () => {
            setShowOptionsMenu(false);
            setSelectionMode(true);
            setSelectedMessageIds([]);
          },
        },
        {
          id: "mute",
          label: muted ? "Unmute notifications" : "Mute notifications",
          Icon: BellOff,
          trailing: muted ? undefined : caret,
          onClick: () => {
            setShowOptionsMenu(false);
            if (muted) {
              void (async () => {
                try {
                  await setThreadMuted(threadId, false);
                  toast.success("Notifications unmuted");
                } catch {
                  toast.error("Could not unmute");
                }
              })();
            } else {
              setShowMuteModal(true);
            }
          },
        },
        {
          id: "disappearing",
          label: "Disappearing messages",
          Icon: Timer,
          trailing:
            disappearingLabel !== "Off" ? (
              <span className="text-[11px] text-[#8696a0]">{disappearingLabel}</span>
            ) : undefined,
          onClick: () => {
            setShowOptionsMenu(false);
            setShowDisappearingModal(true);
          },
        },
        {
          id: "chat-theme",
          label: "Chat theme",
          Icon: Palette,
          onClick: () => {
            setShowOptionsMenu(false);
            setShowChatThemePanel(true);
          },
        },
      ];

      const groupMoreGeneral: ChatHeaderOptionsMenuItem[] = [
        {
          id: "lock",
          label: thread?.is_locked ? "Unlock chat" : "Lock chat",
          Icon: thread?.is_locked ? Unlock : Lock,
          onClick: () => void handleLockToggle(),
        },
        {
          id: "favourite",
          label: thread?.is_favourite ? "Remove from favourites" : "Add to favourites",
          Icon: Heart,
          onClick: () => {
            setShowOptionsMenu(false);
            void (async () => {
              try {
                const next = !thread?.is_favourite;
                await setThreadFavourite(threadId, next);
                toast.success(
                  next ? "Added to favourites" : "Removed from favourites"
                );
              } catch {
                toast.error("Could not update favourites");
              }
            })();
          },
        },
        {
          id: "add-to-list",
          label: "Add to list",
          Icon: List,
          trailing: caret,
          onClick: () => {
            setShowOptionsMenu(false);
            setShowListsModal(true);
          },
        },
        {
          id: "export",
          label: "Export chat",
          Icon: Download,
          onClick: () => {
            setShowOptionsMenu(false);
            setShowExportModal(true);
          },
        },
        {
          id: "close",
          label: "Close chat",
          Icon: XCircle,
          onClick: () => void handleCloseChatFromMenu(),
        },
      ];

      const groupDestructive: ChatHeaderOptionsMenuItem[] = [
        {
          id: "clear",
          label: "Clear chat",
          Icon: MinusCircle,
          tone: "danger",
          disabled: visibleMessages.length === 0,
          onClick: () => setPendingChatAction("clear"),
        },
        {
          id: "exit-group",
          label: "Exit group",
          Icon: LogOut,
          tone: "danger",
          disabled: leavingGroup,
          onClick: () => {
            setShowOptionsMenu(false);
            void handleLeaveGroup();
          },
        },
      ];

      return {
        main: [{ id: "general", items: groupPrimary }],
        more: [
          { id: "more-general", items: groupMoreGeneral },
          { id: "destructive", items: groupDestructive },
        ],
      };
    }

    const primary: ChatHeaderOptionsMenuItem[] = [
      {
        id: "close",
        label: "Dismiss chat",
        Icon: XCircle,
        onClick: () => void handleCloseChatFromMenu(),
      },
      {
        id: "select",
        label: "Choose messages",
        Icon: Square,
        onClick: () => {
          setShowOptionsMenu(false);
          setSelectionMode(true);
          setSelectedMessageIds([]);
        },
      },
      {
        id: "disappearing",
        label: "Disappearing messages",
        Icon: Timer,
        trailing:
          disappearingLabel !== "Off" ? (
            <span className="text-[11px] text-[#8696a0]">{disappearingLabel}</span>
          ) : undefined,
        onClick: () => {
          setShowOptionsMenu(false);
          setShowDisappearingModal(true);
        },
      },
      {
        id: "mute",
        label: muted ? "Turn alerts on" : "Pause alerts",
        Icon: BellOff,
        trailing: muted ? undefined : caret,
        onClick: () => {
          setShowOptionsMenu(false);
          if (muted) {
            void (async () => {
              try {
                await setThreadMuted(threadId, false);
                toast.success("Alerts turned on");
              } catch {
                toast.error("Could not unmute");
              }
            })();
          } else {
            setShowMuteModal(true);
          }
        },
      },
      {
        id: "chat-theme",
        label: "Customize look",
        Icon: Palette,
        onClick: () => {
          setShowOptionsMenu(false);
          setShowChatThemePanel(true);
        },
      },
    ];

    const moreGeneral: ChatHeaderOptionsMenuItem[] = [
      {
        id: "export",
        label: "Save chat history",
        Icon: Download,
        onClick: () => {
          setShowOptionsMenu(false);
          setShowExportModal(true);
        },
      },
    ];

    const calling: ChatHeaderOptionsMenuItem[] = [
      {
        id: "call-link",
        label: "Send call link",
        Icon: Link2,
        disabled: messagingBlocked,
        onClick: () => {
          setShowOptionsMenu(false);
          setShowCallLinkModal(true);
        },
      },
      {
        id: "schedule-call",
        label: "Schedule call",
        Icon: Calendar,
        disabled: messagingBlocked,
        onClick: () => {
          setShowOptionsMenu(false);
          setEditingScheduledCall(null);
          setShowScheduleCallModal(true);
        },
      },
    ];

    const moreActions: ChatHeaderOptionsMenuItem[] = [
      ...(reportableUserId
        ? [
            {
              id: "report",
              label: "Report",
              Icon: Flag,
              onClick: () => {
                setShowOptionsMenu(false);
                setShowReportUserModal(true);
              },
            } satisfies ChatHeaderOptionsMenuItem,
          ]
        : []),
      {
        id: "clear",
        label: "Clear chat",
        Icon: MinusCircle,
        tone: "danger",
        disabled: visibleMessages.length === 0,
        onClick: () => setPendingChatAction("clear"),
      },
    ];

    const afterMore: ChatHeaderOptionsMenuItem[] = [
      ...(canBlockContact
        ? [
            {
              id: "block",
              label: thread?.is_block ? "Unblock" : "Block",
              Icon: Ban,
              tone: "danger" as const,
              onClick: () => void handleBlockToggle(),
            } satisfies ChatHeaderOptionsMenuItem,
          ]
        : []),
      {
        id: "delete",
        label: "Delete chat",
        Icon: Trash2,
        tone: "danger",
        onClick: () => void handleDeleteChatFromMenu(),
      },
    ];

    return {
      main: [
        { id: "general", items: primary },
        {
          id: "more-navigation",
          items: [
            {
              id: "more-navigation",
              label: "More",
              Icon: MoreVertical,
              trailing: caret,
              onClick: () => setOptionsMenuPanel("more"),
            },
          ],
        },
        { id: "post-more-actions", items: afterMore },
      ],
      more: [
        { id: "more-general", items: moreGeneral },
        { id: "calling", items: calling },
        { id: "more-actions", items: moreActions },
      ],
    };
  }, [
    thread?.is_block,
    thread?.is_locked,
    thread?.is_favourite,
    thread?.muted_until,
    thread?.disappearing_duration_sec,
    thread?.name,
    canBlockContact,
    reportableUserId,
    isGroupThread,
    isCurrentUserGroupAdmin,
    leavingGroup,
    visibleMessages.length,
    messagingBlocked,
    canStartAudioCall,
    canStartVideoCall,
    openMessageSearchFromMenu,
    openUserInfoDrawer,
    handleBlockToggle,
    handleLockToggle,
    handleCloseChatFromMenu,
    handleDeleteChatFromMenu,
    handleLeaveGroup,
    setThreadMuted,
    setThreadFavourite,
    threadId,
  ]);

  const isPageVariant = variant === "page";
  const chatLocked = Boolean(thread?.is_locked && !isThreadUnlocked(threadId));

  if (chatLocked) {
    return (
      <div
        className={`pointer-events-auto relative flex max-w-full flex-col bg-white dark:bg-surface ${isPageVariant
          ? "h-full w-full"
          : "w-72 rounded-2xl sm:w-80 sm:max-w-full shadow-[0_8px_28px_rgba(11,20,26,0.14)]"
          }`}
      >
        <div
          className={`flex items-center gap-2 border-b border-[#e9edef] bg-[#f0f2f5] px-2 py-1.5 sm:px-3 dark:border-border dark:bg-surface ${isPageVariant ? "" : "rounded-tl-2xl rounded-tr-2xl"
            }`}
        >
          {isPageVariant ? (
            <button
              type="button"
              onClick={() => router.push("/chat")}
              className="rounded-full p-1.5 text-content-secondary hover:bg-surface-hover"
              aria-label="Back"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
          ) : onClose ? (
            <button
              type="button"
              onClick={() => onClose(threadId)}
              className="rounded-full p-1.5 text-content-secondary hover:bg-surface-hover"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
          ) : null}
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#111b21] text-white">
            <Lock className="h-5 w-5" aria-hidden />
          </div>
          <p className="min-w-0 truncate text-[16px] font-medium text-[#111b21] dark:text-content">
            {thread?.name || "Locked chat"}
          </p>
        </div>
        <div className={`flex flex-col items-center justify-center gap-3 px-6 text-center ${isPageVariant ? "min-h-0 flex-1" : "h-[320px]"}`}>
          <Lock className="h-10 w-10 text-content-tertiary" aria-hidden />
          <p className="text-sm font-medium text-content">This chat is locked</p>
          <p className="max-w-[240px] text-xs text-content-secondary">
            Enter your chat lock PIN to view the conversation.
          </p>
          <button
            type="button"
            onClick={() => void unlockChat(threadId, thread?.name || undefined)}
            className="mt-2 rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700"
          >
            Unlock
          </button>
        </div>
        {dialog}
      </div>
    );
  }

  return (
    <div
      className={`pointer-events-auto relative flex max-w-full ${isPageVariant ? "h-full w-full flex-row" : "flex-col"
        } ${attachmentMenuOpen ? "overflow-visible" : "overflow-hidden"
        } ${isPageVariant
          ? ""
          : "w-72 rounded-2xl bg-white sm:w-80 sm:max-w-full shadow-[0_8px_28px_rgba(11,20,26,0.14)] dark:bg-surface"
        }`}
    >
      <div
        className={`chat-theme-surface relative flex min-w-0 flex-1 flex-col bg-white dark:bg-surface ${attachmentMenuOpen ? "overflow-visible" : "overflow-hidden"
          } ${isPageVariant ? "h-full" : ""} ${
            chatThemePreferences.wallpaperId === "default-light"
              ? "chat-theme-default-wallpaper"
              : ""
          } ${
            chatThemePreferences.outgoingBubble.toLowerCase() === "#fff3e9" &&
            chatThemePreferences.incomingBubble.toLowerCase() === "#ffffff"
              ? "chat-theme-default-bubbles"
              : ""
          }`}
        style={chatThemeCssVars as React.CSSProperties}
      >
        <div
          className={`flex items-center justify-between gap-1 border-b border-[#e9edef] px-2 py-2 sm:gap-2 sm:px-3 dark:border-border dark:bg-surface ${isPageVariant ? "" : "rounded-tl-2xl rounded-tr-2xl"
            }`}
        >
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          {!isGroupThread && !isMarketplaceThread && !isSelfChat && primaryParticipant?.storyId && primaryParticipant?.id ? (
            <StoryAvatar
              name={displayThreadName}
              imageUrl={headerAvatarUrl}
              alt={`${displayThreadName} avatar`}
              storyId={primaryParticipant.storyId}
              sizeClassName="h-10 w-10"
              onOpenStory={() =>
                setStoryViewer({
                  userId: primaryParticipant.id,
                  storyId: primaryParticipant.storyId as string,
                })
              }
            />
          ) : (
            <button
              type="button"
              className="rounded-full"
              onClick={() => {
                if (isGroupThread) {
                  setShowParticipantsList(true);
                  return;
                }
                if (!isSelfChat && !isMarketplaceThread) {
                  openUserInfoDrawer();
                  return;
                }
                handleOpenThreadDetailPage();
              }}
              aria-label={`${displayThreadName} avatar`}
            >
              <UserAvatar
                name={displayThreadName}
                imageUrl={headerAvatarUrl}
                alt={`${displayThreadName} avatar`}
                className="h-10 w-10 "
              />
            </button>
          )}
            <div
              className="min-w-0 cursor-pointer"
              onClick={() => {
                if (isGroupThread) {
                  setShowParticipantsList(true);
                  return;
                }
                if (!isSelfChat && !isMarketplaceThread) {
                  openUserInfoDrawer();
                  return;
                }
                handleOpenThreadDetailPage();
              }}
            >
              <div className="truncate text-[16px] font-medium leading-tight text-[#111b21] dark:text-content">
                {displayThreadName}
              </div>
              {(canJoin || isInCall || threadActiveCall) && (
                <div className="mt-0.5 flex items-center gap-2">
                  {canJoin && activeSession?.participantProfiles?.length ? (
                    <div className="flex -space-x-1.5">
                      {activeSession.participantProfiles.slice(0, 4).map((p) => (
                        <div key={p.id} className="h-5 w-5 overflow-hidden rounded-full border border-white bg-primary-100 dark:border-surface">
                          {p.avatar_url ? (
                            <img src={p.avatar_url} alt="" className="h-full w-full object-cover" />
                          ) : (
                            <span className="flex h-full w-full items-center justify-center text-[9px] font-semibold text-orange-500">
                              {(p.full_name || p.username || '?').charAt(0).toUpperCase()}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : null}
                  <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-green-500" />
                  <span className="min-w-0 truncate text-xs font-medium text-green-600 dark:text-green-400">
                    {canJoin
                      ? `Group call · ${activeSession?.participants.length ?? threadActiveCall?.participantCount ?? 0} in call`
                      : isInCall
                        ? `In call · ${activeSession?.participants.length ?? threadActiveCall?.participantCount ?? 0} participants`
                        : "Call active"}
                  </span>
                </div>
              )}
              <button
                type="button"
                onClick={(e) => {
                  if (isMarketplaceThread && thread?.product_id) {
                    e.stopPropagation();
                    router.push(`/marketplace/${thread.product_id}`);
                    return;
                  }
                  if (isGroupThread) {
                    e.stopPropagation();
                    setShowParticipantsList(true);
                  }
                }}
                className={`block w-full truncate text-left text-xs text-content-secondary hover:text-content focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary-500 ${isGroupThread ? "cursor-pointer hover:underline" : ""
                  }`}
              >
                {isSelfChat
                  ? "Save messages to yourself"
                  : isMarketplaceThread && marketplaceProductTitle
                    ? `TradeHub · ${marketplaceProductTitle}`
                    : isGroupThread
                      ? `${groupInfoMembers.length || groupMemberCount || thread?.participants?.length || 0} members`
                      : (directSubtitle ?? "Offline")}
              </button>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">

            <div className="group relative lg:flex items-center hidden ">
              {/* Search icon */}
              <Search
                className=" pointer-events-none  absolute left-3 z-10 h-5 w-5 text-content-tertiary "
              />

             <input
                  type="search"
                  value={messageSearchDraft}
                  onChange={(e) => setMessageSearchDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      applyMessageSearch();
                    }
                  }}
                  placeholder="Search messages..."
                  autoFocus={false}
                  aria-label="Search messages in this chat"
                className="h-9 w-9 rounded-lg border border-transparent bg-transparent pl-8 pr-3
                 text-sm text-content placeholder:text-content-tertiary outline-none ring-0
                  transition-all duration-300 ease-in-out cursor-pointer group-hover:w-64
                   group-hover:bg-surface group-hover:border-border focus:w-64 focus:bg-surface focus:cursor-text
                    focus:border-border focus:outline-none focus:ring-0"
                />
            </div>
            {/* this icon use on mobile */}
            <button
              type="button"
              onClick={openMessageSearchFromMenu}
              className="sm:hidden flex h-10 w-10 items-center justify-center rounded-full text-content-tertiary transition duration-200 hover:bg-surface-hover hover:text-content dark:text-content-secondary"
              aria-label="Search messages"
            >
              <Search className="h-5 w-5" />
            </button>
            {canJoin && (
              <button
                type="button"
                onClick={() =>
                  void handleJoinCall(
                    upcomingScheduledCall?.call_type === "video"
                      ? "video"
                      : "audio"
                  )
                }
                disabled={messagingBlocked}
                className="mr-1 flex  flex-shrink-0 items-center gap-1 rounded-full bg-green-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-40 sm:max-w-none sm:gap-1.5 sm:px-3"
              >
                <Phone className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Join</span>
              </button>
            )}
            {!canJoin && !isInCall && (
              <>
                <button
                  type="button"
                  onClick={() => handleStartCall("video")}
                  disabled={messagingBlocked || !canStartVideoCall}
                  className="h-9 w-9 flex items-center justify-center rounded-full text-content-tertiary shrink-0 hover:bg-surface-hover hover:text-content disabled:cursor-not-allowed disabled:opacity-40 dark:text-content-secondary"
                  aria-label="Video call"
                  title={!canStartVideoCall ? "Video calls restricted by parent" : undefined}
                >
                  <Video className="h-5.1 w-5.1" />
                </button>
                <button
                  type="button"
                  onClick={() => handleStartCall("audio")}
                  disabled={messagingBlocked || !canStartAudioCall}
                  className="h-9 w-9 flex items-center justify-center rounded-full text-content-tertiary shrink-0 hover:bg-surface-hover hover:text-content disabled:cursor-not-allowed disabled:opacity-40 dark:text-content-secondary"
                  aria-label="Voice call"
                  title={!canStartAudioCall ? "Audio calls restricted by parent" : undefined}
                >
                  <Phone className="h-5 w-5" />
                </button>
              </>
            )}

            <ChatTranslationMenu
              value={receiveLanguage}
              onChange={(language) => {
                void (async () => {
                  const saved = await setReceiveLanguage(language);
                  if (!saved) return;
                  if (language === "off") {
                    setTranslateHintLanguage(null);
                    if (translateHintTimerRef.current) {
                      window.clearTimeout(translateHintTimerRef.current);
                      translateHintTimerRef.current = null;
                    }
                    return;
                  }
                  showTranslateHint(messageTranslationLanguageLabel(language));
                })();
              }}
            />

            <div className="relative">
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  setShowOptionsMenu((open) => {
                    if (open) setOptionsMenuPanel("main");
                    return !open;
                  });
                }}
                className="h-9 w-9 flex items-center justify-center rounded-full text-content-tertiary shrink-0 hover:bg-surface-hover hover:text-content disabled:cursor-not-allowed disabled:opacity-40 dark:text-content-secondary"
                aria-expanded={showOptionsMenu}
                aria-haspopup="menu"
                aria-label="More options"
              >
                <MoreVertical className="h-5 w-5" />
              </button>
              {showOptionsMenu && (
                <div
                  ref={menuRef}
                  role="menu"
                  data-chat-options-menu=""
                  className="absolute right-0 top-full z-50 mt-1.5 max-h-[min(70vh,520px)] w-[min(220px,calc(100vw-1.25rem))] overflow-y-auto overscroll-contain rounded-2xl border border-border/70 bg-surface-elevated py-1.5 shadow-[0_12px_40px_rgba(11,20,26,0.14)] animate-[chatFadeIn_140ms_ease-out]"
                >
                  {(() => {
                    const hasInlineMore = chatHeaderOptionsMenu.main.some((section) =>
                      section.items.some((item) => item.id === "more-navigation")
                    );
                    const renderSections = (
                      sections: ChatHeaderOptionsMenuSection[]
                    ) =>
                      sections.map((section, sectionIdx) => (
                        <React.Fragment key={section.id}>
                          {sectionIdx > 0 ? (
                            <div
                              role="separator"
                              className="my-1 border-t border-[#e9edef] dark:border-border"
                            />
                          ) : null}
                          {section.items.map((item) => {
                            const {
                              id,
                              label,
                              Icon,
                              tone = "default",
                              trailing,
                              disabled,
                              onClick,
                            } = item;
                            const baseRow =
                              "flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-[14px] leading-[20px] transition-colors";
                            const rowClass = disabled
                              ? `${baseRow} cursor-not-allowed text-content-tertiary opacity-60`
                              : tone === "danger"
                                ? `${baseRow} text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10`
                                : `${baseRow} text-content hover:bg-surface-hover`;
                            return (
                              <button
                                key={id}
                                type="button"
                                role="menuitem"
                                disabled={disabled}
                                onClick={onClick}
                                className={rowClass}
                              >
                                <Icon className="h-4 w-4 shrink-0" />
                                <span className="min-w-0 flex-1 truncate font-medium">
                                  {label}
                                </span>
                                {trailing ? (
                                  <span className="shrink-0 text-[12px] text-content-tertiary">
                                    {trailing}
                                  </span>
                                ) : null}
                              </button>
                            );
                          })}
                        </React.Fragment>
                      ));

                    // Keep both panels mounted so the click target is not detached
                    // mid-event (which made the outside-click handler close the menu).
                    return (
                      <>
                        <div
                          className={optionsMenuPanel === "main" ? "block" : "hidden"}
                          aria-hidden={optionsMenuPanel !== "main"}
                        >
                          {renderSections(chatHeaderOptionsMenu.main)}
                          {!hasInlineMore ? (
                            <>
                              <div
                                role="separator"
                                className="my-1 border-t border-[#e9edef] dark:border-border"
                              />
                              <button
                                type="button"
                                role="menuitem"
                                onClick={(event) => {
                                  event.preventDefault();
                                  event.stopPropagation();
                                  setOptionsMenuPanel("more");
                                }}
                                className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-[14px] leading-[20px] text-content transition-colors hover:bg-surface-hover"
                              >
                                <MoreVertical className="h-4 w-4 shrink-0" />
                                <span className="min-w-0 flex-1 truncate font-medium">
                                  More
                                </span>
                                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#8696a0]" />
                              </button>
                            </>
                          ) : null}
                        </div>
                        <div
                          className={optionsMenuPanel === "more" ? "block" : "hidden"}
                          aria-hidden={optionsMenuPanel !== "more"}
                        >
                          <button
                            type="button"
                            role="menuitem"
                            onClick={(event) => {
                              event.preventDefault();
                              event.stopPropagation();
                              setOptionsMenuPanel("main");
                            }}
                            className="flex w-full items-center gap-2 rounded-xl px-3.5 py-2.5 text-left text-[14px] leading-[20px] text-content transition-colors hover:bg-surface-hover"
                          >
                            <ChevronLeft className="h-4 w-4 shrink-0 text-content-tertiary" />
                            <span className="min-w-0 flex-1 truncate font-medium">
                              Back
                            </span>
                          </button>
                          <div
                            role="separator"
                            className="my-1 border-t border-[#e9edef] dark:border-border"
                          />
                          {renderSections(chatHeaderOptionsMenu.more)}
                        </div>
                      </>
                    );
                  })()}
                </div>
              )}
            </div>
          </div>
        </div>



        {showMessageSearch && (
          <div className="flex items-center gap-1 border-b border-[#e9edef] bg-[#f0f2f5] px-1.5 py-1.5 dark:border-border dark:bg-surface sm:hidden ">
            <button
              type="button"
              onClick={closeMessageSearch}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-content hover:bg-surface-hover"
              aria-label="Close search"
            >
              <X className="h-5 w-5" />
            </button>
            <input
              type="search"
              value={messageSearchDraft}
              onChange={(e) => setMessageSearchDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  applyMessageSearch();
                }
              }}
              placeholder="Search…"
              autoFocus
              className="min-w-0 flex-1 rounded-full border-0 bg-surface px-3 py-1.5 text-xs text-content placeholder:text-content-tertiary focus:outline-none focus:ring-0"
              aria-label="Search messages in this chat"
            />
            <button
              type="button"
              onClick={applyMessageSearch}
              className="shrink-0 rounded-lg bg-primary-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-primary-700"
            >
              Find
            </button>
            {(messageSearchDraft.trim() || messageSearchKeyword.trim()) && (
              <button
                type="button"
                onClick={clearMessageSearch}
                className="shrink-0 rounded-lg px-2 py-1.5 text-xs font-medium text-content-secondary hover:bg-surface-secondary"
                aria-label="Clear search"
              >
                Clear
              </button>
            )}
          </div>
        )}

        {mediaComposerOpen ? (
          <div
            className={`flex min-h-0 flex-col ${isPageVariant
              ? "min-h-0 flex-1 overflow-hidden"
              : "h-[318px] overflow-hidden rounded-bl-2xl rounded-br-2xl sm:h-[358px]"
              }`}
          >
            <ChatMediaComposer
              files={pendingFiles}
              caption={draft}
              onCaptionChange={setDraft}
              onTyping={handleTyping}
              onClose={discardPendingMedia}
              onRemove={removePendingFile}
              onAddFiles={handleFilesSelected}
              onSend={() => void handleSend()}
              viewOnceAvailable={canEnableViewOnce(pendingFiles)}
              viewOnceEnabled={viewOnceEnabled}
              onViewOnceChange={setViewOnceEnabled}
              sending={isSending}
              disabled={messagingBlocked}
              compact={!isPageVariant}
            />
          </div>
        ) : null}

        <div className={`relative ${mediaComposerOpen ? "hidden" : ""} ${isPageVariant ? "flex min-h-0 flex-1 flex-col" : ""}`}>
          <PinnedMessagesBar
            pinnedMessages={pinnedMessages}
            loading={pinnedLoading && pinnedMessages.length === 0}
            error={pinnedError}
            canPin={canPinMessages}
            onRetry={() => {
              setPinnedLoading(true);
              void supabaseMessagingService
                .getThreadMessages(threadId, { limit: 20, page: 0 })
                .then((result) => {
                  if (result.pinned_messages) {
                    setPinnedMessages(result.pinned_messages);
                  } else {
                    applyPinnedMetaFromMessagesApi();
                  }
                  if (typeof result.can_pin === "boolean") {
                    setServerCanPin(result.can_pin);
                  }
                  setPinnedError(null);
                })
                .catch((error: unknown) => {
                  setPinnedError(
                    error instanceof Error
                      ? error.message
                      : "Could not load pinned messages"
                  );
                })
                .finally(() => setPinnedLoading(false));
            }}
            onOpenMessage={(messageId) => void scrollToMessage(messageId)}
            onUnpin={(msg) => void handleTogglePin(msg)}
          />
          <div
            ref={messagesScrollRef}
            style={
              isPageVariant && keyboardInsetPx > 0
                ? { paddingBottom: Math.max(12, keyboardInsetPx * 0.15) }
                : undefined
            }
            className={`chat-messages-pane overflow-y-auto overflow-x-hidden px-2 py-2 sm:px-4 sm:py-3 ${isPageVariant ? "min-h-0 flex-1" : "h-[250px] sm:h-[290px]"} ${typingUserIds.length > 0 ? "pb-12" : ""
              }`}
          >
            <div
              className={`flex min-h-full flex-col space-y-1 ${
                displayMessages.length > 0 && !searchLoading ? "justify-end" : ""
              }`}
            >
            <div ref={messagesTopSentinelRef} className="h-1 w-full shrink-0" aria-hidden />
            {!isMessagesLoading && isLoadingOlderMessages && (
              <div className="flex justify-center py-2">
                <Loader2 className="h-5 w-5 animate-spin text-[#F97316]" aria-label="Loading older messages" />
              </div>
            )}
            {searchLoading && messageSearchKeyword.trim() ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 py-16">
                <div className="h-10 w-10 animate-pulse rounded-full bg-surface-secondary" />
                <div className="h-3 w-40 animate-pulse rounded-full bg-surface-secondary" />
                <p className="text-sm text-content-secondary">Searching messages…</p>
              </div>
            ) : isMessagesLoading && displayMessages.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 py-16">
                <Loader2 className="h-8 w-8 animate-spin text-primary-600" />
                <p className="text-sm text-content-secondary">Loading messages…</p>
              </div>
            ) : displayMessages.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-16 text-center animate-[chatFadeIn_220ms_ease-out]">
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-surface/90 text-2xl shadow-sm ring-1 ring-border-subtle">
                  💬
                </div>
                <p className="text-sm font-medium text-content">
                  {messageSearchKeyword.trim()
                    ? `No messages match "${messageSearchKeyword.trim()}"`
                    : "No messages yet"}
                </p>
                <p className="max-w-[220px] text-xs text-content-secondary">
                  {messageSearchKeyword.trim()
                    ? "Try a different keyword."
                    : "Say hello - send a message to start the conversation."}
                </p>
              </div>
            ) : (
              displayMessages.map((message: ChatMessage, index: number) => {
                const isOwn = chatUserIdsEqual(
                  getChatMessageAuthorId(message),
                  currentUser?.id
                );
                const prev = displayMessages[index - 1];
                const showDateDivider =
                  !prev ||
                  !isSameDay(
                    new Date(prev.created_at),
                    new Date(message.created_at)
                  );
                const next = displayMessages[index + 1];
                const showSenderHeader =
                  isGroupThread &&
                  !isOwn &&
                  (!prev ||
                    showDateDivider ||
                    !chatUserIdsEqual(
                      getChatMessageAuthorId(prev),
                      getChatMessageAuthorId(message)
                    ));
                // const sameSenderPrev =
                //   Boolean(prev) &&
                //   !showDateDivider &&
                //   chatUserIdsEqual(
                //     getChatMessageAuthorId(prev),
                //     getChatMessageAuthorId(message)
                //   );
                const sameSenderNext =
                  Boolean(next) &&
                  isSameDay(new Date(next.created_at), new Date(message.created_at)) &&
                  chatUserIdsEqual(
                    getChatMessageAuthorId(next),
                    getChatMessageAuthorId(message)
                  );
                const clientSendId = (
                  message.metadata as Record<string, unknown> | null | undefined
                )?.__clientSendId;
                const isVoiceNoteMessage =
                  message.attachments?.some(isVoiceNoteAttachment) ?? false;
                const renderKey =
                  isVoiceNoteMessage &&
                  typeof clientSendId === "string" &&
                  clientSendId
                    ? `client-send:${clientSendId}`
                    : message.id;
                const optimisticUploadId =
                  typeof clientSendId === "string"
                    ? `optimistic:${clientSendId}`
                    : null;
                const uploadMessageId =
                  isVoiceNoteMessage &&
                  optimisticUploadId &&
                  uploadProgressByMessage[optimisticUploadId]
                    ? optimisticUploadId
                    : message.id;
                const messageUploadProgress =
                  uploadProgressByMessage[uploadMessageId];

                return (
                  <Fragment key={renderKey}>
                    {showDateDivider ? (
                      <ChatDateDivider dateIso={message.created_at} />
                    ) : null}
                    {index === unreadDividerBeforeIndex ? <ChatUnreadDivider /> : null}
                    <MessageBubble
                      message={{
                        ...message,
                        is_pinned: pinnedMessageIds.has(message.id),
                      }}
                      threadId={threadId}
                      isOwnMessage={isOwn}
                      currentUserId={currentUser?.id || ""}
                      currentUserAvatarUrl={currentUser?.avatarUrl || undefined}
                      threadParticipants={
                        thread?.participants?.map((p: ChatParticipant) => p.id) || []
                      }
                      participantPresence={participantPresenceById}
                      showSenderHeader={showSenderHeader}
                      isGroupChat={isGroupThread}
                      // showTail={!sameSenderPrev}
                      isClusterEnd={!sameSenderNext}
                      onReply={handleReply}
                      onReplyPrivately={
                        isGroupThread
                          ? (msg) => void openDirectChatWithSender(msg, true)
                          : undefined
                      }
                      onMessageSender={
                        isGroupThread
                          ? (msg) => void openDirectChatWithSender(msg, false)
                          : undefined
                      }
                      onForward={openForwardPicker}
                      onDelete={handleDelete}
                      onBeginEdit={beginComposerEdit}
                      composerEditingMessageId={editingMessage?.id ?? null}
                      onReact={handleMessageReaction}
                      onShowInfo={(msg) => void openMessageInfo(msg)}
                      onToggleStar={(msg) => void handleToggleStar(msg)}
                      onTogglePin={
                        canPinMessages &&
                        (pinnedMessageIds.has(message.id) ||
                          isPinnableMessageType(message.message_type))
                          ? (msg) => void handleTogglePin(msg)
                          : undefined
                      }
                      selectionMode={selectionMode}
                      isMessageSelected={selectedMessageIds.includes(message.id)}
                      onEnterSelection={(msg) => {
                        setSelectionMode(true);
                        setSelectedMessageIds([msg.id]);
                      }}
                      onToggleSelect={(msg) => {
                        setSelectedMessageIds((prev) =>
                          prev.includes(msg.id)
                            ? prev.filter((id) => id !== msg.id)
                            : [...prev, msg.id]
                        );
                      }}
                      onScrollToMessage={(messageId) => void scrollToMessage(messageId)}
                      repliedToMessage={
                        message.reply_to_id ? messagesById.get(message.reply_to_id) ?? null : null
                      }
                      highlighted={highlightedMessageId === message.id}
                      translationDisplay={getDisplayContent(message, isOwn)}
                      isTranslating={isTranslating(message.id)}
                      activeTranslationLanguage={getMessageLanguage(message.id, isOwn)}
                      showOriginalOverride={overrides[message.id]?.showOriginal ?? false}
                      defaultTranslateLanguage={defaultOneClickLanguage}
                      perMessageTranslateEnabled={receiveLanguage !== "off"}
                      onTranslateMessage={(language) =>
                        void translateOneMessage(message.id, language)
                      }
                      onToggleShowOriginal={() =>
                        showOriginalForMessage(message.id, isOwn)
                      }
                      isUploading={Boolean(messageUploadProgress)}
                      uploadProgressById={messageUploadProgress}
                      onCancelUpload={
                        messageUploadProgress
                          ? () => cancelMessageUpload(uploadMessageId)
                          : undefined
                      }
                      canJoinScheduledCall={canJoinScheduled && !isInCall}
                      onJoinScheduledCall={(opts) =>
                        void handleJoinCall(opts?.callType, {
                          scheduledCallId: opts?.scheduledCallId,
                          fromSchedule: true,
                        })
                      }
                      onViewScheduledCall={(scheduledCallId) =>
                        openViewSchedule(scheduledCallId)
                      }
                      onRecallCall={() => setShowRecallCallDialog(true)}
                    />
                  </Fragment>
                );
              })
            )}
            </div>
          </div>

          {translateHintLanguage && typeof document !== "undefined"
            ? createPortal(
                <div
                  role="status"
                  className="pointer-events-none fixed bottom-4 right-4 z-[260] w-[min(340px,calc(100vw-2rem))] rounded-2xl bg-white px-4 py-3.5 text-left shadow-[0_8px_28px_rgba(15,23,42,0.16)] ring-1 ring-black/[0.06] animate-[chatFadeIn_160ms_ease-out] dark:bg-surface dark:ring-border"
                >
                  <p className="text-[15px] font-semibold leading-snug text-[#111827] dark:text-content">
                    Translate button → {translateHintLanguage}
                  </p>
                  <p className="mt-1 text-[14px] leading-snug text-[#1f2937] dark:text-content-secondary">
                    Tap “Translate” under any message to translate just that message.
                  </p>
                </div>,
                document.body
              )
            : null}
          {showScrollToBottom ? (
            <button
              type="button"
              onClick={scrollMessagesToBottom}
              className="absolute bottom-3 right-3 z-20 flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#54656f] shadow-[0_2px_8px_rgba(11,20,26,0.18)] ring-1 ring-[#e9edef] transition hover:bg-[#f0f2f5] hover:text-[#111b21] animate-[chatFadeIn_160ms_ease-out] dark:bg-surface dark:text-content-secondary dark:ring-border"
              aria-label="Scroll to bottom"
            >
              <ChevronDown className="h-5 w-5" />
            </button>
          ) : null}
          <div className="pointer-events-none absolute bottom-0 left-0 right-10 z-10">
            <TypingIndicator isTyping={typingUserIds.length > 0} />
          </div>
        </div>

        {messagingBlocked && !mediaComposerOpen ? (
          <div className="border-t border-amber-200 bg-amber-50 px-4 py-3 text-center text-sm text-amber-950">
            {blockedByMe ? (
              <p>
                You blocked this contact.{" "}
                {canBlockContact ? (
                  <button
                    type="button"
                    onClick={() => void handleBlockToggle()}
                    className="font-medium text-orange-500 underline hover:text-primary-800"
                  >
                    Unblock
                  </button>
                ) : null}
              </p>
            ) : blockedByOther ? (
              <p>You cannot message or call this contact.</p>
            ) : null}
          </div>
        ) : null}

        {selectionMode ? (
          <div className="flex items-center gap-1 border-t border-[#e9edef] bg-[#f0f2f5] px-2 py-2 dark:border-border dark:bg-surface sm:gap-2 sm:px-3">
            <button
              type="button"
              onClick={() => {
                setSelectionMode(false);
                setSelectedMessageIds([]);
              }}
              className="flex h-9 w-9 items-center justify-center rounded-full text-[#54656f] hover:bg-white dark:text-content-secondary dark:hover:bg-surface-hover"
              aria-label="Cancel selection"
            >
              <X className="h-5 w-5" />
            </button>
            <span className="min-w-0 flex-1 text-[15px] font-medium text-[#111b21] dark:text-content">
              {selectedMessageIds.length} selected
            </span>
            <button
              type="button"
              disabled={selectedMessageIds.length !== 1}
              onClick={() => {
                const msg = visibleMessages.find((m) => m.id === selectedMessageIds[0]);
                if (!msg) return;
                setSelectionMode(false);
                setSelectedMessageIds([]);
                handleReply(msg);
              }}
              className="flex h-9 w-9 items-center justify-center rounded-full text-[#54656f] hover:bg-white disabled:opacity-40 dark:text-content-secondary dark:hover:bg-surface-hover"
              aria-label="Reply"
              title="Reply"
            >
              <Reply className="h-5 w-5" />
            </button>
            <button
              type="button"
              disabled={selectedMessageIds.length === 0}
              onClick={() => {
                const texts = selectedMessageIds
                  .map((id) => visibleMessages.find((m) => m.id === id))
                  .filter(Boolean)
                  .map((m) => stripMarkdown((m!.content || "").trim()))
                  .filter(Boolean);
                if (!texts.length) {
                  toast.error("Nothing to copy");
                  return;
                }
                void navigator.clipboard.writeText(texts.join("\n")).then(
                  () => {
                    toast.success("Copied");
                    setSelectionMode(false);
                    setSelectedMessageIds([]);
                  },
                  () => toast.error("Could not copy")
                );
              }}
              className="flex h-9 w-9 items-center justify-center rounded-full text-[#54656f] hover:bg-white disabled:opacity-40 dark:text-content-secondary dark:hover:bg-surface-hover"
              aria-label="Copy"
              title="Copy"
            >
              <Copy className="h-5 w-5" />
            </button>
            <button
              type="button"
              disabled={selectedMessageIds.length !== 1}
              onClick={() => {
                const msg = visibleMessages.find((m) => m.id === selectedMessageIds[0]);
                if (!msg) return;
                setSelectionMode(false);
                setSelectedMessageIds([]);
                setForwardingMessage(msg);
              }}
              className="flex h-9 w-9 items-center justify-center rounded-full text-[#54656f] hover:bg-white disabled:opacity-40 dark:text-content-secondary dark:hover:bg-surface-hover"
              aria-label="Forward"
              title="Forward"
            >
              <Forward className="h-5 w-5" />
            </button>
            <button
              type="button"
              disabled={selectedMessageIds.length === 0}
              onClick={() => {
                const selected = selectedMessageIds
                  .map((id) => visibleMessages.find((m) => m.id === id))
                  .filter(Boolean) as ChatMessage[];
                if (!selected.length) return;
                const shouldStar = selected.some((m) => !m.is_starred);
                setSelectionMode(false);
                setSelectedMessageIds([]);
                selected.forEach((msg) => {
                  if (Boolean(msg.is_starred) !== shouldStar) {
                    void handleToggleStar(msg);
                  }
                });
              }}
              className="flex h-9 w-9 items-center justify-center rounded-full text-[#54656f] hover:bg-white disabled:opacity-40 dark:text-content-secondary dark:hover:bg-surface-hover"
              aria-label="Star selected"
              title="Star / unstar"
            >
              <Star className="h-5 w-5" />
            </button>
            <button
              type="button"
              disabled={
                selectedMessageIds.length !== 1 ||
                typeof navigator === "undefined" ||
                typeof navigator.share !== "function"
              }
              onClick={() => {
                const msg = visibleMessages.find((m) => m.id === selectedMessageIds[0]);
                if (!msg) return;
                const text = stripMarkdown((msg.content || "").trim());
                if (!text) {
                  toast.error("Nothing to share");
                  return;
                }
                void navigator.share({ text }).then(
                  () => {
                    setSelectionMode(false);
                    setSelectedMessageIds([]);
                  },
                  () => undefined
                );
              }}
              className="flex h-9 w-9 items-center justify-center rounded-full text-[#54656f] hover:bg-white disabled:opacity-40 dark:text-content-secondary dark:hover:bg-surface-hover"
              aria-label="Share"
              title="Share"
            >
              <Share2 className="h-5 w-5" />
            </button>
            <button
              type="button"
              disabled={selectedMessageIds.length === 0}
              onClick={() => {
                const ids = [...selectedMessageIds];
                setSelectionMode(false);
                setSelectedMessageIds([]);
                ids.forEach((id) => {
                  void handleDelete(id, false);
                });
              }}
              className="flex h-9 w-9 items-center justify-center rounded-full text-[#54656f] hover:bg-white disabled:opacity-40 dark:text-content-secondary dark:hover:bg-surface-hover"
              aria-label="Delete selected"
              title="Delete"
            >
              <Trash2 className="h-5 w-5" />
            </button>
          </div>
        ) : null}

        <form
          id={`chat-composer-${threadId}`}
          onSubmit={handleSend}
          style={
            isPageVariant && keyboardInsetPx > 0
              ? { paddingBottom: `max(0.5rem, ${keyboardInsetPx}px)` }
              : undefined
          }
          className={`chat-composer-themed relative overflow-visible border-t border-[#e9edef] px-2 py-1.5 sm:px-2.5 sm:py-2 dark:border-border ${isPageVariant ? "pb-[max(0.5rem,env(safe-area-inset-bottom))]" : "rounded-bl-2xl rounded-br-2xl"
            } ${messagingBlocked ? "pointer-events-none opacity-60" : ""} ${selectionMode || mediaComposerOpen ? "hidden" : ""}`}
          ref={attachMenuRef}
        >
          <ChatAttachmentMenu
            open={attachmentMenuOpen}
            inputIdPrefix={threadId}
            onFilesSelected={handleFilesSelected}
            onClose={() => setAttachmentMenuOpen(false)}
            onOpenCamera={() => setWebcamOpen(true)}
            onOpenLocation={() => setLocationPickerOpen(true)}
            allowCamera={chatWithParent || parental.canSendImage}
            allowImages={chatWithParent || parental.canSendImage}
            allowVideos={chatWithParent || parental.canSendVideo}
            allowDocuments={chatWithParent || parental.canSendDocuments}
            allowLocation={chatWithParent || parental.canSendText}
          />

          <MssgsStickerPicker
            open={composerPickerOpen}
            activeTab={composerPickerTab}
            onClose={() => setComposerPickerOpen(false)}
            onTabChange={(tab) => {
              setComposerPickerTab(tab);
            }}
            onSelect={(url) => void handleStickerSelect(url)}
            emojiContent={
              <ComposerEmojiPicker
                onEmojiClick={(emojiData) => {
                  composerEditorRef.current?.insertText(emojiData.emoji);
                  composerEditorRef.current?.focus();
                }}
                width={Math.min(400, typeof window !== "undefined" ? window.innerWidth - 24 : 400)}
                height={360}
                searchDisabled
                className="chat-emoji-picker-flat"
                previewConfig={{ showPreview: false }}
              />
            }
          />

          {editingMessage ? (
            <div className="mb-2 flex items-start gap-2 rounded-xl border border-border bg-surface-secondary px-2.5 py-2 border-l-[3px] border-l-[#f97316]">
              <Pencil className="mt-0.5 h-4 w-4 shrink-0 text-[#f97316]" aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-[#f97316]">
                  Editing message
                </div>
                <div className="mt-0.5 truncate text-xs font-medium text-content-tertiary">
                  {editingMessage.is_deleted ? (
                    "This message was deleted"
                  ) : (
                    editingMessage.content?.replace(/\s+/g, " ").trim() || "Media"
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={cancelComposerEdit}
                className="flex-shrink-0 rounded-full p-1 text-content-secondary transition hover:bg-surface-hover hover:text-content"
                aria-label="Discard edit"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : replyingTo ? (
            <div className="mb-2 flex items-start gap-2  border border-r-0 border-y-0 rounded-xl  border-l-[3px] border-l-orange-500 bg-primary-50 px-2.5 py-2 ">
              {getReplyMediaAttachment(replyingTo, "image") ? (
                <span className="relative mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-black/10 text-white">
                  <img
                    src={getReplyMediaAttachment(replyingTo, "image")?.previewUrl || getReplyMediaAttachment(replyingTo, "image")?.url}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute inset-0 flex items-center justify-center bg-black/25">
                    <ImageIcon className="h-4 w-4 drop-shadow" aria-hidden="true" />
                  </span>
                </span>
              ) : getReplyMediaAttachment(replyingTo, "video") ? (
                <span className="relative mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-purple-500/15 text-purple-600 dark:text-purple-300">
                  {getReplyMediaAttachment(replyingTo, "video")?.previewUrl ? (
                    <img
                      src={getReplyMediaAttachment(replyingTo, "video")?.previewUrl}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  ) : null}
                  <span className="absolute inset-0 flex items-center justify-center bg-black/25">
                    <Play className="h-4 w-4 fill-current text-white drop-shadow" aria-hidden="true" />
                  </span>
                </span>
              ) : getDocumentReplyAttachment(replyingTo) ? (
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-300">
                  <FileText className="h-4 w-4" aria-hidden="true" />
                </span>
              ) : ((replyingTo.message_type || "").toLowerCase() === "audio" ||
                  (replyingTo.message_type || "").toLowerCase() === "voice" ||
                  Boolean(replyingTo.attachments?.some((attachment) => isVoiceNoteAttachment(attachment)))) ? (
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-orange-500/15 text-orange-600 dark:text-orange-300">
                  <Mic className="h-4 w-4" aria-hidden="true" />
                </span>
              ) : null}
              <div className="min-w-0 flex-1">
                <div className="mb-0.5 text-[11px] font-semibold uppercase tracking-wide text-orange-600 dark:text-orange-300">
                  Replying to {replyingTo.sender?.name || "Unknown"}
                </div>
                {getReplyMediaAttachment(replyingTo, "image") ? (
                  <div className="flex min-w-0 items-center gap-2 text-sm font-medium text-content-secondary">
                    <ImageIcon className="h-4 w-4 shrink-0 text-orange-500" aria-hidden="true" />
                    <span>Photo</span>
                  </div>
                ) : getReplyMediaAttachment(replyingTo, "video") ? (
                  <div className="flex min-w-0 items-center gap-2 text-sm font-medium text-content-secondary">
                    <Play className="h-4 w-4 shrink-0 fill-current text-purple-500" aria-hidden="true" />
                    <span>Video</span>
                  </div>
                ) : getDocumentReplyAttachment(replyingTo) ? (
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="shrink-0 rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-sky-600 dark:text-sky-300">
                      {fileExtensionLabel(
                        getDocumentReplyAttachment(replyingTo)?.name,
                        getDocumentReplyAttachment(replyingTo)?.mimeType
                      )}
                    </span>
                    <span className="truncate text-sm font-medium text-content-secondary">
                      {getDocumentReplyAttachment(replyingTo)?.name || "Document"}
                    </span>
                  </div>
                ) : ((replyingTo.message_type || "").toLowerCase() === "audio" ||
                  (replyingTo.message_type || "").toLowerCase() === "voice" ||
                  Boolean(replyingTo.attachments?.some((attachment) => isVoiceNoteAttachment(attachment)))) ? (
                  <div className="flex items-center gap-2 text-sm font-medium text-content-secondary">
                    <span className="inline-flex items-end gap-0.5" aria-hidden="true">
                      {[3, 6, 4, 8, 5, 7, 3, 6].map((height, index) => (
                        <span
                          key={index}
                          className="w-0.5 rounded-full bg-orange-500/75"
                          style={{ height: `${height}px` }}
                        />
                      ))}
                    </span>
                    <span>Voice message</span>
                  </div>
                ) : (
                  <div className="truncate text-sm text-content-secondary">
                    {replyingTo.is_deleted
                      ? "This message was deleted"
                      : replyingTo.content}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setReplyingTo(null)}
                className="flex-shrink-0 rounded-full p-1 text-content-secondary transition-colors hover:bg-surface-hover hover:text-content"
                aria-label="Cancel reply"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : null}

          {(voiceRecording || voicePreview) && (
            <div className="mb-2 flex items-center gap-2 rounded-xl bg-surface-secondary px-2.5 py-2 animate-[chatFadeIn_160ms_ease-out] sm:gap-3 sm:px-3 sm:py-2.5">
              {voicePreview ? (
                <button
                  type="button"
                  onClick={toggleVoicePreviewPlayback}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-500 text-white transition hover:bg-[#ea580c]"
                  aria-label={voicePreviewPlaying ? "Pause voice preview" : "Play voice preview"}
                  title={voicePreviewPlaying ? "Pause preview" : "Play preview"}
                >
                  {voicePreviewPlaying ? (
                    <Pause className="h-4 w-4 fill-current" />
                  ) : (
                    <Play className="ml-0.5 h-4 w-4 fill-current" />
                  )}
                </button>
              ) : (
                <span
                  className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-red-500 ${
                    voicePaused ? "" : "animate-[chatRecPulse_1s_ease-in-out_infinite]"
                  }`}
                />
              )}
              <div className="flex min-w-0 flex-1 items-center gap-2 text-content-secondary">
                <div className="flex h-6 min-w-0 flex-1 items-end gap-[2px] overflow-hidden text-[#f97316]/70">
                  {Array.from({ length: 24 }).map((_, i) => (
                    <span
                      key={i}
                      className={`${voiceRecording && !voicePaused ? "chat-wave-bar" : ""} w-[3px] rounded-full bg-current`}
                      style={{
                        height: `${6 + ((i * 5) % 14)}px`,
                        animationDelay: `${(i % 6) * 70}ms`,
                      }}
                    />
                  ))}
                </div>
                <span className="shrink-0 text-xs font-semibold tabular-nums text-content">
                  {formatMediaDuration(
                    voicePreview?.durationSeconds ?? voiceElapsedSec
                  )}
                </span>
              </div>
              <span className="hidden shrink-0 text-[11px] font-medium text-content-tertiary sm:inline">
                {voicePreview
                  ? "Review before sending"
                  : voicePaused
                    ? "Recording paused"
                    : "Recording"}
              </span>
              {voiceRecording && (
                <button
                  type="button"
                  onClick={toggleVoicePause}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-content-secondary transition-colors hover:bg-surface-hover hover:text-content"
                  aria-label={voicePaused ? "Resume voice recording" : "Pause voice recording"}
                  title={voicePaused ? "Resume recording" : "Pause recording"}
                >
                  {voicePaused ? (
                    <Play className="ml-0.5 h-4 w-4 fill-current" />
                  ) : (
                    <Pause className="h-4 w-4 fill-current" />
                  )}
                </button>
              )}
              {voicePreview ? (
                <audio
                  ref={voicePreviewAudioRef}
                  src={voicePreview.url}
                  className="hidden"
                  onPlay={() => setVoicePreviewPlaying(true)}
                  onPause={() => setVoicePreviewPlaying(false)}
                  onEnded={() => setVoicePreviewPlaying(false)}
                />
              ) : null}
              <button
                type="button"
                onClick={cancelVoiceRecording}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-content-secondary transition-colors hover:bg-red-500/10 hover:text-red-600"
                aria-label="Discard voice message"
                title="Discard voice message"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {!voicePreview && !editingMessage ? (
            <PostLinkPreview
              text={stripMarkdown(draft)}
              variant="compact"
              dismissible
              allowPrimarySelect
              debounceMs={400}
              className="mb-2 px-1"
              onStateChange={(state) => {
                composerLinkPreviewRef.current = state;
              }}
            />
          ) : editingMessage ? (
            <PostLinkPreview
              text={stripMarkdown(draft)}
              variant="compact"
              dismissible
              allowPrimarySelect
              debounceMs={400}
              className="mb-2 px-1"
              onStateChange={(state) => {
                composerLinkPreviewRef.current = state;
              }}
            />
          ) : null}

          <div className="flex items-end gap-1.5 sm:gap-2">
            <ChatRichTextEditor
              ref={composerEditorRef}
              value={draft}
              onChange={setDraft}
              onTyping={handleTyping}
              onSubmit={() => {
                const form = document.getElementById(`chat-composer-${threadId}`) as HTMLFormElement | null;
                form?.requestSubmit();
              }}
              onPasteFiles={(files) => void handlePasteFiles(files)}
              disabled={messagingBlocked}
              mentionCandidates={mentionCandidates}
              placeholder={
                messagingBlocked
                  ? blockedByMe
                    ? "Unblock to message"
                    : parentalMessagingBlocked
                      ? "Messaging restricted"
                      : "Messaging unavailable"
                  : !chatWithParent && parental.onlyEmergencyMessaging
                    ? "Emergency message only"
                    : editingMessage
                      ? "Edit message"
                      : "Type a message"
              }
              containerClassName="chat-composer-input-themed relative flex min-w-0 items-end gap-0.5 rounded-[24px] border border-[#e9edef] bg-white py-0.5 pl-1 pr-1.5 transition focus-within:border-[#d1d7db] dark:border-border dark:bg-surface-secondary"
              showToolbar
              leadingSlot={
                <>
                  <button
                    type="button"
                    onClick={() => {
                      if (editingMessage) return;
                      if (!chatWithParent && parental.onlyEmergencyMessaging) {
                        toast.error("Only emergency text messages are allowed.");
                        return;
                      }
                      setComposerPickerOpen(false);
                      setAttachmentMenuOpen((o) => !o);
                    }}
                    disabled={
                      !!editingMessage ||
                      (!chatWithParent &&
                        (parental.onlyEmergencyMessaging ||
                          (!parental.canSendImage &&
                            !parental.canSendVideo &&
                            !parental.canSendDocuments &&
                            !parental.canSendText)))
                    }
                    className={`chat-composer-icon-themed flex h-9 w-9 items-center justify-center rounded-full text-[#54656f] transition hover:bg-[#f0f2f5] disabled:pointer-events-none disabled:opacity-40 dark:text-content-secondary dark:hover:bg-surface-hover ${attachmentMenuOpen ? "text-[#F97316]" : ""
                      }`}
                    aria-label="Attach"
                    aria-expanded={attachmentMenuOpen}
                    title={
                      editingMessage
                        ? "Finish editing before attaching files"
                        : !chatWithParent && parental.onlyEmergencyMessaging
                          ? "Attachments unavailable in emergency mode"
                          : undefined
                    }
                  >
                    <Paperclip className="h-5 w-5" strokeWidth={1.75} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAttachmentMenuOpen(false);
                      if (composerPickerOpen && composerPickerTab === "stickers") {
                        setComposerPickerOpen(false);
                      } else {
                        setComposerPickerTab("stickers");
                        setComposerPickerOpen(true);
                      }
                    }}
                    disabled={
                      !!editingMessage ||
                      messagingBlocked ||
                      (!chatWithParent &&
                        (parental.onlyEmergencyMessaging ||
                          (parental.controlsActive && !parental.canSendText)))
                    }
                    className={`chat-composer-icon-themed flex h-9 w-9 items-center justify-center rounded-full text-[#54656f] transition hover:bg-[#f0f2f5] disabled:pointer-events-none disabled:opacity-40 dark:text-content-secondary dark:hover:bg-surface-hover ${composerPickerOpen && composerPickerTab === "stickers" ? "chat-composer-icon-active text-[#F97316]" : ""
                      }`}
                    aria-label="Stickers"
                    aria-expanded={composerPickerOpen}
                    title="Stickers"
                  >
                    <Sticker className="h-5 w-5" strokeWidth={1.75} />
                  </button>
                </>
              }
            />

            <div className="relative mb-0.5 h-11 w-11 flex-shrink-0 self-end">
              {voicePreview ? (
                <button
                  type="button"
                  onClick={() => void sendVoicePreview()}
                  disabled={isSending || composerSendDisabled}
                  className="absolute inset-0 flex items-center justify-center rounded-full bg-primary-500 text-white transition hover:bg-[#ea580c] active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 animate-[chatFadeIn_140ms_ease-out]"
                  aria-label="Send voice message"
                  title="Send voice message"
                >
                  <Send className="h-[18px] w-[18px]" />
                </button>
              ) : showSendButton ? (
                <button
                  type="submit"
                  disabled={isSending || composerSendDisabled}
                  className="absolute inset-0 flex items-center justify-center rounded-full bg-primary-500 text-white transition hover:bg-[#ea580c] active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 animate-[chatFadeIn_140ms_ease-out]"
                  aria-label={
                    editingMessage ? "Done editing - save changes" : "Send message"
                  }
                >
                  {isSending ? (
                    <svg className="h-5 w-5 animate-spin" viewBox="0 0 24 24" fill="none">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                  ) : (
                    <Send className="h-[18px] w-[18px]" />
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={toggleVoiceRecording}
                  disabled={
                    isSending ||
                    !!editingMessage ||
                    (!chatWithParent && !parental.canSendAudio)
                  }
                  className={`absolute inset-0 flex items-center justify-center rounded-full transition active:scale-95 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-40 animate-[chatFadeIn_140ms_ease-out] ${voiceRecording
                    ? "bg-red-500 text-white hover:bg-red-600"
                    : "bg-transparent text-[#111b21] hover:bg-[#f0f2f5] dark:bg-surface-secondary dark:text-content dark:hover:bg-surface-hover"
                    }`}
                  aria-label={voiceRecording ? "Finish recording and review" : "Voice message"}
                  title={
                    editingMessage
                      ? "Finish editing before sending a voice message"
                      : !chatWithParent && !parental.canSendAudio
                        ? "Audio messages restricted by parent"
                      : voiceRecording
                        ? "Stop recording and review"
                        : "Voice message"
                  }
                >
                  {voiceRecording ? (
                    <Square className="h-4 w-4 fill-current" />
                  ) : (
                    <Mic className="h-6 w-6" strokeWidth={1.75} />
                  )}
                </button>
              )}
            </div>
          </div>
        </form>

        <ChatWebcamCapture
          isOpen={webcamOpen}
          onClose={() => setWebcamOpen(false)}
          onCaptured={handleFilesSelected}
        />

        <ChatLocationPicker
          open={locationPickerOpen}
          onClose={() => setLocationPickerOpen(false)}
          onSelect={(place) => void handleSendLocation(place)}
        />

        <ChatMediaGallery
          threadId={threadId}
          open={showMediaGallery}
          onClose={() => setShowMediaGallery(false)}
          isGroupChat={isGroupThread}
        />

        {infoMessage ? (
          <div
            className="absolute inset-0 z-[95] flex flex-col bg-surface"
            role="dialog"
            aria-modal="true"
            aria-label="Message info"
          >
            <div className="flex shrink-0 items-center gap-2 border-b border-border bg-surface px-2 py-2 text-content">
              <button
                type="button"
                onClick={() => {
                  setInfoMessage(null);
                  setMessageInfo(null);
                  setMessageInfoError(null);
                  setMessageInfoLoading(false);
                  setInfoMediaViewer(null);
                }}
                className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-surface-hover"
                aria-label="Back"
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <CheckCheck className="h-5 w-5 shrink-0 opacity-90" />
                <span className="truncate text-sm font-semibold">Message info</span>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto bg-surface px-3 py-3">
              {messageInfoLoading ? (
                <div className="flex flex-col items-center justify-center gap-2 py-14 text-content-secondary">
                  <Loader2 className="h-7 w-7 animate-spin text-primary-600" />
                  <span className="text-xs">Loading message info…</span>
                </div>
              ) : messageInfoError ? (
                <div className="py-4 text-center text-xs text-red-600">{messageInfoError}</div>
              ) : (
                <>
                  {(() => {
                    const infoAttachments =
                      normalizeMessageInfoAttachments(infoMessage?.attachments) ||
                      [];
                    const apiAttachments = normalizeMessageInfoAttachments(
                      messageInfo?.attachments
                    );
                    const attachments =
                      infoAttachments.length > 0 ? infoAttachments : apiAttachments;
                    const caption = (
                      messageInfo?.content ??
                      infoMessage?.content ??
                      ""
                    ).trim();
                    const hasMedia = attachments.length > 0;

                    return (
                      <div className="mb-4 rounded-xl border border-border bg-surface p-3">
                        <div className="mb-1 text-[11px] font-semibold text-content-secondary">
                          Message
                        </div>
                        <div className="mb-2 flex justify-end">
                          <div
                            className={`max-w-[min(100%,320px)] overflow-hidden rounded-xl rounded-br-sm bg-orange-500 text-sm text-white ${hasMedia ? "p-1.5" : "px-3 py-2"
                              }`}
                          >
                            {hasMedia ? (
                              <MessageAttachments
                                attachments={attachments}
                                isOwnMessage
                                onOpenMedia={(items, index) =>
                                  setInfoMediaViewer({ items, index })
                                }
                              />
                            ) : null}
                            {caption ? (
                              <div
                                className={
                                  hasMedia
                                    ? "whitespace-pre-wrap break-words px-1.5 pb-0.5 pt-1"
                                    : "whitespace-pre-wrap break-words"
                                }
                              >
                                {caption}
                              </div>
                            ) : !hasMedia ? (
                              <span>Media message</span>
                            ) : null}
                            <div
                              className={`mt-1 text-right text-[11px] text-emerald-100 ${hasMedia ? "px-1.5" : ""
                                }`}
                            >
                              {formatMessageInfoTimeLabel(
                                messageInfo?.sent_at || messageInfo?.created_at
                              ) || "--:--"}
                            </div>
                          </div>
                        </div>
                        <div className="space-y-0.5 text-xs text-content-secondary">
                          <div>
                            Sent:{" "}
                            {formatMessageInfoDate(
                              messageInfo?.sent_at || messageInfo?.created_at
                            ) || "-"}
                          </div>
                          <div>Read by: {messageInfo?.read_count ?? 0}</div>
                          <div>Delivered to: {messageInfo?.delivered_count ?? 0}</div>
                        </div>
                      </div>
                    );
                  })()}

                  <div className="mb-4">
                    <div className="mb-2 flex items-center justify-between">
                      <h3 className="text-base font-semibold text-orange-500">Read by</h3>
                      <CheckCheck className="h-4 w-4 text-orange-500" />
                    </div>
                    {(messageInfo?.read_receipts ?? []).length === 0 ? (
                      <div className="rounded-lg border border-border bg-surface px-3 py-2 text-xs text-content-secondary">
                        No reads yet
                      </div>
                    ) : (
                      <div className="overflow-hidden rounded-lg border border-border bg-surface">
                        {(messageInfo?.read_receipts ?? []).map((r) => (
                          <div
                            key={`read-${r.user_id}`}
                            className="flex items-center gap-2 border-b border-border-subtle px-3 py-2 last:border-b-0"
                          >
                            <ReceiptAvatar receipt={r} tone="read" />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-sm font-medium text-content">
                                {receiptDisplayName(r)}
                              </div>
                              <div className="text-xs text-content-secondary">
                                {formatMessageInfoDateLabel(r.read_at)}{" "}
                                {formatMessageInfoTimeLabel(r.read_at)}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <h3 className="text-base font-semibold text-orange-500">Delivered to</h3>
                      <CheckCheck className="h-4 w-4 text-orange-500" />
                    </div>
                    {(messageInfo?.delivered_receipts ?? []).length === 0 ? (
                      <div className="rounded-lg border border-border bg-surface px-3 py-2 text-xs text-content-secondary">
                        Everyone has read this message
                      </div>
                    ) : (
                      <div className="overflow-hidden rounded-lg border border-border bg-surface">
                        {(messageInfo?.delivered_receipts ?? []).map((r) => (
                          <div
                            key={`delivered-${r.user_id}`}
                            className="flex items-center gap-2 border-b border-border-subtle px-3 py-2 last:border-b-0"
                          >
                            <ReceiptAvatar receipt={r} tone="delivered" />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-sm font-medium text-content">
                                {receiptDisplayName(r)}
                              </div>
                              <div className="text-xs text-content-secondary">
                                {formatMessageInfoDateLabel(r.delivered_at)}{" "}
                                {formatMessageInfoTimeLabel(r.delivered_at)}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        ) : null}

        {infoMediaViewer ? (
          <ChatMediaViewer
            open
            items={infoMediaViewer.items}
            initialIndex={infoMediaViewer.index}
            onClose={() => setInfoMediaViewer(null)}
          />
        ) : null}

        {forwardingMessage ? (
          <div
            className="fixed inset-0 z-[10000] flex items-end justify-center bg-black/45 p-0 backdrop-blur-[3px] animate-[chatFadeIn_160ms_ease-out] sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Forward message"
            onClick={cancelForwardPicker}
          >
            <div
              className="flex h-[min(88vh,600px)] w-full max-w-md flex-col overflow-hidden rounded-t-[1.25rem] bg-surface shadow-[0_20px_56px_rgba(11,20,26,0.22)] ring-1 ring-black/[0.04] animate-[chatSheetIn_240ms_cubic-bezier(0.22,1,0.36,1)] dark:ring-white/[0.06] sm:h-[min(560px,85vh)] sm:rounded-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex shrink-0 items-start justify-between gap-3 px-5 pb-1 pt-5">
                <div className="min-w-0 flex-1">
                  <h2 className="text-[17px] font-semibold tracking-tight text-content">
                    Forward message
                  </h2>
                  <p className="mt-1 text-[13px] text-content-secondary">
                    Choose a chat or contact.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={cancelForwardPicker}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-content-tertiary transition-colors hover:bg-surface-hover hover:text-content"
                  aria-label="Close"
                >
                  <X className="h-5 w-5" aria-hidden />
                </button>
              </div>

              <div className="shrink-0 px-5 pb-3 pt-2">
                <input
                  type="search"
                  value={forwardSearch}
                  onChange={(e) => setForwardSearch(e.target.value)}
                  placeholder="Search contacts…"
                  className="w-full rounded-xl border border-border/80 bg-surface-secondary px-3.5 py-2.5 text-sm text-content placeholder:text-content-tertiary outline-none transition focus:border-border focus:bg-surface focus:ring-0"
                  autoComplete="off"
                />
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto">
                {filteredForwardThreads.length === 0 &&
                  filteredForwardContacts.length === 0 ? (
                  <div className="px-6 py-12 text-center text-sm text-content-secondary">
                    {forwardSearchLower
                      ? "No contacts or chats match your search."
                      : "No other chats yet. Add contacts below will start a new chat when you forward."}
                  </div>
                ) : null}

                {filteredForwardThreads.length > 0 ? (
                  <div className="pb-2">
                    <p className="sticky top-0 z-[1] bg-surface/95 px-5 py-2 text-[12px] font-medium uppercase tracking-wide text-content-tertiary backdrop-blur-sm">
                      Recent chats
                    </p>
                    <ul className="divide-y divide-border-subtle">
                      {filteredForwardThreads.map((t) => {
                        const otherParticipants = t.participants.filter(
                          (p: ChatParticipant) => p.id !== currentUser?.id
                        );
                        const primary =
                          otherParticipants[0] ?? t.participants[0];
                        const isGroup =
                          t.type === "group" ||
                          Boolean(t.group_id) ||
                          otherParticipants.length > 1;
                        const label =
                          isGroup && t.name
                            ? t.name
                            : primary?.name || t.name || "Chat";
                        const avatarUrl =
                          isGroup && t.banner_url
                            ? t.banner_url
                            : primary?.avatarUrl;
                        const subtitle =
                          t.last_message_preview?.trim() ||
                          (isGroup
                            ? `${otherParticipants.length} participants`
                            : "Tap to forward");

                        return (
                          <li key={t.id}>
                            <button
                              type="button"
                              onClick={() => void sendForwardedToThread(t.id)}
                              disabled={isSending}
                              className="flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left transition hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <div className="relative h-12 w-12 shrink-0">
                                {avatarUrl ? (
                                  <img
                                    src={avatarUrl}
                                    alt=""
                                    className="h-12 w-12 rounded-full object-cover"
                                  />
                                ) : (
                                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-tertiary text-lg font-semibold text-content-secondary">
                                    {label.charAt(0).toUpperCase()}
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="truncate font-medium text-content">
                                  {label}
                                </p>
                                <p className="truncate text-sm text-content-secondary">
                                  {subtitle}
                                </p>
                              </div>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : null}

                {filteredForwardContacts.length > 0 ? (
                  <div className="pb-4">
                    <p className="sticky top-0 z-[1] bg-surface/95 px-5 py-2 text-[12px] font-medium uppercase tracking-wide text-content-tertiary backdrop-blur-sm">
                      Contacts
                    </p>
                    <ul className="divide-y divide-border-subtle">
                      {filteredForwardContacts.map((m) => {
                        const presence = formatContactPresenceLine(
                          m.status ?? null,
                          m.last_seen ?? null
                        );
                        return (
                          <li key={m.id}>
                            <button
                              type="button"
                              onClick={() => void forwardToMember(m)}
                              disabled={isSending}
                              className="flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left transition hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <div className="relative h-12 w-12 shrink-0">
                                {m.avatar_url ? (
                                  <img
                                    src={m.avatar_url}
                                    alt=""
                                    className="h-12 w-12 rounded-full object-cover"
                                  />
                                ) : (
                                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-tertiary text-lg font-semibold text-content-secondary">
                                    {m.name.charAt(0).toUpperCase()}
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="truncate font-medium text-content">
                                  {m.name}
                                </p>
                                <p className="truncate text-sm text-content-secondary">
                                  {m.username
                                    ? `@${m.username}`
                                    : presence || "New chat"}
                                </p>
                              </div>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}

        <ChatThemeScreen
          isOpen={showChatThemePanel}
          onClose={() => setShowChatThemePanel(false)}
        />
      </div>

      {isGroupThread ? (
        <>
          <GroupInfoDrawer
            open={showParticipantsList}
            threadId={threadId}
            threadName={displayThreadName}
            bannerUrl={groupBannerUrl || null}
            currentUserId={currentUser?.id}
            variant={isPageVariant ? "page" : "dock"}
            leavingGroup={leavingGroup}
            onClose={() => {
              setShowParticipantsList(false);
              setMemberMenuId(null);
            }}
            onVoiceCall={() => void handleStartCall("audio")}
            onVideoCall={() => void handleStartCall("video")}
            onOpenMediaGallery={() => {
              setShowParticipantsList(false);
              setShowMediaGallery(true);
            }}
            onLeaveGroup={() => void handleLeaveGroup()}
            onMetaUpdated={(meta) => {
              setThreadMetaOverride((prev) => ({ ...(prev || {}), ...meta }));
            }}
          />
          <AddChatGroupMembersModal
            open={showAddMembersModal}
            threadId={threadId}
            existingMemberIds={
              groupInfoMembers.length > 0
                ? groupInfoMembers.map((m) => m.id)
                : (thread?.participants || [])
                    .map((p) => p.id)
                    .filter(Boolean)
                    .map(String)
            }
            onClose={() => setShowAddMembersModal(false)}
            onAdded={(addedUserIds) => {
              if (addedUserIds.length === 0) return;
              setGroupInfoMembers((prev) => {
                const existing = new Set(prev.map((m) => m.id));
                const next = [...prev];
                for (const id of addedUserIds) {
                  if (existing.has(id)) continue;
                  const fromThread = thread?.participants?.find((p) =>
                    chatUserIdsEqual(p.id, id)
                  );
                  next.push({
                    id,
                    name: fromThread?.name || "Member",
                    avatarUrl: fromThread?.avatarUrl || undefined,
                    role: "member",
                  });
                }
                return next;
              });
            }}
          />
        </>
      ) : null}
      {!isGroupThread && !isSelfChat && !isMarketplaceThread ? (
        <UserInfoDrawer
          open={showUserInfo}
          threadId={threadId}
          contact={
            primaryParticipant
              ? {
                  id: primaryParticipant.id,
                  name: primaryParticipant.name || displayThreadName,
                  avatarUrl: primaryParticipant.avatarUrl,
                  storyId: primaryParticipant.storyId,
                }
              : null
          }
          currentUserId={currentUser?.id}
          presence={directSubtitle}
          variant={isPageVariant ? "page" : "dock"}
          canStartAudioCall={canStartAudioCall && !messagingBlocked}
          canStartVideoCall={canStartVideoCall && !messagingBlocked}
          canBlockContact={canBlockContact}
          canReport={Boolean(reportableUserId)}
          isBlocked={Boolean(thread?.is_block)}
          isLocked={Boolean(thread?.is_locked)}
          onClose={() => setShowUserInfo(false)}
          onVoiceCall={() => {
            setShowUserInfo(false);
            void handleStartCall("audio");
          }}
          onVideoCall={() => {
            setShowUserInfo(false);
            void handleStartCall("video");
          }}
          onOpenMediaGallery={() => {
            setShowUserInfo(false);
            setShowMediaGallery(true);
          }}
          onOpenProfile={(userId) => {
            setShowUserInfo(false);
            const profileId = userId || peerProfileRouteSegment;
            if (profileId) {
              router.push(`/user/${encodeURIComponent(profileId)}`);
            }
          }}
          onOpenStory={() => {
            if (!primaryParticipant?.id || !primaryParticipant?.storyId) return;
            setStoryViewer({
              userId: primaryParticipant.id,
              storyId: primaryParticipant.storyId,
            });
          }}
          onOpenMessage={(messageId) => {
            void scrollToMessage(messageId);
          }}
          onDeleteChat={() => {
            void handleDeleteChatFromMenu();
          }}
          onToggleBlock={() => {
            void handleBlockToggle();
          }}
          onReport={() => {
            setShowUserInfo(false);
            setShowReportUserModal(true);
          }}
          onSaveChatHistory={() => {
            setShowUserInfo(false);
            setShowExportModal(true);
          }}
          onOrganizeInList={() => {
            setShowUserInfo(false);
            setShowListsModal(true);
          }}
          onToggleLock={() => {
            void handleLockToggle();
          }}
          onChangePin={() => {
            setShowUserInfo(false);
            void changePin(threadId, thread?.name || undefined).then((ok) => {
              if (ok) toast.success("Chat lock PIN updated");
            });
          }}
        />
      ) : null}

      {reportableUserId ? (
        <ReportChatUserModal
          threadId={threadId}
          reportedUserId={reportableUserId}
          userName={displayThreadName}
          messageSnapshot={reportMessageSnapshot}
          isOpen={showReportUserModal}
          onClose={() => setShowReportUserModal(false)}
        />
      ) : null}

      <PinDurationModal
        isOpen={Boolean(pinDurationMessage)}
        saving={pinDurationSaving}
        onClose={() => {
          if (!pinDurationSaving) setPinDurationMessage(null);
        }}
        onConfirm={async (durationSec) => {
          if (!pinDurationMessage) return;
          setPinDurationSaving(true);
          try {
            await applyPinChange(pinDurationMessage, true, durationSec);
            setPinDurationMessage(null);
          } catch {
            /* toast handled in applyPinChange */
          } finally {
            setPinDurationSaving(false);
          }
        }}
      />

      <DisappearingMessagesModal
        isOpen={showDisappearingModal}
        currentDurationSec={thread?.disappearing_duration_sec ?? null}
        saving={savingDisappearing}
        onClose={() => {
          if (!savingDisappearing) setShowDisappearingModal(false);
        }}
        onSelect={async (durationSec: DisappearingDurationSec) => {
          setSavingDisappearing(true);
          try {
            await setThreadDisappearingDuration(threadId, durationSec);
            toast.success(
              durationSec
                ? `Auto-delete timer: ${disappearingDurationLabel(durationSec)}`
                : "Auto-delete timer turned off"
            );
            setShowDisappearingModal(false);
          } catch {
            toast.error("Could not update auto-delete timer");
          } finally {
            setSavingDisappearing(false);
          }
        }}
      />

      <MuteNotificationsModal
        isOpen={showMuteModal}
        mutedUntil={thread?.muted_until}
        onClose={() => setShowMuteModal(false)}
        onMute={async (duration) => {
          try {
            await setThreadMuted(threadId, true, duration);
            toast.success("Notifications muted");
            setShowMuteModal(false);
          } catch {
            toast.error("Could not mute notifications");
          }
        }}
        onUnmute={async () => {
          try {
            await setThreadMuted(threadId, false);
            toast.success("Notifications unmuted");
            setShowMuteModal(false);
          } catch {
            toast.error("Could not unmute");
          }
        }}
      />

      <ChatListsModal
        isOpen={showListsModal}
        threadId={threadId}
        onClose={() => setShowListsModal(false)}
      />

      <ExportChatModal
        isOpen={showExportModal}
        exporting={exportingChat}
        onClose={() => {
          if (!exportingChat) setShowExportModal(false);
        }}
        onExport={async (includeMedia) => {
          if (!currentUser?.id) return;
          setExportingChat(true);
          try {
            const text = buildChatExportText(visibleMessages, {
              includeMedia,
              threadName: displayThreadName,
              currentUserId: currentUser.id,
            });
            const safeName = displayThreadName
              .replace(/[^\w\-]+/g, "_")
              .slice(0, 40) || "chat";
            const result = await downloadOrShareTextFile({
              filename: `cribstalk_${safeName}.txt`,
              text,
              title: `CribsTalk - ${displayThreadName}`,
            });
            toast.success(result === "shared" ? "Export shared" : "Export downloaded");
            setShowExportModal(false);
          } catch (err) {
            if (
              err &&
              typeof err === "object" &&
              "name" in err &&
              (err as { name: string }).name === "AbortError"
            ) {
              return;
            }
            toast.error("Could not export chat");
          } finally {
            setExportingChat(false);
          }
        }}
      />

      <ScheduleCallModal
        isOpen={showScheduleCallModal}
        editCall={editingScheduledCall}
        onClose={() => {
          setShowScheduleCallModal(false);
          setEditingScheduledCall(null);
        }}
        onSchedule={async (input) => {
          try {
            await apiClient.post(`/api/chat/threads/${threadId}/scheduled-calls`, input);
            toast.success("Call scheduled");
            setShowScheduleCallModal(false);
            setEditingScheduledCall(null);
            void refreshScheduledCalls();
          } catch (e: unknown) {
            const msg =
              e && typeof e === "object" && "message" in e
                ? String((e as { message: string }).message)
                : "Could not schedule call";
            toast.error(msg);
          }
        }}
        onUpdate={async (id, input) => {
          try {
            await apiClient.patch(`/api/chat/threads/${threadId}/scheduled-calls`, {
              id,
              ...input,
            });
            toast.success("Schedule updated");
            setShowScheduleCallModal(false);
            setEditingScheduledCall(null);
            void refreshScheduledCalls();
            setShowViewScheduleModal(true);
          } catch (e: unknown) {
            const msg =
              e && typeof e === "object" && "message" in e
                ? String((e as { message: string }).message)
                : "Could not update schedule";
            toast.error(msg);
          }
        }}
      />

      <ViewScheduleModal
        isOpen={showViewScheduleModal}
        threadId={threadId}
        currentUserId={currentUserId}
        focusScheduledCallId={focusScheduledCallId}
        onClose={() => {
          setShowViewScheduleModal(false);
          setFocusScheduledCallId(null);
        }}
        onEdit={(call) => {
          setShowViewScheduleModal(false);
          setEditingScheduledCall(call);
          setShowScheduleCallModal(true);
        }}
      />

      <RecallCallDialog
        isOpen={showRecallCallDialog}
        canStartAudioCall={canStartAudioCall && !messagingBlocked}
        canStartVideoCall={canStartVideoCall && !messagingBlocked}
        onClose={() => setShowRecallCallDialog(false)}
        onSelectCallType={(type) => {
          setShowRecallCallDialog(false);
          void handleStartCall(type);
        }}
      />

      <SendCallLinkModal
        isOpen={showCallLinkModal}
        threadId={threadId}
        onClose={() => setShowCallLinkModal(false)}
        onSendInChat={async (url, callType) => {
          try {
            await sendMessage(
              threadId,
              `Join my ${callType} call: ${url}`
            );
            toast.success("Call link sent");
            setShowCallLinkModal(false);
          } catch {
            toast.error("Could not send call link");
          }
        }}
      />

      <ChatActionConfirmationDialog
        action={pendingChatAction}
        contactName={displayThreadName}
        onCancel={() => setPendingChatAction(null)}
        onConfirm={handleConfirmChatAction}
      />

      {dialog}
      <UserStoryViewerModal
        userId={storyViewer?.userId ?? null}
        currentUserId={currentUser?.id}
        storyId={storyViewer?.storyId}
        onClose={() => setStoryViewer(null)}
      />
    </div>
  );
};

export default ChatWindow;
