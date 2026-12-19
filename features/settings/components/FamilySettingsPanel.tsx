'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import {
  Activity,
  AlertTriangle,
  Award,
  ChevronDown,
  Clock,
  Eye,
  FileText,
  Film,
  Image,
  Info,
  Lock,
  Mail,
  MessageSquare,
  Mic,
  Phone,
  Search,
  Shield,
  ShoppingBag,
  Trash2,
  User,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  Video,
  X,
} from '@/shared/icons'
import { getPasswordRequirements, isPasswordValid } from '@/lib/auth/password'
import { REEL_CATEGORIES } from '@/shared/types/reels'
import {
  SettingsCard,
  SettingsSectionHeader,
  SettingsToggleRow,
  settingsInputClass,
  settingsLabelClass,
} from './SettingsPrimitives'
import { familyService, type FamilyMeStatus, type FamilyOverview } from '../services/familyService'
import {
  areAllMessageTypesLocked,
  type ActivitySummary,
  type FamilyInvitation,
  type FamilyMember,
  type FamilyMemberRole,
  type ParentalControls,
  type SafetyAlert,
  type ScreenTimeDailyHistory,
  type ScreenTimeRules,
} from '@/shared/types/family'
import { ApiError } from '@/lib/api-client'
import { useProfile } from '@/shared/hooks/useProfile'
import { ageFromBirthday, FAMILY_TEEN_MIN_AGE, isAdultForFamily } from '@/lib/family/age'
import { ScreenTimeUsageChart } from '@/features/family/components/ScreenTimeUsageChart'

type MemberView = 'list' | 'controls' | 'screen-time' | 'activity' | 'alerts' | 'friends'
type SettingsIcon = React.ComponentType<{ className?: string }>

const AVATAR_FALLBACK = '/assets/images/profile-dp.svg'

function formatMinutes(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60)
  const m = totalMinutes % 60
  if (h <= 0) return `${m}m`
  return `${h}h ${m}m`
}

function memberLabel(m: FamilyMember) {
  return m.profile?.full_name || m.profile?.username || 'Member'
}

function memberInitials(m: FamilyMember) {
  const name = memberLabel(m).trim()
  if (!name || name === 'Member') return '?'
  const parts = name.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0]![0]!}${parts[1]![0]!}`.toUpperCase()
  }
  return name.slice(0, 2).toUpperCase()
}

function roleLabel(role: string) {
  if (role === 'parent') return 'Parent'
  if (role === 'teen') return 'Teen'
  if (role === 'member') return 'Member'
  return 'Child'
}

function canParentControlMember(member: FamilyMember): boolean {
  if (member.role === 'child') return true
  if (member.role === 'teen') return member.parental_oversight_enabled === true
  return false
}

function MemberAvatar({
  avatarUrl,
  name,
  initials,
  size = 'md',
}: {
  avatarUrl?: string | null
  name: string
  initials?: string
  size?: 'sm' | 'md' | 'lg'
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const sizeClass =
    size === 'lg' ? 'h-14 w-14 text-base' : size === 'sm' ? 'h-9 w-9 text-xs' : 'h-11 w-11 text-sm'
  const src = avatarUrl && avatarUrl !== failedUrl ? avatarUrl : null

  return (
    <div
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface-secondary text-content-secondary ring-2 ring-surface ${sizeClass}`}
    >
      {src ? (
        <img
          src={src}
          alt=""
          className="h-full w-full object-cover"
          onError={() => setFailedUrl(src)}
        />
      ) : initials ? (
        <span className="font-semibold text-primary" aria-hidden>
          {initials}
        </span>
      ) : (
        <img src={AVATAR_FALLBACK} alt="" className="h-full w-full object-cover" />
      )}
      <span className="sr-only">{name}</span>
    </div>
  )
}

function RoleBadge({ role }: { role: string }) {
  const styles =
    role === 'parent'
      ? 'bg-primary/10 text-primary'
      : role === 'teen'
        ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400'
        : role === 'member'
          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
          : 'bg-sky-500/10 text-sky-700 dark:text-sky-400'

  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold tracking-wide ${styles}`}
    >
      {roleLabel(role)}
    </span>
  )
}

type RoleFilter = 'all' | FamilyMemberRole

const ROLE_SORT_ORDER: Record<FamilyMemberRole, number> = {
  parent: 0,
  teen: 1,
  child: 2,
  member: 3,
}

const ROLE_FILTER_OPTIONS: FamilyMemberRole[] = ['parent', 'teen', 'child', 'member']

function memberProfileHref(member: FamilyMember, isYou: boolean): string {
  if (isYou) return '/profile'
  return `/user/${encodeURIComponent(member.user_id)}`
}

function memberMatchesQuery(member: FamilyMember, query: string): boolean {
  if (!query) return true
  const haystack = [
    member.profile?.full_name,
    member.profile?.username,
    member.role,
    member.status,
    member.relationship,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
  return haystack.includes(query)
}

function sortFamilyMembers(a: FamilyMember, b: FamilyMember): number {
  const roleDiff = (ROLE_SORT_ORDER[a.role] ?? 99) - (ROLE_SORT_ORDER[b.role] ?? 99)
  if (roleDiff !== 0) return roleDiff
  return memberLabel(a).localeCompare(memberLabel(b), undefined, { sensitivity: 'base' })
}

function FamilyMemberRow({
  member,
  isYou,
  avatarUrl,
  actions,
  expanded,
  onToggleManage,
}: {
  member: FamilyMember
  isYou: boolean
  avatarUrl?: string | null
  actions?: React.ReactNode
  expanded: boolean
  onToggleManage?: () => void
}) {
  const displayName = isYou ? 'You' : memberLabel(member)
  const href = memberProfileHref(member, isYou)
  const hasActions = Boolean(actions)

  return (
    <li className="px-4 py-3 sm:px-5">
      <div className="flex items-center gap-3">
        <Link
          href={href}
          className="group flex min-w-0 flex-1 items-center gap-3 rounded-[12px] outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          <MemberAvatar
            avatarUrl={avatarUrl}
            name={displayName}
            initials={memberInitials(member)}
            size="md"
          />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-2">
              <p className="truncate text-[15px] font-semibold text-content group-hover:text-primary group-hover:underline">
                {displayName}
              </p>
              <RoleBadge role={member.role} />
              {isYou ? (
                <span className="inline-flex shrink-0 items-center rounded-full bg-surface-secondary px-2 py-0.5 text-[11px] font-medium text-content-secondary">
                  You
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 truncate text-sm text-content-secondary">
              {member.profile?.username ? `@${member.profile.username}` : 'No username'}
              {' · '}
              {member.status}
            </p>
          </div>
        </Link>
        {hasActions && onToggleManage ? (
          <button
            type="button"
            onClick={onToggleManage}
            className="inline-flex shrink-0 items-center gap-1 rounded-[10px] border border-border px-2.5 py-1.5 text-xs font-medium text-content transition-colors hover:bg-surface-secondary"
            aria-expanded={expanded}
            aria-label={`Manage ${displayName}`}
          >
            Manage
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${expanded ? 'rotate-180' : ''}`}
              aria-hidden
            />
          </button>
        ) : null}
      </div>
      {hasActions && expanded ? (
        <div className="mt-2.5 flex flex-wrap gap-2 pl-0 sm:pl-14">{actions}</div>
      ) : null}
    </li>
  )
}

/** Flat loopable member list — search/filter when the roster grows. */
function FamilyMemberRoster({
  members,
  currentUserId,
  currentUserAvatarUrl,
  renderActions,
}: {
  members: FamilyMember[]
  currentUserId?: string | null
  currentUserAvatarUrl?: string | null
  renderActions?: (member: FamilyMember, isYou: boolean) => React.ReactNode
}) {
  const [query, setQuery] = useState('')
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all')
  const [expandedId, setExpandedId] = useState<string | null>(null)

  const showTools = members.length > 4

  const roleCounts = useMemo(() => {
    const counts: Partial<Record<FamilyMemberRole, number>> = {}
    for (const m of members) {
      counts[m.role] = (counts[m.role] || 0) + 1
    }
    return counts
  }, [members])

  const availableFilters = useMemo(() => {
    const filters: Array<{ id: RoleFilter; label: string; count: number }> = [
      { id: 'all', label: 'All', count: members.length },
    ]
    for (const role of ROLE_FILTER_OPTIONS) {
      const count = roleCounts[role] || 0
      if (count > 0) {
        filters.push({
          id: role,
          label: role === 'child' ? 'Children' : `${roleLabel(role)}s`,
          count,
        })
      }
    }
    return filters
  }, [members.length, roleCounts])

  const visibleMembers = useMemo(() => {
    const q = query.trim().toLowerCase()
    return members
      .filter((m) => {
        if (roleFilter !== 'all' && m.role !== roleFilter) return false
        return memberMatchesQuery(m, q)
      })
      .slice()
      .sort(sortFamilyMembers)
  }, [members, query, roleFilter])

  return (
    <div>
      {showTools ? (
        <div className="space-y-2.5 border-b border-border-subtle px-4 py-3 sm:px-5">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-content-tertiary"
              aria-hidden
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search members"
              className={`${settingsInputClass} pl-9`}
              aria-label="Search family members"
            />
          </div>
          {availableFilters.length > 2 ? (
            <div className="flex flex-wrap gap-1.5">
              {availableFilters.map((filter) => {
                const active = roleFilter === filter.id
                return (
                  <button
                    key={filter.id}
                    type="button"
                    onClick={() => setRoleFilter(filter.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-primary text-white'
                        : 'bg-surface-secondary text-content-secondary hover:bg-surface-secondary/80'
                    }`}
                  >
                    {filter.label}
                    <span className={active ? 'text-white/80' : 'text-content-tertiary'}>
                      {filter.count}
                    </span>
                  </button>
                )
              })}
            </div>
          ) : null}
        </div>
      ) : null}

      {visibleMembers.length === 0 ? (
        <div className="px-4 py-8 text-center text-sm text-content-secondary sm:px-5">
          {members.length === 0
            ? 'No family members to show yet.'
            : 'No members match your search or filter.'}
        </div>
      ) : (
        <ul className="max-h-[min(28rem,60vh)] divide-y divide-border-subtle overflow-y-auto overscroll-contain">
          {visibleMembers.map((member) => {
            const isYou = Boolean(currentUserId && member.user_id === currentUserId)
            const actions = renderActions?.(member, isYou) ?? null
            return (
              <FamilyMemberRow
                key={member.id}
                member={member}
                isYou={isYou}
                avatarUrl={
                  isYou
                    ? currentUserAvatarUrl || member.profile?.avatar_url
                    : member.profile?.avatar_url
                }
                actions={actions}
                expanded={expandedId === member.id}
                onToggleManage={
                  actions
                    ? () =>
                        setExpandedId((prev) => (prev === member.id ? null : member.id))
                    : undefined
                }
              />
            )
          })}
        </ul>
      )}
    </div>
  )
}

/** Family header + organized roster for child / teen views. */
function FamilyMembersReadonlyCard({
  familyName,
  members,
  currentUserId,
  currentUserAvatarUrl,
  description,
}: {
  familyName: string
  members: FamilyMember[]
  currentUserId?: string | null
  currentUserAvatarUrl?: string | null
  description: string
}) {
  const memberCount = members.length
  const childCount = members.filter((m) => m.role === 'child').length
  const teenCount = members.filter((m) => m.role === 'teen').length

  return (
    <SettingsCard>
      <div className="flex items-start gap-3 border-b border-border-subtle px-4 py-4 sm:px-5">
        <div className="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-primary/10 text-primary">
          <Users className="h-5 w-5" aria-hidden />
        </div>
        <div className="min-w-0">
          <h3 className="text-base font-semibold tracking-tight text-content">{familyName}</h3>
          <p className="mt-0.5 text-sm leading-5 text-content-secondary">{description}</p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <span className="inline-flex items-center rounded-md bg-surface-secondary px-2 py-1 text-xs font-medium text-content-secondary">
              {memberCount} member{memberCount === 1 ? '' : 's'}
            </span>
            {childCount > 0 ? (
              <span className="inline-flex items-center rounded-md bg-sky-500/10 px-2 py-1 text-xs font-medium text-sky-700 dark:text-sky-400">
                {childCount} child{childCount === 1 ? '' : 'ren'}
              </span>
            ) : null}
            {teenCount > 0 ? (
              <span className="inline-flex items-center rounded-md bg-amber-500/10 px-2 py-1 text-xs font-medium text-amber-700 dark:text-amber-400">
                {teenCount} teen{teenCount === 1 ? '' : 's'}
              </span>
            ) : null}
          </div>
        </div>
      </div>
      <FamilyMemberRoster
        members={members}
        currentUserId={currentUserId}
        currentUserAvatarUrl={currentUserAvatarUrl}
      />
    </SettingsCard>
  )
}

export function FamilySettingsPanel() {
  const { profile } = useProfile()
  const [loading, setLoading] = useState(true)
  const [overview, setOverview] = useState<FamilyOverview | null>(null)
  const [me, setMe] = useState<FamilyMeStatus | null>(null)
  const [invites, setInvites] = useState<FamilyInvitation[]>([])
  const [familyName, setFamilyName] = useState('')
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<FamilyMemberRole>('child')
  const [childForm, setChildForm] = useState({
    email: '',
    password: '',
    confirmPassword: '',
    username: '',
    firstName: '',
    lastName: '',
    birthday: '',
    gender: '',
    customGender: '',
  })
  const [selectedMember, setSelectedMember] = useState<FamilyMember | null>(null)
  const [memberView, setMemberView] = useState<MemberView>('list')
  const [controls, setControls] = useState<ParentalControls | null>(null)
  const [screenTime, setScreenTime] = useState<ScreenTimeRules | null>(null)
  const [usedMinutes, setUsedMinutes] = useState(0)
  const [screenTimeHistory, setScreenTimeHistory] = useState<ScreenTimeDailyHistory | null>(
    null
  )
  const [screenTimeRangeDays, setScreenTimeRangeDays] = useState(7)
  const [screenTimeHistoryLoading, setScreenTimeHistoryLoading] = useState(false)
  const [activity, setActivity] = useState<ActivitySummary | null>(null)
  const [alerts, setAlerts] = useState<SafetyAlert[]>([])
  const [pendingFriends, setPendingFriends] = useState<
    Array<{
      id: string
      sender: {
        full_name: string | null
        username: string | null
        avatar_url?: string | null
      } | null
    }>
  >([])
  const [memberFriends, setMemberFriends] = useState<
    Array<{
      id: string
      friend_id: string
      friend: {
        full_name: string | null
        username: string | null
        avatar_url?: string | null
      } | null
    }>
  >([])
  const [saving, setSaving] = useState(false)
  const [createChildModalOpen, setCreateChildModalOpen] = useState(false)
  const [inviteModalOpen, setInviteModalOpen] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [ov, meStatus, incoming] = await Promise.all([
        familyService.getOverview(),
        familyService.getMe(),
        familyService.listIncomingInvitations().catch(() => []),
      ])
      setOverview(ov)
      setMe(meStatus)
      setInvites(incoming)
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to load family settings')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const isParent = overview?.membership?.role === 'parent'
  const isManaged = me?.controls_active === true
  const isTeenMember =
    overview?.membership?.role === 'teen' || me?.role === 'teen' || me?.membership?.role === 'teen'
  const canCreateFamily = isAdultForFamily(profile?.birthday)

  async function createFamily() {
    if (!familyName.trim()) {
      toast.error('Enter a family name')
      return
    }
    setSaving(true)
    try {
      await familyService.createFamily(familyName.trim())
      toast.success('Family created')
      setFamilyName('')
      await load()
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to create family')
    } finally {
      setSaving(false)
    }
  }

  async function sendInvite() {
    const email = inviteEmail.trim().toLowerCase()
    if (!overview?.family?.id || !email) {
      toast.error('Enter the member email address')
      return
    }
    if (!email.includes('@')) {
      toast.error('Enter a valid email address')
      return
    }
    setSaving(true)
    try {
      const result = await familyService.invite({
        family_id: overview.family.id,
        role: inviteRole,
        invitee_email: email,
      })
      toast.success(
        result.invitee_user_id
          ? 'Invitation sent - they will see it in Family settings'
          : 'Invitation saved for that email. They can accept after signing in with it.'
      )
      setInviteEmail('')
      setInviteRole('child')
      setInviteModalOpen(false)
      await load()
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to send invitation')
    } finally {
      setSaving(false)
    }
  }

  function updateChildForm<K extends keyof typeof childForm>(key: K, value: (typeof childForm)[K]) {
    setChildForm((prev) => ({ ...prev, [key]: value }))
  }

  async function createChildAccount() {
    if (!overview?.family?.id) return

    const email = childForm.email.trim().toLowerCase()
    const username = childForm.username.trim()
    const firstName = childForm.firstName.trim()
    const lastName = childForm.lastName.trim()
    const birthday = childForm.birthday.trim()
    const gender = childForm.gender
    const customGender = childForm.customGender.trim()

    if (!email || !email.includes('@')) {
      toast.error('Enter a valid child email')
      return
    }
    if (!username || username.length < 3) {
      toast.error('Username must be at least 3 characters')
      return
    }
    if (!/^[a-zA-Z0-9_-]+$/.test(username)) {
      toast.error('Username may only contain letters, numbers, underscores, and hyphens')
      return
    }
    if (!firstName || !lastName) {
      toast.error('Enter first and last name')
      return
    }
    if (!birthday) {
      toast.error('Enter the child birthday')
      return
    }
    const age = ageFromBirthday(birthday)
    if (age === null || age >= FAMILY_TEEN_MIN_AGE) {
      toast.error(`Child accounts are for ages under ${FAMILY_TEEN_MIN_AGE}. Invite a Teen instead.`)
      return
    }
    if (!gender) {
      toast.error('Select a gender')
      return
    }
    if (gender === 'custom' && !customGender) {
      toast.error('Enter a custom gender')
      return
    }
    if (!isPasswordValid(childForm.password)) {
      toast.error('Password does not meet all requirements')
      return
    }
    if (childForm.password !== childForm.confirmPassword) {
      toast.error('Passwords do not match')
      return
    }

    setSaving(true)
    try {
      await familyService.createChildAccount(overview.family.id, {
        email,
        password: childForm.password,
        username,
        first_name: firstName,
        last_name: lastName,
        birthday,
        gender,
        custom_gender: gender === 'custom' ? customGender : undefined,
      })
      toast.success('Child account created — they can sign in without verifying email')
      setChildForm({
        email: '',
        password: '',
        confirmPassword: '',
        username: '',
        firstName: '',
        lastName: '',
        birthday: '',
        gender: '',
        customGender: '',
      })
      setCreateChildModalOpen(false)
      await load()
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to create child account')
    } finally {
      setSaving(false)
    }
  }

  async function acceptInvite(id: string) {
    setSaving(true)
    try {
      await familyService.acceptInvitation(id)
      toast.success('Joined family')
      await load()
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to accept invitation')
    } finally {
      setSaving(false)
    }
  }

  async function rejectInvite(id: string) {
    setSaving(true)
    try {
      await familyService.rejectInvitation(id)
      toast.success('Invitation declined')
      await load()
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to decline invitation')
    } finally {
      setSaving(false)
    }
  }

  async function openMember(member: FamilyMember, view: MemberView) {
    setSelectedMember(member)
    setMemberView(view)
    setSaving(true)
    try {
      if (view === 'controls') {
        const loaded = await familyService.getControls(member.id)
        setControls(
          loaded
            ? {
                ...loaded,
                text_messaging_enabled: loaded.text_messaging_enabled ?? true,
                image_messaging_enabled: loaded.image_messaging_enabled ?? true,
                video_messaging_enabled: loaded.video_messaging_enabled ?? true,
                audio_messaging_enabled: loaded.audio_messaging_enabled ?? true,
                document_messaging_enabled: loaded.document_messaging_enabled ?? true,
                emergency_messaging_enabled: loaded.emergency_messaging_enabled ?? true,
                audio_calling_enabled: loaded.audio_calling_enabled ?? true,
                video_calling_enabled: loaded.video_calling_enabled ?? true,
                group_calling_enabled: loaded.group_calling_enabled ?? true,
                reels_restriction_enabled: loaded.reels_restriction_enabled ?? false,
                reels_allowed_categories: loaded.reels_allowed_categories ?? null,
              }
            : null
        )
      } else if (view === 'screen-time') {
        const data = await familyService.getScreenTime(member.id, screenTimeRangeDays)
        setScreenTime(data?.rules ?? null)
        setUsedMinutes(data?.used_minutes_today ?? 0)
        setScreenTimeHistory(data?.history ?? null)
      } else if (view === 'activity') {
        setActivity(await familyService.getActivity(member.id, 7))
      } else if (view === 'alerts') {
        setAlerts(await familyService.listAlerts({ member_id: member.id }))
      } else if (view === 'friends') {
        const [pending, friends] = await Promise.all([
          familyService.listPendingFriendRequests(member.id),
          familyService.listFriends(member.id),
        ])
        setPendingFriends(pending)
        setMemberFriends(friends)
      }
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to load member details')
      setMemberView('list')
      setSelectedMember(null)
    } finally {
      setSaving(false)
    }
  }

  async function saveControls() {
    if (!selectedMember || !controls) return
    setSaving(true)
    try {
      const updated = await familyService.updateControls(selectedMember.id, controls)
      setControls(updated)
      toast.success('Permissions saved')
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to save permissions')
    } finally {
      setSaving(false)
    }
  }

  async function saveScreenTime() {
    if (!selectedMember || !screenTime) return
    setSaving(true)
    try {
      const updated = await familyService.updateScreenTime(selectedMember.id, screenTime)
      setScreenTime(updated)
      toast.success('Screen time saved')
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to save screen time')
    } finally {
      setSaving(false)
    }
  }

  async function changeScreenTimeRange(days: number) {
    if (!selectedMember || days === screenTimeRangeDays) return
    setScreenTimeRangeDays(days)
    setScreenTimeHistoryLoading(true)
    try {
      const data = await familyService.getScreenTime(selectedMember.id, days)
      setScreenTimeHistory(data?.history ?? null)
      setUsedMinutes(data?.used_minutes_today ?? usedMinutes)
      if (data?.rules) setScreenTime(data.rules)
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to load usage history')
    } finally {
      setScreenTimeHistoryLoading(false)
    }
  }

  async function removeMember(member: FamilyMember) {
    if (!overview?.family?.id) return
    const confirmMsg =
      member.role === 'child'
        ? `Remove ${memberLabel(member)} from the family? We'll email you a verification link first.`
        : `Remove ${memberLabel(member)} from the family?`
    if (!window.confirm(confirmMsg)) return
    setSaving(true)
    try {
      const result = await familyService.removeMember(overview.family.id, member.id)
      if (result && typeof result === 'object' && 'pending_verification' in result && result.pending_verification) {
        toast.success('Verification email sent. Confirm the link to finish removing this child.')
      } else {
        toast.success('Member removed')
        setSelectedMember(null)
        setMemberView('list')
        await load()
      }
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to remove member')
    } finally {
      setSaving(false)
    }
  }

  async function changeChildToTeen(member: FamilyMember) {
    if (!window.confirm(`Change ${memberLabel(member)} from Child to Teen? Parental controls will stop unless they opt in later.`)) {
      return
    }
    setSaving(true)
    try {
      await familyService.updateMemberRole(member.id, 'teen')
      toast.success('Member is now a Teen')
      await load()
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to update role')
    } finally {
      setSaving(false)
    }
  }

  async function toggleTeenOversight(enabled: boolean) {
    setSaving(true)
    try {
      await familyService.setParentalOversight(enabled)
      toast.success(
        enabled
          ? 'Parents can now monitor and set restrictions for your account'
          : 'Parental monitoring is turned off'
      )
      await load()
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to update oversight')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[240px] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    )
  }

  const myUserId =
    overview?.membership?.user_id || me?.membership?.user_id || profile?.id || null
  const familyMembers = overview?.members || []

  // Teen (no oversight): see family members + choose whether parents can monitor/control
  if (isTeenMember && !isManaged) {
    return (
      <div className="space-y-4">
        {overview?.family ? (
          <FamilyMembersReadonlyCard
            familyName={overview.family.name}
            members={familyMembers}
            currentUserId={myUserId}
            currentUserAvatarUrl={profile?.avatar_url}
            description="You are a Teen in this family. Parents cannot monitor your account unless you allow it."
          />
        ) : null}
        <SettingsCard>
          <SettingsSectionHeader
            title="Parental oversight"
            description="As a Teen, you decide whether parents can see your activity and set restrictions."
          />
          <SettingsToggleRow
            title="Allow parental monitoring"
            description="When on, parents can view activity and manage permissions for your account."
            checked={false}
            onChange={(next) => void toggleTeenOversight(next)}
            disabled={saving}
          />
        </SettingsCard>
      </div>
    )
  }

  // Child / opted-in teen: family members + read-only view of what their parent manages
  if (isManaged && me) {
    return (
      <div className="space-y-4">
        {overview?.family ? (
          <FamilyMembersReadonlyCard
            familyName={overview.family.name}
            members={familyMembers}
            currentUserId={myUserId}
            currentUserAvatarUrl={profile?.avatar_url}
            description="People in your family. You can see who is here — parents manage permissions."
          />
        ) : null}
        <SettingsCard>
          <div className="flex items-center gap-3 border-b border-border-subtle px-4 py-4 sm:px-5">
            <MemberAvatar
              avatarUrl={profile?.avatar_url}
              name={profile?.full_name || profile?.username || 'You'}
              initials={
                (profile?.full_name || profile?.username || 'Y')
                  .split(/\s+/)
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((p) => p[0])
                  .join('')
                  .toUpperCase() || 'Y'
              }
              size="lg"
            />
            <div className="min-w-0">
              <h3 className="text-[15px] font-semibold tracking-tight text-content">
                Family Controls
              </h3>
              <p className="mt-0.5 text-sm leading-5 text-content-secondary">
                Your parent manages some settings for your CribsTalk account.
              </p>
            </div>
          </div>
          <div className="divide-y divide-border-subtle">
            <InfoRow
              icon={UserCheck}
              label="Friend requests"
              detail="Your parent must approve new friend requests before you can connect with someone."
              value={
                me.controls?.friend_request_approval
                  ? 'Parent approval required'
                  : 'Allowed'
              }
            />
            <InfoRow
              icon={MessageSquare}
              label="Messaging"
              detail="Whether you can send and receive direct messages."
              value={me.controls?.messaging_enabled === false ? 'Restricted' : 'Allowed'}
            />
            <InfoRow
              icon={Phone}
              label="Calls"
              detail="Whether you can make and receive voice or video calls."
              value={me.controls?.calling_enabled === false ? 'Restricted' : 'Allowed'}
            />
            <InfoRow
              icon={Users}
              label="Groups"
              detail="Whether you can join communities and groups."
              value={me.controls?.group_joining_enabled === false ? 'Restricted' : 'Allowed'}
            />
            <InfoRow
              icon={ShoppingBag}
              label="Marketplace"
              detail="Whether you can browse and buy in the marketplace."
              value={me.controls?.marketplace_enabled === false ? 'Restricted' : 'Allowed'}
            />
            <InfoRow
              icon={Award}
              label="Youth Leadership"
              detail="Whether you can join Youth Leadership programs, projects, and mentorship."
              value={
                me.controls?.youth_leadership_enabled === false ? 'Restricted' : 'Allowed'
              }
            />
            <InfoRow
              icon={Clock}
              label="Screen time"
              detail="Daily time limits and restricted hours set by your parent."
              value={
                me.controls?.screen_time_enabled && me.screen_time?.rules?.daily_limit_minutes
                  ? `${me.screen_time.rules.daily_limit_minutes} minutes/day · used ${me.screen_time.used_minutes_today || 0}m today`
                  : me.controls?.screen_time_enabled
                    ? 'Enabled'
                    : 'Not limited'
              }
            />
          </div>
        </SettingsCard>
        {isTeenMember ? (
          <SettingsCard>
            <SettingsToggleRow
              title="Allow parental monitoring"
              description="Turn this off to stop parental monitoring and controls."
              checked={true}
              onChange={(next) => void toggleTeenOversight(next)}
              disabled={saving}
            />
          </SettingsCard>
        ) : null}
      </div>
    )
  }

  if (!overview?.family) {
    return (
      <div className="space-y-4">
        {invites.length > 0 ? (
          <SettingsCard>
            <SettingsSectionHeader
              title="Family invitations"
              description="Accept or decline invitations to join a family."
            />
            <ul className="divide-y divide-border-subtle">
              {invites.map((inv) => (
                <li
                  key={inv.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                      <Mail className="h-5 w-5" aria-hidden />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium text-content">
                          Join as {roleLabel(inv.role)}
                        </p>
                        <RoleBadge role={inv.role} />
                      </div>
                      <p className="text-sm text-content-secondary">
                        Expires {new Date(inv.expires_at).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void acceptInvite(inv.id)}
                      className="rounded-[12px] bg-primary px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void rejectInvite(inv.id)}
                      className="rounded-[12px] border border-border px-3 py-2 text-sm font-medium text-content disabled:opacity-60"
                    >
                      Decline
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </SettingsCard>
        ) : null}

        {canCreateFamily ? (
          <SettingsCard>
            <div className="flex items-start gap-3 border-b border-border-subtle px-4 py-4 sm:px-5">
              <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-primary/10 text-primary">
                <Users className="h-5 w-5" aria-hidden />
              </div>
              <div className="min-w-0">
                <h3 className="text-[15px] font-semibold tracking-tight text-content">
                  Create a family
                </h3>
                <p className="mt-0.5 text-sm leading-5 text-content-secondary">
                  Set up Family & Parental Controls for child and teen accounts. Existing CribsTalk
                  features stay the same until someone joins.
                </p>
              </div>
            </div>
            <div className="space-y-4 px-4 py-4 sm:px-5">
              <div>
                <label className={settingsLabelClass} htmlFor="family-name">
                  Family name
                </label>
                <input
                  id="family-name"
                  className={settingsInputClass}
                  value={familyName}
                  onChange={(e) => setFamilyName(e.target.value)}
                  placeholder="e.g. The Ahmed Family"
                  maxLength={80}
                />
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => void createFamily()}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[14px] bg-primary px-4 text-sm font-semibold text-white disabled:opacity-60"
              >
                <Users className="h-4 w-4" aria-hidden />
                Create family
              </button>
            </div>
          </SettingsCard>
        ) : (
          <SettingsCard>
            <div className="flex items-start gap-3 border-b border-border-subtle px-4 py-4 sm:px-5">
              <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-surface-secondary text-content-secondary">
                <UserPlus className="h-5 w-5" aria-hidden />
              </div>
              <div className="min-w-0">
                <h3 className="text-[15px] font-semibold tracking-tight text-content">
                  Join a family
                </h3>
                <p className="mt-0.5 text-sm leading-5 text-content-secondary">
                  Only adults (18+) can create a family. Ask a parent to invite you by email -
                  invitations appear above when you receive one.
                </p>
              </div>
            </div>
            {invites.length === 0 ? (
              <p className="px-4 py-4 text-sm text-content-secondary sm:px-5">
                No pending invitations right now.
              </p>
            ) : null}
          </SettingsCard>
        )}
      </div>
    )
  }

  if (selectedMember && memberView !== 'list') {
    const detailTitle =
      memberView === 'controls'
        ? 'Permissions for this account'
        : memberView === 'screen-time'
          ? 'CribsTalk usage limits'
          : memberView === 'activity'
            ? 'Activity summary (counts only - no private messages)'
            : memberView === 'friends'
              ? 'Friends and requests waiting for your approval'
              : 'Safety alerts for review'

    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => {
            setSelectedMember(null)
            setMemberView('list')
          }}
          className="text-sm font-medium text-primary"
        >
          ← Back to family
        </button>

        <SettingsCard>
          <div className="flex items-center gap-3 border-b border-border-subtle px-4 py-4 sm:px-5">
            <MemberAvatar
              avatarUrl={selectedMember.profile?.avatar_url}
              name={memberLabel(selectedMember)}
              initials={memberInitials(selectedMember)}
              size="lg"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-[15px] font-semibold tracking-tight text-content">
                  {memberLabel(selectedMember)}
                </h3>
                <RoleBadge role={selectedMember.role} />
              </div>
              <p className="mt-0.5 text-sm leading-5 text-content-secondary">{detailTitle}</p>
            </div>
          </div>

          {memberView === 'controls' && controls ? (
            <div className="divide-y divide-border-subtle pb-4">
              <SettingsToggleRow
                icon={UserCheck}
                title="Friend request approval"
                description="Require your approval before they accept new contacts"
                checked={controls.friend_request_approval}
                onChange={(v) => setControls({ ...controls, friend_request_approval: v })}
              />
              <SettingsToggleRow
                icon={MessageSquare}
                title="Direct messaging"
                description="Master switch for messaging. Turn off to lock all message types."
                checked={controls.messaging_enabled}
                onChange={(v) => setControls({ ...controls, messaging_enabled: v })}
              />
              {controls.messaging_enabled ? (
                <div className="space-y-0 border-l-2 border-primary/20 bg-surface-secondary/40">
                  <SettingsToggleRow
                    icon={MessageSquare}
                    title="Text messages"
                    description="Allow plain text and location messages"
                    checked={controls.text_messaging_enabled !== false}
                    onChange={(v) => setControls({ ...controls, text_messaging_enabled: v })}
                  />
                  <SettingsToggleRow
                    icon={Image}
                    title="Image messages"
                    description="Allow photos and image attachments"
                    checked={controls.image_messaging_enabled !== false}
                    onChange={(v) => setControls({ ...controls, image_messaging_enabled: v })}
                  />
                  <SettingsToggleRow
                    icon={Video}
                    title="Video messages"
                    description="Allow video attachments"
                    checked={controls.video_messaging_enabled !== false}
                    onChange={(v) => setControls({ ...controls, video_messaging_enabled: v })}
                  />
                  <SettingsToggleRow
                    icon={Mic}
                    title="Audio messages"
                    description="Allow voice notes and audio clips"
                    checked={controls.audio_messaging_enabled !== false}
                    onChange={(v) => setControls({ ...controls, audio_messaging_enabled: v })}
                  />
                  <SettingsToggleRow
                    icon={FileText}
                    title="Documents & files"
                    description="Allow documents and other restricted file types"
                    checked={controls.document_messaging_enabled !== false}
                    onChange={(v) => setControls({ ...controls, document_messaging_enabled: v })}
                  />
                </div>
              ) : null}
              {areAllMessageTypesLocked(controls) ? (
                <SettingsToggleRow
                  icon={AlertTriangle}
                  title="Emergency messages"
                  description="When every message type is locked, allow emergency-only messages"
                  checked={controls.emergency_messaging_enabled !== false}
                  onChange={(v) => setControls({ ...controls, emergency_messaging_enabled: v })}
                />
              ) : null}
              <SettingsToggleRow
                icon={Phone}
                title="Calling"
                description="Master switch for calls. Turn off to block all call types."
                checked={controls.calling_enabled}
                onChange={(v) => setControls({ ...controls, calling_enabled: v })}
              />
              {controls.calling_enabled ? (
                <div className="space-y-0 border-l-2 border-primary/20 bg-surface-secondary/40">
                  <SettingsToggleRow
                    icon={Phone}
                    title="Audio calls"
                    description="Allow 1:1 voice calls"
                    checked={controls.audio_calling_enabled !== false}
                    onChange={(v) => setControls({ ...controls, audio_calling_enabled: v })}
                  />
                  <SettingsToggleRow
                    icon={Video}
                    title="Video calls"
                    description="Allow 1:1 video calls"
                    checked={controls.video_calling_enabled !== false}
                    onChange={(v) => setControls({ ...controls, video_calling_enabled: v })}
                  />
                  <SettingsToggleRow
                    icon={Users}
                    title="Group calls"
                    description="Allow starting or inviting people to group calls"
                    checked={controls.group_calling_enabled !== false}
                    onChange={(v) => setControls({ ...controls, group_calling_enabled: v })}
                  />
                </div>
              ) : null}
              <SettingsToggleRow
                icon={Users}
                title="Joining groups"
                description="Allow or block joining communities and groups"
                checked={controls.group_joining_enabled}
                onChange={(v) => setControls({ ...controls, group_joining_enabled: v })}
              />
              <SettingsToggleRow
                icon={ShoppingBag}
                title="Marketplace"
                description="Allow or block marketplace browsing and buying"
                checked={controls.marketplace_enabled}
                onChange={(v) => setControls({ ...controls, marketplace_enabled: v })}
              />
              <SettingsToggleRow
                icon={Award}
                title="Youth Leadership"
                description="Allow or block Youth Leadership programs, projects, and mentorship"
                checked={controls.youth_leadership_enabled !== false}
                onChange={(v) =>
                  setControls({ ...controls, youth_leadership_enabled: v })
                }
              />
              <SettingsToggleRow
                icon={Clock}
                title="Screen time"
                description="Enforce daily limits and school-hour / bedtime windows"
                checked={controls.screen_time_enabled}
                onChange={(v) => setControls({ ...controls, screen_time_enabled: v })}
              />
              <SettingsToggleRow
                icon={Film}
                title="Restrict Reels categories"
                description="Only show and allow creating reels in selected categories"
                checked={controls.reels_restriction_enabled === true}
                onChange={(v) =>
                  setControls({
                    ...controls,
                    reels_restriction_enabled: v,
                    reels_allowed_categories: v
                      ? controls.reels_allowed_categories?.length
                        ? controls.reels_allowed_categories
                        : REEL_CATEGORIES.map((c) => c.value)
                      : controls.reels_allowed_categories,
                  })
                }
              />
              {controls.reels_restriction_enabled ? (
                <div className="space-y-3 px-4 py-3 sm:px-5">
                  <p className={`${settingsLabelClass} mb-1`}>Allowed reel categories</p>
                  <div className="flex flex-wrap gap-2">
                    {REEL_CATEGORIES.map((cat) => {
                      const selected = (controls.reels_allowed_categories || []).includes(cat.value)
                      return (
                        <button
                          key={cat.value}
                          type="button"
                          onClick={() => {
                            const current = new Set(controls.reels_allowed_categories || [])
                            if (current.has(cat.value)) current.delete(cat.value)
                            else current.add(cat.value)
                            setControls({
                              ...controls,
                              reels_allowed_categories: Array.from(current),
                            })
                          }}
                          className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                            selected
                              ? 'border-border bg-surface-tertiary text-content'
                              : 'border-border-subtle bg-surface text-content-secondary hover:border-border'
                          }`}
                        >
                          {cat.label}
                        </button>
                      )
                    })}
                  </div>
                </div>
              ) : null}
              <div className="space-y-3 px-4 py-3 sm:px-5">
                <div>
                  <label
                    className={`${settingsLabelClass} inline-flex items-center gap-2`}
                    htmlFor="profile-visibility"
                  >
                    <Eye className="h-4 w-4 text-content-secondary" aria-hidden />
                    Profile visibility
                  </label>
                  <select
                    id="profile-visibility"
                    className={settingsInputClass}
                    value={controls.profile_visibility ?? 'friends'}
                    onChange={(e) =>
                      setControls({
                        ...controls,
                        profile_visibility: e.target.value || null,
                      })
                    }
                  >
                    <option value="public">Public</option>
                    <option value="friends">Friends only</option>
                    <option value="private">Private</option>
                  </select>
                </div>
              </div>
              <div className="px-4 pt-3 sm:px-5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void saveControls()}
                  className="inline-flex min-h-11 items-center gap-2 rounded-[14px] bg-primary px-4 text-sm font-semibold text-white disabled:opacity-60"
                >
                  <Shield className="h-4 w-4" aria-hidden />
                  Save permissions
                </button>
              </div>
            </div>
          ) : null}

          {memberView === 'screen-time' && screenTime ? (
            <div className="space-y-4 px-4 py-4 sm:px-5">
              <p className="text-sm text-content-secondary">
                Used today: {formatMinutes(usedMinutes)}
              </p>
              <ScreenTimeUsageChart
                history={screenTimeHistory}
                rangeDays={screenTimeRangeDays}
                dailyLimitMinutes={screenTime.daily_limit_minutes}
                loading={screenTimeHistoryLoading}
                onRangeChange={(days) => void changeScreenTimeRange(days)}
              />
              <SettingsToggleRow
                title="Enable screen-time rules"
                checked={screenTime.enabled}
                onChange={(v) => setScreenTime({ ...screenTime, enabled: v })}
              />
              <div>
                <label className={settingsLabelClass}>Daily limit (minutes)</label>
                <input
                  type="number"
                  min={0}
                  max={1440}
                  className={settingsInputClass}
                  value={screenTime.daily_limit_minutes ?? ''}
                  onChange={(e) =>
                    setScreenTime({
                      ...screenTime,
                      daily_limit_minutes: e.target.value === '' ? null : Number(e.target.value),
                    })
                  }
                />
              </div>
              <p className="text-sm text-content-secondary">
                Use the allowed window to lock the account during school hours. Bedtime covers sleep
                / family quiet time.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <TimeField
                  label="Allowed start (school / study window)"
                  value={screenTime.allowed_start_time}
                  onChange={(v) => setScreenTime({ ...screenTime, allowed_start_time: v })}
                />
                <TimeField
                  label="Allowed end"
                  value={screenTime.allowed_end_time}
                  onChange={(v) => setScreenTime({ ...screenTime, allowed_end_time: v })}
                />
                <TimeField
                  label="Bedtime start"
                  value={screenTime.bedtime_start}
                  onChange={(v) => setScreenTime({ ...screenTime, bedtime_start: v })}
                />
                <TimeField
                  label="Bedtime end"
                  value={screenTime.bedtime_end}
                  onChange={(v) => setScreenTime({ ...screenTime, bedtime_end: v })}
                />
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveScreenTime()}
                className="inline-flex min-h-11 items-center rounded-[14px] bg-primary px-4 text-sm font-semibold text-white disabled:opacity-60"
              >
                Save screen time
              </button>
            </div>
          ) : null}

          {memberView === 'activity' && activity ? (
            <div className="grid gap-3 px-4 py-4 sm:grid-cols-2 sm:px-5">
              <Stat icon={Clock} label="Screen time" value={formatMinutes(activity.session_minutes)} />
              <Stat icon={UserPlus} label="Friends added" value={String(activity.friends_added)} />
              <Stat icon={Users} label="Communities joined" value={String(activity.groups_joined)} />
              <Stat
                icon={AlertTriangle}
                label="Safety alerts"
                value={String(activity.safety_alerts)}
              />
              <Stat
                icon={UserCheck}
                label="Friend requests"
                value={String(activity.friend_requests)}
              />
              <Stat
                icon={MessageSquare}
                label="Messages sent"
                value={String(activity.messages_sent)}
              />
              <Stat icon={Phone} label="Calls" value={String(activity.calls)} />
              <Stat icon={Eye} label="Posts viewed" value={String(activity.posts_viewed)} />
              <Stat icon={Activity} label="Reels watched" value={String(activity.reels_watched)} />
            </div>
          ) : null}

          {memberView === 'alerts' ? (
            <ul className="divide-y divide-border-subtle">
              {alerts.length === 0 ? (
                <li className="flex items-center gap-3 px-4 py-4 text-sm text-content-secondary sm:px-5">
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
                  No safety alerts.
                </li>
              ) : (
                alerts.map((alert) => (
                  <li key={alert.id} className="px-4 py-3.5 sm:px-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-amber-500/10 text-amber-600">
                          <AlertTriangle className="h-[18px] w-[18px]" aria-hidden />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-content">{alert.title}</p>
                          <p className="mt-0.5 text-sm text-content-secondary">
                            {alert.severity} · {alert.alert_type} · {alert.status}
                          </p>
                          {alert.description ? (
                            <p className="mt-1 text-sm text-content-secondary">{alert.description}</p>
                          ) : null}
                        </div>
                      </div>
                      {alert.status === 'open' ? (
                        <button
                          type="button"
                          className="shrink-0 text-sm font-medium text-primary"
                          onClick={() =>
                            void familyService
                              .updateAlert(alert.id, 'acknowledged')
                              .then(() => openMember(selectedMember, 'alerts'))
                              .catch((err) =>
                                toast.error(err instanceof ApiError ? err.message : 'Update failed')
                              )
                          }
                        >
                          Acknowledge
                        </button>
                      ) : null}
                    </div>
                  </li>
                ))
              )}
            </ul>
          ) : null}

          {memberView === 'friends' ? (
            <div className="divide-y divide-border-subtle">
              <div>
                <div className="px-4 pt-4 sm:px-5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-content-secondary">
                    Pending requests
                  </p>
                </div>
                <ul className="divide-y divide-border-subtle">
                  {pendingFriends.length === 0 ? (
                    <li className="flex items-center gap-3 px-4 py-4 text-sm text-content-secondary sm:px-5">
                      <UserPlus className="h-4 w-4 shrink-0" aria-hidden />
                      No pending friend requests.
                    </li>
                  ) : (
                    pendingFriends.map((req) => {
                      const senderName =
                        req.sender?.full_name || req.sender?.username || 'Someone'
                      const senderInitials = senderName
                        .split(/\s+/)
                        .filter(Boolean)
                        .slice(0, 2)
                        .map((p) => p[0])
                        .join('')
                        .toUpperCase()
                      return (
                        <li
                          key={req.id}
                          className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <MemberAvatar
                              avatarUrl={req.sender?.avatar_url}
                              name={senderName}
                              initials={senderInitials || '?'}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-content">
                                {senderName}
                              </p>
                              {req.sender?.username ? (
                                <p className="truncate text-xs text-content-secondary">
                                  @{req.sender.username}
                                </p>
                              ) : null}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <button
                              type="button"
                              disabled={saving}
                              className="inline-flex items-center gap-1.5 rounded-[12px] border border-border-subtle bg-surface px-3 py-2 text-sm font-medium text-content-secondary hover:text-red-600 disabled:opacity-60"
                              onClick={() =>
                                void familyService
                                  .rejectFriendRequest(selectedMember.id, req.id)
                                  .then(() => {
                                    toast.success('Friend request declined')
                                    return openMember(selectedMember, 'friends')
                                  })
                                  .catch((err) =>
                                    toast.error(
                                      err instanceof ApiError ? err.message : 'Decline failed'
                                    )
                                  )
                              }
                            >
                              <UserMinus className="h-3.5 w-3.5" aria-hidden />
                              Remove
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              className="inline-flex items-center gap-1.5 rounded-[12px] bg-primary px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
                              onClick={() =>
                                void familyService
                                  .approveFriendRequest(selectedMember.id, req.id)
                                  .then(() => {
                                    toast.success('Friend request approved')
                                    return openMember(selectedMember, 'friends')
                                  })
                                  .catch((err) =>
                                    toast.error(
                                      err instanceof ApiError ? err.message : 'Approve failed'
                                    )
                                  )
                              }
                            >
                              <UserCheck className="h-3.5 w-3.5" aria-hidden />
                              Accept
                            </button>
                          </div>
                        </li>
                      )
                    })
                  )}
                </ul>
              </div>

              <div>
                <div className="px-4 pt-4 sm:px-5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-content-secondary">
                    Friends
                  </p>
                </div>
                <ul className="divide-y divide-border-subtle">
                  {memberFriends.length === 0 ? (
                    <li className="flex items-center gap-3 px-4 py-4 text-sm text-content-secondary sm:px-5">
                      <Users className="h-4 w-4 shrink-0" aria-hidden />
                      No friends yet.
                    </li>
                  ) : (
                    memberFriends.map((row) => {
                      const friendName =
                        row.friend?.full_name || row.friend?.username || 'Someone'
                      const friendInitials = friendName
                        .split(/\s+/)
                        .filter(Boolean)
                        .slice(0, 2)
                        .map((p) => p[0])
                        .join('')
                        .toUpperCase()
                      return (
                        <li
                          key={row.id}
                          className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <MemberAvatar
                              avatarUrl={row.friend?.avatar_url}
                              name={friendName}
                              initials={friendInitials || '?'}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-content">
                                {friendName}
                              </p>
                              {row.friend?.username ? (
                                <p className="truncate text-xs text-content-secondary">
                                  @{row.friend.username}
                                </p>
                              ) : null}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={saving}
                            className="inline-flex items-center gap-1.5 rounded-[12px] border border-border-subtle bg-surface px-3 py-2 text-sm font-medium text-content-secondary hover:text-red-600 disabled:opacity-60"
                            onClick={() => {
                              if (
                                !window.confirm(
                                  `Remove ${friendName} from ${memberLabel(selectedMember)}'s friends?`
                                )
                              ) {
                                return
                              }
                              void familyService
                                .removeFriend(selectedMember.id, row.friend_id)
                                .then(() => {
                                  toast.success('Friend removed')
                                  return openMember(selectedMember, 'friends')
                                })
                                .catch((err) =>
                                  toast.error(
                                    err instanceof ApiError ? err.message : 'Remove failed'
                                  )
                                )
                            }}
                          >
                            <UserMinus className="h-3.5 w-3.5" aria-hidden />
                            Remove
                          </button>
                        </li>
                      )
                    })
                  )}
                </ul>
              </div>
            </div>
          ) : null}
        </SettingsCard>
      </div>
    )
  }

  const managedMembers = (overview.members || []).filter((m) => canParentControlMember(m))
  const memberCount = overview.members?.length ?? 0
  const childCount = (overview.members || []).filter((m) => m.role === 'child').length
  const teenCount = (overview.members || []).filter((m) => m.role === 'teen').length

  function closeCreateChildModal() {
    if (saving) return
    setCreateChildModalOpen(false)
  }

  function closeInviteModal() {
    if (saving) return
    setInviteModalOpen(false)
  }

  return (
    <div className="space-y-4">
      <SettingsCard>
        <div className="flex flex-col gap-4 border-b border-border-subtle px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-5">
          <div className="flex min-w-0 items-start gap-3">
            <div className="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-primary/10 text-primary">
              <Users className="h-5 w-5" aria-hidden />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-semibold tracking-tight text-content">
                {overview.family.name}
              </h3>
              <p className="mt-0.5 text-sm leading-5 text-content-secondary">
                {isParent
                  ? 'Oversee child accounts and teens who allow monitoring.'
                  : 'You are part of this family.'}
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <span className="inline-flex items-center rounded-md bg-surface-secondary px-2 py-1 text-xs font-medium text-content-secondary">
                  {memberCount} member{memberCount === 1 ? '' : 's'}
                </span>
                {childCount > 0 ? (
                  <span className="inline-flex items-center rounded-md bg-sky-500/10 px-2 py-1 text-xs font-medium text-sky-700 dark:text-sky-400">
                    {childCount} child{childCount === 1 ? '' : 'ren'}
                  </span>
                ) : null}
                {teenCount > 0 ? (
                  <span className="inline-flex items-center rounded-md bg-amber-500/10 px-2 py-1 text-xs font-medium text-amber-700 dark:text-amber-400">
                    {teenCount} teen{teenCount === 1 ? '' : 's'}
                  </span>
                ) : null}
              </div>
            </div>
          </div>
          {isParent ? (
            <div className="flex flex-wrap gap-2 sm:justify-end">
              <button
                type="button"
                onClick={() => setCreateChildModalOpen(true)}
                className="inline-flex min-h-10 items-center gap-2 rounded-[12px] bg-primary px-3.5 text-sm font-semibold text-white transition-opacity hover:opacity-95"
              >
                <UserPlus className="h-4 w-4" aria-hidden />
                Create account
              </button>
              <button
                type="button"
                onClick={() => setInviteModalOpen(true)}
                className="inline-flex min-h-10 items-center gap-2 rounded-[12px] border border-border bg-surface px-3.5 text-sm font-medium text-content transition-colors hover:bg-surface-secondary"
              >
                <Mail className="h-4 w-4" aria-hidden />
                Invite
              </button>
            </div>
          ) : null}
        </div>
        <FamilyMemberRoster
          members={overview.members || []}
          currentUserId={overview.membership?.user_id}
          currentUserAvatarUrl={profile?.avatar_url}
          renderActions={
            isParent
              ? (member, isYou) => {
                  if (canParentControlMember(member)) {
                    return (
                      <>
                        <ActionChip
                          icon={Shield}
                          label="Permissions"
                          onClick={() => void openMember(member, 'controls')}
                        />
                        <ActionChip
                          icon={Clock}
                          label="Screen time"
                          onClick={() => void openMember(member, 'screen-time')}
                        />
                        <ActionChip
                          icon={Activity}
                          label="Activity"
                          onClick={() => void openMember(member, 'activity')}
                        />
                        <ActionChip
                          icon={AlertTriangle}
                          label="Alerts"
                          onClick={() => void openMember(member, 'alerts')}
                        />
                        <ActionChip
                          icon={UserPlus}
                          label="Friends"
                          onClick={() => void openMember(member, 'friends')}
                        />
                        {member.role === 'child' ? (
                          <ActionChip
                            icon={UserCheck}
                            label="Change to Teen"
                            onClick={() => void changeChildToTeen(member)}
                          />
                        ) : null}
                        <ActionChip
                          icon={Trash2}
                          label="Remove"
                          danger
                          onClick={() => void removeMember(member)}
                        />
                      </>
                    )
                  }
                  if (!isYou) {
                    return (
                      <>
                        {member.role === 'teen' ? (
                          <p className="w-full text-sm text-content-secondary">
                            Teen privacy on — no parental monitoring unless they allow it.
                          </p>
                        ) : null}
                        <ActionChip
                          icon={Trash2}
                          label="Remove"
                          danger
                          onClick={() => void removeMember(member)}
                        />
                      </>
                    )
                  }
                  return null
                }
              : undefined
          }
        />
      </SettingsCard>

      {isParent ? (
        <SettingsCard>
          <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="flex min-w-0 items-start gap-3">
              <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-amber-500/10 text-amber-600">
                <AlertTriangle className="h-5 w-5" aria-hidden />
              </div>
              <div className="min-w-0">
                <h3 className="text-[15px] font-semibold tracking-tight text-content">
                  Safety alerts
                </h3>
                <p className="mt-0.5 text-sm leading-5 text-content-secondary">
                  Review safety signals across your family — not automatic accusations.
                </p>
              </div>
            </div>
            <button
              type="button"
              className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-[12px] border border-border px-3.5 text-sm font-medium text-content transition-colors hover:bg-surface-secondary"
              onClick={() =>
                void familyService
                  .listAlerts()
                  .then((rows) => {
                    setAlerts(rows)
                    setSelectedMember(managedMembers[0] || overview.membership || null)
                    setMemberView('alerts')
                  })
                  .catch((err) =>
                    toast.error(err instanceof ApiError ? err.message : 'Failed to load alerts')
                  )
              }
            >
              <AlertTriangle className="h-4 w-4" aria-hidden />
              View alerts
            </button>
          </div>
        </SettingsCard>
      ) : null}

      <CreateChildAccountModal
        open={createChildModalOpen}
        busy={saving}
        form={childForm}
        onChange={(key, value) => updateChildForm(key, value)}
        onClose={closeCreateChildModal}
        onSubmit={() => void createChildAccount()}
      />

      <InviteMemberModal
        open={inviteModalOpen}
        busy={saving}
        email={inviteEmail}
        role={inviteRole}
        onEmailChange={setInviteEmail}
        onRoleChange={setInviteRole}
        onClose={closeInviteModal}
        onSubmit={() => void sendInvite()}
      />
    </div>
  )
}

type ChildAccountForm = {
  email: string
  password: string
  confirmPassword: string
  username: string
  firstName: string
  lastName: string
  birthday: string
  gender: string
  customGender: string
}

function CreateChildAccountModal({
  open,
  busy,
  form,
  onChange,
  onClose,
  onSubmit,
}: {
  open: boolean
  busy: boolean
  form: ChildAccountForm
  onChange: <K extends keyof ChildAccountForm>(key: K, value: ChildAccountForm[K]) => void
  onClose: () => void
  onSubmit: () => void
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [open, busy, onClose])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose()
      }}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-[20px] border border-border bg-surface shadow-dropdown sm:rounded-[16px]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-child-account-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border-subtle px-5 py-4">
          <div className="min-w-0">
            <h2
              id="create-child-account-title"
              className="text-lg font-semibold tracking-tight text-content"
            >
              Create child account
            </h2>
            <p className="mt-0.5 text-sm text-content-secondary">
              For ages under {FAMILY_TEEN_MIN_AGE}. They can sign in right away — no email
              verification.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] text-content-secondary transition-colors hover:bg-surface-hover hover:text-content disabled:opacity-60"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={settingsLabelClass} htmlFor="child-first-name">
                First name
              </label>
              <input
                id="child-first-name"
                type="text"
                autoComplete="off"
                className={settingsInputClass}
                value={form.firstName}
                onChange={(e) => onChange('firstName', e.target.value)}
                placeholder="First name"
              />
            </div>
            <div>
              <label className={settingsLabelClass} htmlFor="child-last-name">
                Last name
              </label>
              <input
                id="child-last-name"
                type="text"
                autoComplete="off"
                className={settingsInputClass}
                value={form.lastName}
                onChange={(e) => onChange('lastName', e.target.value)}
                placeholder="Last name"
              />
            </div>
          </div>
          <div>
            <label
              className={`${settingsLabelClass} inline-flex items-center gap-2`}
              htmlFor="child-username"
            >
              <User className="h-4 w-4 text-content-secondary" aria-hidden />
              Username
            </label>
            <input
              id="child-username"
              type="text"
              autoComplete="off"
              className={settingsInputClass}
              value={form.username}
              onChange={(e) => onChange('username', e.target.value)}
              placeholder="child_username"
            />
          </div>
          <div>
            <label
              className={`${settingsLabelClass} inline-flex items-center gap-2`}
              htmlFor="child-email"
            >
              <Mail className="h-4 w-4 text-content-secondary" aria-hidden />
              Email
            </label>
            <input
              id="child-email"
              type="email"
              autoComplete="off"
              className={settingsInputClass}
              value={form.email}
              onChange={(e) => onChange('email', e.target.value)}
              placeholder="child@example.com"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={settingsLabelClass} htmlFor="child-birthday">
                Birthday
              </label>
              <input
                id="child-birthday"
                type="date"
                className={settingsInputClass}
                value={form.birthday}
                onChange={(e) => onChange('birthday', e.target.value)}
              />
            </div>
            <div>
              <label className={settingsLabelClass} htmlFor="child-gender">
                Gender
              </label>
              <select
                id="child-gender"
                className={settingsInputClass}
                value={form.gender}
                onChange={(e) => onChange('gender', e.target.value)}
              >
                <option value="">Select gender</option>
                <option value="female">Female</option>
                <option value="male">Male</option>
                <option value="custom">Custom</option>
              </select>
            </div>
          </div>
          {form.gender === 'custom' ? (
            <div>
              <label className={settingsLabelClass} htmlFor="child-custom-gender">
                Custom gender
              </label>
              <input
                id="child-custom-gender"
                type="text"
                className={settingsInputClass}
                value={form.customGender}
                onChange={(e) => onChange('customGender', e.target.value)}
                placeholder="Enter gender"
              />
            </div>
          ) : null}
          <div>
            <label
              className={`${settingsLabelClass} inline-flex items-center gap-2`}
              htmlFor="child-password"
            >
              <Lock className="h-4 w-4 text-content-secondary" aria-hidden />
              Password
            </label>
            <input
              id="child-password"
              type="password"
              autoComplete="new-password"
              className={settingsInputClass}
              value={form.password}
              onChange={(e) => onChange('password', e.target.value)}
              placeholder="Create a password"
            />
            {form.password ? (
              <ul className="mt-2 space-y-1">
                {getPasswordRequirements(form.password).map((req) => (
                  <li
                    key={req.id}
                    className={`text-xs ${req.met ? 'text-emerald-600' : 'text-content-tertiary'}`}
                  >
                    {req.met ? '✓' : '○'} {req.label}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <div>
            <label className={settingsLabelClass} htmlFor="child-confirm-password">
              Confirm password
            </label>
            <input
              id="child-confirm-password"
              type="password"
              autoComplete="new-password"
              className={settingsInputClass}
              value={form.confirmPassword}
              onChange={(e) => onChange('confirmPassword', e.target.value)}
              placeholder="Confirm password"
            />
          </div>
        </div>

        <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-border-subtle px-5 py-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="inline-flex min-h-11 items-center justify-center rounded-[14px] border border-border px-4 text-sm font-medium text-content disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onSubmit}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[14px] bg-primary px-4 text-sm font-semibold text-white disabled:opacity-60"
          >
            <UserCheck className="h-4 w-4" aria-hidden />
            {busy ? 'Creating…' : 'Create account'}
          </button>
        </div>
      </div>
    </div>
  )
}

function InviteMemberModal({
  open,
  busy,
  email,
  role,
  onEmailChange,
  onRoleChange,
  onClose,
  onSubmit,
}: {
  open: boolean
  busy: boolean
  email: string
  role: FamilyMemberRole
  onEmailChange: (value: string) => void
  onRoleChange: (value: FamilyMemberRole) => void
  onClose: () => void
  onSubmit: () => void
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [open, busy, onClose])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose()
      }}
    >
      <div
        className="flex w-full max-w-md flex-col overflow-hidden rounded-t-[20px] border border-border bg-surface shadow-dropdown sm:rounded-[16px]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="invite-member-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border-subtle px-5 py-4">
          <div className="min-w-0">
            <h2
              id="invite-member-title"
              className="text-lg font-semibold tracking-tight text-content"
            >
              Invite a member
            </h2>
            <p className="mt-0.5 text-sm text-content-secondary">
              Invite by email as Child or Teen. Under 16: Child only; 16–19: Child or Teen.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] text-content-secondary transition-colors hover:bg-surface-hover hover:text-content disabled:opacity-60"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-3 px-5 py-4">
          <div>
            <label className={settingsLabelClass} htmlFor="invite-email">
              Email
            </label>
            <input
              id="invite-email"
              type="email"
              autoComplete="email"
              className={settingsInputClass}
              value={email}
              onChange={(e) => onEmailChange(e.target.value)}
              placeholder="member@example.com"
            />
          </div>
          <div>
            <label className={settingsLabelClass} htmlFor="invite-role">
              Role
            </label>
            <select
              id="invite-role"
              className={settingsInputClass}
              value={role}
              onChange={(e) => onRoleChange(e.target.value as FamilyMemberRole)}
            >
              <option value="child">Child</option>
              <option value="teen">Teen</option>
            </select>
          </div>
        </div>

        <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-border-subtle px-5 py-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="inline-flex min-h-11 items-center justify-center rounded-[14px] border border-border px-4 text-sm font-medium text-content disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onSubmit}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[14px] bg-primary px-4 text-sm font-semibold text-white disabled:opacity-60"
          >
            <UserPlus className="h-4 w-4" aria-hidden />
            {busy ? 'Sending…' : 'Send invitation'}
          </button>
        </div>
      </div>
    </div>
  )
}

function InfoRow({
  icon: Icon,
  label,
  value,
  detail,
}: {
  icon: SettingsIcon
  label: string
  value: string
  detail?: string
}) {
  return (
    <div className="flex items-start justify-between gap-4 px-4 py-3.5 sm:px-5">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-surface-secondary text-content-secondary">
          <Icon className="h-[18px] w-[18px]" aria-hidden />
        </div>
        <div className="flex min-w-0 items-center gap-1.5">
          <p className="text-sm font-medium text-content">{label}</p>
          {detail ? (
            <span className="group relative inline-flex shrink-0">
              <button
                type="button"
                className="rounded-full p-0.5 text-content-tertiary transition-colors hover:text-content-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                aria-label={`About ${label}`}
              >
                <Info className="h-3.5 w-3.5" aria-hidden />
              </button>
              <span
                role="tooltip"
                className="pointer-events-none absolute left-1/2 top-full z-20 mt-1.5 w-56 -translate-x-1/2 rounded-md bg-black/85 px-2.5 py-1.5 text-left text-xs leading-4 text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
              >
                {detail}
              </span>
            </span>
          ) : null}
        </div>
      </div>
      <p className="text-sm text-content-secondary text-right">{value}</p>
    </div>
  )
}

function Stat({
  icon: Icon,
  label,
  value,
}: {
  icon: SettingsIcon
  label: string
  value: string
}) {
  return (
    <div className="rounded-[14px] border border-border-subtle px-3 py-3">
      <div className="flex items-center gap-2">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[10px] bg-surface-secondary text-content-secondary">
          <Icon className="h-3.5 w-3.5" aria-hidden />
        </div>
        <p className="text-xs text-content-secondary">{label}</p>
      </div>
      <p className="mt-2 text-[15px] font-semibold text-content">{value}</p>
    </div>
  )
}

function ActionChip({
  icon: Icon,
  label,
  onClick,
  danger,
}: {
  icon: SettingsIcon
  label: string
  onClick: () => void
  danger?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-[10px] border px-2.5 py-1.5 text-xs font-medium transition-colors hover:bg-surface-secondary ${
        danger
          ? 'border-danger/30 text-danger hover:bg-danger/5'
          : 'border-border text-content'
      }`}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {label}
    </button>
  )
}

function TimeField({
  label,
  value,
  onChange,
}: {
  label: string
  value: string | null
  onChange: (v: string | null) => void
}) {
  return (
    <div>
      <label className={settingsLabelClass}>{label}</label>
      <input
        type="time"
        className={settingsInputClass}
        value={value ? String(value).slice(0, 5) : ''}
        onChange={(e) => onChange(e.target.value ? `${e.target.value}:00` : null)}
      />
    </div>
  )
}
