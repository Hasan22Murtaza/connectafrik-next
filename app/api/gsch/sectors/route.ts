import { NextRequest } from 'next/server'
import { getAuthenticatedUser } from '@/lib/supabase-server'
import {
  errorResponse,
  forbiddenResponse,
  jsonResponse,
  unauthorizedResponse,
} from '@/lib/api-utils'
import { isPlatformGschAdmin, writeGschAuditLog } from '@/lib/gsch/auth'
import {
  countAssignmentsBySector,
  slugifySectorLabel,
} from '@/lib/gsch/sectors'

export async function GET(request: NextRequest) {
  try {
    const { user, supabase } = await getAuthenticatedUser(request)
    const { searchParams } = new URL(request.url)
    const q = searchParams.get('q')?.trim() || ''
    const includeInactive =
      searchParams.get('include_inactive') === '1' ||
      searchParams.get('include_inactive') === 'true'
    const archivedOnly =
      searchParams.get('archived') === '1' || searchParams.get('archived') === 'true'
    const featured =
      searchParams.get('featured') === '1' || searchParams.get('featured') === 'true'
    const withCounts =
      searchParams.get('with_counts') === '1' || searchParams.get('with_counts') === 'true'
    const withSubs =
      searchParams.get('with_sub_sectors') === '1' ||
      searchParams.get('with_sub_sectors') === 'true'
    const isAdmin = await isPlatformGschAdmin(supabase, user.id)

    if ((includeInactive || archivedOnly) && !isAdmin) {
      return forbiddenResponse('Platform admin required to view inactive sectors')
    }

    let query = supabase
      .from('gsch_sectors')
      .select(
        withSubs
          ? `
          *,
          sub_sectors:gsch_sub_sectors!sector_id(
            id, sector_id, name, slug, description, icon, display_order, is_active, created_at, updated_at
          )
        `
          : '*'
      )
      .order('display_order', { ascending: true })
      .order('name', { ascending: true })

    if (archivedOnly) {
      query = query.eq('is_active', false)
    } else if (!includeInactive) {
      query = query.eq('is_active', true)
    }

    if (featured) query = query.eq('is_featured', true)
    if (q) query = query.or(`name.ilike.%${q}%,slug.ilike.%${q}%,description.ilike.%${q}%`)

    const { data, error } = await query
    if (error) return errorResponse(error.message, 400)

    let rows = data || []

    if (withSubs) {
      rows = rows.map((row: any) => ({
        ...row,
        sub_sectors: (row.sub_sectors || [])
          .filter((s: any) => isAdmin || s.is_active)
          .sort(
            (a: any, b: any) =>
              (a.display_order ?? 0) - (b.display_order ?? 0) ||
              String(a.name).localeCompare(String(b.name))
          ),
        sub_sector_count: (row.sub_sectors || []).filter(
          (s: any) => isAdmin || s.is_active
        ).length,
      }))
    } else if (withCounts || isAdmin) {
      const ids = rows.map((r: any) => r.id)
      const { data: subRows } = await supabase
        .from('gsch_sub_sectors')
        .select('id, sector_id, is_active')
        .in('sector_id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000'])

      const subCount: Record<string, number> = {}
      for (const s of subRows || []) {
        if (!isAdmin && !s.is_active) continue
        subCount[s.sector_id] = (subCount[s.sector_id] || 0) + 1
      }
      rows = rows.map((r: any) => ({
        ...r,
        sub_sector_count: subCount[r.id] || 0,
      }))
    }

    if (withCounts) {
      const counts = await countAssignmentsBySector(
        supabase,
        rows.map((r: any) => r.id)
      )
      rows = rows.map((r: any) => ({
        ...r,
        city_count: counts[r.id]?.cities || 0,
        organization_count: counts[r.id]?.organizations || 0,
        opportunity_count: counts[r.id]?.opportunities || 0,
      }))
    }

    return jsonResponse({ data: rows })
  } catch (error: any) {
    if (error?.message === 'Unauthorized') return unauthorizedResponse()
    return errorResponse(error?.message || 'Failed to load sectors', 500)
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user, supabase } = await getAuthenticatedUser(request)
    if (!(await isPlatformGschAdmin(supabase, user.id))) {
      return forbiddenResponse('Platform admin required')
    }

    const body = await request.json()
    const name = String(body.name || '').trim()
    if (!name) return errorResponse('Sector name is required', 400)

    const slug =
      String(body.slug || '').trim() || slugifySectorLabel(name)
    if (!slug) return errorResponse('Valid slug is required', 400)

    const payload = {
      name,
      slug,
      description:
        body.description != null ? String(body.description).trim() || null : null,
      icon: body.icon != null ? String(body.icon).trim() || null : null,
      color: body.color != null ? String(body.color).trim() || null : null,
      display_order:
        body.display_order != null && body.display_order !== ''
          ? Number(body.display_order) || 0
          : 0,
      is_featured: Boolean(body.is_featured),
      is_active: body.is_active === undefined ? true : Boolean(body.is_active),
      created_by: user.id,
    }

    const { data, error } = await supabase
      .from('gsch_sectors')
      .insert(payload)
      .select('*')
      .single()

    if (error) {
      if (error.code === '23505') {
        return errorResponse('A sector with this name or slug already exists', 409)
      }
      return errorResponse(error.message, 400)
    }

    await writeGschAuditLog(supabase, {
      actor_id: user.id,
      action: 'sector.create',
      entity_type: 'sector',
      entity_id: data.id,
      metadata: { name: data.name, slug: data.slug },
    })

    return jsonResponse(data, 201)
  } catch (error: any) {
    if (error?.message === 'Unauthorized') return unauthorizedResponse()
    return errorResponse(error?.message || 'Failed to create sector', 500)
  }
}
