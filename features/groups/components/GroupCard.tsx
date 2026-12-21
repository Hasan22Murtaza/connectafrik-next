import React, { useState } from "react";
import {
  Users,
  MapPin,
  Globe,
  Lock,
  Calendar,
  Target,
  MessageCircle,
  MoreVertical,
  Eye,
  LogOut,
  Clock,
} from '@/shared/icons';
import { formatDistanceToNowStrict } from "date-fns";
import { Group } from "@/shared/types";
import { useAuth } from "@/contexts/AuthContext";
import { useGroups } from "@/shared/hooks/useGroups";
import { useGroupChat } from "@/shared/hooks/useGroupChat";
import { getCategoryInfo, getRoleIcon } from "@/shared/utils/groupUtils";

interface GroupCardProps {
  group: Group;
  onJoinGroup?: (groupId: string) => void;
  onViewGroup?: (groupId: string) => void;
  variant?: "default" | "compact";
}

const GroupCard: React.FC<GroupCardProps> = ({
  group,
  onJoinGroup,
  onViewGroup,
  variant = "default",
}) => {
  const { user } = useAuth();
  const { joinGroup, leaveGroup } = useGroups();
  const { openGroupChat } = useGroupChat();
  const [isJoining, setIsJoining] = useState(false);
  const [openMenu, setOpenMenu] = useState(false);

  const handleJoinGroup = async () => {
    if (!user || !group) return;
    if (group.membership?.status === "pending") return;

    setIsJoining(true);
    try {
      if (group.membership?.status === "active") {
        await leaveGroup(group.id);
      } else {
        await joinGroup(group.id);
        onJoinGroup?.(group.id);
      }
    } catch (error) {
      // Error handling is done in the hook
    } finally {
      setIsJoining(false);
    }
  };

  const handleViewGroup = () => {
    onViewGroup?.(group.id);
  };

  const categoryInfo = getCategoryInfo(group.category);
  const isMember = group.membership?.status === "active";
  const isPending = group.membership?.status === "pending";
  const isInvited = group.membership?.status === "invited";
  const membershipCount = `${group.member_count}${group.member_count >= 1000 ? "K" : ""
    }`;

  if (variant === "compact") {
    return (
      <div className="rounded-xl border border-border-subtle bg-surface p-4 transition-colors sm:p-5">
        <div className="flex gap-4">
          {/* Avatar */}
          <div className="w-12 h-12 rounded-lg flex items-center justify-center bg-gradient-to-br from-primary-500 to-african-green text-white font-bold shrink-0">
            {group.avatar_url ? (
              <img
                src={group.avatar_url}
                alt={group.name}
                className="w-full h-full object-cover rounded-lg"
              />
            ) : (
              <span>{categoryInfo.icon}</span>
            )}
          </div>

          {/* Info */}
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <h3 className="font-semibold text-gray-900 truncate">
                {group.name}
              </h3>

              {group.is_verified && (
                <span className="text-blue-500 text-xs">✓</span>
              )}

              <span
                className={`px-2 py-0.5 rounded-full text-xs font-medium ${categoryInfo.color}`}
              >
                {categoryInfo.icon}
              </span>
            </div>

            <p className="text-sm text-gray-600 line-clamp-2 mb-2">
              {group.description}
            </p>

            <div className="flex flex-wrap gap-x-1 gap-y-1 text-xs text-gray-500">
              <div className="flex items-center gap-1">
                <Users className="w-3 h-3" />
                {/* {membershipCount} */}
              </div>

              {group.location && (
                <div className="flex items-center gap-1">
                  <MapPin className="w-3 h-3" />
                  {group.location}
                </div>
              )}
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-2">
            {group.membership && getRoleIcon(group.membership.role)}
            <button
              onClick={handleViewGroup}
              className="btn-secondary text-xs  py-1"
            >
              View
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border-subtle bg-surface transition-colors">
      {/* Banner */}

      <div className="relative group">
        {group.banner_url ? (
          <div className="relative bg-gray-100 w-full h-40 sm:h-50 overflow-hidden rounded-lg">
            <img
              src={group.banner_url}
              alt={group.name}
              onError={(e) => {
                e.currentTarget.style.display = "none";

                const fallback =
                  e.currentTarget.parentElement?.querySelector(
                    ".group-banner-fallback"
                  );

                if (fallback instanceof HTMLElement) {
                  fallback.style.display = "flex";
                }
              }}
              className="w-full h-full object-cover transition-transform duration-300 ease-in-out group-hover:scale-105"
            />

            <div
              className={`group-banner-fallback hidden w-full h-full items-center justify-center ${categoryInfo.color} absolute inset-0`}
            >
              <span className="group_card_image">{categoryInfo.icon}</span>
            </div>
          </div>
        ) : (
          <div
            className={`w-full h-40 sm:h-50 flex items-center justify-center ${categoryInfo.color} overflow-hidden rounded-lg transition-transform duration-300 ease-in-out group-hover:scale-105`}
          >
            <span className="group_card_image">{categoryInfo.icon}</span>
          </div>
        )}
      </div>


      {/* Content */}
      <div className="p-4">
        {/* Title */}
        {/* <div className="flex items-center justify-between gap-3 mb-3"> */}
        <div className="flex justify-between gap-1">
          <div className="flex items-center gap-2">
            <h3 className="font-semibold text-gray-900 text-lg hover:underline cursor-pointer truncate w-40"
              onClick={() => handleViewGroup()}>
              {group.name}
            </h3>

            {group.is_verified && <span className="text-primary-600">✓</span>}
          </div>
          {/* Three dots */}
          <div className="relative">
            <button
              onClick={() => setOpenMenu((prev) => !prev)}
              className="  cursor-pointer"
            >
              <MoreVertical className="w-4 h-4 text-gray-700" />
            </button>

            {openMenu && (
              <div className="absolute right-0 z-50 mt-2 w-40 rounded-lg border border-border-subtle bg-surface p-1">
                <button
                  onClick={() => {
                    handleViewGroup();
                    setOpenMenu(false);
                  }}
                  className="w-full flex items-center rounded-md gap-2 px-3 py-2 text-sm hover:bg-gray-50 cursor-pointer"
                >
                  <Eye className="w-4 h-4" />
                  View Group
                </button>

                {isMember && (
                  <button
                    onClick={() => {
                      handleJoinGroup();
                      setOpenMenu(false);
                    }}
                    className="w-full flex items-center rounded-md gap-2 px-3 py-2 text-sm text-red-600 hover:bg-red-50 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    Leave Group
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-gray-500 py-1 ">
          <div className="flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5" />
            {formatDistanceToNowStrict(new Date(group.created_at), {
              addSuffix: true,
            })}
          </div>
          <div className="flex items-center gap-1">
            <Users className="w-3.5 h-3.5" />
            {group.member_count} members
          </div>
        </div>



        {/* </div> */}

        {/* Description */}
        <p className="text-sm text-gray-600 mb-4 line-clamp-2 h-10">
          {group.description}
        </p>


        {/* Actions */}
        <div className="space-y-3">
          {isMember ? (
            <button
              onClick={() => openGroupChat(group.id, group.name)}
              className="btn-primary w-full flex items-center justify-center gap-2"
            >
              <MessageCircle className="w-4 h-4 " />
              Open Group Chat
            </button>
          ) : isInvited ? (
            <button
              onClick={handleJoinGroup}
              disabled={isJoining}
              className="btn-primary w-full flex items-center justify-center gap-2"
            >
              {isJoining ? (
                <>
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                  Accepting...
                </>
              ) : (
                <>
                  <Users className="w-4 h-4" />
                  Accept Invitation
                </>
              )}
            </button>
          ) : isPending ? (
            <button
              disabled
              className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 cursor-default"
            >
              <Clock className="w-4 h-4" />
              Waiting for Approval
            </button>
          ) : user ? (
            <button
              onClick={handleJoinGroup}
              disabled={isJoining}
              className="btn-primary w-full flex items-center justify-center gap-2"
            >
              {isJoining ? (
                <>
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                  {group.is_public === false ? 'Requesting...' : 'Joining...'}
                </>
              ) : (
                <>
                  <Users className="w-4 h-4" />
                  Join Group
                </>
              )}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
};

export default GroupCard;
