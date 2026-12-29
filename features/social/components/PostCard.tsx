import React, { useState, useRef, useEffect, useId } from "react";
import {
  MoreHorizontal,
  Trash2,
  Edit,
  UserPlus,
  UserCheck,
  MapPin,
  Bookmark,
  BookmarkX,
  Folder,
  Repeat2,
  Globe,
  Flag,
  EyeOff,
} from '@/shared/icons';
import { formatDistanceToNow } from "date-fns";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import {
  followUser,
  unfollowUser,
} from "../services/followService";
import { logEngagementEvent } from "../services/engagementTracking";
import toast from "react-hot-toast";
import dynamic from "next/dynamic";
import { apiClient, ApiError } from "@/lib/api-client";
import ImageViewer from "@/shared/components/ui/ImageViewer";
import UserAvatar from "@/shared/components/ui/UserAvatar";
import CommentsSection from "./CommentsSection";
import ChatRichTextRenderer from "@/features/chat/richtext/ChatRichTextRenderer";
import PostEngagement from "@/shared/components/PostEngagement";
import CreatePost, { type PostSubmitData } from "./CreatePost";
import { ReportPostModal } from "./ReportPostModal";
import SaveToCollectionDialog from "./SaveToCollectionDialog";
import { getPostBackgroundPreset, legacyGradientForPostId } from "@/features/social/constants/postBackgrounds";
import { FeedPostVideo } from "@/features/social/components/FeedPostVideo";
import { PostDetailVideo } from "@/features/social/components/PostDetailVideo";
import { PostLocationCheckIn } from "@/features/social/components/PostLocationCheckIn";
import { parsePostLocation } from "@/features/social/utils/postLocation";
import { sanitizePostFeeling } from "@/features/social/utils/postFeeling";
import { getPostCategoryLabel, type PostCategory } from "@/shared/constants/postCategories";
import PostLinkPreview from "@/features/social/components/PostLinkPreview";
import {
  isBunnyStreamVideoUrl,
  isImageMediaUrl,
  isVideoMediaUrl,
} from "@/shared/lib/mediaUrl";
import { displayTextForPreview, resolvePreviewUrl } from "@/shared/utils/linkPreview";
import type { StoredLinkPreview } from "@/shared/utils/linkPreview";
interface Post {
  id: string;
  content: string;
  category: PostCategory;
  author_id: string;
  author: {
    id: string;
    username: string;
    full_name: string;
    avatar_url: string | null;
    country: string | null;
    creator_type?: string;
    location?: string;
  };
  media_urls: string[] | null;
  media_type?: string | null;
  background_id?: string | null;
  link_preview?: StoredLinkPreview | null;
  location?: string | null;
  feeling?: { emoji: string; label: string } | null;
  tagged_users?: Array<{
    id: string;
    username: string;
    full_name: string;
    avatar_url: string | null;
  }>;
  visibility?: "public" | "friends" | "only_me";
  likes_count: number;
  comments_count: number;
  shares_count: number;
  views_count: number;
  language?: string;
  created_at: string;
  isLiked?: boolean;
  /** From API when user has bookmarked this post */
  is_saved?: boolean;
  /** From API when the current user has already shared this post */
  isShare?: boolean;
  is_following?: boolean;
  reactions?: Array<{
    type: string;
    count: number;
    users: Array<{ id: string; username?: string; full_name?: string; avatar_url?: string | null }>;
    currentUserReacted?: boolean;
  }>;
  reactions_total_count?: number;
  canComment?: boolean;
  canFollow?: boolean;
  /** Up to a few top-level comments from the feed/list API (see formatPostsForClient). */
  comments?: any[] | null;
  repost_of_id?: string | null;
  reposted_post?: RepostedPost | null;
  /** Current user already reposted this post to their feed */
  is_reposted?: boolean;
}

type RepostedPost = {
  id: string;
  content: string;
  category: PostCategory;
  media_urls: string[] | null;
  media_type?: string | null;
  background_id?: string | null;
  link_preview?: StoredLinkPreview | null;
  location?: string | null;
  created_at: string;
  author: {
    id: string;
    username: string;
    full_name: string;
    avatar_url: string | null;
    country: string | null;
  } | null;
};

type PostMediaLayout = "single" | "grid";

interface PostCardProps {
  post: Post;
  onLike: (postId: string) => void | boolean | Promise<void | boolean>;
  onComment: (postId: string) => void;
  onShare: (postId: string) => void;
  onDelete?: (postId: string) => void;
  onEdit?: (postId: string, updates: {
    content: string
    category: PostCategory
    media_urls?: string[]
    media_type?: string
    tags?: string[]
    background_id?: string | null
    visibility?: 'public' | 'friends' | 'only_me'
    feeling?: { emoji: string; label: string } | null
    tagged_users?: Array<{ id: string; username: string; full_name: string; avatar_url: string | null }>
    link_preview?: StoredLinkPreview | null
  }) => void;
  onEmojiReaction?: (postId: string, emoji: string) => void | boolean | Promise<void | boolean>;
  showEmojiPicker?: boolean;
  postReactions?: { [emoji: string]: string[] };
  isPostLiked?: boolean;
  /** When false, comment action is hidden/disabled (e.g. post owner turned off comments). Default true. */
  canComment?: boolean;
  /** When false, Follow is hidden in the post menu (e.g. author allow_follows is none or friends-only). Default true. */
  canFollow?: boolean;
  /** When true, clicking the card does not navigate to the post page (e.g. when already on the detail page). */
  disablePostClick?: boolean;
  /** Called after save/unsave API succeeds (e.g. remove card from Saved list). */
  onSaveStateChange?: (postId: string, saved: boolean) => void;
  /** When set, handles repost API + feed update (e.g. from usePosts.repostPost). */
  onRepost?: (postId: string) => Promise<void>;
  /** Facebook-style muted autoplay when scrolled into view (requires FeedVideoAutoplayProvider). */
  feedVideoAutoplay?: boolean;
  /** Dedicated permalink page: full caption, always-open comments, larger uncropped media. */
  variant?: "feed" | "detail" | "theater";
  /** When true, media is omitted (e.g. theater layout renders it in a separate pane). */
  hideMedia?: boolean;
  className?: string;
  /** Scroll a nested comment into view (e.g. `/post/[id]?comment=`). */
  highlightCommentId?: string | null;
  onHide?: (postId: string) => void;
  onReport?: (postId: string) => void;
  savedChipLabel?: string;
  savedCollectionName?: string | null;
  onSavedCollectionAdded?: (postId: string, collectionId: string, collectionName: string | null) => void;
  onSavedCollectionCreated?: (collection: { id: string; name: string; items_count?: number }) => void;
}

export const PostCard: React.FC<PostCardProps> = React.memo(({
  post,
  onLike,
  onComment,
  onShare,
  onDelete,
  onEdit,
  onEmojiReaction,
  postReactions = {},
  isPostLiked = false,
  canComment = true,
  canFollow = true,
  disablePostClick = false,
  onSaveStateChange,
  onRepost,
  feedVideoAutoplay = false,
  variant = "feed",
  highlightCommentId = null,
  onHide,
  onReport,
  hideMedia = false,
  className = "",
  savedChipLabel,
  savedCollectionName,
  onSavedCollectionAdded,
  onSavedCollectionCreated,
}) => {
  const { user } = useAuth();
  const router = useRouter();
  const [hoveredEmoji, setHoveredEmoji] = useState<string | null>(null);
  const [showReactionPicker, setShowReactionPicker] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [isFollowing, setIsFollowing] = useState(post.is_following ?? false);
  const [followCheckLoading, setFollowCheckLoading] = useState(false);
  const [hasViewed, setHasViewed] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [imageViewerOpen, setImageViewerOpen] = useState(false);
  const [imageViewerIndex, setImageViewerIndex] = useState(0);
  const [postSaved, setPostSaved] = useState(post.is_saved ?? false);
  const [showSaveDialog, setShowSaveDialog] = useState(false);
  const [showAddCollectionDialog, setShowAddCollectionDialog] = useState(false);
  const [savingPost, setSavingPost] = useState(false);
  const [collectionName, setCollectionName] = useState<string | null>(savedCollectionName ?? null);
  const [isShared, setIsShared] = useState(post.isShare ?? false);
  const isTheater = variant === "theater";
  const isDetail = variant === "detail" || isTheater;
  const [isContentExpanded, setIsContentExpanded] = useState(isDetail);
  const [isHidden, setIsHidden] = useState(false);
  const [showReportConfirm, setShowReportConfirm] = useState(false);
  const [commentsCount, setCommentsCount] = useState(post.comments_count || 0);
  const closeTimeout = useRef<NodeJS.Timeout | null>(null);
  useEffect(() => {
    setPostSaved(post.is_saved ?? false);
  }, [post.id, post.is_saved]);

  useEffect(() => {
    setCollectionName(savedCollectionName ?? null);
  }, [post.id, savedCollectionName]);

  useEffect(() => {
    setIsShared(post?.isShare ?? false);
  }, [post.id, post.isShare]);

  useEffect(() => {
    setIsContentExpanded(isDetail);
  }, [post.id, post.content, isDetail]);

  useEffect(() => {
    setCommentsCount(post.comments_count || 0);
  }, [post.id, post.comments_count]);
  const menuRef = useRef<HTMLDivElement>(null);
  const postRef = useRef<HTMLElement>(null);
  const postOptionsMenuId = useId();
  // Auto-open comments for a random subset of posts with exactly 2 comments
  const shouldAutoOpenComments = (() => {
    if ((post.comments_count || 0) !== 2) return false;
    const hash = post.id.split("").reduce((acc, char) => {
      return char.charCodeAt(0) + ((acc << 5) - acc);
    }, 0);
    return Math.abs(hash) % 3 === 0; // ~33% of eligible posts
  })();

  const [showInlineComments, setShowInlineComments] = useState(
    isDetail || shouldAutoOpenComments
  );

  useEffect(() => {
    if (isDetail) setShowInlineComments(true);
  }, [isDetail, post.id]);

  const [reactions, setReactions] = useState<{
    groups: Array<{
      type: string;
      count: number;
      users: Array<{ id: string; username?: string; full_name?: string; avatar_url?: string | null }>;
      currentUserReacted?: boolean;
    }>;
    totalCount: number;
  }>({
    groups: post.reactions || [],
    totalCount: post.reactions_total_count ?? 0,
  });

  useEffect(() => {
    const handleReactionUpdate = (event: CustomEvent) => {
      if (event.detail?.postId === post.id) {
        setTimeout(async () => {
          try {
            const res = await apiClient.get<{
              data: Array<{
                type: string;
                count: number;
                users: Array<{ id: string; username?: string; full_name?: string; avatar_url?: string | null }>;
                currentUserReacted?: boolean;
              }>
              totalCount: number
            }>(`/api/posts/${post.id}/reaction`);
            setReactions({ groups: res.data || [], totalCount: res.totalCount || 0 });
          } catch {}
        }, 300);
      }
    };

    window.addEventListener("reaction-updated", handleReactionUpdate as EventListener);
    return () => {
      window.removeEventListener("reaction-updated", handleReactionUpdate as EventListener);
    };
  }, [post.id]);

  const storedPreview = post.link_preview ?? null;
  const displayContent = displayTextForPreview(post.content, storedPreview);
  const displayRepostContent = displayTextForPreview(
    post.reposted_post?.content,
    post.reposted_post?.link_preview ?? null
  );
  const hasLinkPreview = Boolean(resolvePreviewUrl(post.content, storedPreview));

  // Determine if this is a short text-only post (Facebook-style large text)
  const isShortTextPost = () => {
    const hasMedia = post.media_urls && post.media_urls.length > 0;
    const textLength = displayContent.trim().length;
    return !hasMedia && !hasLinkPreview && textLength > 0 && textLength <= 150;
  };

  const parsedLocation = parsePostLocation(post.location);
  const postFeeling = sanitizePostFeeling(post.feeling);
  const taggedUsers = Array.isArray(post.tagged_users) ? post.tagged_users : [];
  const hasPostMedia = !!(post.media_urls && post.media_urls.length > 0);
  const showLocationCheckIn =
    !!parsedLocation && !hasPostMedia && !post.reposted_post;
  const showFeelingOrPeopleHeader = !showLocationCheckIn && (!!postFeeling || taggedUsers.length > 0);

  const cardBackgroundPreset = getPostBackgroundPreset(post.background_id);
  const useLegacyShortCard = !cardBackgroundPreset && isShortTextPost();
  /** Decorative text backgrounds are disabled when a place is tagged (check-in style). */
  const showContentStyledCard =
    !parsedLocation && !hasLinkPreview && !!(cardBackgroundPreset || useLegacyShortCard);

  const EmojiPicker = dynamic(() => import("emoji-picker-react"), {
    ssr: false,
  });

  // Track view when post comes into view
  useEffect(() => {
    if (!user || hasViewed) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && !hasViewed) {
            setHasViewed(true);
            logEngagementEvent({
              userId: user.id,
              postId: post.id,
              type: 'view',
            });
          }
        });
      },
      { threshold: 0.5 }
    );

    if (postRef.current) {
      observer.observe(postRef.current);
    }

    return () => {
      observer.disconnect();
    };
  }, [user, hasViewed, post.id]);


  const handleEmojiHover = (emoji: string) => {
    setHoveredEmoji(emoji);
  };

  const handleEmojiLeave = () => {
    setHoveredEmoji(null);
  };

  const handleReactHover = () => {
    if (closeTimeout.current) {
      clearTimeout(closeTimeout.current);
      closeTimeout.current = null;
    }
    setShowReactionPicker(true);
  };

  const handleReactLeave = () => {
    // ❗ Don't close quick reactions if emoji picker is open
    if (showEmojiPicker) return;

    closeTimeout.current = setTimeout(() => {
      setShowReactionPicker(false);
    }, 300);
  };

  const handleDeleteClick = () => {
    setShowDeleteConfirm(true);
    setShowMenu(false);
  };

  const handleDeleteConfirm = () => {
    onDelete?.(post.id);
    setShowDeleteConfirm(false);
  };

  const handleDeleteCancel = () => {
    setShowDeleteConfirm(false);
  };

  const handleFollow = async (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (!user) {
      toast.error("Please sign in to tap in");
      return;
    }

    try {
      setFollowCheckLoading(true);
      if (isFollowing) {
        const success = await unfollowUser(user.id, post.author.id);
        if (success) {
          setIsFollowing(false);
          toast.success("Untapped");
        } else {
          toast.error("Failed to untap");
        }
      } else {
        const success = await followUser(user.id, post.author.id);
        if (success) {
          setIsFollowing(true);
          toast.success("Tapped in!");
        } else {
          toast.error("Failed to tap in");
        }
      }
    } catch (error) {
      console.error("Error handling follow:", error);
      toast.error("Something went wrong");
    } finally {
      setFollowCheckLoading(false);
    }
  };

  const requireSignedIn = (): boolean => {
    if (!user) {
      toast.error("Please sign in to continue");
      return false;
    }
    return true;
  };

  const persistPostSaveToggle = async (collectionId?: string | null) => {
    if (!requireSignedIn() || !user) return;
    if (post.author?.id === user.id) {
      toast.success("This is your post");
      return;
    }
    try {
      setSavingPost(true);
      const { saved } = await apiClient.post<{ saved: boolean }>(
        `/api/posts/${post.id}/save`,
        collectionId ? { collection_id: collectionId } : undefined
      );
      setPostSaved(saved);
      onSaveStateChange?.(post.id, saved);
      if (saved) {
        logEngagementEvent({
          userId: user.id,
          postId: post.id,
          type: "save",
          contentType: "post",
        });
        toast.success("Post saved");
      } else {
        logEngagementEvent({
          userId: user.id,
          postId: post.id,
          type: "unsave",
          contentType: "post",
        });
        toast.success("Removed from saved");
      }
    } catch {
      toast.error("Could not update saved posts");
    } finally {
      setSavingPost(false);
    }
  };

  const savePostFromMenu = async () => {
    if (!requireSignedIn() || !user) return;
    if (post.author?.id === user.id) {
      toast.success("This is your post");
      return;
    }
    if (postSaved) {
      toast.success("Already in your saved list");
      return;
    }
    setShowMenu(false);
    setShowSaveDialog(true);
  };

  const unsavePostFromMenu = async () => {
    if (!postSaved) {
      toast.success("This post isn't in your saved list");
      return;
    }
    await persistPostSaveToggle();
  };

  const canAddCollection = Boolean(postSaved && savedChipLabel && !collectionName);

  const openAddCollection = () => {
    if (!requireSignedIn() || !user) return;
    setShowMenu(false);
    setShowAddCollectionDialog(true);
  };

  const addPostToCollection = async (collectionId: string | null) => {
    if (!collectionId) {
      toast.error("Choose a collection");
      return false;
    }
    try {
      setSavingPost(true);
      const res = await apiClient.patch<{ saved: boolean; collection_id: string | null }>(
        `/api/posts/${post.id}/save`,
        { collection_id: collectionId }
      );
      if (res.collection_id !== collectionId) {
        toast.error("Could not add post to collection");
        return false;
      }
      onSavedCollectionAdded?.(post.id, collectionId, null);
      toast.success("Added to collection");
      return true;
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Could not add post to collection");
      return false;
    } finally {
      setSavingPost(false);
    }
  };

  const repostPostFromMenu = async () => {
    if (!requireSignedIn()) return;
    if (post.is_reposted) {
      toast.success("You already reposted this post");
      return;
    }
    try {
      if (onRepost) {
        await onRepost(post.id);
      } else {
        await apiClient.post<{ repost: Post }>(`/api/posts/${post.id}/repost`);
      }
      toast.success("Reposted to your feed");
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        toast.success("You already reposted this post");
        return;
      }
      toast.error("Could not repost");
    }
  };

  // Navigate to user profile
  const handleUserProfileClick = () => {
    router.push(`/user/${post.author.id}`);
  };

  // Handle edit post
  const handleEditClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsEditing(true);
    setShowMenu(false);
  };

  const handleSaveEdit = async (postData: PostSubmitData) => {
    try {
      const updatePayload: Record<string, any> = {
        content: postData.content,
        category: postData.category,
        media_type: postData.media_type,
        media_urls: postData.media_urls ?? [],
        location: postData.location || null,
        background_id: postData.background_id ?? null,
        link_preview: postData.link_preview ?? null,
        visibility: postData.visibility,
        feeling: postData.feeling ?? null,
        tagged_user_ids: postData.tagged_user_ids ?? [],
        updated_at: new Date().toISOString(),
      };

      const response = await apiClient.patch<{
        data: {
          content: string;
          category: PostCategory;
          media_urls?: string[];
          media_type?: string;
          tags?: string[];
          background_id?: string | null;
          visibility?: "public" | "friends" | "only_me";
          feeling?: { emoji: string; label: string } | null;
          tagged_users?: Array<{
            id: string;
            username: string;
            full_name: string;
            avatar_url: string | null;
          }>;
          link_preview?: StoredLinkPreview | null;
        };
      }>(`/api/posts/${post.id}`, updatePayload);

      if (onEdit) {
        onEdit(post.id, {
          content: response.data.content,
          category: response.data.category,
          media_urls: response.data.media_urls,
          media_type: response.data.media_type,
          tags: response.data.tags,
          background_id: response.data.background_id ?? null,
          visibility: response.data.visibility ?? postData.visibility,
          feeling: response.data.feeling ?? null,
          tagged_users: response.data.tagged_users ?? [],
          link_preview: response.data.link_preview ?? postData.link_preview ?? null,
        });
      }

      setIsEditing(false);
      toast.success("Post updated successfully");
    } catch (error) {
      console.error("Error updating post:", error);
      toast.error("Failed to update post");
    }
  };

  const handleCancelEdit = () => {
    setIsEditing(false);
  };

  // Close menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setShowMenu(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const isOwnPost = Boolean(
    user && post.author && post.author.id === user.id
  );

  // Open image viewer on image click
  const handleImageClick = (index: number) => {
    setImageViewerIndex(index);
    setImageViewerOpen(true);
  };

  const isImageFile = (url: string): boolean =>
    isImageMediaUrl(url) && !isBunnyStreamVideoUrl(url);

  const isVideoFile = (url: string): boolean => isBunnyStreamVideoUrl(url);

  const imageUrls = (post.media_urls || []).filter(isImageFile);


  // Format reaction summary (Facebook style: "John, Mary and 5 others")
  const formatReactionSummary = (reactionGroup: any): string => {
    if (!reactionGroup || reactionGroup.count === 0) return "";

    const users = reactionGroup.users || [];
    const count = reactionGroup.count;

    if (count === 0) return "";
    if (count === 1 && users.length > 0) {
      return users[0].full_name || users[0].username;
    }
    if (count === 2 && users.length >= 2) {
      return `${users[0].full_name || users[0].username} and ${
        users[1].full_name || users[1].username
      }`;
    }
    if (users.length > 0) {
      const remaining = count - users.length;
      if (remaining > 0) {
        return `${
          users[0].full_name || users[0].username
        } and ${remaining} other${remaining !== 1 ? "s" : ""}`;
      } else {
        const names = users
          .slice(0, 2)
          .map((u: any) => u.full_name || u.username)
          .join(", ");
        return `${names} and ${count - 2} other${count - 2 !== 1 ? "s" : ""}`;
      }
    }
    return `${count} reaction${count !== 1 ? "s" : ""}`;
  };

  // Get all reaction groups sorted by count
  const getReactionGroups = () => {
    return (reactions.groups || [])
      .filter((reaction) => reaction && reaction.count > 0)
      .sort((a, b) => b.count - a.count);
  };

  const renderMedia = (url: string, index: number, layout: PostMediaLayout) => {
    const openLightbox = isDetail;
    if (isImageFile(url)) {
      // Find the index of this image within imageUrls (excluding videos)
      const imageIndex = imageUrls.indexOf(url);
      if (layout === "single") {
        return (
          <div
            className="relative w-full cursor-pointer group"
            onClick={
              openLightbox
                ? (e) => {
                    e.stopPropagation();
                    handleImageClick(imageIndex >= 0 ? imageIndex : 0);
                  }
                : undefined
            }
          >
            <img
              src={url}
              alt={`Post media ${index + 1}`}
              className={`block w-full h-auto object-contain bg-neutral-100 transition-transform duration-200 group-hover:brightness-95 ${
                isDetail ? "max-h-[min(80dvh,720px)]" : "max-h-[560px]"
              }`}
              loading="lazy"
              onError={(e) => {
                const target = e.target as HTMLImageElement;
                target.style.display = "none";
              }}
            />
          </div>
        );
      }
      return (
        <div
          className="relative h-full w-full min-h-0 cursor-pointer group"
          onClick={
            openLightbox
              ? (e) => {
                  e.stopPropagation();
                  handleImageClick(imageIndex >= 0 ? imageIndex : 0);
                }
              : undefined
          }
        >
          <img
            src={url}
            alt={`Post media ${index + 1}`}
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-200 group-hover:brightness-95"
            loading="lazy"
            onError={(e) => {
              const target = e.target as HTMLImageElement;
              target.style.display = "none";
            }}
          />
        </div>
      );
    }

    if (isVideoFile(url)) {
      if (isDetail && layout === "single") {
        return <PostDetailVideo src={url} altIndex={index} />;
      }
      // FeedPostVideo uses the shared Video.js player (HLS via @videojs/hlsjs-video).
      return (
        <FeedPostVideo
          id={`${post.id}-${index}`}
          src={url}
          layout={layout}
          altIndex={index}
        />
      );
    }

    return (
      <div
        className={`w-full bg-surface-secondary flex items-center justify-center rounded-lg ${
          layout === "grid" ? "h-full min-h-[4rem]" : "h-32"
        }`}
      >
        <span className="text-content-secondary">Unsupported media file</span>
      </div>
    );
  };

  const handlePostClick = (e: React.MouseEvent) => {
    if (disablePostClick || isEditing) return
    const target = e.target as HTMLElement
    if (
      target.closest('button') ||
      target.closest('a') ||
      target.closest('[role="button"]') ||
      target.closest('[data-edit-modal]')
    ) {
      return
    }
    const hasVisualMedia = (post.media_urls || []).some(
      (url) => isImageFile(url) || isVideoFile(url)
    )
    if (!hasVisualMedia) return
    router.push(`/post/${post.id}`)
  }

  const renderPlainCaption = () => {
    const plainContent = displayContent.trim();
    if (!plainContent) return null;
    const maxCaptionChars = isTheater ? 140 : isDetail ? 200 : 300;
    return (
      <div className="mb-2">
        <ChatRichTextRenderer
          content={displayContent}
          inheritColor
          maxChars={maxCaptionChars}
          expanded={isContentExpanded}
          onToggleExpand={() => setIsContentExpanded((expanded) => !expanded)}
          contentClassName="text-content leading-relaxed break-words text-sm sm:text-base"
        />
      </div>
    );
  };

  if (isHidden) {
    return (
      <div
        className={
          isTheater
            ? "flex h-full items-center justify-center bg-surface p-6"
            : isDetail
            ? "bg-surface rounded-none sm:rounded-2xl p-4"
            : "rounded-2xl border border-border-subtle bg-surface mb-3 p-4"
        }
      >
        <p className="text-sm text-content">Post hidden.</p>
        <p className="mt-1 text-sm text-content-secondary">
          You won&apos;t see this post in this view.
        </p>
        <button
          type="button"
          onClick={() => setIsHidden(false)}
          className="mt-3 text-sm font-semibold text-primary-600 hover:underline"
        >
          Undo
        </button>
      </div>
    );
  }

  return (
    <article
      ref={postRef}
      onClick={handlePostClick}
      className={
        isTheater
          ? `flex h-full min-h-0 flex-col overflow-hidden bg-surface p-3 sm:p-4 ${className}`
          : isDetail
          ? `bg-surface rounded-none sm:rounded-2xl p-3 sm:p-4 ${className}`
          : `mb-3 rounded-2xl border border-border-subtle bg-surface p-3 duration-200 sm:p-4 ${
              (post.media_urls || []).some((url) => isImageFile(url) || isVideoFile(url))
                ? "cursor-pointer"
                : ""
            } ${className}`
      }
    >
      {/* Header */}
      <div className={`flex items-start justify-between mb-2 ${isTheater ? "shrink-0" : ""}`}>
        <div className="flex items-center space-x-3 flex-1 min-w-0">
          <button
            onClick={handleUserProfileClick}
            className="flex space-x-2 flex-1 min-w-0 !no-underline items-center"
            style={{ textDecoration: 'none' }}
          >
            <UserAvatar
              name={post.author.full_name}
              imageUrl={post.author.avatar_url}
              alt={`${post.author.full_name}'s avatar`}
              className="h-8 w-8 sm:h-10 sm:w-10 text-xs sm:text-sm"
              textClassName="text-content-secondary font-medium"
            />
            
            <div>
              {showLocationCheckIn && parsedLocation ? (
                <>
                  <div className="flex min-w-0 items-baseline text-sm sm:text-[15px] text-content leading-snug !no-underline">
                    <span className="font-semibold shrink-0 whitespace-nowrap">
                      {post.author.full_name}
                    </span>
                    <span className="text-content-secondary shrink-0 whitespace-nowrap mx-1">
                      is at
                    </span>
                    <span
                      className="font-semibold min-w-0 truncate"
                      title={parsedLocation.display_name}
                    >
                      {parsedLocation.display_name}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 mt-0.5 flex-wrap text-content-secondary text-xs sm:text-sm">
                    <time dateTime={post.created_at}>
                      {formatDistanceToNow(new Date(post.created_at), {
                        addSuffix: true,
                      })}
                    </time>
                    {parsedLocation.map_title ? (
                      <>
                        <span aria-hidden>·</span>
                        <span className="truncate">{parsedLocation.map_title}</span>
                      </>
                    ) : null}
                    <span aria-hidden>·</span>
                    <Globe className="w-3.5 h-3.5 shrink-0" aria-label="Public" />
                  </div>
                </>
              ) : showFeelingOrPeopleHeader ? (
                <>
                  <div className="min-w-0 text-sm sm:text-[15px] text-content leading-snug !no-underline text-left">
                    <span className="font-semibold">{post.author.full_name}</span>
                    {postFeeling ? (
                      <>
                        <span className="text-content-secondary"> is feeling </span>
                        <span className="font-semibold">
                          {postFeeling.label} {postFeeling.emoji}
                        </span>
                      </>
                    ) : null}
                    {taggedUsers.length > 0 ? (
                      <span className="text-content-secondary">
                        {" with "}
                        {taggedUsers.map((taggedUser, index) => {
                          const taggedName = taggedUser.full_name || taggedUser.username;
                          const isLast = index === taggedUsers.length - 1;
                          const isSecondToLast = index === taggedUsers.length - 2;

                          return (
                            <React.Fragment key={taggedUser.id}>
                              <Link
                                href={`/user/${taggedUser.id}`}
                                onClick={(event) => {
                                  event.stopPropagation();
                                }}
                                className="font-semibold text-primary-600 underline-offset-2 transition-colors hover:text-primary-700 hover:underline active:text-primary-800 focus:outline-none focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-primary-500"
                              >
                                {taggedName}
                              </Link>
                              {!isLast && (isSecondToLast ? " and " : ", ")}
                            </React.Fragment>
                          );
                        })}
                      </span>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-1.5 mt-0.5 flex-wrap text-content-secondary text-xs sm:text-sm">
                    <time dateTime={post.created_at}>
                      {formatDistanceToNow(new Date(post.created_at), {
                        addSuffix: true,
                      })}
                    </time>
                    <span aria-hidden>·</span>
                    <span className="truncate">@{post.author.username}</span>
                    {post.category && post.category !== "general" ? (
                      <>
                        <span aria-hidden>·</span>
                        <span>{getPostCategoryLabel(post.category)}</span>
                      </>
                    ) : null}
                    {isDetail && (
                      <>
                        <span aria-hidden>·</span>
                        <Globe className="w-3.5 h-3.5 shrink-0" aria-label="Public" />
                      </>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center space-x-2 flex-wrap">
                    <h3 className="font-semibold text-content truncate text-sm sm:text-base !no-underline">
                      {post.author.full_name}
                    </h3>

                    <time
                      className="text-content-secondary text-xs sm:text-sm"
                      dateTime={post.created_at}
                    >
                      {formatDistanceToNow(new Date(post.created_at), {
                        addSuffix: true,
                      })}
                    </time>
                  </div>
                    
                  <div className="flex items-center space-x-2 mt-1 flex-wrap">
                    <span className="text-content-secondary truncate text-xs sm:text-sm">
                      @{post.author.username}
                    </span>
                    {post.category && post.category !== "general" ? (
                      <>
                        <span aria-hidden className="text-content-tertiary">
                          ·
                        </span>
                        <span className="text-content-secondary text-xs sm:text-sm">
                          {getPostCategoryLabel(post.category)}
                        </span>
                      </>
                    ) : null}
                    {isDetail && (
                      <>
                        <span aria-hidden className="text-content-tertiary">
                          ·
                        </span>
                        <Globe
                          className="w-3.5 h-3.5 shrink-0 text-content-secondary"
                          aria-label="Public"
                        />
                      </>
                    )}
                    {parsedLocation && hasPostMedia && (
                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(parsedLocation.display_name)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 text-orange-500 hover:text-orange-600 text-xs sm:text-sm transition-colors"
                        title="Open in Google Maps"
                      >
                        <MapPin className="w-3 h-3" />
                        <span className="truncate max-w-[150px] sm:max-w-[200px] underline">
                          {parsedLocation.display_name}
                        </span>
                      </a>
                    )}
                  </div>
                </>
              )}
            </div>
          </button>
        </div>

        <div className="flex shrink-0 items-start gap-1.5">
          {savedChipLabel ? (
            <div className="mt-0.5 flex max-w-[min(100%,14rem)] flex-wrap items-center justify-end gap-1.5 sm:max-w-none">
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
                <Bookmark className="h-3.5 w-3.5" />
                {savedChipLabel}
              </span>
              {collectionName ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-surface-secondary px-2.5 py-1 text-xs font-medium text-content-secondary">
                  <Folder className="h-3.5 w-3.5" />
                  {collectionName}
                </span>
              ) : null}
            </div>
          ) : null}
        <div className="relative flex-shrink-0" ref={menuRef}>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowMenu(!showMenu);
            }}
            className="rounded-full p-2 transition-colors duration-200 hover:bg-surface-secondary focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-400 focus-visible:ring-offset-1"
            aria-label="Post options"
            aria-expanded={showMenu}
            aria-haspopup="menu"
            aria-controls={postOptionsMenuId}
          >
            <MoreHorizontal className="h-5 w-5 text-content-secondary" aria-hidden />
          </button>

          {showMenu && (
            <ul
              id={postOptionsMenuId}
              role="menu"
              aria-label={isOwnPost ? "Your post actions" : "Post actions"}
              className="absolute right-0 top-full z-50 mt-1 m-0 w-[min(100vw-2rem,12rem)] list-none rounded-lg border border-border-subtle bg-surface px-1 py-1"
            >
              {isOwnPost ? (
                <>
                  <li role="none" className="list-none">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleEditClick}
                      className="flex w-full items-start gap-3 px-3 py-1.5 rounded-sm text-left transition-colors hover:bg-surface-secondary focus:outline-none focus-visible:bg-surface-secondary"
                    >
                      <Edit
                        className="mt-0.5 h-5 w-5 shrink-0 text-content-secondary"
                        aria-hidden
                      />
                      <span className="min-w-0">
                        <span className="block text-sm  text-content">
                          Edit post
                        </span>
                     
                      </span>
                    </button>
                  </li>
                  <li role="none" className="list-none ">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleDeleteClick}
                      className="flex w-full items-start gap-3 px-3 py-1.5 rounded-sm text-left transition-colors hover:bg-red-50 focus:outline-none focus-visible:bg-red-50"
                    >
                      <Trash2
                        className="mt-0.5 h-5 w-5 shrink-0 text-red-600"
                        aria-hidden
                      />
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-red-600">
                          Delete post
                        </span>
                       
                      </span>
                    </button>
                  </li>
                </>
              ) : (
                <>
                  {canFollow && (
                    <li role="none" className="list-none">
                      <button
                        type="button"
                        role="menuitem"
                        disabled={followCheckLoading}
                        onClick={async (e) => {
                          e.stopPropagation();
                          await handleFollow(e);
                          setShowMenu(false);
                        }}
                        className="flex w-full items-start gap-3 px-3 py-1.5 rounded-sm text-left transition-colors hover:bg-surface-secondary focus:outline-none focus-visible:bg-surface-secondary disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {followCheckLoading ? (
                          <>
                            <div
                              className="mt-0.5 h-5 w-5 shrink-0 animate-spin rounded-full border-2 border-border border-t-gray-600"
                              aria-hidden
                            />
                            <span className="min-w-0">
                              <span className="block text-sm  text-content">
                                Working…
                              </span>
                             
                            </span>
                          </>
                        ) : isFollowing ? (
                          <>
                            <UserCheck
                              className="mt-0.5 h-5 w-5 shrink-0 text-content-secondary"
                              aria-hidden
                            />
                            <span className="min-w-0">
                              <span className="block text-sm  text-content">
                                UnTap In
                              </span>
                            
                            </span>
                          </>
                        ) : (
                          <>
                            <UserPlus
                              className="mt-0.5 h-5 w-5 shrink-0 text-content-secondary"
                              aria-hidden
                            />
                            <span className="min-w-0">
                              <span className="block text-sm  text-content">
                                Tap In
                              </span>
                              
                            </span>
                          </>
                        )}
                      </button>
                    </li>
                  )}
                  <li
                    role="none"
                    className={`list-none ${canFollow ? "" : ""}`}
                  >
                    {postSaved ? (
                      <>
                        {canAddCollection ? (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={(e) => {
                              e.stopPropagation();
                              openAddCollection();
                            }}
                            className="flex w-full items-start gap-3 px-3 py-1.5 rounded-sm text-left transition-colors hover:bg-surface-secondary focus:outline-none focus-visible:bg-surface-secondary"
                          >
                            <Folder
                              className="mt-0.5 h-5 w-5 shrink-0 text-content-secondary"
                              aria-hidden
                            />
                            <span className="min-w-0">
                              <span className="block whitespace-nowrap text-sm text-content">
                                Add collection
                              </span>
                            </span>
                          </button>
                        ) : null}
                        <button
                          type="button"
                          role="menuitem"
                          onClick={(e) => {
                            e.stopPropagation();
                            void (async () => {
                              await unsavePostFromMenu();
                              setShowMenu(false);
                            })();
                          }}
                          className="flex w-full items-start gap-3 px-3 py-1.5 rounded-sm text-left transition-colors hover:bg-surface-secondary focus:outline-none focus-visible:bg-surface-secondary"
                        >
                          <BookmarkX
                            className="mt-0.5 h-5 w-5 shrink-0 text-content-secondary"
                            aria-hidden
                          />
                          <span className="min-w-0">
                            <span className="block text-sm  text-content">
                              Unsave post
                            </span>
                          </span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={(e) => {
                          e.stopPropagation();
                          void (async () => {
                            await savePostFromMenu();
                            setShowMenu(false);
                          })();
                        }}
                        className="flex w-full items-start gap-3 px-3 py-1.5 rounded-sm text-left transition-colors hover:bg-surface-secondary focus:outline-none focus-visible:bg-surface-secondary"
                      >
                        <Bookmark
                          className="mt-0.5 h-5 w-5 shrink-0 text-content-secondary"
                          aria-hidden
                        />
                        <span className="min-w-0">
                          <span className="block text-sm  text-content">
                            Save post
                          </span>
                          
                        </span>
                      </button>
                    )}
                  </li>
                  <li role="none" className="list-none ">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={(e) => {
                        e.stopPropagation();
                        void (async () => {
                          await repostPostFromMenu();
                          setShowMenu(false);
                        })();
                      }}
                      className="flex w-full items-start gap-3 px-3 py-1.5 rounded-sm text-left transition-colors hover:bg-surface-secondary focus:outline-none focus-visible:bg-surface-secondary"
                    >
                      <Repeat2
                        className="mt-0.5 h-5 w-5 shrink-0 text-content-secondary"
                        aria-hidden
                      />
                      <span className="min-w-0">
                        <span className="block text-sm  text-content">
                          {post.is_reposted ? "Reposted" : "Repost"}
                        </span>
                      </span>
                    </button>
                  </li>
                  <li role="none" className="list-none ">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowMenu(false);
                        setIsHidden(true);
                        onHide?.(post.id);
                      }}
                      className="flex w-full items-start gap-3 px-3 py-1.5 rounded-sm text-left transition-colors hover:bg-surface-secondary focus:outline-none focus-visible:bg-surface-secondary"
                    >
                      <EyeOff
                        className="mt-0.5 h-5 w-5 shrink-0 text-content-secondary"
                        aria-hidden
                      />
                      <span className="min-w-0">
                        <span className="block text-sm  text-content">
                          Hide post
                        </span>
                      </span>
                    </button>
                  </li>
                  <li role="none" className="list-none ">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowMenu(false);
                        if (!requireSignedIn()) return;
                        setShowReportConfirm(true);
                      }}
                      className="flex w-full items-start gap-3 px-3 py-1.5 rounded-sm text-left transition-colors hover:bg-surface-secondary focus:outline-none focus-visible:bg-surface-secondary"
                    >
                      <Flag
                        className="mt-0.5 h-5 w-5 shrink-0 text-content-secondary"
                        aria-hidden
                      />
                      <span className="min-w-0">
                        <span className="block text-sm  text-content">
                          Report post
                        </span>
                      </span>
                    </button>
                  </li>
                </>
              )}
            </ul>
          )}
        </div>
        </div>
      </div>

      <div className={isTheater ? "flex min-h-0 flex-1 flex-col overflow-hidden" : undefined}>

      {/* Caption above location check-in map */}
      {!isEditing && showLocationCheckIn && renderPlainCaption()}

      {!isEditing && showLocationCheckIn && parsedLocation && (
        <PostLocationCheckIn location={parsedLocation} />
      )}

      {/* Edit post - CreatePost renders Facebook-style modal shell */}
      {isEditing && (
        <CreatePost
          editData={{
            id: post.id,
            content: post.content,
            category: post.category,
            media_urls: post.media_urls ?? undefined,
            location: post.location ?? undefined,
            background_id: post.background_id ?? null,
            visibility: post.visibility,
            feeling: post.feeling ?? null,
            tagged_users: post.tagged_users ?? [],
            link_preview: post.link_preview ?? null,
          }}
          onSubmit={handleSaveEdit}
          onCancel={handleCancelEdit}
        />
      )}

      {/* Content */}
      {!isEditing && (
        <>
          {showContentStyledCard && (() => {
            const preset = cardBackgroundPreset;
            const blockBg = preset ? preset.css : legacyGradientForPostId(post.id);
            const contentText = displayContent.trim();
            if (!contentText) return null;
            const longBody = contentText.length > 150;
            const minH = preset ? (longBody ? "min-h-[120px]" : "min-h-[220px]") : "min-h-[250px]";
            const pad = preset && longBody ? "p-6 sm:p-8" : "p-8";
            const textClass = preset
              ? `${preset.textClass} ${longBody ? "text-base sm:text-lg font-medium text-left max-w-none" : "text-xl sm:text-2xl md:text-3xl font-semibold text-center"} leading-relaxed whitespace-pre-wrap break-words`
              : "text-xl sm:text-2xl md:text-3xl font-semibold text-white text-center leading-relaxed whitespace-pre-wrap break-words";
            const readToggleClass = preset
              ? `${preset.textClass} mt-2 text-sm font-semibold opacity-90 underline-offset-2 hover:underline`
              : "mt-2 text-sm font-semibold text-white opacity-90 underline-offset-2 hover:underline";
            return (
              <div
                className={`mb-4 rounded-xl ${pad} ${minH} flex items-center justify-center`}
                style={{ background: blockBg }}
              >
                <div className={preset && longBody ? "w-full" : "text-center w-full"}>
                  <ChatRichTextRenderer
                    content={displayContent}
                    inheritColor
                    contentClassName={textClass}
                  />
                 
                </div>
              </div>
            );
          })()}
          {!showContentStyledCard && !showLocationCheckIn && renderPlainCaption()}
          <PostLinkPreview text={post.content} stored={post.link_preview} className="mb-3" />

          {post.reposted_post ? (
            <div
              role="link"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                router.push(`/post/${post.reposted_post!.id}`);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  e.stopPropagation();
                  router.push(`/post/${post.reposted_post!.id}`);
                }
              }}
              className="mb-3 cursor-pointer rounded-xl border border-border p-3 transition-colors"
            >
              {post.reposted_post.author ? (
                <div className="flex items-center gap-2 mb-2 min-w-0">
                  <UserAvatar
                    name={post.reposted_post.author.full_name}
                    imageUrl={post.reposted_post.author.avatar_url}
                    alt={`${post.reposted_post.author.full_name}'s avatar`}
                    className="h-8 w-8 text-xs"
                    textClassName="text-content-secondary font-medium"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-content">
                      {post.reposted_post.author.full_name}
                    </p>
                    <p className="truncate text-xs text-content-secondary">
                      @{post.reposted_post.author.username}
                    </p>
                  </div>
                </div>
              ) : null}
              {displayRepostContent.trim() ? (
                <ChatRichTextRenderer
                  content={displayRepostContent}
                  inheritColor
                  contentClassName="text-sm text-content line-clamp-4 whitespace-pre-wrap break-words"
                />
              ) : null}
              <PostLinkPreview
                text={post.reposted_post.content}
                stored={post.reposted_post.link_preview}
                className="mt-2"
              />
              {post.reposted_post.media_urls &&
                post.reposted_post.media_urls.length > 0 &&
                (isImageFile(post.reposted_post.media_urls[0]) ? (
                  <img
                    src={post.reposted_post.media_urls[0]}
                    alt=""
                    className="mt-2 block h-auto max-h-[560px] w-full rounded-lg object-contain"
                    loading="lazy"
                  />
                ) : isVideoFile(post.reposted_post.media_urls[0]) ? (
                  <div
                    className="mt-2"
                    onClick={(event) => event.stopPropagation()}
                  >
                    {renderMedia(post.reposted_post.media_urls[0], 0, "single")}
                  </div>
                ) : null)}
            </div>
          ) : post.repost_of_id ? (
            <p className="mb-3 text-sm text-content-secondary italic">
              This post is no longer available
            </p>
          ) : null}
        </>
      )}

      {/* Media - style grid */}
      {!hideMedia && !post.reposted_post && post.media_urls && post.media_urls.length > 0 && (
        <div className="mb-2 -mx-3 sm:-mx-4">
          {(() => {
            const mediaCount = post.media_urls!.length;
            const visibleMedia = post.media_urls!.slice(0, mediaCount === 1 ? 1 : mediaCount === 2 ? 2 : mediaCount === 3 ? 3 : 4);
            const extraCount = mediaCount - visibleMedia.length;

            if (mediaCount === 1) {
              return (
                <div className="overflow-hidden rounded-lg">
                  {renderMedia(visibleMedia[0], 0, "single")}
                </div>
              );
            }

            if (mediaCount === 2) {
              return (
                <div className="grid grid-cols-2 gap-0.5">
                  {visibleMedia.map((url, index) => (
                    <div
                      key={`${post.id}-media-${index}`}
                      className="relative min-h-0 overflow-hidden aspect-square"
                    >
                      {renderMedia(url, index, "grid")}
                    </div>
                  ))}
                </div>
              );
            }

            if (mediaCount === 3) {
              return (
                <div className="grid grid-cols-2 gap-0.5">
                  <div className="relative col-span-2 min-h-0 overflow-hidden aspect-video">
                    {renderMedia(visibleMedia[0], 0, "grid")}
                  </div>
                  {visibleMedia.slice(1).map((url, index) => (
                    <div
                      key={`${post.id}-media-${index + 1}`}
                      className="relative min-h-0 overflow-hidden aspect-square"
                    >
                      {renderMedia(url, index + 1, "grid")}
                    </div>
                  ))}
                </div>
              );
            }

            // 4+ images: 2x2 grid with +N overlay on last cell
            return (
              <div className="grid grid-cols-2 gap-0.5">
                {visibleMedia.map((url, index) => (
                  <div
                    key={`${post.id}-media-${index}`}
                    className="relative min-h-0 overflow-hidden aspect-square"
                  >
                    {renderMedia(url, index, "grid")}
                    {/* +N overlay on the last visible image if there are more */}
                    {index === visibleMedia.length - 1 && extraCount > 0 && (
                      <div
                        className="absolute inset-0 bg-black/50 flex items-center justify-center cursor-pointer"
                        aria-hidden
                      >
                        <span className="text-white text-3xl font-bold">
                          +{extraCount}
                        </span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            );
          })()}
        </div>
      )}
      {/* Engagement Stats & Actions */}
      <PostEngagement
        reactionGroups={getReactionGroups()}
        totalReactionCount={reactions.totalCount}
        commentsCount={commentsCount}
        sharesCount={post.shares_count}
        viewsCount={post.views_count}
        showViews={!!(post.media_urls && post.media_urls.some((url) => isVideoFile(url)))}
        isShared={isShared}
        onLike={(emoji) => {
              if (onEmojiReaction) {
                return onEmojiReaction(post.id, emoji || "👍");
              } else {
                return onLike(post.id);
              }
            }}
        onComment={() => {
          if (isDetail) {
            const composer = document.getElementById(`post-${post.id}-comment-input`);
            document.getElementById(`post-${post.id}-comments`)?.scrollIntoView({
              behavior: "smooth",
              block: "start",
            });
            composer?.focus();
            return;
          }
          setShowInlineComments((prev) => !prev);
        }}
        onShare={() => {
          onShare(post.id);
        }}
        onUserClick={(userId) => router.push(`/user/${userId}`)}
        postId={post.id}
      />
      {/* Delete Confirmation Dialog */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-surface rounded-lg p-6 max-w-md w-full mx-4">
            <h3 className="text-lg font-semibold text-content mb-2">
              Delete Post
            </h3>
            <p className="text-content-secondary mb-6">
              Are you sure you want to delete this post? This action cannot be
              undone.
            </p>
            <div className="flex space-x-3 justify-end">
              <button
                onClick={handleDeleteCancel}
                className="px-4 py-2 text-content-secondary hover:text-gray-800 transition-colors duration-200"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteConfirm}
                className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors duration-200"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      <ReportPostModal
        postId={post.id}
        isOpen={showReportConfirm}
        onClose={() => setShowReportConfirm(false)}
        onSubmitted={() => onReport?.(post.id)}
      />

      <SaveToCollectionDialog
        open={showSaveDialog}
        saving={savingPost}
        onClose={() => setShowSaveDialog(false)}
        onConfirm={async (collectionId) => {
          await persistPostSaveToggle(collectionId);
          setShowSaveDialog(false);
        }}
      />

      <SaveToCollectionDialog
        open={showAddCollectionDialog}
        saving={savingPost}
        mode="add"
        onClose={() => setShowAddCollectionDialog(false)}
        onCollectionCreated={onSavedCollectionCreated}
        onConfirm={async (collectionId) => {
          const added = await addPostToCollection(collectionId);
          if (added) setShowAddCollectionDialog(false);
        }}
      />

      {/* Image Viewer - Facebook style lightbox */}
      {imageUrls.length > 0 && (
        <ImageViewer
          images={imageUrls}
          initialIndex={imageViewerIndex}
          isOpen={imageViewerOpen}
          onClose={() => setImageViewerOpen(false)}
        />
      )}

      {/* Inline Comments Section  */}
      {showInlineComments && (
        <div
          id={`post-${post.id}-comments`}
          className={`border-t border-gray-100 mt-3 ${
            isTheater ? "flex min-h-0 flex-1 flex-col overflow-hidden" : ""
          }`}
          onClick={(e) => e.stopPropagation()}
        >
          <CommentsSection
            postId={post.id}
            isOpen={true}
            onClose={() => {
              if (!isDetail) setShowInlineComments(false);
            }}
            canComment={canComment}
            initialComments={isDetail ? undefined : post.comments}
            totalCommentsCount={post.comments_count}
            highlightCommentId={highlightCommentId}
            stickyComposer={isDetail}
            scrollable={isTheater}
            composerInputId={`post-${post.id}-comment-input`}
            onCommentCountChange={(delta) => {
              setCommentsCount((prev) => Math.max(0, prev + delta));
            }}
          />
        </div>
      )}

      </div>

    </article>
  );
});

PostCard.displayName = 'PostCard';
