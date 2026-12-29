-- Optional SQL migration ensuring Muse AI Lead fields exist on public.leads
-- Safe & idempotent: compatible with justdial_sync_migration.sql and works alongside the client-side fallback.

ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'Manual';
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS company_name TEXT NOT NULL DEFAULT '';
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS city_area TEXT NOT NULL DEFAULT '';
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS external_id TEXT NULL;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS jd_details JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.leads ALTER COLUMN phone SET DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_leads_source_created
  ON public.leads (source, created_at DESC);

NOTIFY pgrst, 'reload schema';
