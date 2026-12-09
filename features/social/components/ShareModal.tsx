import React, { useState, useEffect, useRef, useCallback } from "react";
import Image from "next/image";
import Portal from "@/shared/components/ui/Portal";
import { useAuth } from "@/contexts/AuthContext";
import { useProfile } from "@/shared/hooks/useProfile";
import { useProductionChat } from "@/contexts/ProductionChatContext";
import { friendRequestService } from "@/features/social/services/friendRequestService";
import { apiClient } from "@/lib/api-client";
import {
  X,
  Users,
  Link2,
  ChevronLeft,
  ChevronRight,
} from '@/shared/icons';
import toast from "react-hot-toast";
import UserAvatar from "@/shared/components/ui/UserAvatar";

export interface ShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  postUrl: string;
  postId: string;
  sharePreviewText?: string;
  shareContentType?: "post" | "group_post" | "reel";
  /** Optional callback fired whenever a share action succeeds, with the destination platform. */
  onShared?: (platform: string, context?: { groupId?: string }) => void;
}

const FB_BLUE = "#F97316";
const MAX_SHARE_GROUPS = 5;

interface ShareGroup {
  id: string;
  name: string;
  avatar_url?: string | null;
  member_count?: number;
}

type GroupShareResult =
  | { group: ShareGroup; succeeded: true }
  | { group: ShareGroup; succeeded: false; error: unknown };

type ShareToOption = {
  name: string;
  icon: React.ReactNode;
  action: () => void;
};

const buildShareText = (caption: string, url: string) => {
  const trimmed = caption.trim();
  return trimmed ? `${trimmed}\n${url}` : url;
};

const buildWhatsAppShareText = (
  caption: string,
  previewText: string | undefined,
  url: string
) => {
  const preview = (previewText || "").replace(/\s+/g, " ").trim();
  const excerpt =
    preview.length > 240 ? `${preview.slice(0, 237).trimEnd()}…` : preview;
  return [
    caption.trim(),
    excerpt ? `CribsTalk post:\n${excerpt}` : "Check out this post on CribsTalk.",
    url,
  ]
    .filter(Boolean)
    .join("\n\n");
};

function isLoopbackHost(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1" ||
    hostname.endsWith(".localhost")
  );
}

function getPublicShareOrigin(): string {
  const candidates = [
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    typeof window !== "undefined" ? window.location.origin : undefined,
  ];

  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const url = new URL(candidate);
      if (!isLoopbackHost(url.hostname)) return url.origin;
    } catch {
      continue;
    }
  }

  return "https://cribstalk.com";
}

const buildShareToOptions = (
  fullUrl: string,
  caption: string,
  previewText: string | undefined,
  onCopy: () => void,
  onOpenGroups: () => void,
  onShared?: (platform: string) => void
): ShareToOption[] => [
  {
    name: "Copy Link",
    icon: <Link2 className="w-5 h-5 text-gray-700" />,
    action: onCopy,
  },
  {
    name: "WhatsApp",
    icon: (
      <Image
        src="/assets/icons/whatsapp_icon.svg"
        alt=""
        width={20}
        height={20}
        className="h-5 w-5"
      />
    ),
    action: () => {
      onShared?.("whatsapp");
      window.open(
        `https://wa.me/?text=${encodeURIComponent(
          buildWhatsAppShareText(caption, previewText, fullUrl)
        )}`,
        "_blank",
        "noopener,noreferrer"
      );
    },
  },
  {
    name: "Groups",
    icon: <Users className="w-5 h-5 text-gray-700" />,
    action: onOpenGroups,
  },
];

const MemberAvatar: React.FC<{
  name: string;
  avatarUrl?: string;
  selected: boolean;
  onClick: () => void;
}> = ({ name, avatarUrl, selected, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="flex w-[72px] shrink-0 flex-col items-center gap-1.5 focus:outline-none"
    aria-pressed={selected}
  >
    <div
      className={`relative rounded-full p-0.5 transition-colors ${
        selected ? "ring-2 ring-[#F97316] ring-offset-1" : ""
      }`}
    >
      <div className="h-12 w-12">
        <UserAvatar name={name} imageUrl={avatarUrl} className="h-full w-full" />
      </div>
      {selected && (
        <span className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#F97316] text-[10px] font-bold text-white">
          ✓
        </span>
      )}
    </div>
    <span className="w-full truncate px-0.5 text-center text-xs text-gray-800">
      {name}
    </span>
  </button>
);

const ShareModal: React.FC<ShareModalProps> = ({
  isOpen,
  onClose,
  postUrl,
  postId,
  sharePreviewText,
  shareContentType = "post",
  onShared,
}) => {
  const { user } = useAuth();
  const { profile } = useProfile();
  const {
    currentUser: chatUser,
    startChatWithMembers,
    sendMessage: sendChatMessage,
  } = useProductionChat();
  const [friends, setFriends] = useState<Array<{ id: string; name: string; avatar_url?: string }>>([]);
  const [friendsLoading, setFriendsLoading] = useState(false);
  const [groups, setGroups] = useState<ShareGroup[]>([]);
  const [groupsLoading, setGroupsLoading] = useState(false);
  const [groupsError, setGroupsError] = useState<string | null>(null);
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [showGroupPicker, setShowGroupPicker] = useState(false);
  const [sharingToGroup, setSharingToGroup] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState(false);
  const membersScrollRef = useRef<HTMLDivElement>(null);
  const [memberScrollState, setMemberScrollState] = useState({
    canScrollLeft: false,
    canScrollRight: false,
  });

  const displayName =
    profile?.full_name?.trim() ||
    user?.user_metadata?.full_name?.trim() ||
    user?.email?.split("@")[0] ||
    "You";
  const avatarUrl =
    profile?.avatar_url || user?.user_metadata?.avatar_url || undefined;

  const fullUrl = (() => {
    const targetUrl = postUrl || `/post/${postId}`;
    const currentOrigin =
      typeof window !== "undefined" ? window.location.origin : getPublicShareOrigin();
    const url = new URL(targetUrl, currentOrigin);
    if (isLoopbackHost(url.hostname)) {
      return new URL(`${url.pathname}${url.search}${url.hash}`, getPublicShareOrigin()).toString();
    }
    return url.toString();
  })();

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setFriendsLoading(true);
    void friendRequestService.getFriends().then((friendList) => {
      if (!active) return;
      setFriends(
        friendList.map((friend) => ({
          id: friend.id,
          name: friend.full_name || friend.username,
          avatar_url: friend.avatar_url,
        }))
      );
    }).finally(() => {
      if (active) setFriendsLoading(false);
    });

    return () => {
      active = false;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const original = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = original;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      setSelected([]);
      setMessage("");
      setCopied(false);
      setShowGroupPicker(false);
      setSelectedGroupIds([]);
    }
  }, [isOpen]);

  const handleSelect = useCallback((id: string) => {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  }, []);

  const handleSendToSelected = async () => {
    if (selected.length === 0) return;
    if (!chatUser) {
      toast.error("Chat is not ready. Please try again.");
      return;
    }

    setSending(true);
    try {
      const selectedFriends = friends.filter((friend) => selected.includes(friend.id));
      const content = buildShareText(message, fullUrl);
      const results = await Promise.all(
        selectedFriends.map(async (friend) => {
          const participant = {
            id: friend.id,
            name: friend.name,
            avatarUrl: friend.avatar_url,
          };
          const threadId = await startChatWithMembers([participant], {
            participant_ids: [friend.id],
            type: "direct",
            openInDock: false,
          });
          if (!threadId) return false;

          return sendChatMessage(threadId, content, {
            content,
            message_type: "text",
            metadata: {
              post_id: postId,
              post_url: fullUrl,
            },
          });
        })
      );
      const sentCount = results.filter(Boolean).length;
      if (sentCount === 0) {
        toast.error("Could not share the post in chat.");
        return;
      }

      onShared?.("friends");
      toast.success(
        sentCount === selectedFriends.length
          ? `Shared with ${sentCount} friend${sentCount === 1 ? "" : "s"} in chat`
          : `Shared with ${sentCount} of ${selectedFriends.length} friends`
      );
      setSelected([]);
      setMessage("");
      onClose();
    } catch (error) {
      console.error("Error sharing post with friends:", error);
      toast.error("Could not share the post in chat.");
    } finally {
      setSending(false);
    }
  };

  const loadGroups = async () => {
    setGroupsLoading(true);
    setGroupsError(null);
    try {
      const nextGroups: ShareGroup[] = [];
      let page = 0;
      let hasMore = true;

      while (hasMore) {
        const response = await apiClient.get<{
          data: ShareGroup[];
          hasMore?: boolean;
        }>("/api/groups/mine", { page, limit: 50 });
        const pageGroups = response.data || [];
        nextGroups.push(...pageGroups);
        hasMore = Boolean(response.hasMore) && pageGroups.length > 0;
        page += 1;
      }

      setGroups(nextGroups);
    } catch (error) {
      console.error("Error loading groups for sharing:", error);
      setGroupsError("Could not load your groups. Try again.");
    } finally {
      setGroupsLoading(false);
    }
  };

  const handleOpenGroups = () => {
    setShowGroupPicker(true);
    setSelectedGroupIds([]);
    void loadGroups();
  };

  const toggleGroupSelection = (groupId: string) => {
    if (selectedGroupIds.includes(groupId)) {
      setSelectedGroupIds((selectedIds) =>
        selectedIds.filter((selectedId) => selectedId !== groupId)
      );
      return;
    }

    if (selectedGroupIds.length >= MAX_SHARE_GROUPS) {
      toast.error(`You can share with up to ${MAX_SHARE_GROUPS} groups at a time.`);
      return;
    }

    setSelectedGroupIds((selectedIds) => [...selectedIds, groupId]);
  };

  const handleShareToGroup = async () => {
    const selectedGroups = groups.filter((group) => selectedGroupIds.includes(group.id));
    if (selectedGroups.length === 0) return;

    setSharingToGroup(true);
    try {
      const sharePayload =
        shareContentType === "reel"
          ? {
              title: "Shared a post",
              content: buildShareText(message, fullUrl),
              post_type: "discussion",
            }
          : {
              title: "",
              content: message.trim(),
              post_type: "discussion",
              ...(shareContentType === "group_post"
                ? { shared_group_post_id: postId }
                : { shared_post_id: postId }),
            };

      const results: GroupShareResult[] = await Promise.all(
        selectedGroups.map(async (group) => {
          try {
            await apiClient.post(`/api/groups/${group.id}/posts`, sharePayload);
            return { group, succeeded: true as const };
          } catch (error) {
            return { group, succeeded: false as const, error };
          }
        })
      );
      const succeededCount = results.filter((result) => result.succeeded).length;
      const failedResults = results.filter(
        (result): result is Extract<GroupShareResult, { succeeded: false }> =>
          !result.succeeded
      );

      if (failedResults.length > 0) {
        console.error(
          "Could not share post to some groups:",
          failedResults.map(({ group, error }) => ({ group: group.name, error }))
        );
      }
      if (succeededCount === 0) {
        toast.error("Could not share the post to the selected groups.");
        return;
      }

      onShared?.("group");
      if (failedResults.length > 0) {
        toast.error(
          `Shared to ${succeededCount} of ${selectedGroups.length} groups. Some shares failed.`
        );
      } else {
        toast.success(
          `Shared to ${succeededCount} group${succeededCount === 1 ? "" : "s"}`
        );
      }
      setSelectedGroupIds([]);
      setShowGroupPicker(false);
      onClose();
    } catch (error) {
      console.error("Error sharing post to group:", error);
      const errorMessage =
        error instanceof Error ? error.message : "Could not share post to group.";
      toast.error(errorMessage);
    } finally {
      setSharingToGroup(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(fullUrl);
      onShared?.("copy");
      setCopied(true);
      toast.success("Link copied");
      setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      console.error("Error copying share link:", error);
      toast.error("Could not copy link.");
    }
  };

  const updateMemberScrollState = useCallback(() => {
    const el = membersScrollRef.current;
    if (!el) return;
    setMemberScrollState({
      canScrollLeft: el.scrollLeft > 1,
      canScrollRight: el.scrollLeft + el.clientWidth < el.scrollWidth - 1,
    });
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setMemberScrollState({ canScrollLeft: false, canScrollRight: false });
      return;
    }

    const el = membersScrollRef.current;
    if (!el) return;

    const update = () => updateMemberScrollState();
    const frame = window.requestAnimationFrame(update);
    el.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    const resizeObserver = new ResizeObserver(update);
    resizeObserver.observe(el);

    return () => {
      window.cancelAnimationFrame(frame);
      el.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      resizeObserver.disconnect();
    };
  }, [isOpen, friends.length, updateMemberScrollState]);

  const scrollMembers = (direction: "left" | "right") => {
    const el = membersScrollRef.current;
    if (!el) return;
    el.scrollBy({
      left: direction === "right" ? el.clientWidth * 0.8 : -el.clientWidth * 0.8,
      behavior: "smooth",
    });
  };

  if (!isOpen) return null;

  const shareOptions = buildShareToOptions(
    fullUrl,
    message,
    sharePreviewText,
    handleCopy,
    handleOpenGroups,
    onShared
  );

  return (
    <Portal>
      <div
        className="fixed inset-0 z-[1000] bg-black/40"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className="fixed inset-0 z-[1001] flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
        aria-label="Share"
      >
        <div
          className="relative w-full max-w-[500px] overflow-hidden rounded-xl bg-white shadow-[0_12px_28px_rgba(0,0,0,0.2)]"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="relative flex items-center justify-between border-b border-gray-200  px-4 py-3">
            <h2 className="text-xl font-bold text-content">Share</h2>
            <button
              type="button"
              onClick={onClose}
              className="text-content hover:text-gray-700 focus:outline-none"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Compose */}
          <div className="px-4 py-3">
            <div className="flex gap-3">
              <UserAvatar name={displayName} imageUrl={avatarUrl} className="h-10 w-10 text-sm" />
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold text-gray-900">
                  {displayName}
                </p>
              {profile?.username && (
                <p className="text-xs text-gray-500">@{profile?.username}</p>
              )}
              </div>
            </div>

            <div className="relative mt-3">
              <textarea
                rows={3}
                className="w-full resize-none border-0 bg-transparent text-[15px] text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-0"
                placeholder="Say something about this..."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />

            </div>

           
          </div>

          <div className="border-t border-gray-200" />

          {/* Send to friends */}
          <div className="px-4 py-3">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-[17px] font-bold text-gray-900">
                Send to Friends
              </h3>
              {selected.length > 0 && (
                <button
                  type="button"
                  onClick={handleSendToSelected}
                  disabled={sending}
                  className="text-sm font-semibold disabled:opacity-50"
                  style={{ color: FB_BLUE }}
                >
                  {sending ? "Sending..." : `Send (${selected.length})`}
                </button>
              )}
            </div>

            <div className="relative flex items-center">
              <div
                ref={membersScrollRef}
                className="flex flex-1 gap-2 overflow-x-auto scrollbar-hide py-1 "
                style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
              >
                {friendsLoading ? (
                  <p className="py-2 text-sm text-gray-500">Loading friends…</p>
                ) : friends.length === 0 ? (
                  <p className="py-2 text-sm text-gray-500">No friends found.</p>
                ) : (
                  friends.map((m) => (
                    <MemberAvatar
                      key={m.id}
                      name={m.name}
                      avatarUrl={m.avatar_url}
                      selected={selected.includes(m.id)}
                      onClick={() => handleSelect(m.id)}
                    />
                  ))
                )}
              </div>
              {memberScrollState.canScrollLeft && (
                <button
                  type="button"
                  onClick={() => scrollMembers("left")}
                  className="absolute top-3 left-0 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-gray-200 bg-white shadow-sm transition-colors hover:bg-gray-50"
                  aria-label="Scroll members left"
                >
                  <ChevronLeft className="h-5 w-5 text-gray-700" />
                </button>
              )}
              {memberScrollState.canScrollRight && (
                <button
                  type="button"
                  onClick={() => scrollMembers("right")}
                  className="absolute top-3 right-0 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-gray-200 bg-white shadow-sm transition-colors hover:bg-gray-50"
                  aria-label="Scroll members right"
                >
                  <ChevronRight className="h-5 w-5 text-gray-700" />
                </button>
              )}
            </div>
          </div>

          <div className="border-t border-gray-200" />

          {/* Share to */}
          <div className="px-4 py-3">
            <h3 className="mb-2 text-xs font-semibold text-gray-700">Share to</h3>
            <div className="grid grid-cols-3 gap-2">
              {shareOptions.map((option) => (
                <button
                  key={option.name}
                  type="button"
                  onClick={option.action}
                  className={`inline-flex h-10 min-w-0 items-center justify-center gap-2 rounded-lg border px-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${
                    option.name === "WhatsApp"
                      ? "border-green-200 bg-green-50 text-green-700 hover:bg-green-100 focus-visible:ring-green-500"
                      : "border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100 focus-visible:ring-gray-400"
                  }`}
                >
                  {option.name === "Copy Link" && copied ? (
                    <span className="shrink-0 text-sm leading-none" aria-hidden="true">✓</span>
                  ) : (
                    option.icon
                  )}
                  <span className="truncate">
                    {option.name === "Copy Link" && copied ? "Copied!" : option.name}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {showGroupPicker && (
        <>
          <div
            className="fixed inset-0 z-[1010] bg-black/50"
            onClick={() => !sharingToGroup && setShowGroupPicker(false)}
            aria-hidden="true"
          />
          <div
            className="fixed inset-0 z-[1011] flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Share post to groups"
            onClick={(event) => event.stopPropagation()}
          >
            <section className="w-full max-w-md overflow-hidden rounded-xl bg-white shadow-xl">
              <header className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
                <h3 className="text-lg font-bold text-content">Share to groups</h3>
                <button
                  type="button"
                  onClick={() => setShowGroupPicker(false)}
                  disabled={sharingToGroup}
                  className="rounded-full p-1 text-content-secondary hover:bg-gray-100 disabled:opacity-50"
                  aria-label="Close group selector"
                >
                  <X className="h-5 w-5" />
                </button>
              </header>

              <div className="max-h-[55vh] min-h-28 overflow-y-auto p-3">
                {groupsLoading ? (
                  <p className="py-8 text-center text-sm text-content-secondary">
                    Loading groups…
                  </p>
                ) : groupsError ? (
                  <div className="py-6 text-center">
                    <p className="text-sm text-red-600">{groupsError}</p>
                    <button
                      type="button"
                      onClick={() => void loadGroups()}
                      className="mt-3 text-sm font-semibold text-primary-600 hover:underline"
                    >
                      Try again
                    </button>
                  </div>
                ) : groups.length === 0 ? (
                  <p className="py-8 text-center text-sm text-content-secondary">
                    You haven’t joined any groups yet.
                  </p>
                ) : (
                  <div>
                    <p className="mb-2 px-1 text-xs text-content-secondary">
                      Select up to {MAX_SHARE_GROUPS} groups ({selectedGroupIds.length}/{MAX_SHARE_GROUPS} selected)
                    </p>
                    <div className="space-y-1">
                      {groups.map((group) => {
                        const isSelected = selectedGroupIds.includes(group.id);
                        return (
                          <button
                            key={group.id}
                            type="button"
                            onClick={() => toggleGroupSelection(group.id)}
                            aria-pressed={isSelected}
                            className={`flex w-full items-center gap-3 rounded-lg p-2 text-left transition-colors ${
                              isSelected
                                ? "bg-orange-50 ring-1 ring-orange-400"
                                : "hover:bg-gray-50"
                            }`}
                          >
                            <UserAvatar
                              name={group.name}
                              imageUrl={group.avatar_url}
                              className="h-10 w-10 text-sm"
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-semibold text-gray-900">
                                {group.name}
                              </span>
                              <span className="block text-xs text-gray-500">
                                {group.member_count ?? 0} members
                              </span>
                            </span>
                            <span
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                                isSelected
                                  ? "border-orange-500 bg-orange-500 text-white"
                                  : "border-gray-300"
                              }`}
                              aria-hidden="true"
                            >
                              {isSelected ? "✓" : null}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <footer className="flex justify-end gap-2 border-t border-gray-200 px-4 py-3">
                <button
                  type="button"
                  onClick={() => setShowGroupPicker(false)}
                  disabled={sharingToGroup}
                  className="rounded-lg px-4 py-2 text-sm font-semibold text-content-secondary hover:bg-gray-100 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleShareToGroup}
                  disabled={selectedGroupIds.length === 0 || groupsLoading || sharingToGroup}
                  className="rounded-lg bg-[var(--african-orange)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--african-orange-dark)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {sharingToGroup
                    ? "Sharing…"
                    : selectedGroupIds.length > 0
                      ? `Share to ${selectedGroupIds.length} group${selectedGroupIds.length === 1 ? "" : "s"}`
                      : "Share post"}
                </button>
              </footer>
            </section>
          </div>
        </>
      )}
    </Portal>
  );
};

export default ShareModal;
