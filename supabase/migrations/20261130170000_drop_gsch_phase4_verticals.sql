-- Drop Phase 4 vertical modules (education, tourism, smart cities / innovation, climate).
-- Sector taxonomy (gsch_sectors / sub_sectors / assignments) remains the source of truth.
-- Events (Phase 5) are intentionally kept.

-- ---------------------------------------------------------------------------
-- Clear assignments that referenced Phase 4 entity types
-- ---------------------------------------------------------------------------
DELETE FROM public.gsch_sector_assignments
WHERE entity_type IN (
  'climate_project',
  'tourism_initiative',
  'innovation_challenge'
);

-- ---------------------------------------------------------------------------
-- Drop Phase 4 tables (dependents first)
-- ---------------------------------------------------------------------------
DROP TABLE IF EXISTS public.gsch_education_applications CASCADE;
DROP TABLE IF EXISTS public.gsch_education_programs CASCADE;

DROP TABLE IF EXISTS public.gsch_tourism_partnership_requests CASCADE;
DROP TABLE IF EXISTS public.gsch_tourism_initiatives CASCADE;

DROP TABLE IF EXISTS public.gsch_innovation_submissions CASCADE;
DROP TABLE IF EXISTS public.gsch_innovation_challenges CASCADE;

DROP TABLE IF EXISTS public.gsch_climate_interest CASCADE;
DROP TABLE IF EXISTS public.gsch_climate_projects CASCADE;

-- ---------------------------------------------------------------------------
-- Tighten sector assignment entity_type CHECK
-- ---------------------------------------------------------------------------
ALTER TABLE public.gsch_sector_assignments
  DROP CONSTRAINT IF EXISTS gsch_sector_assignments_entity_type_check;

ALTER TABLE public.gsch_sector_assignments
  ADD CONSTRAINT gsch_sector_assignments_entity_type_check
  CHECK (
    entity_type IN (
      'city',
      'organization',
      'business_profile',
      'investment_opportunity',
      'partnership',
      'project',
      'event',
      'opportunity'
    )
  );
