import { NextRequest } from 'next/server'
import { getAuthenticatedUser } from '@/lib/supabase-server'
import {
  errorResponse,
  forbiddenResponse,
  jsonResponse,
  unauthorizedResponse,
} from '@/lib/api-utils'
import { isPlatformGschAdmin, writeGschAuditLog } from '@/lib/gsch/auth'
import { slugifySectorLabel } from '@/lib/gsch/sectors'

type Params = { params: Promise<{ id: string }> }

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
      if (!name) return errorResponse('Sub-sector name is required', 400)
      patch.name = name
    }
    if (body.slug !== undefined) {
      const slug =
        String(body.slug || '').trim() || slugifySectorLabel(String(body.name || ''))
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
    if (body.display_order !== undefined) {
      patch.display_order = Number(body.display_order) || 0
    }
    if (body.is_active !== undefined) patch.is_active = Boolean(body.is_active)
    if (body.sector_id !== undefined) {
      return errorResponse('Cannot move a sub-sector to another sector via this endpoint', 400)
    }

    if (Object.keys(patch).length === 0) {
      return errorResponse('No fields to update', 400)
    }

    const { data, error } = await supabase
      .from('gsch_sub_sectors')
      .update(patch)
      .eq('id', id)
      .select('*')
      .maybeSingle()

    if (error) {
      if (error.code === '23505') {
        return errorResponse(
          'A sub-sector with this name or slug already exists for this sector',
          409
        )
      }
      return errorResponse(error.message, 400)
    }
    if (!data) return errorResponse('Sub-sector not found', 404)

    await writeGschAuditLog(supabase, {
      actor_id: user.id,
      action: patch.is_active === false ? 'sub_sector.archive' : 'sub_sector.update',
      entity_type: 'sub_sector',
      entity_id: id,
      metadata: patch,
    })

    return jsonResponse(data)
  } catch (error: any) {
    if (error?.message === 'Unauthorized') return unauthorizedResponse()
    return errorResponse(error?.message || 'Failed to update sub-sector', 500)
  }
}

export async function DELETE(request: NextRequest, { params }: Params) {
  try {
    const { id } = await params
    const { user, supabase } = await getAuthenticatedUser(request)
    if (!(await isPlatformGschAdmin(supabase, user.id))) {
      return forbiddenResponse('Platform admin required')
    }

    const hard =
      new URL(request.url).searchParams.get('hard') === '1' ||
      new URL(request.url).searchParams.get('hard') === 'true'

    if (hard) {
      const { count } = await supabase
        .from('gsch_sector_assignments')
        .select('id', { count: 'exact', head: true })
        .eq('sub_sector_id', id)

      if ((count || 0) > 0) {
        return errorResponse(
          'Cannot permanently delete a sub-sector that has assignments. Archive it instead.',
          409
        )
      }

      const { error } = await supabase.from('gsch_sub_sectors').delete().eq('id', id)
      if (error) return errorResponse(error.message, 400)

      await writeGschAuditLog(supabase, {
        actor_id: user.id,
        action: 'sub_sector.delete',
        entity_type: 'sub_sector',
        entity_id: id,
      })

      return jsonResponse({ ok: true, deleted: true })
    }

    const { data, error } = await supabase
      .from('gsch_sub_sectors')
      .update({ is_active: false })
      .eq('id', id)
      .select('*')
      .maybeSingle()

    if (error) return errorResponse(error.message, 400)
    if (!data) return errorResponse('Sub-sector not found', 404)

    await writeGschAuditLog(supabase, {
      actor_id: user.id,
      action: 'sub_sector.archive',
      entity_type: 'sub_sector',
      entity_id: id,
    })

    return jsonResponse(data)
  } catch (error: any) {
    if (error?.message === 'Unauthorized') return unauthorizedResponse()
    return errorResponse(error?.message || 'Failed to archive sub-sector', 500)
  }
}
