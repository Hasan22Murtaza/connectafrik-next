import { NextRequest } from 'next/server'
import { getAuthenticatedUser } from '@/lib/supabase-server'
import {
  errorResponse,
  forbiddenResponse,
  jsonResponse,
  unauthorizedResponse,
} from '@/lib/api-utils'
import { isPlatformGschAdmin, writeGschAuditLog } from '@/lib/gsch/auth'
import { countAssignmentsBySector, slugifySectorLabel } from '@/lib/gsch/sectors'

type Params = { params: Promise<{ id: string }> }

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export async function GET(request: NextRequest, { params }: Params) {
  try {
    const { id } = await params
    const { user, supabase } = await getAuthenticatedUser(request)
    const isAdmin = await isPlatformGschAdmin(supabase, user.id)
    const bySlug = !UUID_RE.test(id)

    let query = supabase
      .from('gsch_sectors')
      .select(
        `
        *,
        sub_sectors:gsch_sub_sectors!sector_id(
          id, sector_id, name, slug, description, icon, display_order, is_active, created_at, updated_at
        )
      `
      )

    query = bySlug ? query.eq('slug', id) : query.eq('id', id)

    const { data, error } = await query.maybeSingle()

    if (error) return errorResponse(error.message, 400)
    if (!data) return errorResponse('Sector not found', 404)
    if (!data.is_active && !isAdmin) {
      return errorResponse('Sector not found', 404)
    }

    const subs = ((data as any).sub_sectors || [])
      .filter((s: any) => isAdmin || s.is_active)
      .sort(
        (a: any, b: any) =>
          (a.display_order ?? 0) - (b.display_order ?? 0) ||
          String(a.name).localeCompare(String(b.name))
      )

    const sectorId = data.id as string
    const counts = await countAssignmentsBySector(supabase, [sectorId])

    return jsonResponse({
      ...data,
      sub_sectors: subs,
      sub_sector_count: subs.length,
      city_count: counts[sectorId]?.cities || 0,
      organization_count: counts[sectorId]?.organizations || 0,
      opportunity_count: counts[sectorId]?.opportunities || 0,
    })
  } catch (error: any) {
    if (error?.message === 'Unauthorized') return unauthorizedResponse()
    return errorResponse(error?.message || 'Failed to load sector', 500)
  }
}

export async function PATCH(request: NextRequest, { params }: Params) {
  try {
    const { id } = await params
    const { user, supabase } = await getAuthenticatedUser(request)
    if (!(await isPlatformGschAdmin(supabase, user.id))) {
      return forbiddenResponse('Platform admin required')
    }

    const body = await request.json()
    const patch: Record<string, unknown> = {}

    if (body.name !== undefined) {
      const name = String(body.name || '').trim()
      if (!name) return errorResponse('Sector name is required', 400)
      patch.name = name
    }
    if (body.slug !== undefined) {
      const slug = String(body.slug || '').trim() || slugifySectorLabel(String(body.name || ''))
      if (!slug) return errorResponse('Valid slug is required', 400)
      patch.slug = slug
    }
    if (body.description !== undefined) {
      patch.description =
        body.description != null ? String(body.description).trim() || null : null
    }
    if (body.icon !== undefined) {
      patch.icon = body.icon != null ? String(body.icon).trim() || null : null
    }
    if (body.color !== undefined) {
      patch.color = body.color != null ? String(body.color).trim() || null : null
    }
    if (body.display_order !== undefined) {
      patch.display_order = Number(body.display_order) || 0
    }
    if (body.is_featured !== undefined) patch.is_featured = Boolean(body.is_featured)
    if (body.is_active !== undefined) patch.is_active = Boolean(body.is_active)

    if (Object.keys(patch).length === 0) {
      return errorResponse('No fields to update', 400)
    }

    const { data, error } = await supabase
      .from('gsch_sectors')
      .update(patch)
      .eq('id', id)
      .select('*')
      .maybeSingle()

    if (error) {
      if (error.code === '23505') {
        return errorResponse('A sector with this name or slug already exists', 409)
      }
      return errorResponse(error.message, 400)
    }
    if (!data) return errorResponse('Sector not found', 404)

    await writeGschAuditLog(supabase, {
      actor_id: user.id,
      action: patch.is_active === false ? 'sector.archive' : 'sector.update',
      entity_type: 'sector',
      entity_id: id,
      metadata: patch,
    })

    return jsonResponse(data)
  } catch (error: any) {
    if (error?.message === 'Unauthorized') return unauthorizedResponse()
    return errorResponse(error?.message || 'Failed to update sector', 500)
  }
}

export async function DELETE(request: NextRequest, { params }: Params) {
  try {
    const { id } = await params
    const { user, supabase } = await getAuthenticatedUser(request)
    if (!(await isPlatformGschAdmin(supabase, user.id))) {
      return forbiddenResponse('Platform admin required')
    }

    // Soft-delete (archive) by default to preserve historical assignments
    const hard =
      new URL(request.url).searchParams.get('hard') === '1' ||
      new URL(request.url).searchParams.get('hard') === 'true'

    if (hard) {
      const { count } = await supabase
        .from('gsch_sector_assignments')
        .select('id', { count: 'exact', head: true })
        .eq('sector_id', id)

      if ((count || 0) > 0) {
        return errorResponse(
          'Cannot permanently delete a sector that has assignments. Archive it instead.',
          409
        )
      }

      const { error } = await supabase.from('gsch_sectors').delete().eq('id', id)
      if (error) return errorResponse(error.message, 400)

      await writeGschAuditLog(supabase, {
        actor_id: user.id,
        action: 'sector.delete',
        entity_type: 'sector',
        entity_id: id,
      })

      return jsonResponse({ ok: true, deleted: true })
    }

    const { data, error } = await supabase
      .from('gsch_sectors')
      .update({ is_active: false })
      .eq('id', id)
      .select('*')
      .maybeSingle()

    if (error) return errorResponse(error.message, 400)
    if (!data) return errorResponse('Sector not found', 404)

    await writeGschAuditLog(supabase, {
      actor_id: user.id,
      action: 'sector.archive',
      entity_type: 'sector',
      entity_id: id,
    })

    return jsonResponse(data)
  } catch (error: any) {
    if (error?.message === 'Unauthorized') return unauthorizedResponse()
    return errorResponse(error?.message || 'Failed to archive sector', 500)
  }
}
