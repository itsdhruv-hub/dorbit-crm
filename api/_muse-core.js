// Shared helpers for Techno Dorbit CRM Muse AI Webhook & MCP Server

const SUPABASE_URL =
  process.env.SUPABASE_URL || 'https://gfiwpkxyizojfkdcazxg.supabase.co';
const SUPABASE_ANON_KEY =
  process.env.SUPABASE_PUBLISHABLE_KEY ||
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  'sb_publishable_yAzntU0ytyipfjycG4UbaA_WlnQpiHd';
const ADMIN_EMAIL = process.env.CRM_ADMIN_EMAIL || 'admin@technodorbit.com';
const ADMIN_PASSWORD = process.env.CRM_ADMIN_PASSWORD || 'TechnoDorbit@2026';
const EXPECTED_TOKEN = process.env.MUSE_WEBHOOK_TOKEN || 'td-muse-2026-9687567294';

const JD_TAG_RE = /\[JD_DATA\]([\s\S]*?)\[\/JD_DATA\]/;
const OUTCOME_TAG_RE = /^\[Outcome:\s*([^\]]+)\]\s*/;

function cleanStr(val) {
  if (val === null || val === undefined) return '';
  return String(val).replace(/\s+/g, ' ').trim();
}

function last10Digits(phone) {
  const d = String(phone || '').replace(/\D/g, '');
  return d.length >= 10 ? d.slice(-10) : d;
}

function detectServiceWanted(rawText) {
  const t = cleanStr(rawText).toLowerCase();
  if (!t) return 'Website';
  if (
    t.includes('e-commerce') ||
    t.includes('ecommerce') ||
    t.includes('online store') ||
    t.includes('shopify')
  ) {
    return 'E-Commerce Website';
  }
  if (t.includes('crm') || t.includes('erp')) return 'CRM / ERP System';
  if (t.includes('logo')) return 'Logo Design';
  if (t.includes('graphic') || t.includes('banner') || t.includes('poster')) {
    return 'Graphic Design';
  }
  if (
    t.includes('brochure') ||
    t.includes('print') ||
    t.includes('flyer') ||
    t.includes('catalog')
  ) {
    return 'Brochure & Print';
  }
  if (
    t.includes('software') ||
    t.includes('mobile app') ||
    t.includes('android') ||
    t.includes('ios')
  ) {
    return 'Software';
  }
  if (
    t.includes('website') ||
    t.includes('web design') ||
    t.includes('landing page')
  ) {
    return 'Website';
  }
  return cleanStr(rawText) || 'Website';
}

function stripEmptyDetails(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) {
    const c = cleanStr(v);
    if (c) out[k] = c;
  }
  return out;
}

function parseExistingMeta(rawNote) {
  let text = String(rawNote || '');
  let outcome = '';
  let jd = {};

  const outMatch = text.match(OUTCOME_TAG_RE);
  if (outMatch) {
    outcome = outMatch[1].trim();
    text = text.slice(outMatch[0].length);
  }

  const jdMatch = text.match(JD_TAG_RE);
  if (jdMatch) {
    try {
      jd = JSON.parse(jdMatch[1]);
    } catch {
      jd = {};
    }
    text = text.replace(JD_TAG_RE, '').trim();
  }

  return { outcome, jd, note: text.trim() };
}

function encodeFollowUpNote({ outcome, note, jd }) {
  const parts = [];
  if (outcome) parts.push(`[Outcome: ${outcome}]`);
  const cleanJd = stripEmptyDetails(jd);
  if (Object.keys(cleanJd).length > 0) {
    parts.push(`[JD_DATA]${JSON.stringify(cleanJd)}[/JD_DATA]`);
  }
  if (cleanStr(note)) parts.push(cleanStr(note));
  return parts.join(' ').trim();
}

function computeVerificationStatus(phone, email, explicitFlag) {
  const hasPhone = last10Digits(phone).length >= 10;
  const hasEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanStr(email));
  if (hasPhone && hasEmail) return 'Phone & Email Verified';
  if (hasPhone) return 'Phone Verified';
  if (hasEmail) return 'Email Verified';
  return explicitFlag ? 'Verified' : 'Needs Contact';
}

function normalizeMusePayload(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const name = cleanStr(
    src.name ||
      src.client_name ||
      src.contact_name ||
      src.company_name ||
      src.business_name
  );
  const companyName = cleanStr(
    src.company_name || src.business_name || src.company || name
  );
  const phone = cleanStr(
    src.phone || src.mobile || src.whatsapp || src.contact_number
  );
  const email = cleanStr(src.email || src.mail || src.email_id);
  const cityArea = cleanStr(
    src.city_area || src.city || src.location || src.area
  );
  const rawService = cleanStr(
    src.service_wanted ||
      src.service ||
      src.requirement ||
      src.category ||
      src.project_type
  );
  const serviceWanted = detectServiceWanted(
    rawService || `${src.notes || ''} ${src.note || ''} ${src.requirement || ''}`
  );
  const notes = cleanStr(
    src.notes || src.note || src.requirement || src.summary || src.details
  );
  const sourceUrl = cleanStr(
    src.source_url || src.website || src.url || src.listing_url
  );
  const externalId = cleanStr(src.external_id || src.id || sourceUrl);
  const verificationStatus = computeVerificationStatus(phone, email, src.verified);
  const rawPriority = cleanStr(src.priority_tier || src.priority || '');
  const detectedPriority = /priority\s*a|^a$/i.test(rawPriority) || /priority\s*a/i.test(notes.slice(0, 60))
    ? 'Priority A'
    : /priority\s*b|^b$/i.test(rawPriority) || /priority\s*b/i.test(notes.slice(0, 60))
      ? 'Priority B'
      : '';

  const jdDetails = stripEmptyDetails({
    source: 'Muse AI',
    external_id: externalId,
    company_name: companyName,
    location: cityArea,
    service_wanted: serviceWanted,
    priority_tier: detectedPriority,
    verification_status: verificationStatus,
    source_url: sourceUrl,
    ai_summary: notes,
    muse_promoted: 'false',
  });

  return {
    name: name || companyName || (phone ? `Muse Lead (${phone})` : email),
    companyName,
    phone,
    email,
    cityArea,
    serviceWanted,
    note: notes || serviceWanted,
    sourceUrl,
    externalId,
    jdDetails,
  };
}

async function getSupabaseAdminJwt() {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email: ADMIN_EMAIL,
      password: ADMIN_PASSWORD,
    }),
  });
  const data = await res.json();
  if (!res.ok || !data?.access_token) {
    throw new Error(data?.error_description || data?.msg || 'Supabase auth failed');
  }
  return data.access_token;
}

async function supabaseRest(jwt, path, options = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${jwt}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  if (!res.ok) {
    const err = new Error(json?.message || json?.error || `Supabase error (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return json;
}

function isExtendedLeadColumnError(err) {
  const m = String(err?.message || '').toLowerCase();
  return (
    m.includes('source') ||
    m.includes('company_name') ||
    m.includes('city_area') ||
    m.includes('jd_details')
  );
}

function isSuspiciousFakePhone(phone) {
  const raw = cleanStr(phone);
  if (!raw || /[x*]/i.test(raw)) return true;
  const digits = last10Digits(raw);
  if (digits.length < 10) return true;
  if (/^(\d)\1{9}$/.test(digits)) return true;
  const dummyList = new Set([
    '9876543210',
    '1234567890',
    '0123456789',
    '9988776655',
    '9000000000',
    '8000000000',
    '7000000000',
    '6000000000',
  ]);
  return dummyList.has(digits);
}

function isValidSourceUrl(url) {
  const u = cleanStr(url);
  if (!/^https?:\/\/[^\s]+\.[^\s]+/i.test(u)) return false;
  const lower = u.toLowerCase();
  if (
    lower.includes('example.com') ||
    lower.includes('example.org') ||
    lower.includes('localhost') ||
    lower.includes('...')
  ) {
    return false;
  }
  return true;
}

function validateVerifiedMuseLead(item) {
  const nameLower = cleanStr(item.name).toLowerCase();
  const emailLower = cleanStr(item.email).toLowerCase();
  if (!item.name || nameLower === 'test' || nameLower === 'sample' || nameLower === 'john doe') {
    return 'Invalid or placeholder client name';
  }
  const hasPhoneInput = Boolean(cleanStr(item.phone));
  if (hasPhoneInput && isSuspiciousFakePhone(item.phone)) {
    return 'Invalid or dummy 10-digit customer phone number';
  }
  const hasValidPhone = hasPhoneInput && !isSuspiciousFakePhone(item.phone);

  if (
    emailLower &&
    (emailLower.includes('example.com') ||
      emailLower.includes('test.com') ||
      emailLower.startsWith('test@') ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLower))
  ) {
    return 'Invalid or placeholder email address rejected';
  }
  const hasValidEmail = Boolean(emailLower);

  if (!hasValidPhone && !hasValidEmail) {
    return 'Missing valid 10-digit phone number or verified email address';
  }
  if (!isValidSourceUrl(item.sourceUrl)) {
    return 'Missing valid public source_url where contact was verified';
  }
  const noteStr = cleanStr(item.note);
  if (noteStr.length < 20) {
    return 'Include Priority A/B tier, 2-source background proof, and clear need signal in notes';
  }
  return null;
}

async function upsertMuseLead(jwt, allLeads, rawItem, { strictContactVerification = false } = {}) {
  const item = normalizeMusePayload(rawItem);
  if (!item.name && !item.phone && !item.email) {
    return { skipped: true, reason: 'Missing name, phone, and email' };
  }
  if (strictContactVerification) {
    const rejectReason = validateVerifiedMuseLead(item);
    if (rejectReason) {
      return {
        skipped: true,
        name: item.name || '',
        phone: item.phone || '',
        reason: rejectReason,
      };
    }
  }

  const targetDigits = last10Digits(item.phone);
  const targetEmail = cleanStr(item.email).toLowerCase();
  let existing = null;

  for (const row of allLeads) {
    const parsed = parseExistingMeta(row.follow_up_note);
    if (targetDigits.length >= 10 && last10Digits(row.phone) === targetDigits) {
      existing = row;
      break;
    }
    if (targetEmail && cleanStr(row.email).toLowerCase() === targetEmail) {
      existing = row;
      break;
    }
    if (item.externalId && parsed.jd?.external_id === item.externalId) {
      existing = row;
      break;
    }
  }

  if (existing) {
    const parsed = parseExistingMeta(existing.follow_up_note);
    const mergedJd = {
      ...parsed.jd,
      ...item.jdDetails,
      muse_promoted: parsed.jd?.muse_promoted === 'true' ? 'true' : 'false',
    };
    const encodedFollow = encodeFollowUpNote({
      outcome: parsed.outcome,
      note: parsed.note,
      jd: mergedJd,
    });

    const fullPatch = {
      phone: existing.phone || item.phone,
      email: existing.email || item.email,
      note: existing.note || item.note,
      company_name: existing.company_name || item.companyName,
      city_area: existing.city_area || item.cityArea,
      jd_details: mergedJd,
      follow_up_note: encodedFollow,
      updated_at: new Date().toISOString(),
    };

    let updatedRows;
    try {
      updatedRows = await supabaseRest(jwt, `leads?id=eq.${existing.id}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(fullPatch),
      });
    } catch (err) {
      if (!isExtendedLeadColumnError(err)) throw err;
      updatedRows = await supabaseRest(jwt, `leads?id=eq.${existing.id}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          phone: existing.phone || item.phone,
          email: existing.email || item.email,
          note: existing.note || item.note,
          follow_up_note: encodedFollow,
          updated_at: new Date().toISOString(),
        }),
      });
    }
    const saved = updatedRows?.[0] || existing;
    const idx = allLeads.findIndex((r) => r.id === existing.id);
    if (idx >= 0) allLeads[idx] = saved;
    return {
      action: 'updated',
      id: saved.id,
      name: saved.name,
      service_wanted: item.serviceWanted,
    };
  }

  const encodedFollow = encodeFollowUpNote({
    outcome: '',
    note: '',
    jd: item.jdDetails,
  });

  let insertedRows;
  try {
    insertedRows = await supabaseRest(jwt, 'leads', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        name: item.name,
        phone: item.phone || '',
        email: item.email || '',
        note: item.note || '',
        status: 'New',
        source: 'Muse AI',
        company_name: item.companyName || '',
        city_area: item.cityArea || '',
        external_id: item.externalId || null,
        jd_details: item.jdDetails,
        follow_up_note: encodedFollow,
      }),
    });
  } catch (err) {
    if (!isExtendedLeadColumnError(err)) throw err;
    insertedRows = await supabaseRest(jwt, 'leads', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        name: item.name,
        phone: item.phone || '',
        email: item.email || '',
        note: item.note || '',
        status: 'New',
        follow_up_note: encodedFollow,
      }),
    });
  }

  const saved = insertedRows?.[0];
  if (saved) allLeads.unshift(saved);
  return {
    action: 'created',
    id: saved?.id,
    name: saved?.name,
    service_wanted: item.serviceWanted,
  };
}

async function saveMuseLeadBatch(rawItems, options = {}) {
  const items = Array.isArray(rawItems) ? rawItems : [rawItems];
  const jwt = await getSupabaseAdminJwt();
  const allLeads = await supabaseRest(
    jwt,
    'leads?select=*&status=neq.Deal%20Done&order=id.desc'
  );

  const results = [];
  for (const rawItem of items) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    results.push(await upsertMuseLead(jwt, allLeads, rawItem, options));
  }

  const skipped = results.filter((r) => r.skipped);
  return {
    created: results.filter((r) => r.action === 'created').length,
    updated: results.filter((r) => r.action === 'updated').length,
    skipped_count: skipped.length,
    skipped,
    results,
  };
}

async function listMuseStagedLeads({ serviceWanted = '', limit = 25 } = {}) {
  const jwt = await getSupabaseAdminJwt();
  const rows = await supabaseRest(
    jwt,
    'leads?select=*&status=neq.Deal%20Done&order=id.desc'
  );

  const formatted = (rows || [])
    .map((row) => {
      const parsed = parseExistingMeta(row.follow_up_note);
      const jd = { ...(row.jd_details || {}), ...(parsed.jd || {}) };
      const source = jd.source || row.source || 'Manual';
      const promoted = String(jd.muse_promoted || '') === 'true';
      if (source !== 'Muse AI' || promoted) return null;
      return {
        id: row.id,
        name: row.name,
        company_name: row.company_name || jd.company_name || '',
        phone: row.phone || '',
        email: row.email || '',
        city_area: row.city_area || jd.location || '',
        service_wanted: jd.service_wanted || 'Website',
        priority_tier: jd.priority_tier || '',
        verification_status: jd.verification_status || '',
        note: row.note || '',
        source_url: jd.source_url || '',
        created_at: row.created_at,
      };
    })
    .filter(Boolean);

  const filtered = serviceWanted
    ? formatted.filter(
        (l) => l.service_wanted.toLowerCase() === cleanStr(serviceWanted).toLowerCase()
      )
    : formatted;

  return filtered.slice(0, Math.max(1, Math.min(100, Number(limit) || 25)));
}

async function listCrmServiceCategories() {
  const jwt = await getSupabaseAdminJwt();
  const rows = await supabaseRest(
    jwt,
    'customer_categories?select=name&order=id.asc'
  );
  const dbNames = (rows || []).map((r) => r.name).filter(Boolean);
  const defaults = [
    'Website',
    'Logo Design',
    'E-Commerce Website',
    'CRM / ERP System',
    'Graphic Design',
    'Software',
    'Brochure & Print',
  ];
  return Array.from(new Set([...defaults, ...dbNames]));
}

function extractRequestToken(req, body = {}) {
  const authHeader = cleanStr(req.headers?.authorization);
  const bearer = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';
  return cleanStr(
    bearer || req.query?.token || req.headers?.['x-muse-token'] || body?.token
  );
}

async function parseJsonRequestBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string' && req.body.trim()) {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return {};
}

module.exports = {
  EXPECTED_TOKEN,
  cleanStr,
  extractRequestToken,
  parseJsonRequestBody,
  saveMuseLeadBatch,
  listMuseStagedLeads,
  listCrmServiceCategories,
};
