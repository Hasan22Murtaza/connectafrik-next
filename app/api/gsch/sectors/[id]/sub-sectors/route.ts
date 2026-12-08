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

export async function GET(request: NextRequest, { params }: Params) {
  try {
    const { id } = await params
    const { user, supabase } = await getAuthenticatedUser(request)
    const isAdmin = await isPlatformGschAdmin(supabase, user.id)
    const { searchParams } = new URL(request.url)
    const q = searchParams.get('q')?.trim() || ''
    const includeInactive =
      searchParams.get('include_inactive') === '1' ||
      searchParams.get('include_inactive') === 'true'

    if (includeInactive && !isAdmin) {
      return forbiddenResponse('Platform admin required')
    }

    let query = supabase
      .from('gsch_sub_sectors')
      .select('*')
      .eq('sector_id', id)
      .order('display_order', { ascending: true })
      .order('name', { ascending: true })

    if (!includeInactive) query = query.eq('is_active', true)
    if (q) query = query.or(`name.ilike.%${q}%,slug.ilike.%${q}%,description.ilike.%${q}%`)

    const { data, error } = await query
    if (error) return errorResponse(error.message, 400)

    return jsonResponse({ data: data || [] })
  } catch (error: any) {
    if (error?.message === 'Unauthorized') return unauthorizedResponse()
    return errorResponse(error?.message || 'Failed to load sub-sectors', 500)
  }
}

export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { id: sectorId } = await params
    const { user, supabase } = await getAuthenticatedUser(request)
    if (!(await isPlatformGschAdmin(supabase, user.id))) {
      return forbiddenResponse('Platform admin required')
    }

    const { data: sector } = await supabase
      .from('gsch_sectors')
      .select('id')
      .eq('id', sectorId)
      .maybeSingle()
    if (!sector) return errorResponse('Sector not found', 404)

    const body = await request.json()
    const name = String(body.name || '').trim()
    if (!name) return errorResponse('Sub-sector name is required', 400)

    const slug = String(body.slug || '').trim() || slugifySectorLabel(name)
    if (!slug) return errorResponse('Valid slug is required', 400)

    const payload = {
      sector_id: sectorId,
      name,
      slug,
      description:
        body.description != null ? String(body.description).trim() || null : null,
      icon: body.icon != null ? String(body.icon).trim() || null : null,
      display_order:
        body.display_order != null && body.display_order !== ''
          ? Number(body.display_order) || 0
          : 0,
      is_active: body.is_active === undefined ? true : Boolean(body.is_active),
    }

    const { data, error } = await supabase
      .from('gsch_sub_sectors')
      .insert(payload)
      .select('*')
      .single()

    if (error) {
      if (error.code === '23505') {
        return errorResponse(
          'A sub-sector with this name or slug already exists for this sector',
          409
        )
      }
      return errorResponse(error.message, 400)
    }

    await writeGschAuditLog(supabase, {
      actor_id: user.id,
      action: 'sub_sector.create',
      entity_type: 'sub_sector',
      entity_id: data.id,
      metadata: { sector_id: sectorId, name: data.name },
    })

    return jsonResponse(data, 201)
  } catch (error: any) {
    if (error?.message === 'Unauthorized') return unauthorizedResponse()
    return errorResponse(error?.message || 'Failed to create sub-sector', 500)
  }
}
