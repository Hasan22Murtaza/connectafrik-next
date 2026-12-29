import type { MessageTranslationLanguageCode } from '@/features/chat/constants/messageTranslationLanguages'
import type { PostCategory } from '@/shared/constants/postCategories'

export type { PostCategory }

export interface User {
  id: string
  email: string
  username?: string
  full_name?: string
}

/** Per-post audience (DB: public | friends | only_me) */
export type PostVisibility = 'public' | 'friends' | 'only_me'

export interface Post {
  id: string
  content: string
  category: PostCategory
  author_id: string
  media_urls?: string[]
  /** Who can see this post: public, friends, only_me */
  visibility?: PostVisibility
  likes_count: number
  comments_count: number
  shares_count: number
  created_at: string
  updated_at: string
}

/** Visibility / permission enum used in profiles (DB: public | friends | private | everyone | none) */
export type ProfileVisibilityLevel = 'public' | 'friends' | 'private' | 'everyone' | 'none'

export interface Profile {
  id: string
  username: string
  full_name: string
  first_name?: string
  last_name?: string
  avatar_url?: string | null
  banner_image?: string | null
  country?: string
  address?: string | null
  city?: string | null
  state?: string | null
  zipcode?: string | null
  location?: string | null
  bio?: string
  birthday?: string
  gender?: string
  phone_number?: string | null
  created_at: string
  updated_at: string
  // Privacy & visibility (aligned with public.profiles)
  profile_visibility?: ProfileVisibilityLevel
  post_visibility?: ProfileVisibilityLevel
  allow_comments?: ProfileVisibilityLevel
  allow_follows?: ProfileVisibilityLevel
  allow_direct_messages?: ProfileVisibilityLevel
  show_online_status?: boolean
  show_last_seen?: boolean
  show_location?: boolean
  show_phone?: boolean
  show_email?: boolean
  show_followers?: boolean
  show_following?: boolean
  show_country?: boolean
  show_followers_count?: boolean
  show_read_receipts?: boolean
  // Chat privacy: control recording / screen capture in chats with this user
  is_record?: boolean
  is_capture?: boolean
  // Notification settings
  email_notifications?: boolean
  push_notifications?: boolean
  comment_notifications?: boolean
  like_notifications?: boolean
  follow_notifications?: boolean
  message_notifications?: boolean
  mention_notifications?: boolean
  post_updates?: boolean
  // Security
  two_factor_enabled?: boolean
  login_alerts?: boolean
  data_download_requested?: boolean
  /** Chat translate target. `off` is “My language (default)” and leaves messages as written. */
  message_translation_language?: MessageTranslationLanguageCode
  /** Live counts from GET /api/users/me */
  follower_count?: number
  following_count?: number
  posts_count?: number
  reels_count?: number
  saved_posts_count?: number
  saved_reels_count?: number
  saved_count?: number
  friends_count?: number
}

export interface UserProfile {
  id: string
  username: string
  full_name: string
  avatar_url: string | null
  banner_image?: string | null
  bio: string | null
  country: string | null
  address?: string | null
  city?: string | null
  state?: string | null
  zipcode?: string | null
  /** Optional DB column; otherwise use structured address fields. */
  location?: string | null
  website: string | null
  birthday: string | null
  gender: string | null
  is_verified: boolean
  followers_count: number
  following_count: number
  posts_count: number
  reels_count?: number
  saved_posts_count?: number
  saved_reels_count?: number
  saved_count?: number
  friends_count?: number
  created_at: string
  /** Latest active story the viewer can open. */
  story_id?: string | null
  storyId?: string | null
}

/** User profile including visibility/privacy settings (for viewing other users) */
export type UserProfileWithVisibility = UserProfile & Partial<Pick<Profile,
  'profile_visibility' | 'post_visibility' | 'allow_comments' | 'allow_follows' | 'allow_direct_messages' |
  'show_country' | 'show_phone' | 'show_email' | 'show_followers' | 'show_following' | 'show_followers_count' |
  'show_last_seen' | 'show_online_status' | 'show_location' | 'is_record' | 'is_capture' | 'show_read_receipts'>>
  & { profile_restricted?: boolean; permissions?: {
    can_view?: boolean
    can_follow?: boolean
    can_friend_request?: boolean
    can_message?: boolean
    can_call?: boolean
    can_view_online_status?: boolean
    can_view_last_seen?: boolean
  } }

export interface MutualFriend {
  user_id: string
  username: string
  full_name: string
  avatar_url: string | null
  banner_image?: string | null
}

export interface Friend {
  id: string
  username: string
  full_name: string
  avatar_url?: string
  banner_image?: string | null
  country?: string
  bio?: string
  friendship_date?: string
  birthday?: string
  mutual_friends_count?: number
  mutual_friends?: MutualFriend[]
}

export interface FriendRequest {
  id: string
  requester_id: string
  recipient_id: string
  status: string
  message?: string
  created_at: string
  requester?: {
    id: string
    username: string
    full_name: string
    avatar_url?: string
    banner_image?: string | null
    country?: string
  }
  mutualFriendsCount?: number
  mutual_friends_count?: number
  mutual_friends?: MutualFriend[]
}

export interface Comment {
  id: string
  post_id: string
  author_id: string
  content: string
  parent_id?: string
  likes_count: number
  created_at: string
  updated_at: string
}

// Groups-related types
export interface Group {
  id: string
  creator_id: string
  name: string
  description: string
  category: 'politics' | 'culture' | 'education' | 'business' | 'community' | 'activism' | 'development'
  goals: string[]
  avatar_url?: string
  banner_url?: string
  member_count: number
  max_members: number
  is_public: boolean
  is_verified: boolean
  is_active: boolean
  location?: string
  country?: string
  tags: string[]
  rules: string[]
  require_post_approval?: boolean
  created_at: string
  updated_at: string
  creator?: {
    id: string
    username: string
    full_name: string
    avatar_url?: string
  }
  membership?: GroupMembership
  threadId?: string | null
  pending_join_count?: number
  pending_report_count?: number
}

export interface GroupMembership {
  id: string
  group_id: string
  user_id: string
  role: 'admin' | 'co_admin' | 'manager' | 'member'
  status: 'active' | 'pending' | 'invited' | 'banned' | 'left' | 'rejected'
  posting_restricted?: boolean
  joined_at: string
  updated_at: string
  user?: {
    id: string
    username: string
    full_name: string
    avatar_url?: string
  }
}

export interface GroupPost {
  id: string
  group_id: string
  author_id: string
  title: string
  content: string
  post_type: 'discussion' | 'goal_update' | 'announcement' | 'event' | 'resource'
  media_urls: string[]
  likes_count: number
  comments_count: number
  is_pinned: boolean
  is_deleted: boolean
  moderation_status?: 'pending' | 'approved' | 'rejected'
  is_hidden?: boolean
  is_restricted?: boolean
  created_at: string
  updated_at: string
  author?: {
    id: string
    username: string
    full_name: string
    avatar_url?: string
  }
}

export interface GroupEvent {
  id: string
  group_id: string
  creator_id: string
  title: string
  description: string
  event_type: 'meeting' | 'action' | 'workshop' | 'discussion' | 'social'
  start_time: string
  end_time?: string
  location?: string
  is_virtual: boolean
  max_attendees: number
  attendee_count: number
  is_public: boolean
  status: 'scheduled' | 'ongoing' | 'completed' | 'cancelled'
  created_at: string
  updated_at: string
  creator?: {
    id: string
    username: string
    full_name: string
    avatar_url?: string
  }
}

export interface GroupGoal {
  id: string
  group_id: string
  title: string
  description?: string
  target_date?: string
  status: 'active' | 'completed' | 'paused' | 'cancelled'
  progress_percentage: number
  created_by: string
  created_at: string
  updated_at: string
  creator?: {
    id: string
    username: string
    full_name: string
    avatar_url?: string
  }
}

// Marketplace types (TradeHub UI; backend table/routes remain products/marketplace)
export interface Product {
  id: string
  seller_id: string
  title: string
  description: string
  price: number
  currency: 'USD' | 'EUR' | 'GBP' | 'GHS' | 'NGN' | 'KES' | 'ZAR' | 'XOF' | 'XAF'
  /** Category slug (TradeHub categories or legacy marketplace values). */
  category: string
  /** Subcategory slug stored on products.subcategory. */
  subcategory?: string | null
  condition: 'new' | 'like-new' | 'good' | 'fair' | 'for-parts'
  location?: string
  country?: string
  latitude?: number | null
  longitude?: number | null
  images: string[]
  tags: string[]
  stock_quantity: number
  is_available: boolean
  is_featured: boolean
  views_count: number
  saves_count: number
  created_at: string
  updated_at: string
  seller?: {
    id: string
    username: string
    full_name: string
    avatar_url?: string
    bio?: string
  }
  is_saved?: boolean
  // Optional fields for reviews and ratings
  shipping_available?: boolean
  contact_phone?: string
  average_rating?: number
  reviews_count?: number
  rating_1_count?: number
  rating_2_count?: number
  rating_3_count?: number
  rating_4_count?: number
  rating_5_count?: number
}