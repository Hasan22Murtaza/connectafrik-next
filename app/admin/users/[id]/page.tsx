"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  BadgeCheck,
  ExternalLink,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  ShieldOff,
  Trash2,
  User,
  UserX,
} from '@/shared/icons';
import toast from "react-hot-toast";
import { AdminErrorState } from "@/features/admin/components/AdminErrorState";
import { AdminLoading } from "@/features/admin/components/AdminLoading";
import { AdminPageHeader } from "@/features/admin/components/AdminPageHeader";
import { AdminStatusBadge } from "@/features/admin/components/AdminStatusBadge";
import { useAdminAuth } from "@/features/admin/hooks/useAdminAuth";
import { AP } from "@/features/admin/constants/adminLayout";
import {
  AdminUserDetail,
  deleteAdminUser,
  getAdminUser,
  suspendAdminUser,
  unsuspendAdminUser,
} from "@/features/marketplace/services/adminService";

function DetailRow({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] items-start gap-3 border-b border-gray-100 py-3 last:border-0 sm:gap-4">
      <span className="text-sm text-gray-500">{label}</span>
      <span className="min-w-0 break-words text-right text-sm font-medium text-gray-900">
        {value}
      </span>
    </div>
  );
}

function formatDate(dateString: string | null | undefined) {
  if (!dateString) return "-";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(dateString));
}

export default function AdminUserDetailPage() {
  const params = useParams();
  const router = useRouter();
  const userId = params?.id as string;
  const { isReady, authLoading } = useAdminAuth("/admin/users");

  const [user, setUser] = useState<AdminUserDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [confirmAction, setConfirmAction] = useState<"suspend" | "unsuspend" | "delete" | null>(
    null
  );

  const loadUser = useCallback(async () => {
    if (!userId) return;
    try {
      setLoading(true);
      setError(false);
      const data = await getAdminUser(userId);
      setUser(data);
    } catch {
      setError(true);
      toast.error("Unable to load user profile");
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (!isReady) return;
    loadUser();
  }, [isReady, loadUser]);

  const handleConfirmAction = async () => {
    if (!user || !confirmAction) return;

    setActionLoading(true);
    try {
      if (confirmAction === "suspend") {
        const updated = await suspendAdminUser(user.id);
        setUser(updated);
        toast.success("User suspended");
      } else if (confirmAction === "unsuspend") {
        const updated = await unsuspendAdminUser(user.id);
        setUser(updated);
        toast.success("User reactivated");
      } else if (confirmAction === "delete") {
        await deleteAdminUser(user.id);
        toast.success("User deleted");
        router.push("/admin/users");
        return;
      }
      setConfirmAction(null);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Action failed - check admin permissions";
      toast.error(message);
    } finally {
      setActionLoading(false);
    }
  };

  if (authLoading || !isReady) {
    return <AdminLoading variant="user-detail" />;
  }

  if (loading) {
    return <AdminLoading variant="user-detail" />;
  }

  if (error || !user) {
    return (
      <div className="mx-auto min-w-0 max-w-6xl">
        <AdminErrorState
          title="User not found"
          message="This profile may have been removed or you may not have access."
          onRetry={loadUser}
        />
      </div>
    );
  }

  const location = [user.address, user.city, user.state, user.country]
    .filter(Boolean)
    .join(", ");

  return (
    <div className="mx-auto min-w-0 max-w-6xl">
      <div className="mb-4">
        <Link
          href="/admin/users"
          className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-900 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to users
        </Link>
      </div>

      <AdminPageHeader
        title={user.full_name || user.username}
        description={`@${user.username} · ${user.id.slice(0, 8)}…`}
        icon={User}
        action={
          <div className="flex items-center gap-2">
            <Link
              href={`/user/${user.id}`}
              target="_blank"
              className={AP.btnSecondary}
            >
              <ExternalLink className="w-4 h-4" aria-hidden="true" />
              Public profile
            </Link>
            <button
              type="button"
              onClick={loadUser}
              disabled={loading}
              className={AP.btnSecondary}
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              Refresh
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
        <div className={`${AP.card} ${AP.cardPadding} lg:col-span-1`}>
          <div className="flex flex-col items-center text-center">
            {user.avatar_url ? (
              <img
                src={user.avatar_url}
                alt={user.full_name}
                className="mb-4 h-20 w-20 rounded-full object-cover ring-4 ring-primary-50 sm:h-24 sm:w-24"
              />
            ) : (
              <div className="mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-primary-50 ring-4 ring-primary-50 sm:h-24 sm:w-24">
                <span className="text-3xl font-bold text-primary-600">
                  {user.full_name?.charAt(0) || user.username?.charAt(0) || "?"}
                </span>
              </div>
            )}

            <h2 className="text-lg font-bold text-gray-900">{user.full_name || "-"}</h2>
            <p className="text-sm text-gray-500 mb-3">@{user.username}</p>

            <div className="flex flex-wrap items-center justify-center gap-2 mb-4">
              {user.is_verified && (
                <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700">
                  <BadgeCheck className="w-3 h-3" aria-hidden="true" />
                  Verified
                </span>
              )}
              <AdminStatusBadge status={user.account_status} />
            </div>

            {user.bio && (
              <p className="w-full border-t border-gray-100 pt-4 text-sm leading-relaxed text-gray-600">
                {user.bio}
              </p>
            )}
          </div>
        </div>

        <div className="lg:col-span-2 space-y-4">
          <div className={`${AP.card} ${AP.cardPadding}`}>
            <h3 className="text-sm font-semibold text-gray-900 mb-3">Contact & Location</h3>
            <div className="space-y-1">
              {user.email && (
                <div className="flex min-w-0 items-center gap-2 py-1 text-sm text-gray-600">
                  <Mail className="w-4 h-4 shrink-0 text-gray-400" aria-hidden="true" />
                  <span className="min-w-0 break-all">{user.email}</span>
                </div>
              )}
              {user.phone_number && (
                <div className="flex min-w-0 items-center gap-2 py-1 text-sm text-gray-600">
                  <Phone className="w-4 h-4 shrink-0 text-gray-400" aria-hidden="true" />
                  <span className="min-w-0 break-words">{user.phone_number}</span>
                </div>
              )}
              {location && (
                <div className="flex min-w-0 items-center gap-2 py-1 text-sm text-gray-600">
                  <MapPin className="w-4 h-4 shrink-0 text-gray-400" aria-hidden="true" />
                  <span className="min-w-0 break-words">{location}</span>
                </div>
              )}
              {!user.email && !user.phone_number && !location && (
                <p className="text-sm text-gray-500">No contact information available</p>
              )}
            </div>
          </div>

          <div className={`${AP.card} ${AP.cardPadding}`}>
            <h3 className="text-sm font-semibold text-gray-900 mb-3">Account Details</h3>
            <DetailRow label="User ID" value={<span className="font-mono text-xs">{user.id}</span>} />
            <DetailRow label="Platform role" value={user.platform_role} />
            <DetailRow
              label="Verification"
              value={
                <AdminStatusBadge
                  status={user.is_verified ? "verified" : "unverified"}
                />
              }
            />
            <DetailRow label="Join date" value={formatDate(user.created_at)} />
            <DetailRow label="Last login" value={formatDate(user.last_login)} />
            <DetailRow
              label="Account status"
              value={<AdminStatusBadge status={user.account_status} />}
            />
          </div>
        </div>
      </div>

      <div className={`${AP.card} ${AP.cardPadding} border-red-200`}>
        <h3 className="text-sm font-semibold text-red-700 mb-1 flex items-center gap-2">
          <UserX className="w-4 h-4" aria-hidden="true" />
          Account actions
        </h3>
        <p className="text-sm text-gray-500 mb-4">
          Suspend to block sign-in, or permanently delete this user and their auth account.
          Admin accounts cannot be modified.
        </p>
        <div className="flex flex-wrap gap-2">
          {user.account_status === "suspended" ? (
            <button
              type="button"
              onClick={() => setConfirmAction("unsuspend")}
              disabled={actionLoading}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-green-600 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-green-700 active:scale-[0.98] disabled:opacity-50 sm:px-4"
            >
              <ShieldOff className="w-4 h-4" aria-hidden="true" />
              Reactivate account
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmAction("suspend")}
              disabled={actionLoading}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-amber-600 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-amber-700 active:scale-[0.98] disabled:opacity-50 sm:px-4"
            >
              <UserX className="w-4 h-4" aria-hidden="true" />
              Suspend account
            </button>
          )}
          <button
            type="button"
            onClick={() => setConfirmAction("delete")}
            disabled={actionLoading}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-red-600 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-red-700 active:scale-[0.98] disabled:opacity-50 sm:px-4"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
            Delete user
          </button>
        </div>
      </div>

      {confirmAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className={`${AP.card} w-full max-w-md p-4 sm:p-6`}>
            <h2 className="font-semibold text-lg mb-1">
              {confirmAction === "suspend" && "Suspend user"}
              {confirmAction === "unsuspend" && "Reactivate user"}
              {confirmAction === "delete" && "Delete user"}
            </h2>
            <p className="text-sm text-gray-500 mb-4">
              {confirmAction === "suspend" &&
                `Suspend ${user.full_name || user.username}? They will be unable to sign in until reactivated.`}
              {confirmAction === "unsuspend" &&
                `Reactivate ${user.full_name || user.username}? They will be able to sign in again.`}
              {confirmAction === "delete" &&
                `Permanently delete ${user.full_name || user.username}? This removes their auth account and cannot be undone.`}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleConfirmAction}
                disabled={actionLoading}
                className={`min-h-10 flex-1 rounded-xl px-4 py-2 text-sm font-medium text-white transition-colors active:scale-[0.98] disabled:opacity-50 ${
                  confirmAction === "delete"
                    ? "bg-red-600 hover:bg-red-700"
                    : confirmAction === "suspend"
                      ? "bg-amber-600 hover:bg-amber-700"
                      : "bg-green-600 hover:bg-green-700"
                }`}
              >
                {actionLoading ? "Processing..." : "Confirm"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                disabled={actionLoading}
                className={`${AP.btnSecondary} min-h-10`}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
