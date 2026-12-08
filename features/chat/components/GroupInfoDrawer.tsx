"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { X } from "@/shared/icons";
import { apiClient } from "@/lib/api-client";
import {
  formatChatParticipantRoleLabel,
  isChatAdminRole,
} from "@/lib/chat/chatThreadAdmin";
import { chatUserIdsEqual } from "@/features/chat/services/supabaseMessagingService";
import { fileUploadService } from "@/shared/services/fileUploadService";
import { useConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { toast } from "react-hot-toast";
import AddChatGroupMembersModal from "./AddChatGroupMembersModal";

type GroupMember = {
  id: string;
  name: string;
  avatarUrl?: string;
  role: string;
};

type MediaPreviewItem = {
  id: string;
  url: string;
  thumbnail_url?: string | null;
  kind?: string;
};

interface GroupInfoDrawerProps {
  open: boolean;
  threadId: string;
  threadName: string;
  bannerUrl?: string | null;
  currentUserId?: string;
  /** Page layout: dock beside chat. Dock/popup: overlay. */
  variant?: "page" | "dock";
  leavingGroup?: boolean;
  onClose: () => void;
  onVoiceCall: () => void;
  onVideoCall: () => void;
  onSearchInChat: () => void;
  onOpenMediaGallery: () => void;
  onLeaveGroup: () => void;
  onMetaUpdated?: (meta: {
    name?: string;
    banner_url?: string | null;
  }) => void;
}

export default function GroupInfoDrawer({
  open,
  threadId,
  threadName,
  bannerUrl,
  currentUserId,
  variant = "page",
  leavingGroup = false,
  onClose,
  onVoiceCall,
  onVideoCall,
  onSearchInChat,
  onOpenMediaGallery,
  onLeaveGroup,
  onMetaUpdated,
}: GroupInfoDrawerProps) {
  const router = useRouter();
  const { confirm, dialog } = useConfirmDialog();
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const [view, setView] = useState<"overview" | "members">("overview");
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [mediaPreview, setMediaPreview] = useState<MediaPreviewItem[]>([]);
  const [mediaCount, setMediaCount] = useState(0);
  const [mediaHasMore, setMediaHasMore] = useState(false);
  const [mediaLoading, setMediaLoading] = useState(false);

  const [localName, setLocalName] = useState(threadName);
  const [localBanner, setLocalBanner] = useState(bannerUrl || "");
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(threadName);
  const [savingName, setSavingName] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);

  const [showAddMembers, setShowAddMembers] = useState(false);
  const [memberMenuId, setMemberMenuId] = useState<string | null>(null);
  const [removingMemberId, setRemovingMemberId] = useState<string | null>(null);
  const [updatingRoleUserId, setUpdatingRoleUserId] = useState<string | null>(
    null
  );

  const loadMembers = useCallback(async () => {
    setMembersLoading(true);
    try {
      const res = await apiClient.get<
        | GroupMember[]
        | {
            data?: Array<{
              user_id: string;
              role?: string;
              name?: string;
              avatar_url?: string | null;
            }>;
          }
        | Array<{
            user_id: string;
            role?: string;
            name?: string;
            avatar_url?: string | null;
          }>
      >(`/api/chat/threads/${threadId}/participants`);

      const rows = Array.isArray(res) ? res : (res as any)?.data ?? [];
      const mapped: GroupMember[] = (rows as any[]).map((row) => ({
        id: row.user_id || row.id,
        name: row.name || "User",
        avatarUrl: row.avatar_url || row.avatarUrl || undefined,
        role: (row.role || "member").toLowerCase(),
      }));
      setMembers(mapped);
    } catch {
      setMembers([]);
    } finally {
      setMembersLoading(false);
    }
  }, [threadId]);

  const loadMediaPreview = useCallback(async () => {
    setMediaLoading(true);
    try {
      const res = await apiClient.get<{
        items?: MediaPreviewItem[];
        hasMore?: boolean;
        pageSize?: number;
      }>(`/api/chat/threads/${threadId}/media`, {
        tab: "media",
        limit: 8,
        page: 0,
      });
      const items = Array.isArray(res?.items) ? res.items : [];
      setMediaPreview(items.slice(0, 4));
      setMediaHasMore(Boolean(res?.hasMore));
      // First-page count; show 8+ when more pages exist (API has no total).
      setMediaCount(items.length);
    } catch {
      setMediaPreview([]);
      setMediaCount(0);
      setMediaHasMore(false);
    } finally {
      setMediaLoading(false);
    }
  }, [threadId]);

  useEffect(() => {
    if (!open) return;
    setView("overview");
    setLocalName(threadName);
    setNameDraft(threadName);
    setLocalBanner(bannerUrl || "");
    setEditingName(false);
    setShowAddMembers(false);
    setMemberMenuId(null);
    void loadMembers();
    void loadMediaPreview();
  }, [open, threadId, threadName, bannerUrl, loadMembers, loadMediaPreview]);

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

  const isAdmin = useMemo(() => {
    if (!currentUserId) return false;
    const me = members.find((m) => chatUserIdsEqual(m.id, currentUserId));
    const role = me?.role || "";
    return isChatAdminRole(role) || role === "manager";
  }, [members, currentUserId]);

  const memberCount = members.length;

  const saveName = async () => {
    const next = nameDraft.trim();
    if (!next) {
      toast.error("Enter a group name");
      return;
    }
    if (next === localName) {
      setEditingName(false);
      return;
    }
    setSavingName(true);
    try {
      await apiClient.patch(`/api/chat/threads/${threadId}`, {
        name: next,
        title: next,
      });
      setLocalName(next);
      setEditingName(false);
      onMetaUpdated?.({ name: next });
      toast.success("Group name updated");
    } catch (error: any) {
      toast.error(error?.message || "Failed to update name");
    } finally {
      setSavingName(false);
    }
  };

  const handleBannerFile = async (file: File | null) => {
    if (!file || !isAdmin) return;
    setUploadingBanner(true);
    try {
      const prepared = await fileUploadService.fromFiles([file]);
      const uploaded = await fileUploadService.uploadFiles(prepared);
      const url = uploaded[0]?.url || uploaded[0]?.previewUrl;
      if (!url) throw new Error("Upload failed");
      await apiClient.patch(`/api/chat/threads/${threadId}`, {
        banner_url: url,
      });
      setLocalBanner(url);
      onMetaUpdated?.({ banner_url: url });
      toast.success("Group photo updated");
      fileUploadService.revokePreviews(prepared);
    } catch (error: any) {
      toast.error(error?.message || "Failed to update photo");
    } finally {
      setUploadingBanner(false);
    }
  };

  const handleChangeRole = async (
    member: GroupMember,
    nextRole: "admin" | "member"
  ) => {
    if (!isAdmin || updatingRoleUserId) return;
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
      await apiClient.post(`/api/chat/threads/${threadId}/participants/role`, {
        user_id: member.id,
        role: nextRole,
      });
      setMembers((prev) =>
        prev.map((m) =>
          m.id === member.id ? { ...m, role: nextRole } : m
        )
      );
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
  };

  const handleRemoveMember = async (member: GroupMember) => {
    if (!isAdmin || removingMemberId) return;
    if (chatUserIdsEqual(member.id, currentUserId)) return;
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
      setMembers((prev) => prev.filter((m) => m.id !== member.id));
      toast.success(`${member.name} removed`);
    } catch (error: any) {
      toast.error(error?.message || "Failed to remove member");
    } finally {
      setRemovingMemberId(null);
    }
  };

  if (!open) return null;

  const initial = (localName || "G").charAt(0).toUpperCase();

  const actionBtn = (
    label: string,
    onClick: () => void,
    disabled?: boolean
  ) => (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="rounded-xl px-3.5 py-2 text-[13px] font-medium text-content-secondary transition hover:bg-surface-hover hover:text-content disabled:cursor-not-allowed disabled:opacity-40"
    >
      {label}
    </button>
  );

  const membersList = (
    <ul className="divide-y divide-border/50">
      {[...members]
        .sort((a, b) => {
          const aAdmin = isChatAdminRole(a.role) ? 0 : 1;
          const bAdmin = isChatAdminRole(b.role) ? 0 : 1;
          if (aAdmin !== bAdmin) return aAdmin - bAdmin;
          return (a.name || "").localeCompare(b.name || "");
        })
        .map((p) => {
          const isYou = chatUserIdsEqual(p.id, currentUserId);
          const memberIsAdmin = isChatAdminRole(p.role);
          const roleLabel = formatChatParticipantRoleLabel(p.role);
          const label = p.name || "User";
          const showMenu = isAdmin && !isYou;
          const menuOpen = memberMenuId === p.id;
          const busy =
            removingMemberId === p.id || updatingRoleUserId === p.id;

          return (
            <li key={p.id} className="relative flex items-center gap-2 px-5 py-2.5">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  router.push(`/user/${encodeURIComponent(p.id)}`);
                }}
                className="flex min-w-0 flex-1 items-center gap-3 text-left"
              >
                <div className="h-10 w-10 shrink-0 overflow-hidden rounded-full bg-surface-secondary">
                  {p.avatarUrl ? (
                    <img
                      src={p.avatarUrl}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-sm font-semibold text-content-secondary">
                      {label.charAt(0).toUpperCase()}
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[15px] text-content">
                      {isYou ? `${label} (you)` : label}
                    </span>
                    <span
                      className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium ${
                        memberIsAdmin || p.role === "manager"
                          ? "bg-primary-50 text-primary-700 dark:bg-primary-500/15 dark:text-primary-300"
                          : "bg-surface-secondary text-content-tertiary"
                      }`}
                    >
                      {roleLabel}
                    </span>
                  </div>
                </div>
              </button>
              {showMenu ? (
                <div className="relative shrink-0" data-group-member-menu>
                  <button
                    type="button"
                    onClick={() =>
                      setMemberMenuId((id) => (id === p.id ? null : p.id))
                    }
                    disabled={busy}
                    className="rounded-lg px-2.5 py-1.5 text-[12px] font-medium text-content-tertiary transition hover:bg-surface-hover hover:text-content disabled:opacity-50"
                    aria-label={`Manage ${label}`}
                  >
                    {busy ? "…" : "Manage"}
                  </button>
                  {menuOpen ? (
                    <div className="absolute right-0 top-9 z-30 w-48 overflow-hidden rounded-xl border border-border/70 bg-surface-elevated p-1 shadow-[0_12px_40px_rgba(11,20,26,0.14)] animate-[chatFadeIn_140ms_ease-out]">
                      {memberIsAdmin ? (
                        <button
                          type="button"
                          onClick={() => void handleChangeRole(p, "member")}
                          className="flex w-full items-center rounded-lg px-3 py-2.5 text-left text-sm text-content transition hover:bg-surface-hover"
                        >
                          Dismiss as admin
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleChangeRole(p, "admin")}
                          className="flex w-full items-center rounded-lg px-3 py-2.5 text-left text-sm text-content transition hover:bg-surface-hover"
                        >
                          Make admin
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleRemoveMember(p)}
                        className="flex w-full items-center rounded-lg px-3 py-2.5 text-left text-sm text-red-600 transition hover:bg-red-50 dark:hover:bg-red-500/10"
                      >
                        Remove
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
    </ul>
  );

  const panel = (
    <aside
      className={
        variant === "page"
          ? "absolute inset-0 z-40 flex h-full w-full flex-col border-l border-border/70 bg-surface sm:static sm:z-auto sm:w-[380px] sm:max-w-[380px] sm:shrink-0"
          : "absolute inset-0 z-40 flex h-full w-full flex-col bg-surface"
      }
      role="dialog"
      aria-label="Group info"
    >
      <div className="flex shrink-0 items-center gap-3 border-b border-border/70 px-4 py-3.5">
        {view === "members" ? (
          <button
            type="button"
            onClick={() => setView("overview")}
            className="rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-content-tertiary transition hover:bg-surface-hover hover:text-content"
          >
            Back
          </button>
        ) : null}
        <h2 className="min-w-0 flex-1 truncate text-[17px] font-semibold tracking-tight text-content">
          {view === "members" ? `${memberCount} members` : "Group info"}
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-content-tertiary transition hover:bg-surface-hover hover:text-content"
          aria-label="Close"
        >
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto bg-surface-secondary/60 dark:bg-surface-secondary/30">
        {view === "members" ? (
          <div className="mt-2 bg-surface">
            {isAdmin ? (
              <button
                type="button"
                onClick={() => setShowAddMembers(true)}
                className="flex w-full items-center px-5 py-3.5 text-left text-[15px] font-medium text-primary-600 transition hover:bg-surface-hover dark:text-primary-400"
              >
                Add members
              </button>
            ) : null}
            {membersLoading ? (
              <p className="py-12 text-center text-sm text-content-tertiary">
                Loading members…
              </p>
            ) : (
              membersList
            )}
          </div>
        ) : (
          <>
            {/* Profile */}
            <div className="bg-surface px-5 pb-5 pt-6 text-center">
              <div className="relative mx-auto h-[112px] w-[112px]">
                <div className="h-full w-full overflow-hidden rounded-full bg-surface-secondary">
                  {localBanner ? (
                    <img
                      src={localBanner}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-4xl font-semibold text-content-secondary">
                      {initial}
                    </div>
                  )}
                </div>
                {isAdmin ? (
                  <button
                    type="button"
                    onClick={() => avatarInputRef.current?.click()}
                    disabled={uploadingBanner}
                    className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-surface px-2.5 py-1 text-[11px] font-medium text-primary-600 shadow-sm ring-1 ring-border transition hover:bg-surface-hover disabled:opacity-60 dark:text-primary-400"
                  >
                    {uploadingBanner ? "Uploading…" : "Edit photo"}
                  </button>
                ) : null}
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0] || null;
                    e.target.value = "";
                    void handleBannerFile(file);
                  }}
                />
              </div>

              <div className="mt-6 flex items-center justify-center gap-2 px-2">
                {editingName && isAdmin ? (
                  <div className="flex w-full max-w-[280px] items-center gap-2">
                    <input
                      value={nameDraft}
                      onChange={(e) => setNameDraft(e.target.value.slice(0, 80))}
                      className="min-w-0 flex-1 rounded-xl border border-border/80 px-3 py-1.5 text-center text-lg font-medium text-content outline-none focus:border-primary-400 focus:ring-2 focus:ring-primary-100"
                      autoFocus
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void saveName();
                        if (e.key === "Escape") {
                          setEditingName(false);
                          setNameDraft(localName);
                        }
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => void saveName()}
                      disabled={savingName}
                      className="text-sm font-semibold text-primary-600 dark:text-primary-400"
                    >
                      {savingName ? "…" : "Save"}
                    </button>
                  </div>
                ) : (
                  <>
                    <h3 className="max-w-[260px] truncate text-[20px] font-semibold tracking-tight text-content">
                      {localName || "Group"}
                    </h3>
                    {isAdmin ? (
                      <button
                        type="button"
                        onClick={() => {
                          setNameDraft(localName);
                          setEditingName(true);
                        }}
                        className="rounded-lg px-2 py-1 text-[12px] font-medium text-content-tertiary transition hover:bg-surface-hover hover:text-content"
                      >
                        Edit
                      </button>
                    ) : null}
                  </>
                )}
              </div>

              <p className="mt-1.5 text-[13px] text-content-secondary">
                Group ·{" "}
                <button
                  type="button"
                  onClick={() => setView("members")}
                  className="font-medium text-primary-600 hover:underline dark:text-primary-400"
                >
                  {memberCount} {memberCount === 1 ? "member" : "members"}
                </button>
              </p>

              <div className="mt-5 flex flex-wrap items-center justify-center gap-1.5">
                {actionBtn("Voice call", () => {
                  onClose();
                  onVoiceCall();
                })}
                {actionBtn("Video call", () => {
                  onClose();
                  onVideoCall();
                })}
                {actionBtn("Add", () => setShowAddMembers(true), !isAdmin)}
                {actionBtn("Search", () => {
                  onClose();
                  onSearchInChat();
                })}
              </div>
            </div>

            {/* Media */}
            <button
              type="button"
              onClick={onOpenMediaGallery}
              className="mt-2 w-full bg-surface px-5 py-3.5 text-left transition hover:bg-surface-hover"
            >
              <div className="flex items-center gap-3">
                <span className="flex-1 text-[15px] font-medium text-content">
                  Media, links and docs
                </span>
                <span className="text-[13px] text-content-tertiary">
                  {mediaLoading
                    ? "…"
                    : mediaCount
                      ? `${mediaCount}${mediaHasMore ? "+" : ""}`
                      : mediaPreview.length || ""}
                </span>
              </div>
              {mediaPreview.length > 0 ? (
                <div className="mt-3 flex gap-1.5 overflow-hidden">
                  {mediaPreview.map((item) => (
                    <div
                      key={item.id}
                      className="h-[64px] w-[64px] shrink-0 overflow-hidden rounded-lg bg-surface-secondary"
                    >
                      {item.kind === "video" ? (
                        <div className="relative h-full w-full">
                          <img
                            src={item.thumbnail_url || item.url}
                            alt=""
                            className="h-full w-full object-cover"
                          />
                          <span className="absolute bottom-1 right-1 rounded bg-black/55 px-1 py-0.5 text-[9px] font-medium uppercase tracking-wide text-white">
                            Video
                          </span>
                        </div>
                      ) : (
                        <img
                          src={item.thumbnail_url || item.url}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      )}
                    </div>
                  ))}
                </div>
              ) : null}
            </button>

            {/* Members preview */}
            <div className="mt-2 bg-surface">
              <button
                type="button"
                onClick={() => setView("members")}
                className="flex w-full items-center justify-between px-5 py-3.5 text-left transition hover:bg-surface-hover"
              >
                <span className="text-[14px] text-content-secondary">
                  {memberCount} {memberCount === 1 ? "member" : "members"}
                </span>
                <span className="text-[12px] font-medium text-content-tertiary">
                  View
                </span>
              </button>
              {membersLoading ? (
                <p className="py-6 text-center text-sm text-content-tertiary">
                  Loading…
                </p>
              ) : (
                <div className="pb-1">{membersList}</div>
              )}
            </div>

            {/* Leave */}
            <div className="mb-4 mt-2 bg-surface">
              <button
                type="button"
                onClick={onLeaveGroup}
                disabled={leavingGroup}
                className="w-full px-5 py-3.5 text-left text-[15px] font-medium text-red-600 transition hover:bg-red-50 disabled:opacity-50 dark:hover:bg-red-500/10"
              >
                {leavingGroup ? "Leaving…" : "Leave group"}
              </button>
            </div>
          </>
        )}
      </div>

      <AddChatGroupMembersModal
        open={showAddMembers}
        threadId={threadId}
        existingMemberIds={members.map((m) => m.id)}
        onClose={() => setShowAddMembers(false)}
        onAdded={() => void loadMembers()}
      />
      {dialog}
    </aside>
  );

  return panel;
}
