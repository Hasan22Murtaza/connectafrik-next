import type { SupabaseClient } from '@supabase/supabase-js'
import type {
  GschSectorEntityType,
  GschSectorSelection,
} from '@/shared/types/gsch'

export function slugifySectorLabel(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
}

export function parseUuidList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const out: string[] = []
  const seen = new Set<string>()
  for (const item of value) {
    const id = String(item || '').trim()
    if (!id || seen.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  return out
}

export function parseSectorSelections(value: unknown): GschSectorSelection[] {
  if (!Array.isArray(value)) return []
  const out: GschSectorSelection[] = []
  const seen = new Set<string>()
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const sectorId = String((item as GschSectorSelection).sector_id || '').trim()
    if (!sectorId || seen.has(sectorId)) continue
    seen.add(sectorId)
    const subIds = parseUuidList((item as GschSectorSelection).sub_sector_ids)
    out.push({ sector_id: sectorId, sub_sector_ids: subIds })
  }
  return out
}

/**
 * Replace all sector assignments for an entity.
 * Also returns canonical sector names for syncing legacy TEXT[] columns.
 */
export async function replaceEntitySectorAssignments(
  supabase: SupabaseClient,
  entityType: GschSectorEntityType,
  entityId: string,
  selections: GschSectorSelection[]
): Promise<{ sectorNames: string[]; error: string | null }> {
  const { error: delError } = await supabase
    .from('gsch_sector_assignments')
    .delete()
    .eq('entity_type', entityType)
    .eq('entity_id', entityId)

  if (delError) return { sectorNames: [], error: delError.message }

  if (selections.length === 0) return { sectorNames: [], error: null }

  const sectorIds = selections.map((s) => s.sector_id)
  const { data: sectors, error: sectorErr } = await supabase
    .from('gsch_sectors')
    .select('id, name, is_active')
    .in('id', sectorIds)

  if (sectorErr) return { sectorNames: [], error: sectorErr.message }

  const sectorById = new Map((sectors || []).map((s) => [s.id, s]))
  for (const id of sectorIds) {
    if (!sectorById.has(id)) {
      return { sectorNames: [], error: `Unknown sector: ${id}` }
    }
  }

  const allSubIds = selections.flatMap((s) => s.sub_sector_ids || [])
  let subById = new Map<string, { id: string; sector_id: string; name: string }>()
  if (allSubIds.length > 0) {
    const { data: subs, error: subErr } = await supabase
      .from('gsch_sub_sectors')
      .select('id, sector_id, name, is_active')
      .in('id', allSubIds)
    if (subErr) return { sectorNames: [], error: subErr.message }
    subById = new Map((subs || []).map((s) => [s.id, s]))
  }

  const rows: {
    sector_id: string
    sub_sector_id: string | null
    entity_type: GschSectorEntityType
    entity_id: string
  }[] = []

  for (const sel of selections) {
    const subs = sel.sub_sector_ids || []
    if (subs.length === 0) {
      rows.push({
        sector_id: sel.sector_id,
        sub_sector_id: null,
        entity_type: entityType,
        entity_id: entityId,
      })
      continue
    }
    for (const subId of subs) {
      const sub = subById.get(subId)
      if (!sub || sub.sector_id !== sel.sector_id) {
        return {
          sectorNames: [],
          error: `Sub-sector ${subId} does not belong to sector ${sel.sector_id}`,
        }
      }
      rows.push({
        sector_id: sel.sector_id,
        sub_sector_id: subId,
        entity_type: entityType,
        entity_id: entityId,
      })
    }
  }

  const { error: insertErr } = await supabase
    .from('gsch_sector_assignments')
    .insert(rows)

  if (insertErr) return { sectorNames: [], error: insertErr.message }

  const sectorNames = selections
    .map((s) => sectorById.get(s.sector_id)?.name)
    .filter((n): n is string => Boolean(n))

  return { sectorNames, error: null }
}

export async function listEntitySectorAssignments(
  supabase: SupabaseClient,
  entityType: GschSectorEntityType,
  entityId: string
) {
  const { data, error } = await supabase
    .from('gsch_sector_assignments')
    .select(
      `
      id, sector_id, sub_sector_id, entity_type, entity_id, created_at,
      sector:gsch_sectors!sector_id(id, name, slug, color, icon),
      sub_sector:gsch_sub_sectors!sub_sector_id(id, name, slug, icon)
    `
    )
    .eq('entity_type', entityType)
    .eq('entity_id', entityId)
    .order('created_at', { ascending: true })

  if (error) return { data: [], error: error.message }
  return { data: data || [], error: null }
}

export async function countAssignmentsBySector(
  supabase: SupabaseClient,
  sectorIds: string[]
): Promise<
  Record<
    string,
    { cities: number; organizations: number; opportunities: number; total: number }
  >
> {
  const result: Record<
    string,
    { cities: number; organizations: number; opportunities: number; total: number }
  > = {}
  for (const id of sectorIds) {
    result[id] = { cities: 0, organizations: 0, opportunities: 0, total: 0 }
  }
  if (sectorIds.length === 0) return result

  const { data } = await supabase
    .from('gsch_sector_assignments')
    .select('sector_id, entity_type')
    .in('sector_id', sectorIds)

  for (const row of data || []) {
    const bucket = result[row.sector_id]
    if (!bucket) continue
    bucket.total += 1
    if (row.entity_type === 'city') bucket.cities += 1
    else if (row.entity_type === 'organization' || row.entity_type === 'business_profile') {
      bucket.organizations += 1
    } else if (
      row.entity_type === 'opportunity' ||
      row.entity_type === 'investment_opportunity' ||
      row.entity_type === 'project'
    ) {
      bucket.opportunities += 1
    }
  }
  return result
}
