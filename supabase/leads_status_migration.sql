-- Optional SQL migration to allow all Justdial-style lead statuses directly in leads.status
ALTER TABLE public.leads DROP CONSTRAINT IF EXISTS leads_status_check;

ALTER TABLE public.leads
  ADD CONSTRAINT leads_status_check
  CHECK (status IN (
    'New',
    'Follow-up',
    'Deal Done',
    'Deal Close',
    'Not Interested',
    'Deal Cancel',
    'Not Contactable',
    'Wrong Category',
    'Out of Area',
    'Marketing / Job',
    'Closed'
  ));
