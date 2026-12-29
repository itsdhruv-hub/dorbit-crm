-- Optional SQL migration to store project_status directly on public.projects
-- Note: The CRM client also supports a notes-based fallback if this migration hasn't been applied yet.

ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS project_status TEXT NULL;

ALTER TABLE public.projects
  DROP CONSTRAINT IF EXISTS projects_project_status_check;

ALTER TABLE public.projects
  ADD CONSTRAINT projects_project_status_check
  CHECK (
    project_status IS NULL
    OR project_status IN (
      'Not Started',
      'Ongoing',
      'Pending',
      'Finalize with Client',
      'Completed'
    )
  );

-- Backfill existing rows cleanly without overwriting any already-set value
UPDATE public.projects
SET project_status = CASE
  WHEN stage = 'Completed' THEN 'Completed'
  WHEN stage = 'Review' THEN 'Finalize with Client'
  ELSE 'Ongoing'
END
WHERE project_status IS NULL;

NOTIFY pgrst, 'reload schema';
