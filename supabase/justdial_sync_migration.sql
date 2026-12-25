-- Techno Dorbit CRM: Justdial Auto-Sync & Business Details Migration

ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'Manual';
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS company_name TEXT NOT NULL DEFAULT '';
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS city_area TEXT NOT NULL DEFAULT '';
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS external_id TEXT NULL;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS jd_details JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.leads ALTER COLUMN phone SET DEFAULT '';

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

CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_justdial_ext
  ON public.leads (source, external_id)
  WHERE external_id IS NOT NULL AND external_id <> '';

CREATE OR REPLACE FUNCTION public.ingest_justdial_lead(
  p_token TEXT,
  p_payload JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_expected_token CONSTANT TEXT := 'td-jd-2026-9687567294';
  v_name TEXT;
  v_phone TEXT;
  v_digits TEXT;
  v_email TEXT;
  v_company TEXT;
  v_area TEXT;
  v_note TEXT;
  v_ext_id TEXT;
  v_raw_status TEXT;
  v_status TEXT;
  v_follow_note TEXT;
  v_raw_details JSONB;
  v_jd_details JSONB := '{}'::jsonb;
  v_existing public.leads%ROWTYPE;
  v_saved public.leads%ROWTYPE;
BEGIN
  IF COALESCE(TRIM(p_token), '') <> v_expected_token THEN
    RAISE EXCEPTION 'Unauthorized Justdial webhook token';
  END IF;

  v_name := COALESCE(
    NULLIF(TRIM(p_payload->>'name'), ''),
    NULLIF(TRIM(p_payload->>'mobilename'), ''),
    NULLIF(TRIM(p_payload->>'customer_name'), ''),
    ''
  );

  v_phone := COALESCE(
    NULLIF(TRIM(p_payload->>'phone'), ''),
    NULLIF(TRIM(p_payload->>'mobile'), ''),
    NULLIF(TRIM(p_payload->>'mobileno'), ''),
    NULLIF(TRIM(p_payload->>'contact'), ''),
    ''
  );

  v_email := COALESCE(TRIM(p_payload->>'email'), '');

  v_company := COALESCE(
    NULLIF(TRIM(p_payload->>'company_name'), ''),
    NULLIF(TRIM(p_payload->>'company'), ''),
    NULLIF(TRIM(p_payload->>'companyname'), ''),
    NULLIF(TRIM(p_payload->'jd_details'->>'company_name'), ''),
    ''
  );

  v_area := COALESCE(
    NULLIF(TRIM(p_payload->>'city_area'), ''),
    NULLIF(TRIM(p_payload->>'location'), ''),
    NULLIF(TRIM(p_payload->>'area'), ''),
    NULLIF(TRIM(p_payload->>'city'), ''),
    NULLIF(TRIM(p_payload->'jd_details'->>'location'), ''),
    ''
  );

  v_note := COALESCE(
    NULLIF(TRIM(p_payload->>'note'), ''),
    NULLIF(TRIM(p_payload->>'category'), ''),
    NULLIF(TRIM(p_payload->>'service'), ''),
    NULLIF(TRIM(p_payload->>'requirement'), ''),
    NULLIF(TRIM(p_payload->>'query'), ''),
    NULLIF(TRIM(p_payload->>'message'), ''),
    NULLIF(TRIM(p_payload->>'comment'), ''),
    NULLIF(TRIM(p_payload->>'desc'), ''),
    ''
  );

  v_ext_id := NULLIF(COALESCE(
    NULLIF(TRIM(p_payload->>'external_id'), ''),
    NULLIF(TRIM(p_payload->>'leadid'), ''),
    NULLIF(TRIM(p_payload->>'jd_id'), ''),
    NULLIF(TRIM(p_payload->>'uniqueid'), ''),
    ''
  ), '');

  IF v_name = '' AND v_phone = '' THEN
    RAISE EXCEPTION 'Lead name or phone number is required';
  END IF;

  IF v_name = '' THEN
    v_name := 'Justdial Lead';
  END IF;

  v_raw_status := LOWER(COALESCE(TRIM(p_payload->>'status'), ''));
  v_status := CASE
    WHEN v_raw_status IN ('follow up', 'follow-up', 'followup') THEN 'Follow-up'
    WHEN v_raw_status IN ('deal close', 'deal closed') THEN 'Deal Close'
    WHEN v_raw_status IN ('not interested') THEN 'Not Interested'
    WHEN v_raw_status IN ('deal cancel', 'deal cancelled') THEN 'Deal Cancel'
    WHEN v_raw_status IN ('not contactable', 'not reachable') THEN 'Not Contactable'
    WHEN v_raw_status IN ('wrong category') THEN 'Wrong Category'
    WHEN v_raw_status IN ('out of area') THEN 'Out of Area'
    WHEN v_raw_status IN ('marketing / job', 'marketing/job', 'marketing', 'job') THEN 'Marketing / Job'
    ELSE 'New'
  END;

  v_follow_note := COALESCE(
    NULLIF(TRIM(p_payload->>'follow_up_note'), ''),
    NULLIF(TRIM(p_payload->>'callback_text'), ''),
    NULLIF(TRIM(p_payload->'jd_details'->>'callback_text'), ''),
    ''
  );

  v_raw_details := COALESCE(p_payload->'jd_details', '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object(
    'business_role', NULLIF(TRIM(p_payload->>'business_role'), ''),
    'company_name', NULLIF(v_company, ''),
    'location', NULLIF(v_area, ''),
    'years_in_business', NULLIF(TRIM(p_payload->>'years_in_business'), ''),
    'rating', NULLIF(TRIM(p_payload->>'rating'), ''),
    'rating_count', NULLIF(TRIM(p_payload->>'rating_count'), ''),
    'b2b', NULLIF(TRIM(p_payload->>'b2b'), ''),
    'is_claimed', NULLIF(TRIM(p_payload->>'is_claimed'), ''),
    'categories_deals_with', NULLIF(TRIM(p_payload->>'categories_deals_with'), ''),
    'recently_enquired_for', NULLIF(TRIM(p_payload->>'recently_enquired_for'), ''),
    'enquiry_source', NULLIF(TRIM(p_payload->>'enquiry_source'), ''),
    'query', NULLIF(TRIM(COALESCE(p_payload->>'query', p_payload->>'message', p_payload->>'comment')), ''),
    'callback_text', NULLIF(TRIM(p_payload->>'callback_text'), ''),
    'jd_timestamp', NULLIF(TRIM(COALESCE(p_payload->>'jd_timestamp', p_payload->>'date')), '')
  ));

  -- Strip empty string values from jd_details so unavailable fields remain empty/omitted
  SELECT COALESCE(jsonb_object_agg(k, v), '{}'::jsonb)
  INTO v_jd_details
  FROM jsonb_each(v_raw_details) AS kv(k, v)
  WHERE v IS NOT NULL AND v <> '""'::jsonb AND v <> 'null'::jsonb;

  v_digits := regexp_replace(v_phone, '\D', '', 'g');
  IF length(v_digits) >= 10 THEN
    v_digits := right(v_digits, 10);
  END IF;

  IF v_ext_id IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.leads
    WHERE source = 'Justdial' AND external_id = v_ext_id
    LIMIT 1;
  END IF;

  IF NOT FOUND AND length(v_digits) >= 10 THEN
    SELECT * INTO v_existing
    FROM public.leads
    WHERE right(regexp_replace(phone, '\D', '', 'g'), 10) = v_digits
      AND status <> 'Deal Done'
    ORDER BY id DESC
    LIMIT 1;
  END IF;

  IF NOT FOUND AND v_company <> '' THEN
    SELECT * INTO v_existing
    FROM public.leads
    WHERE source = 'Justdial'
      AND LOWER(name) = LOWER(v_name)
      AND (LOWER(company_name) = LOWER(v_company) OR LOWER(city_area) = LOWER(v_area))
      AND status <> 'Deal Done'
    ORDER BY id DESC
    LIMIT 1;
  END IF;

  IF FOUND THEN
    UPDATE public.leads
    SET
      phone = CASE WHEN COALESCE(phone, '') = '' AND v_phone <> '' THEN v_phone ELSE phone END,
      email = CASE WHEN COALESCE(email, '') = '' AND v_email <> '' THEN v_email ELSE email END,
      note = CASE WHEN COALESCE(note, '') = '' AND v_note <> '' THEN v_note ELSE note END,
      company_name = CASE WHEN v_company <> '' THEN v_company ELSE company_name END,
      city_area = CASE WHEN v_area <> '' THEN v_area ELSE city_area END,
      external_id = COALESCE(external_id, v_ext_id),
      follow_up_note = CASE WHEN COALESCE(follow_up_note, '') = '' AND v_follow_note <> '' THEN v_follow_note ELSE follow_up_note END,
      status = CASE WHEN status = 'New' AND v_status <> 'New' THEN v_status ELSE status END,
      jd_details = COALESCE(jd_details, '{}'::jsonb) || v_jd_details,
      updated_at = NOW()
    WHERE id = v_existing.id
    RETURNING * INTO v_saved;

    RETURN jsonb_build_object('action', 'updated', 'lead', to_jsonb(v_saved));
  END IF;

  INSERT INTO public.leads (
    name,
    phone,
    email,
    note,
    status,
    follow_up_note,
    source,
    company_name,
    city_area,
    external_id,
    jd_details
  )
  VALUES (
    v_name,
    v_phone,
    v_email,
    v_note,
    v_status,
    v_follow_note,
    'Justdial',
    v_company,
    v_area,
    v_ext_id,
    v_jd_details
  )
  RETURNING * INTO v_saved;

  RETURN jsonb_build_object('action', 'created', 'lead', to_jsonb(v_saved));
END;
$$;

GRANT EXECUTE ON FUNCTION public.ingest_justdial_lead(TEXT, JSONB) TO anon, authenticated;
