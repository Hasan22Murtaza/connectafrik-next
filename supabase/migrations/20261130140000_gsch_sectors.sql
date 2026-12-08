-- GSCH Phase 6 — Dynamic Sector & Sub-Sector Management
-- Implements centralized taxonomy (suggested as global_sectors / global_sub_sectors /
-- global_sector_assignments) under the project's gsch_* naming convention.
-- Additive only. Existing TEXT[] industry columns are preserved for backward compatibility.
--
-- ROLLBACK (run manually if needed):
--   DROP TABLE IF EXISTS public.gsch_sector_assignments CASCADE;
--   DROP TABLE IF EXISTS public.gsch_sub_sectors CASCADE;
--   DROP TABLE IF EXISTS public.gsch_sectors CASCADE;
--   DROP FUNCTION IF EXISTS public.gsch_validate_sector_assignment();

-- ---------------------------------------------------------------------------
-- Sectors
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gsch_sectors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  description TEXT NULL,
  icon TEXT NULL,
  color TEXT NULL,
  display_order INTEGER NOT NULL DEFAULT 0,
  is_featured BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT gsch_sectors_name_unique UNIQUE (name),
  CONSTRAINT gsch_sectors_slug_unique UNIQUE (slug)
);

CREATE INDEX IF NOT EXISTS idx_gsch_sectors_active ON public.gsch_sectors (is_active);
CREATE INDEX IF NOT EXISTS idx_gsch_sectors_display_order ON public.gsch_sectors (display_order);
CREATE INDEX IF NOT EXISTS idx_gsch_sectors_featured ON public.gsch_sectors (is_featured) WHERE is_featured = true;

DROP TRIGGER IF EXISTS trg_gsch_sectors_updated_at ON public.gsch_sectors;
CREATE TRIGGER trg_gsch_sectors_updated_at
  BEFORE UPDATE ON public.gsch_sectors
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Sub-sectors
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gsch_sub_sectors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sector_id UUID NOT NULL REFERENCES public.gsch_sectors(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  description TEXT NULL,
  icon TEXT NULL,
  display_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT gsch_sub_sectors_sector_slug_unique UNIQUE (sector_id, slug),
  CONSTRAINT gsch_sub_sectors_sector_name_unique UNIQUE (sector_id, name)
);

CREATE INDEX IF NOT EXISTS idx_gsch_sub_sectors_sector ON public.gsch_sub_sectors (sector_id);
CREATE INDEX IF NOT EXISTS idx_gsch_sub_sectors_active ON public.gsch_sub_sectors (is_active);

DROP TRIGGER IF EXISTS trg_gsch_sub_sectors_updated_at ON public.gsch_sub_sectors;
CREATE TRIGGER trg_gsch_sub_sectors_updated_at
  BEFORE UPDATE ON public.gsch_sub_sectors
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Assignments (polymorphic link to hub entities)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gsch_sector_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sector_id UUID NOT NULL REFERENCES public.gsch_sectors(id) ON DELETE RESTRICT,
  sub_sector_id UUID NULL REFERENCES public.gsch_sub_sectors(id) ON DELETE SET NULL,
  entity_type TEXT NOT NULL CHECK (
    entity_type IN (
      'city',
      'organization',
      'business_profile',
      'investment_opportunity',
      'partnership',
      'project',
      'event',
      'opportunity',
      'climate_project',
      'tourism_initiative',
      'innovation_challenge'
    )
  ),
  entity_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT gsch_sector_assignments_unique
    UNIQUE (entity_type, entity_id, sector_id, sub_sector_id)
);

CREATE INDEX IF NOT EXISTS idx_gsch_sector_assignments_entity
  ON public.gsch_sector_assignments (entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_gsch_sector_assignments_sector
  ON public.gsch_sector_assignments (sector_id);
CREATE INDEX IF NOT EXISTS idx_gsch_sector_assignments_sub
  ON public.gsch_sector_assignments (sub_sector_id)
  WHERE sub_sector_id IS NOT NULL;

-- PostgreSQL UNIQUE allows multiple NULLs; enforce one sector-only row per entity
CREATE UNIQUE INDEX IF NOT EXISTS idx_gsch_sector_assignments_entity_sector_null_sub
  ON public.gsch_sector_assignments (entity_type, entity_id, sector_id)
  WHERE sub_sector_id IS NULL;

-- Ensure sub_sector belongs to the selected sector
CREATE OR REPLACE FUNCTION public.gsch_validate_sector_assignment()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.sub_sector_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.gsch_sub_sectors ss
      WHERE ss.id = NEW.sub_sector_id
        AND ss.sector_id = NEW.sector_id
    ) THEN
      RAISE EXCEPTION 'Sub-sector % does not belong to sector %', NEW.sub_sector_id, NEW.sector_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_gsch_validate_sector_assignment ON public.gsch_sector_assignments;
CREATE TRIGGER trg_gsch_validate_sector_assignment
  BEFORE INSERT OR UPDATE ON public.gsch_sector_assignments
  FOR EACH ROW EXECUTE FUNCTION public.gsch_validate_sector_assignment();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
ALTER TABLE public.gsch_sectors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gsch_sub_sectors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gsch_sector_assignments ENABLE ROW LEVEL SECURITY;

-- Sectors: anyone authenticated can read active; admins read all; only admins write
DROP POLICY IF EXISTS gsch_sectors_select ON public.gsch_sectors;
CREATE POLICY gsch_sectors_select ON public.gsch_sectors
  FOR SELECT TO authenticated
  USING (is_active = true OR public.gsch_is_platform_admin());

DROP POLICY IF EXISTS gsch_sectors_insert ON public.gsch_sectors;
CREATE POLICY gsch_sectors_insert ON public.gsch_sectors
  FOR INSERT TO authenticated
  WITH CHECK (public.gsch_is_platform_admin());

DROP POLICY IF EXISTS gsch_sectors_update ON public.gsch_sectors;
CREATE POLICY gsch_sectors_update ON public.gsch_sectors
  FOR UPDATE TO authenticated
  USING (public.gsch_is_platform_admin())
  WITH CHECK (public.gsch_is_platform_admin());

DROP POLICY IF EXISTS gsch_sectors_delete ON public.gsch_sectors;
CREATE POLICY gsch_sectors_delete ON public.gsch_sectors
  FOR DELETE TO authenticated
  USING (public.gsch_is_platform_admin());

-- Sub-sectors
DROP POLICY IF EXISTS gsch_sub_sectors_select ON public.gsch_sub_sectors;
CREATE POLICY gsch_sub_sectors_select ON public.gsch_sub_sectors
  FOR SELECT TO authenticated
  USING (
    is_active = true
    OR public.gsch_is_platform_admin()
    OR EXISTS (
      SELECT 1 FROM public.gsch_sectors s
      WHERE s.id = sector_id AND (s.is_active = true OR public.gsch_is_platform_admin())
    )
  );

DROP POLICY IF EXISTS gsch_sub_sectors_insert ON public.gsch_sub_sectors;
CREATE POLICY gsch_sub_sectors_insert ON public.gsch_sub_sectors
  FOR INSERT TO authenticated
  WITH CHECK (public.gsch_is_platform_admin());

DROP POLICY IF EXISTS gsch_sub_sectors_update ON public.gsch_sub_sectors;
CREATE POLICY gsch_sub_sectors_update ON public.gsch_sub_sectors
  FOR UPDATE TO authenticated
  USING (public.gsch_is_platform_admin())
  WITH CHECK (public.gsch_is_platform_admin());

DROP POLICY IF EXISTS gsch_sub_sectors_delete ON public.gsch_sub_sectors;
CREATE POLICY gsch_sub_sectors_delete ON public.gsch_sub_sectors
  FOR DELETE TO authenticated
  USING (public.gsch_is_platform_admin());

-- Assignments: readable by authenticated; writes via API after entity authz
DROP POLICY IF EXISTS gsch_sector_assignments_select ON public.gsch_sector_assignments;
CREATE POLICY gsch_sector_assignments_select ON public.gsch_sector_assignments
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS gsch_sector_assignments_insert ON public.gsch_sector_assignments;
CREATE POLICY gsch_sector_assignments_insert ON public.gsch_sector_assignments
  FOR INSERT TO authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS gsch_sector_assignments_update ON public.gsch_sector_assignments;
CREATE POLICY gsch_sector_assignments_update ON public.gsch_sector_assignments
  FOR UPDATE TO authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS gsch_sector_assignments_delete ON public.gsch_sector_assignments;
CREATE POLICY gsch_sector_assignments_delete ON public.gsch_sector_assignments
  FOR DELETE TO authenticated
  USING (true);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.gsch_sectors TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.gsch_sub_sectors TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.gsch_sector_assignments TO authenticated;

GRANT ALL ON public.gsch_sectors TO service_role;
GRANT ALL ON public.gsch_sub_sectors TO service_role;
GRANT ALL ON public.gsch_sector_assignments TO service_role;

-- ---------------------------------------------------------------------------
-- Seed: 26 sectors + sub-sectors (idempotent via slug upsert)
-- ---------------------------------------------------------------------------
INSERT INTO public.gsch_sectors (name, slug, description, icon, color, display_order, is_featured, is_active)
VALUES
  ('Economic Development', 'economic-development', 'Economic growth, job creation, and regional development initiatives.', 'TrendingUp', '#0D9488', 1, true, true),
  ('Tourism', 'tourism', 'Destination development, hospitality, and visitor economy.', 'Palmtree', '#F59E0B', 2, true, true),
  ('Climate', 'climate', 'Climate action, adaptation, and net-zero collaboration.', 'CloudSun', '#10B981', 3, true, true),
  ('Education', 'education', 'Academic exchange, skills, and institutional partnerships.', 'GraduationCap', '#3B82F6', 4, true, true),
  ('Investment', 'investment', 'Capital attraction, FDI, and project finance.', 'CircleDollarSign', '#8B5CF6', 5, true, true),
  ('Trade', 'trade', 'Import/export facilitation and trade missions.', 'Ship', '#0369A1', 6, true, true),
  ('Culture', 'culture', 'Cultural heritage, arts, and creative industries.', 'Palette', '#DB2777', 7, false, true),
  ('Agriculture', 'agriculture', 'Farming, agribusiness, and food systems.', 'Wheat', '#65A30D', 8, true, true),
  ('Technology', 'technology', 'Digital transformation, ICT, and innovation.', 'Cpu', '#6366F1', 9, true, true),
  ('Infrastructure', 'infrastructure', 'Civil works, utilities, and enabling infrastructure.', 'HardHat', '#78716C', 10, false, true),
  ('Transportation', 'transportation', 'Mobility, logistics, and transit systems.', 'Truck', '#EA580C', 11, false, true),
  ('Public Safety', 'public-safety', 'Emergency services, policing, and community safety.', 'Shield', '#DC2626', 12, false, true),
  ('Health', 'health', 'Healthcare systems, public health, and medical tourism.', 'HeartPulse', '#E11D48', 13, true, true),
  ('Renewable Energy', 'renewable-energy', 'Clean energy generation and energy transition.', 'Sun', '#EAB308', 14, true, true),
  ('Water & Sanitation', 'water-sanitation', 'Water supply, wastewater, and sanitation services.', 'Droplets', '#0EA5E9', 15, false, true),
  ('Environment & Biodiversity', 'environment-biodiversity', 'Conservation, ecosystems, and environmental protection.', 'Leaf', '#16A34A', 16, false, true),
  ('Urban Development & Housing', 'urban-development-housing', 'Housing, planning, and sustainable urbanization.', 'Building2', '#64748B', 17, false, true),
  ('Governance & Public Administration', 'governance-public-administration', 'Public sector reform, e-governance, and civic services.', 'Landmark', '#475569', 18, false, true),
  ('Manufacturing & Industry', 'manufacturing-industry', 'Industrial production, value chains, and factories.', 'Factory', '#57534E', 19, false, true),
  ('Financial Services', 'financial-services', 'Banking, insurance, fintech, and capital markets.', 'Landmark', '#1D4ED8', 20, false, true),
  ('Mining & Natural Resources', 'mining-natural-resources', 'Extractive industries and resource management.', 'Mountain', '#92400E', 21, false, true),
  ('Social Development', 'social-development', 'Community welfare, inclusion, and social programs.', 'Users', '#7C3AED', 22, false, true),
  ('Sports & Recreation', 'sports-recreation', 'Sports facilities, events, and recreation programs.', 'Trophy', '#CA8A04', 23, false, true),
  ('Waste Management & Circular Economy', 'waste-management-circular-economy', 'Recycling, waste systems, and circular economy.', 'Recycle', '#059669', 24, false, true),
  ('Research & Innovation', 'research-innovation', 'R&D, labs, and innovation ecosystems.', 'FlaskConical', '#4F46E5', 25, false, true),
  ('Employment & Workforce Development', 'employment-workforce-development', 'Jobs, skills training, and labor market programs.', 'Briefcase', '#0F766E', 26, false, true)
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  icon = EXCLUDED.icon,
  color = EXCLUDED.color,
  display_order = EXCLUDED.display_order,
  is_featured = EXCLUDED.is_featured,
  updated_at = now();

-- Helper: insert sub-sectors by parent slug
CREATE OR REPLACE FUNCTION public._gsch_seed_sub_sectors(
  p_sector_slug TEXT,
  p_rows TEXT[][]  -- {name, slug, description}
)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  v_sector_id UUID;
  r TEXT[];
  i INTEGER := 0;
BEGIN
  SELECT id INTO v_sector_id FROM public.gsch_sectors WHERE slug = p_sector_slug;
  IF v_sector_id IS NULL THEN
    RAISE EXCEPTION 'Sector slug not found: %', p_sector_slug;
  END IF;

  FOREACH r SLICE 1 IN ARRAY p_rows LOOP
    i := i + 1;
    INSERT INTO public.gsch_sub_sectors (sector_id, name, slug, description, display_order, is_active)
    VALUES (v_sector_id, r[1], r[2], r[3], i, true)
    ON CONFLICT (sector_id, slug) DO UPDATE SET
      name = EXCLUDED.name,
      description = EXCLUDED.description,
      display_order = EXCLUDED.display_order,
      updated_at = now();
  END LOOP;
END;
$$;

SELECT public._gsch_seed_sub_sectors('economic-development', ARRAY[
  ARRAY['SME Development', 'sme-development', 'Support for small and medium enterprises'],
  ARRAY['Local Economic Development', 'local-economic-development', 'Place-based economic strategies'],
  ARRAY['Industrial Parks', 'industrial-parks', 'Industrial zones and special economic areas'],
  ARRAY['Job Creation Programs', 'job-creation-programs', 'Employment generation initiatives'],
  ARRAY['Entrepreneurship', 'entrepreneurship', 'Startup and entrepreneur support'],
  ARRAY['Regional Development', 'regional-development', 'Multi-city and regional growth'],
  ARRAY['Export Promotion', 'export-promotion', 'Export readiness and market access'],
  ARRAY['Business Incubation', 'business-incubation', 'Incubators and accelerators'],
  ARRAY['Public-Private Partnerships', 'public-private-partnerships', 'PPP frameworks and projects'],
  ARRAY['Economic Diversification', 'economic-diversification', 'Diversifying local economies']
]);

SELECT public._gsch_seed_sub_sectors('tourism', ARRAY[
  ARRAY['Eco-Tourism', 'eco-tourism', 'Nature-based and sustainable tourism'],
  ARRAY['Cultural Tourism', 'cultural-tourism', 'Arts, culture, and local experiences'],
  ARRAY['Heritage Tourism', 'heritage-tourism', 'Historical sites and heritage trails'],
  ARRAY['Adventure Tourism', 'adventure-tourism', 'Outdoor and adventure experiences'],
  ARRAY['Medical Tourism', 'medical-tourism', 'Healthcare travel and wellness'],
  ARRAY['Hospitality', 'hospitality', 'Hotels, lodging, and guest services'],
  ARRAY['Tourism Infrastructure', 'tourism-infrastructure', 'Visitor facilities and access'],
  ARRAY['Sustainable Tourism', 'sustainable-tourism', 'Low-impact tourism practices'],
  ARRAY['Destination Management', 'destination-management', 'DMO and destination strategy'],
  ARRAY['Religious Tourism', 'religious-tourism', 'Faith-based travel and pilgrimages']
]);

SELECT public._gsch_seed_sub_sectors('climate', ARRAY[
  ARRAY['Climate Adaptation', 'climate-adaptation', 'Resilience to climate impacts'],
  ARRAY['Carbon Reduction', 'carbon-reduction', 'Emissions reduction programs'],
  ARRAY['Net Zero Strategies', 'net-zero-strategies', 'Pathways to net-zero'],
  ARRAY['Climate Finance', 'climate-finance', 'Green finance and climate funds'],
  ARRAY['Urban Heat Mitigation', 'urban-heat-mitigation', 'Cooling cities and heat resilience'],
  ARRAY['Coastal Resilience', 'coastal-resilience', 'Coastal and flood protection'],
  ARRAY['Climate Education', 'climate-education', 'Awareness and capacity building'],
  ARRAY['Emission Monitoring', 'emission-monitoring', 'MRV and emissions tracking'],
  ARRAY['Green Infrastructure', 'green-infrastructure', 'Nature-based climate solutions'],
  ARRAY['Climate Partnerships', 'climate-partnerships', 'City-to-city climate collaboration']
]);

SELECT public._gsch_seed_sub_sectors('education', ARRAY[
  ARRAY['Student Exchange', 'student-exchange', 'Cross-border student mobility'],
  ARRAY['Teacher Exchange', 'teacher-exchange', 'Educator mobility programs'],
  ARRAY['Research Collaboration', 'research-collaboration', 'Joint academic research'],
  ARRAY['Scholarships', 'scholarships', 'Scholarship and fellowship programs'],
  ARRAY['Vocational Training', 'vocational-training', 'TVET and skills programs'],
  ARRAY['STEM Education', 'stem-education', 'Science, technology, engineering, math'],
  ARRAY['Higher Education Partnerships', 'higher-education-partnerships', 'University twinning'],
  ARRAY['Digital Learning', 'digital-learning', 'EdTech and online learning'],
  ARRAY['Early Childhood Education', 'early-childhood-education', 'ECE and foundational learning'],
  ARRAY['Lifelong Learning', 'lifelong-learning', 'Adult and continuous education']
]);

SELECT public._gsch_seed_sub_sectors('investment', ARRAY[
  ARRAY['Foreign Direct Investment', 'foreign-direct-investment', 'FDI attraction and facilitation'],
  ARRAY['Infrastructure Investment', 'infrastructure-investment', 'Capital for infrastructure'],
  ARRAY['Real Estate Investment', 'real-estate-investment', 'Property and development capital'],
  ARRAY['Venture Capital', 'venture-capital', 'Early-stage equity investment'],
  ARRAY['Impact Investing', 'impact-investing', 'Social and environmental returns'],
  ARRAY['Green Investment', 'green-investment', 'Climate and sustainability capital'],
  ARRAY['Public Investment Funds', 'public-investment-funds', 'Sovereign and municipal funds'],
  ARRAY['Project Finance', 'project-finance', 'Structured project financing'],
  ARRAY['Investment Promotion', 'investment-promotion', 'IPA and promotion agencies'],
  ARRAY['Joint Ventures', 'joint-ventures', 'Cross-border JV structures']
]);

SELECT public._gsch_seed_sub_sectors('trade', ARRAY[
  ARRAY['Export Development', 'export-development', 'Building export capacity'],
  ARRAY['Import Facilitation', 'import-facilitation', 'Import processes and logistics'],
  ARRAY['Trade Missions', 'trade-missions', 'Business missions and delegations'],
  ARRAY['Customs & Logistics', 'customs-logistics', 'Border and logistics facilitation'],
  ARRAY['Trade Agreements', 'trade-agreements', 'Bilateral and regional agreements'],
  ARRAY['Market Access', 'market-access', 'Opening new markets'],
  ARRAY['E-Commerce Trade', 'e-commerce-trade', 'Digital cross-border commerce'],
  ARRAY['Commodity Trade', 'commodity-trade', 'Primary commodity markets'],
  ARRAY['Trade Finance', 'trade-finance', 'Letters of credit and trade credit'],
  ARRAY['Chambers of Commerce', 'chambers-of-commerce', 'Chamber-led trade programs']
]);

SELECT public._gsch_seed_sub_sectors('culture', ARRAY[
  ARRAY['Cultural Heritage', 'cultural-heritage', 'Preservation of heritage assets'],
  ARRAY['Performing Arts', 'performing-arts', 'Theatre, music, and performance'],
  ARRAY['Visual Arts', 'visual-arts', 'Galleries, museums, and visual media'],
  ARRAY['Creative Industries', 'creative-industries', 'Design, media, and creative economy'],
  ARRAY['Festivals & Events', 'festivals-events', 'Cultural festivals and events'],
  ARRAY['Language & Literature', 'language-literature', 'Language and literary exchange'],
  ARRAY['Museums & Archives', 'museums-archives', 'Collections and archival care'],
  ARRAY['Indigenous Culture', 'indigenous-culture', 'Indigenous knowledge and culture'],
  ARRAY['Cultural Diplomacy', 'cultural-diplomacy', 'Culture as soft power'],
  ARRAY['Crafts & Artisans', 'crafts-artisans', 'Artisan and craft sectors']
]);

SELECT public._gsch_seed_sub_sectors('agriculture', ARRAY[
  ARRAY['Crop Production', 'crop-production', 'Field crops and horticulture'],
  ARRAY['Livestock', 'livestock', 'Animal husbandry and ranching'],
  ARRAY['Dairy Farming', 'dairy-farming', 'Dairy production systems'],
  ARRAY['Fisheries', 'fisheries', 'Capture fisheries and aquaculture'],
  ARRAY['Organic Agriculture', 'organic-agriculture', 'Organic and regenerative farming'],
  ARRAY['Agricultural Technology', 'agricultural-technology', 'AgTech and precision farming'],
  ARRAY['Irrigation', 'irrigation', 'Water management for agriculture'],
  ARRAY['Food Processing', 'food-processing', 'Agro-processing and value addition'],
  ARRAY['Agricultural Research', 'agricultural-research', 'Crop and livestock research'],
  ARRAY['Supply Chain & Distribution', 'supply-chain-distribution', 'Agri logistics and markets']
]);

SELECT public._gsch_seed_sub_sectors('technology', ARRAY[
  ARRAY['Artificial Intelligence', 'artificial-intelligence', 'AI applications and ethics'],
  ARRAY['Software Development', 'software-development', 'Software products and services'],
  ARRAY['Fintech', 'fintech', 'Financial technology'],
  ARRAY['Cybersecurity', 'cybersecurity', 'Digital security and resilience'],
  ARRAY['Smart Cities', 'smart-cities', 'Urban digital systems'],
  ARRAY['Internet of Things', 'internet-of-things', 'IoT devices and networks'],
  ARRAY['Cloud Computing', 'cloud-computing', 'Cloud infrastructure and services'],
  ARRAY['Telecommunications', 'telecommunications', 'Connectivity and telecom'],
  ARRAY['Robotics', 'robotics', 'Automation and robotics'],
  ARRAY['Digital Transformation', 'digital-transformation', 'Enterprise and civic digitization']
]);

SELECT public._gsch_seed_sub_sectors('infrastructure', ARRAY[
  ARRAY['Roads & Highways', 'roads-highways', 'Road networks and highways'],
  ARRAY['Bridges & Tunnels', 'bridges-tunnels', 'Major civil structures'],
  ARRAY['Public Buildings', 'public-buildings', 'Civic and government facilities'],
  ARRAY['Utilities Infrastructure', 'utilities-infrastructure', 'Power, gas, and utility grids'],
  ARRAY['Digital Infrastructure', 'digital-infrastructure', 'Fiber, towers, and data centers'],
  ARRAY['Ports & Airports', 'ports-airports', 'Gateway infrastructure'],
  ARRAY['Urban Infrastructure', 'urban-infrastructure', 'City systems and amenities'],
  ARRAY['Maintenance & Asset Management', 'maintenance-asset-management', 'Lifecycle asset care'],
  ARRAY['Infrastructure Planning', 'infrastructure-planning', 'Long-term infrastructure strategy'],
  ARRAY['Resilient Infrastructure', 'resilient-infrastructure', 'Climate-resilient design']
]);

SELECT public._gsch_seed_sub_sectors('transportation', ARRAY[
  ARRAY['Public Transit', 'public-transit', 'Buses, metro, and mass transit'],
  ARRAY['Freight & Logistics', 'freight-logistics', 'Cargo and supply logistics'],
  ARRAY['Aviation', 'aviation', 'Air transport and airports'],
  ARRAY['Maritime Transport', 'maritime-transport', 'Shipping and ports'],
  ARRAY['Rail Systems', 'rail-systems', 'Passenger and freight rail'],
  ARRAY['Active Mobility', 'active-mobility', 'Walking and cycling'],
  ARRAY['Electric Mobility', 'electric-mobility', 'EVs and charging networks'],
  ARRAY['Traffic Management', 'traffic-management', 'ITS and traffic systems'],
  ARRAY['Last-Mile Delivery', 'last-mile-delivery', 'Urban last-mile solutions'],
  ARRAY['Transport Safety', 'transport-safety', 'Road and transit safety']
]);

SELECT public._gsch_seed_sub_sectors('public-safety', ARRAY[
  ARRAY['Emergency Response', 'emergency-response', 'First response systems'],
  ARRAY['Policing & Community Safety', 'policing-community-safety', 'Community policing models'],
  ARRAY['Fire & Rescue', 'fire-rescue', 'Fire services and rescue'],
  ARRAY['Disaster Management', 'disaster-management', 'Preparedness and recovery'],
  ARRAY['Crime Prevention', 'crime-prevention', 'Prevention programs'],
  ARRAY['Public Safety Technology', 'public-safety-technology', 'Safety tech and surveillance ethics'],
  ARRAY['Border Security', 'border-security', 'Border management cooperation'],
  ARRAY['Cyber Safety', 'cyber-safety', 'Public cyber protection'],
  ARRAY['Youth Safety Programs', 'youth-safety-programs', 'Youth-focused safety'],
  ARRAY['Emergency Communications', 'emergency-communications', 'Alert and radio systems']
]);

SELECT public._gsch_seed_sub_sectors('health', ARRAY[
  ARRAY['Primary Healthcare', 'primary-healthcare', 'Community and primary care'],
  ARRAY['Hospital Systems', 'hospital-systems', 'Secondary and tertiary care'],
  ARRAY['Public Health', 'public-health', 'Population health programs'],
  ARRAY['Mental Health', 'mental-health', 'Mental wellbeing services'],
  ARRAY['Maternal & Child Health', 'maternal-child-health', 'MCH programs'],
  ARRAY['Disease Surveillance', 'disease-surveillance', 'Epidemiology and monitoring'],
  ARRAY['Health Technology', 'health-technology', 'Digital health and medtech'],
  ARRAY['Pharmaceuticals', 'pharmaceuticals', 'Medicine access and pharma'],
  ARRAY['Health Workforce', 'health-workforce', 'Training and staffing'],
  ARRAY['Health Tourism', 'health-tourism', 'Cross-border care travel']
]);

SELECT public._gsch_seed_sub_sectors('renewable-energy', ARRAY[
  ARRAY['Solar Energy', 'solar-energy', 'Photovoltaic and solar thermal'],
  ARRAY['Wind Energy', 'wind-energy', 'Onshore and offshore wind'],
  ARRAY['Hydro Power', 'hydro-power', 'Hydroelectric generation'],
  ARRAY['Geothermal', 'geothermal', 'Geothermal energy systems'],
  ARRAY['Bioenergy', 'bioenergy', 'Biomass and biofuels'],
  ARRAY['Energy Storage', 'energy-storage', 'Batteries and grid storage'],
  ARRAY['Green Hydrogen', 'green-hydrogen', 'Hydrogen production and use'],
  ARRAY['Grid Modernization', 'grid-modernization', 'Smart grids and upgrades'],
  ARRAY['Energy Efficiency', 'energy-efficiency', 'Demand-side efficiency'],
  ARRAY['Community Energy', 'community-energy', 'Local and cooperative energy']
]);

SELECT public._gsch_seed_sub_sectors('water-sanitation', ARRAY[
  ARRAY['Water Supply', 'water-supply', 'Drinking water systems'],
  ARRAY['Wastewater Treatment', 'wastewater-treatment', 'Sewage and treatment plants'],
  ARRAY['Sanitation Services', 'sanitation-services', 'Sanitation access programs'],
  ARRAY['Water Quality', 'water-quality', 'Monitoring and standards'],
  ARRAY['Stormwater Management', 'stormwater-management', 'Urban drainage'],
  ARRAY['Water Conservation', 'water-conservation', 'Demand management'],
  ARRAY['Desalination', 'desalination', 'Desalination plants'],
  ARRAY['Irrigation Water', 'irrigation-water', 'Agricultural water supply'],
  ARRAY['Watershed Management', 'watershed-management', 'Catchment stewardship'],
  ARRAY['Water Governance', 'water-governance', 'Policy and utilities regulation']
]);

SELECT public._gsch_seed_sub_sectors('environment-biodiversity', ARRAY[
  ARRAY['Biodiversity Conservation', 'biodiversity-conservation', 'Species and habitat protection'],
  ARRAY['Protected Areas', 'protected-areas', 'Parks and reserves'],
  ARRAY['Forest Management', 'forest-management', 'Sustainable forestry'],
  ARRAY['Wetlands Restoration', 'wetlands-restoration', 'Wetland recovery'],
  ARRAY['Pollution Control', 'pollution-control', 'Air, soil, and water pollution'],
  ARRAY['Environmental Monitoring', 'environmental-monitoring', 'Sensors and indicators'],
  ARRAY['Wildlife Corridors', 'wildlife-corridors', 'Connectivity for wildlife'],
  ARRAY['Ecosystem Services', 'ecosystem-services', 'Valuing nature services'],
  ARRAY['Environmental Education', 'environmental-education', 'Awareness programs'],
  ARRAY['Nature-Based Solutions', 'nature-based-solutions', 'NbS for cities and regions']
]);

SELECT public._gsch_seed_sub_sectors('urban-development-housing', ARRAY[
  ARRAY['Affordable Housing', 'affordable-housing', 'Inclusive housing supply'],
  ARRAY['Urban Planning', 'urban-planning', 'Master planning and zoning'],
  ARRAY['Slum Upgrading', 'slum-upgrading', 'Informal settlement improvement'],
  ARRAY['Mixed-Use Development', 'mixed-use-development', 'Integrated urban projects'],
  ARRAY['Public Spaces', 'public-spaces', 'Parks and civic spaces'],
  ARRAY['Smart Urban Design', 'smart-urban-design', 'Digitally enabled planning'],
  ARRAY['Housing Finance', 'housing-finance', 'Mortgage and housing funds'],
  ARRAY['Building Codes', 'building-codes', 'Standards and compliance'],
  ARRAY['Urban Regeneration', 'urban-regeneration', 'Brownfield revitalization'],
  ARRAY['Transit-Oriented Development', 'transit-oriented-development', 'TOD corridors']
]);

SELECT public._gsch_seed_sub_sectors('governance-public-administration', ARRAY[
  ARRAY['E-Governance', 'e-governance', 'Digital public services'],
  ARRAY['Public Sector Reform', 'public-sector-reform', 'Institutional modernization'],
  ARRAY['Transparency & Accountability', 'transparency-accountability', 'Open government'],
  ARRAY['Civic Engagement', 'civic-engagement', 'Citizen participation'],
  ARRAY['Municipal Finance', 'municipal-finance', 'Local government finance'],
  ARRAY['Policy Innovation', 'policy-innovation', 'Policy labs and pilots'],
  ARRAY['Intergovernmental Cooperation', 'intergovernmental-cooperation', 'Multi-level governance'],
  ARRAY['Public Procurement', 'public-procurement', 'Transparent procurement'],
  ARRAY['Open Data', 'open-data', 'Government data platforms'],
  ARRAY['Service Delivery', 'service-delivery', 'Frontline public services']
]);

SELECT public._gsch_seed_sub_sectors('manufacturing-industry', ARRAY[
  ARRAY['Light Manufacturing', 'light-manufacturing', 'Consumer and light goods'],
  ARRAY['Heavy Industry', 'heavy-industry', 'Heavy industrial production'],
  ARRAY['Automotive', 'automotive', 'Vehicle manufacturing'],
  ARRAY['Textiles & Apparel', 'textiles-apparel', 'Garment and textile value chains'],
  ARRAY['Electronics Assembly', 'electronics-assembly', 'Electronics manufacturing'],
  ARRAY['Industrial Automation', 'industrial-automation', 'Factory automation'],
  ARRAY['Quality Standards', 'quality-standards', 'ISO and product standards'],
  ARRAY['Industrial Clusters', 'industrial-clusters', 'Cluster development'],
  ARRAY['Green Manufacturing', 'green-manufacturing', 'Sustainable production'],
  ARRAY['Supply Chain Localization', 'supply-chain-localization', 'Local content strategies']
]);

SELECT public._gsch_seed_sub_sectors('financial-services', ARRAY[
  ARRAY['Banking', 'banking', 'Retail and commercial banking'],
  ARRAY['Insurance', 'insurance', 'Risk and insurance products'],
  ARRAY['Capital Markets', 'capital-markets', 'Equities and bond markets'],
  ARRAY['Microfinance', 'microfinance', 'Inclusive finance'],
  ARRAY['Payment Systems', 'payment-systems', 'Payments and remittances'],
  ARRAY['Islamic Finance', 'islamic-finance', 'Sharia-compliant finance'],
  ARRAY['Financial Inclusion', 'financial-inclusion', 'Access to finance'],
  ARRAY['RegTech', 'regtech', 'Regulatory technology'],
  ARRAY['Asset Management', 'asset-management', 'Funds and portfolio management'],
  ARRAY['Credit & Lending', 'credit-lending', 'Credit markets and lending']
]);

SELECT public._gsch_seed_sub_sectors('mining-natural-resources', ARRAY[
  ARRAY['Mineral Exploration', 'mineral-exploration', 'Prospecting and exploration'],
  ARRAY['Mining Operations', 'mining-operations', 'Extraction and processing'],
  ARRAY['Oil & Gas', 'oil-gas', 'Hydrocarbon value chain'],
  ARRAY['Critical Minerals', 'critical-minerals', 'Strategic mineral supply'],
  ARRAY['Mine Rehabilitation', 'mine-rehabilitation', 'Closure and land restoration'],
  ARRAY['Resource Governance', 'resource-governance', 'Licensing and transparency'],
  ARRAY['Artisanal Mining', 'artisanal-mining', 'ASM formalization'],
  ARRAY['Geology & Mapping', 'geology-mapping', 'Geological survey'],
  ARRAY['Resource Value Addition', 'resource-value-addition', 'Local beneficiation'],
  ARRAY['Environmental Compliance', 'environmental-compliance', 'Extractives ESG']
]);

SELECT public._gsch_seed_sub_sectors('social-development', ARRAY[
  ARRAY['Poverty Reduction', 'poverty-reduction', 'Anti-poverty programs'],
  ARRAY['Gender Equality', 'gender-equality', 'Gender inclusion initiatives'],
  ARRAY['Youth Development', 'youth-development', 'Youth empowerment'],
  ARRAY['Disability Inclusion', 'disability-inclusion', 'Accessible services'],
  ARRAY['Community Development', 'community-development', 'Grassroots development'],
  ARRAY['Social Protection', 'social-protection', 'Safety nets and welfare'],
  ARRAY['Migration & Integration', 'migration-integration', 'Migrant inclusion'],
  ARRAY['Food Security', 'food-security', 'Nutrition and food access'],
  ARRAY['Housing Support', 'housing-support', 'Social housing assistance'],
  ARRAY['Civic Welfare Programs', 'civic-welfare-programs', 'Community welfare services']
]);

SELECT public._gsch_seed_sub_sectors('sports-recreation', ARRAY[
  ARRAY['Sports Facilities', 'sports-facilities', 'Stadiums and venues'],
  ARRAY['Youth Sports', 'youth-sports', 'Youth athletic programs'],
  ARRAY['Sports Tourism', 'sports-tourism', 'Event and sports travel'],
  ARRAY['Recreation Parks', 'recreation-parks', 'Parks and leisure spaces'],
  ARRAY['Community Sports', 'community-sports', 'Local clubs and leagues'],
  ARRAY['Elite Athletics', 'elite-athletics', 'High-performance sport'],
  ARRAY['Sports Medicine', 'sports-medicine', 'Athlete health'],
  ARRAY['Esports', 'esports', 'Competitive gaming'],
  ARRAY['Outdoor Recreation', 'outdoor-recreation', 'Trails and outdoor activities'],
  ARRAY['Sports Governance', 'sports-governance', 'Federations and policy']
]);

SELECT public._gsch_seed_sub_sectors('waste-management-circular-economy', ARRAY[
  ARRAY['Recycling Systems', 'recycling-systems', 'Collection and recycling'],
  ARRAY['Solid Waste Collection', 'solid-waste-collection', 'Municipal waste services'],
  ARRAY['Composting & Organics', 'composting-organics', 'Organic waste processing'],
  ARRAY['Waste-to-Energy', 'waste-to-energy', 'Energy from waste'],
  ARRAY['Circular Design', 'circular-design', 'Product circularity'],
  ARRAY['E-Waste Management', 'e-waste-management', 'Electronics recovery'],
  ARRAY['Hazardous Waste', 'hazardous-waste', 'Safe hazardous disposal'],
  ARRAY['Extended Producer Responsibility', 'extended-producer-responsibility', 'EPR schemes'],
  ARRAY['Landfill Management', 'landfill-management', 'Sanitary landfills'],
  ARRAY['Reuse & Repair', 'reuse-repair', 'Reuse economy models']
]);

SELECT public._gsch_seed_sub_sectors('research-innovation', ARRAY[
  ARRAY['Applied Research', 'applied-research', 'Problem-driven research'],
  ARRAY['Innovation Labs', 'innovation-labs', 'Living labs and testbeds'],
  ARRAY['Technology Transfer', 'technology-transfer', 'Commercializing research'],
  ARRAY['Patent & IP', 'patent-ip', 'Intellectual property'],
  ARRAY['University-Industry Links', 'university-industry-links', 'Academia-industry bridges'],
  ARRAY['Open Innovation', 'open-innovation', 'Collaborative innovation'],
  ARRAY['Science Parks', 'science-parks', 'Research parks and campuses'],
  ARRAY['R&D Funding', 'rd-funding', 'Research grants and funds'],
  ARRAY['Prototype Development', 'prototype-development', 'Prototyping support'],
  ARRAY['Innovation Policy', 'innovation-policy', 'National and city innovation strategy']
]);

SELECT public._gsch_seed_sub_sectors('employment-workforce-development', ARRAY[
  ARRAY['Skills Training', 'skills-training', 'Workforce skills programs'],
  ARRAY['Apprenticeships', 'apprenticeships', 'Work-based learning'],
  ARRAY['Job Placement', 'job-placement', 'Employment matching'],
  ARRAY['Career Guidance', 'career-guidance', 'Counseling and pathways'],
  ARRAY['Labor Market Information', 'labor-market-information', 'Jobs data systems'],
  ARRAY['Green Jobs', 'green-jobs', 'Climate-related employment'],
  ARRAY['Digital Skills', 'digital-skills', 'Digital literacy and ICT skills'],
  ARRAY['Entrepreneurship Training', 'entrepreneurship-training', 'Business skills for founders'],
  ARRAY['Workforce Mobility', 'workforce-mobility', 'Labor mobility programs'],
  ARRAY['Inclusive Employment', 'inclusive-employment', 'Employment for underrepresented groups']
]);

DROP FUNCTION IF EXISTS public._gsch_seed_sub_sectors(TEXT, TEXT[][]);

-- ---------------------------------------------------------------------------
-- Best-effort backfill: map free-text city industries → sector assignments
-- Preserves original TEXT[] values; only adds assignments for known aliases.
-- ---------------------------------------------------------------------------
INSERT INTO public.gsch_sector_assignments (sector_id, sub_sector_id, entity_type, entity_id)
SELECT DISTINCT s.id, NULL::uuid, 'city', c.id
FROM public.gsch_cities c
CROSS JOIN LATERAL unnest(c.major_industries) AS raw(token)
JOIN public.gsch_sectors s ON s.slug = CASE lower(trim(raw.token))
  WHEN 'tech' THEN 'technology'
  WHEN 'technology' THEN 'technology'
  WHEN 'tourism' THEN 'tourism'
  WHEN 'eco-tourism' THEN 'tourism'
  WHEN 'agriculture' THEN 'agriculture'
  WHEN 'agribusiness' THEN 'agriculture'
  WHEN 'logistics' THEN 'transportation'
  WHEN 'climate' THEN 'climate'
  WHEN 'education' THEN 'education'
  WHEN 'investment' THEN 'investment'
  WHEN 'trade' THEN 'trade'
  WHEN 'health' THEN 'health'
  WHEN 'infrastructure' THEN 'infrastructure'
  WHEN 'renewable_energy' THEN 'renewable-energy'
  WHEN 'renewable energy' THEN 'renewable-energy'
  WHEN 'fintech' THEN 'technology'
  WHEN 'manufacturing' THEN 'manufacturing-industry'
  WHEN 'culture' THEN 'culture'
  ELSE NULL
END
WHERE raw.token IS NOT NULL AND length(trim(raw.token)) > 0
ON CONFLICT DO NOTHING;

INSERT INTO public.gsch_sector_assignments (sector_id, sub_sector_id, entity_type, entity_id)
SELECT DISTINCT s.id, NULL::uuid, 'business_profile', b.id
FROM public.gsch_business_profiles b
CROSS JOIN LATERAL unnest(b.industry_sectors) AS raw(token)
JOIN public.gsch_sectors s ON s.slug = CASE lower(trim(raw.token))
  WHEN 'tech' THEN 'technology'
  WHEN 'technology' THEN 'technology'
  WHEN 'tourism' THEN 'tourism'
  WHEN 'agriculture' THEN 'agriculture'
  WHEN 'agribusiness' THEN 'agriculture'
  WHEN 'logistics' THEN 'transportation'
  WHEN 'fintech' THEN 'technology'
  WHEN 'climate' THEN 'climate'
  WHEN 'education' THEN 'education'
  WHEN 'investment' THEN 'investment'
  WHEN 'trade' THEN 'trade'
  WHEN 'health' THEN 'health'
  WHEN 'infrastructure' THEN 'infrastructure'
  WHEN 'manufacturing' THEN 'manufacturing-industry'
  ELSE NULL
END
WHERE raw.token IS NOT NULL AND length(trim(raw.token)) > 0
ON CONFLICT DO NOTHING;
