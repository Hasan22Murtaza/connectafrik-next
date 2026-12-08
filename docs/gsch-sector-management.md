# GSCH Dynamic Sector & Sub-Sector Management

## Overview

Centralized sector taxonomy for Global Hub. Cities used free-text `major_industries TEXT[]`, business profiles used `industry_sectors TEXT[]`. Sectors are now managed via `gsch_sectors` in admin and shown dynamically in the Global Hub sidebar.

Phase 4 vertical tables (education programs, tourism initiatives, innovation challenges, climate projects) were removed. Sector browsing uses taxonomy + `gsch_sector_assignments` instead. Events remain a separate Collaboration feature.

## Schema (implements suggested `global_*` design under `gsch_` prefix)

| Suggested name | Implemented table |
|----------------|-------------------|
| `global_sectors` | `gsch_sectors` |
| `global_sub_sectors` | `gsch_sub_sectors` |
| `global_sector_assignments` | `gsch_sector_assignments` |

Migrations:

- `supabase/migrations/20261130140000_gsch_sectors.sql` — create taxonomy
- `supabase/migrations/20261130170000_drop_gsch_phase4_verticals.sql` — drop Phase 4 verticals

- Seeds **26 sectors** and **10 sub-sectors each**
- RLS: authenticated users read active rows; platform admins CRUD
- Trigger validates `sub_sector_id` belongs to `sector_id`
- Soft archive via `is_active = false` (preserves assignments)
- Best-effort backfill from existing free-text industry tokens

### Rollback

```sql
DROP TABLE IF EXISTS public.gsch_sector_assignments CASCADE;
DROP TABLE IF EXISTS public.gsch_sub_sectors CASCADE;
DROP TABLE IF EXISTS public.gsch_sectors CASCADE;
DROP FUNCTION IF EXISTS public.gsch_validate_sector_assignment();
```

Existing `TEXT[]` columns are untouched by rollback.

## APIs

| Method | Path | Notes |
|--------|------|-------|
| GET/POST | `/api/gsch/sectors` | List (optional counts / inactive); admin create |
| GET/PATCH/DELETE | `/api/gsch/sectors/[id]` | Detail by UUID or **slug**; update; soft archive (or `?hard=1`) |
| GET/POST | `/api/gsch/sectors/[id]/sub-sectors` | List / create sub-sectors |
| PATCH/DELETE | `/api/gsch/sub-sectors/[id]` | Update / archive sub-sector |
| GET/PUT | `/api/gsch/sector-assignments` | List or replace assignments for an entity |

City & business profile create/update accept `sector_selections: [{ sector_id, sub_sector_ids[] }]`, write assignments, and sync legacy `major_industries` / `industry_sectors` to canonical sector **names** for matching compatibility.

List filters: `?sector_id=` on cities and business profiles.

## Admin UI

`/admin/global-hub` → **Sector Management** tab:

- All Sectors / Add Sector / Sub-Sector Management / Sector Assignments / Archived Sectors

## Hub UI

- Sidebar **SECTORS** group loads active sectors from `/api/gsch/sectors` (admin-managed)
- Sector pages: `/global-hub/sectors/[slug]` — cities, orgs, and businesses assigned to that sector
- **Events** lives under Collaboration (not under Sectors)

## Reusable components

- `features/gsch/components/SectorSelector.tsx`
- `features/gsch/components/SubSectorSelector.tsx`
- `features/gsch/components/SectorAssignmentFields.tsx` (cascading multi-select)
- `features/gsch/components/panels/SectorDetailPanel.tsx`

## Integrations updated

- City Digital Profiles (`CitiesManagePanel`)
- Discover Cities (sector dropdown filter)
- Business Connection Centre (profile form + sector filter)
- Global Hub sidebar + sector detail pages

## Types

See `shared/types/gsch.ts`: `GschSector`, `GschSubSector`, `GschSectorAssignment`, `GschSectorSelection`, `GschSectorEntityType`.

## Manual test checklist

1. Apply migrations; confirm sectors exist and Phase 4 tables are gone.
2. Admin: create sector → appears in Global Hub sidebar after refresh.
3. Open `/global-hub/sectors/[slug]` → cities/businesses with assignments show.
4. Archive sector → hidden from public list/sidebar.
5. Events still reachable under Collaboration.
6. Non-admin cannot POST/PATCH sectors (403).
