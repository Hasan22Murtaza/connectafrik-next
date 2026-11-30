import { NextRequest } from 'next/server'
import { getAuthenticatedUser } from '@/lib/supabase-server'
import {
  errorResponse,
  forbiddenResponse,
  jsonResponse,
  unauthorizedResponse,
} from '@/lib/api-utils'
import { isPlatformGschAdmin, writeGschAuditLog } from '@/lib/gsch/auth'
import { GSCH_DEFAULT_SECTORS } from '@/lib/gsch/sector-seed-data'

/**
 * Idempotent upsert of the 14 core Global Hub sectors + sub-sectors.
 * Safe to re-run; does not deactivate existing custom sectors.
 */
export async function POST(request: NextRequest) {
  try {
    const { user, supabase } = await getAuthenticatedUser(request)
    if (!(await isPlatformGschAdmin(supabase, user.id))) {
      return forbiddenResponse('Platform admin required')
    }

    let createdSectors = 0
    let updatedSectors = 0
    let createdSubs = 0
    let updatedSubs = 0

    for (const sector of GSCH_DEFAULT_SECTORS) {
      const { data: existing } = await supabase
        .from('gsch_sectors')
        .select('id')
        .eq('slug', sector.slug)
        .maybeSingle()

      let sectorId = existing?.id as string | undefined

      if (existing) {
        const { error } = await supabase
          .from('gsch_sectors')
          .update({
            name: sector.name,
            description: sector.description,
            icon: sector.icon,
            color: sector.color,
            display_order: sector.display_order,
            is_featured: sector.is_featured,
            is_active: true,
          })
          .eq('id', existing.id)
        if (error) return errorResponse(error.message, 400)
        updatedSectors += 1
      } else {
        const { data, error } = await supabase
          .from('gsch_sectors')
          .insert({
            name: sector.name,
            slug: sector.slug,
            description: sector.description,
            icon: sector.icon,
            color: sector.color,
            display_order: sector.display_order,
            is_featured: sector.is_featured,
            is_active: true,
            created_by: user.id,
          })
          .select('id')
          .single()
        if (error) {
          if (error.code === '23505') {
            const { data: again } = await supabase
              .from('gsch_sectors')
              .select('id')
              .eq('slug', sector.slug)
              .maybeSingle()
            sectorId = again?.id
          } else {
            return errorResponse(error.message, 400)
          }
        } else {
          sectorId = data.id
          createdSectors += 1
        }
      }

      if (!sectorId) continue

      for (let i = 0; i < sector.sub_sectors.length; i++) {
        const sub = sector.sub_sectors[i]
        const { data: existingSub } = await supabase
          .from('gsch_sub_sectors')
          .select('id')
          .eq('sector_id', sectorId)
          .eq('slug', sub.slug)
          .maybeSingle()

        if (existingSub) {
          const { error } = await supabase
            .from('gsch_sub_sectors')
            .update({
              name: sub.name,
              description: sub.description,
              display_order: i + 1,
              is_active: true,
            })
            .eq('id', existingSub.id)
          if (error) return errorResponse(error.message, 400)
          updatedSubs += 1
        } else {
          const { error } = await supabase.from('gsch_sub_sectors').insert({
            sector_id: sectorId,
            name: sub.name,
            slug: sub.slug,
            description: sub.description,
            display_order: i + 1,
            is_active: true,
          })
          if (error && error.code !== '23505') {
            return errorResponse(error.message, 400)
          }
          if (!error) createdSubs += 1
        }
      }
    }

    await writeGschAuditLog(supabase, {
      actor_id: user.id,
      action: 'sectors.seed_defaults',
      entity_type: 'sector',
      metadata: {
        createdSectors,
        updatedSectors,
        createdSubs,
        updatedSubs,
        sector_count: GSCH_DEFAULT_SECTORS.length,
      },
    })

    return jsonResponse({
      ok: true,
      sectors: GSCH_DEFAULT_SECTORS.length,
      createdSectors,
      updatedSectors,
      createdSubs,
      updatedSubs,
    })
  } catch (error: any) {
    if (error?.message === 'Unauthorized') return unauthorizedResponse()
    // Table missing → migration not applied
    if (
      String(error?.message || '').includes('gsch_sectors') ||
      String(error?.code) === '42P01'
    ) {
      return errorResponse(
        'Sector tables are missing. Apply migration 20261130140000_gsch_sectors.sql first.',
        503
      )
    }
    return errorResponse(error?.message || 'Failed to seed sectors', 500)
  }
}
