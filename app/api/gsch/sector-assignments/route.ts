import { NextRequest } from 'next/server'
import { getAuthenticatedUser } from '@/lib/supabase-server'
import {
  errorResponse,
  forbiddenResponse,
  jsonResponse,
  unauthorizedResponse,
} from '@/lib/api-utils'
import {
  canManageCity,
  isPlatformGschAdmin,
  requireOrgRole,
  writeGschAuditLog,
} from '@/lib/gsch/auth'
import {
  listEntitySectorAssignments,
  parseSectorSelections,
  replaceEntitySectorAssignments,
} from '@/lib/gsch/sectors'
import type { GschSectorEntityType } from '@/shared/types/gsch'

const ENTITY_TYPES: GschSectorEntityType[] = [
  'city',
  'organization',
  'business_profile',
  'investment_opportunity',
  'partnership',
  'project',
  'event',
  'opportunity',
]

async function assertCanManageEntity(
  supabase: Awaited<ReturnType<typeof getAuthenticatedUser>>['supabase'],
  userId: string,
  entityType: GschSectorEntityType,
  entityId: string
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (await isPlatformGschAdmin(supabase, userId)) return { ok: true }

  if (entityType === 'city') {
    if (await canManageCity(supabase, entityId, userId)) return { ok: true }
    return { ok: false, message: 'Not authorized to manage this city' }
  }

  if (entityType === 'organization') {
    const authz = await requireOrgRole(supabase, entityId, userId, 'representative')
    if (authz.ok) return { ok: true }
    return { ok: false, message: authz.message }
  }

  if (entityType === 'business_profile') {
    const { data } = await supabase
      .from('gsch_business_profiles')
      .select('id, organization_id, created_by')
      .eq('id', entityId)
      .maybeSingle()
    if (!data) return { ok: false, message: 'Business profile not found' }
    if (data.created_by === userId) return { ok: true }
    if (data.organization_id) {
      const authz = await requireOrgRole(
        supabase,
        data.organization_id,
        userId,
        'representative'
      )
      if (authz.ok) return { ok: true }
    }
    return { ok: false, message: 'Not authorized to manage this business profile' }
  }

  // For other entity types require org representative or creator where applicable
  const tableByType: Partial<Record<GschSectorEntityType, string>> = {
    project: 'gsch_projects',
    opportunity: 'gsch_opportunities',
    partnership: 'gsch_partnerships',
    event: 'gsch_events',
    investment_opportunity: 'gsch_projects',
  }

  const table = tableByType[entityType]
  if (!table) return { ok: false, message: 'Unsupported entity type' }

  const { data } = await supabase
    .from(table)
    .select('id, organization_id, created_by')
    .eq('id', entityId)
    .maybeSingle()

  if (!data) return { ok: false, message: 'Entity not found' }
  if ((data as any).created_by === userId) return { ok: true }
  if ((data as any).organization_id) {
    const authz = await requireOrgRole(
      supabase,
      (data as any).organization_id,
      userId,
      'representative'
    )
    if (authz.ok) return { ok: true }
  }
  return { ok: false, message: 'Not authorized to manage this entity' }
}

export async function GET(request: NextRequest) {
  try {
    const { supabase } = await getAuthenticatedUser(request)
    const { searchParams } = new URL(request.url)
    const entityType = searchParams.get('entity_type')?.trim() as GschSectorEntityType | null
    const entityId = searchParams.get('entity_id')?.trim() || ''
    const sectorId = searchParams.get('sector_id')?.trim() || ''
    const page = Math.max(parseInt(searchParams.get('page') || '0', 10) || 0, 0)
    const limit = Math.min(
      Math.max(parseInt(searchParams.get('limit') || '50', 10) || 50, 1),
      100
    )

    if (entityType && entityId) {
      if (!ENTITY_TYPES.includes(entityType)) {
        return errorResponse('Invalid entity_type', 400)
      }
      const result = await listEntitySectorAssignments(supabase, entityType, entityId)
      if (result.error) return errorResponse(result.error, 400)
      return jsonResponse({ data: result.data })
    }

    let query = supabase
      .from('gsch_sector_assignments')
      .select(
        `
        id, sector_id, sub_sector_id, entity_type, entity_id, created_at,
        sector:gsch_sectors!sector_id(id, name, slug, color, icon),
        sub_sector:gsch_sub_sectors!sub_sector_id(id, name, slug, icon)
      `
      )
      .order('created_at', { ascending: false })
      .range(page * limit, page * limit + limit - 1)

    if (entityType) {
      if (!ENTITY_TYPES.includes(entityType)) {
        return errorResponse('Invalid entity_type', 400)
      }
      query = query.eq('entity_type', entityType)
    }
    if (sectorId) query = query.eq('sector_id', sectorId)

    const { data, error } = await query
    if (error) return errorResponse(error.message, 400)

    return jsonResponse({
      data: data || [],
      page,
      pageSize: limit,
      hasMore: (data || []).length === limit,
    })
  } catch (error: any) {
    if (error?.message === 'Unauthorized') return unauthorizedResponse()
    return errorResponse(error?.message || 'Failed to load assignments', 500)
  }
}

export async function PUT(request: NextRequest) {
  try {
    const { user, supabase } = await getAuthenticatedUser(request)
    const body = await request.json()
    const entityType = String(body.entity_type || '').trim() as GschSectorEntityType
    const entityId = String(body.entity_id || '').trim()

    if (!ENTITY_TYPES.includes(entityType) || !entityId) {
      return errorResponse('entity_type and entity_id are required', 400)
    }

    const authz = await assertCanManageEntity(supabase, user.id, entityType, entityId)
    if (!authz.ok) return forbiddenResponse(authz.message)

    const selections = parseSectorSelections(body.selections)
    const result = await replaceEntitySectorAssignments(
      supabase,
      entityType,
      entityId,
      selections
    )
    if (result.error) return errorResponse(result.error, 400)

    await writeGschAuditLog(supabase, {
      actor_id: user.id,
      action: 'sector_assignments.replace',
      entity_type: entityType,
      entity_id: entityId,
      metadata: { count: selections.length, sector_names: result.sectorNames },
    })

    const listed = await listEntitySectorAssignments(supabase, entityType, entityId)
    return jsonResponse({
      data: listed.data,
      sector_names: result.sectorNames,
    })
  } catch (error: any) {
    if (error?.message === 'Unauthorized') return unauthorizedResponse()
    return errorResponse(error?.message || 'Failed to save assignments', 500)
  }
}
