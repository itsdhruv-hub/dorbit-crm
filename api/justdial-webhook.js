// Vercel Serverless Function: Automatic Justdial Lead Webhook & Chrome Sync Receiver
// Accepts HTTP GET (standard Justdial CRM webhook) and HTTP POST (JSON / Form / Batch)

const SUPABASE_URL =
  process.env.SUPABASE_URL || 'https://gfiwpkxyizojfkdcazxg.supabase.co';
const SUPABASE_ANON_KEY =
  process.env.SUPABASE_PUBLISHABLE_KEY ||
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  'sb_publishable_yAzntU0ytyipfjycG4UbaA_WlnQpiHd';
const ADMIN_EMAIL = process.env.CRM_ADMIN_EMAIL || 'admin@technodorbit.com';
const ADMIN_PASSWORD = process.env.CRM_ADMIN_PASSWORD || 'TechnoDorbit@2026';
const EXPECTED_TOKEN = process.env.JUSTDIAL_WEBHOOK_TOKEN || 'td-jd-2026-9687567294';

const JD_TAG_RE = /\[JD_DATA\]([\s\S]*?)\[\/JD_DATA\]/;
const OUTCOME_TAG_RE = /^\[Outcome:\s*([^\]]+)\]\s*/;
const DIRECT_STATUSES = new Set(['New', 'Follow-up', 'Deal Done', 'Closed']);

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-jd-token');
}

function cleanStr(val) {
  if (val === null || val === undefined) return '';
  return String(val).replace(/\s+/g, ' ').trim();
}

function last10Digits(phone) {
  const d = String(phone || '').replace(/\D/g, '');
  return d.length >= 10 ? d.slice(-10) : d;
}

function mapJustdialStatus(raw) {
  const s = cleanStr(raw).toLowerCase();
  if (!s) return 'New';
  if (s.includes('follow')) return 'Follow-up';
  if (s.includes('deal done') || s.includes('won') || s.includes('converted')) return 'Deal Done';
  if (s.includes('deal close') || s === 'closed') return 'Deal Close';
  if (s.includes('not interest')) return 'Not Interested';
  if (s.includes('cancel')) return 'Deal Cancel';
  if (s.includes('not contact') || s.includes('not reach') || s.includes('no answer')) {
    return 'Not Contactable';
  }
  if (s.includes('wrong')) return 'Wrong Category';
  if (s.includes('out of area')) return 'Out of Area';
  if (s.includes('market') || s.includes('job')) return 'Marketing / Job';
  return 'New';
}

function stripEmptyDetails(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) {
    const c = cleanStr(v);
    if (c) out[k] = c;
  }
  return out;
}

function parseExistingFollowUpNote(rawNote) {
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

function encodeFollowUpNote({ status, existingOutcome, note, jd }) {
  const parts = [];
  const finalOutcome =
    !DIRECT_STATUSES.has(status) ? status : existingOutcome || '';
  if (finalOutcome && !DIRECT_STATUSES.has(finalOutcome)) {
    parts.push(`[Outcome: ${finalOutcome}]`);
  }
  const cleanJd = stripEmptyDetails(jd);
  if (Object.keys(cleanJd).length > 0) {
    parts.push(`[JD_DATA]${JSON.stringify(cleanJd)}[/JD_DATA]`);
  }
  if (cleanStr(note)) {
    parts.push(cleanStr(note));
  }
  return parts.join(' ').trim();
}

function normalizeLeadPayload(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const extraJd = src.jd_details && typeof src.jd_details === 'object' ? src.jd_details : {};

  const name = cleanStr(
    src.name || src.mobilename || src.customer_name || src.lead_name || src.client_name
  );
  const phone = cleanStr(
    src.phone || src.mobile || src.mobileno || src.contact || src.telephone
  );
  const email = cleanStr(src.email || src.emailid);
  const companyName = cleanStr(
    src.company_name || src.company || src.companyname || extraJd.company_name
  );
  const location = cleanStr(
    src.city_area || src.location || src.area || src.city || extraJd.location
  );
  const category = cleanStr(
    src.category || src.service || src.requirement || src.note || extraJd.recently_enquired_for
  );
  const query = cleanStr(
    src.query || src.message || src.comment || src.desc || extraJd.query
  );
  const externalId = cleanStr(
    src.external_id || src.leadid || src.jd_id || src.uniqueid || extraJd.external_id
  );

  const jdDetails = stripEmptyDetails({
    ...extraJd,
    source: 'Justdial',
    external_id: externalId,
    business_role: src.business_role || extraJd.business_role,
    company_name: companyName,
    location,
    years_in_business: src.years_in_business || extraJd.years_in_business,
    rating: src.rating || extraJd.rating,
    rating_count: src.rating_count || extraJd.rating_count,
    b2b: src.b2b || extraJd.b2b,
    is_claimed: src.is_claimed || extraJd.is_claimed,
    categories_deals_with: src.categories_deals_with || extraJd.categories_deals_with,
    recently_enquired_for:
      src.recently_enquired_for || extraJd.recently_enquired_for || category,
    enquiry_source: src.enquiry_source || extraJd.enquiry_source || src.source_detail,
    query,
    callback_text: src.callback_text || extraJd.callback_text,
    jd_timestamp: src.jd_timestamp || src.date || src.enquiry_date || extraJd.jd_timestamp,
  });

  const noteParts = [category, companyName, location].filter(Boolean);
  const note = cleanStr(src.note) || category || noteParts.join(' · ') || query;
  const status = mapJustdialStatus(src.status);
  const followUpNote = cleanStr(src.follow_up_note || src.callback_text || extraJd.callback_text);

  return {
    name: name || (phone ? `Justdial Lead (${phone})` : ''),
    phone,
    email,
    note,
    status,
    followUpNote,
    externalId,
    companyName,
    location,
    jdDetails,
  };
}

async function parseRequestBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string' && req.body.trim()) {
    try {
      return JSON.parse(req.body);
    } catch {
      return Object.fromEntries(new URLSearchParams(req.body));
    }
  }
  return {};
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
    throw new Error(json?.message || json?.error || `Supabase error (${res.status})`);
  }
  return json;
}

async function upsertJustdialLead(jwt, allLeads, rawItem) {
  const item = normalizeLeadPayload(rawItem);
  if (!item.name && !item.phone) {
    return { skipped: true, reason: 'Missing name and phone' };
  }

  const targetDigits = last10Digits(item.phone);
  let existing = null;

  for (const row of allLeads) {
    const parsed = parseExistingFollowUpNote(row.follow_up_note);
    if (item.externalId && parsed.jd?.external_id === item.externalId) {
      existing = row;
      break;
    }
    if (targetDigits.length >= 10 && last10Digits(row.phone) === targetDigits) {
      existing = row;
      break;
    }
    if (
      !targetDigits &&
      parsed.jd?.source === 'Justdial' &&
      cleanStr(row.name).toLowerCase() === item.name.toLowerCase() &&
      ((item.companyName &&
        cleanStr(parsed.jd?.company_name).toLowerCase() === item.companyName.toLowerCase()) ||
        (item.location &&
          cleanStr(parsed.jd?.location).toLowerCase() === item.location.toLowerCase()))
    ) {
      existing = row;
      break;
    }
  }

  if (existing) {
    const parsed = parseExistingFollowUpNote(existing.follow_up_note);
    const mergedJd = { ...parsed.jd, ...item.jdDetails };
    const nextStatus =
      existing.status === 'New' && item.status !== 'New' ? item.status : existing.status;
    const dbStatus = DIRECT_STATUSES.has(nextStatus) ? nextStatus : 'Closed';
    const nextNote = existing.note || item.note;
    const nextPhone = existing.phone || item.phone;
    const nextEmail = existing.email || item.email;
    const nextFollowText = parsed.note || item.followUpNote;

    const encodedFollow = encodeFollowUpNote({
      status: nextStatus,
      existingOutcome: parsed.outcome,
      note: nextFollowText,
      jd: mergedJd,
    });

    const updatedRows = await supabaseRest(
      jwt,
      `leads?id=eq.${existing.id}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          phone: nextPhone,
          email: nextEmail,
          note: nextNote,
          status: dbStatus,
          follow_up_note: encodedFollow,
          updated_at: new Date().toISOString(),
        }),
      }
    );
    const saved = updatedRows?.[0] || existing;
    const idx = allLeads.findIndex((r) => r.id === existing.id);
    if (idx >= 0) allLeads[idx] = saved;
    return { action: 'updated', id: saved.id, name: saved.name, phone: saved.phone };
  }

  const dbStatus = DIRECT_STATUSES.has(item.status) ? item.status : 'Closed';
  const encodedFollow = encodeFollowUpNote({
    status: item.status,
    existingOutcome: '',
    note: item.followUpNote,
    jd: item.jdDetails,
  });

  const insertedRows = await supabaseRest(jwt, 'leads', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      name: item.name,
      phone: item.phone || '',
      email: item.email || '',
      note: item.note || '',
      status: dbStatus,
      follow_up_note: encodedFollow,
    }),
  });
  const saved = insertedRows?.[0];
  if (saved) allLeads.unshift(saved);
  return { action: 'created', id: saved?.id, name: saved?.name, phone: saved?.phone };
}

module.exports = async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    const body = req.method === 'GET' ? {} : await parseRequestBody(req);
    const token = cleanStr(
      req.query?.token || req.headers['x-jd-token'] || body?.token
    );

    if (token !== EXPECTED_TOKEN) {
      return res.status(401).json({
        ok: false,
        error: 'Invalid Justdial webhook token.',
      });
    }

    const items = Array.isArray(body?.leads)
      ? body.leads
      : req.method === 'GET'
        ? [req.query]
        : [Object.keys(body).length ? body : req.query];

    const jwt = await getSupabaseAdminJwt();
    const allLeads = await supabaseRest(
      jwt,
      'leads?select=*&status=neq.Deal%20Done&order=id.desc'
    );

    const results = [];
    for (const rawItem of items) {
      if (!rawItem || (!rawItem.name && !rawItem.mobilename && !rawItem.phone && !rawItem.mobile && !rawItem.mobileno)) {
        continue;
      }
      results.push(await upsertJustdialLead(jwt, allLeads, rawItem));
    }

    const createdCount = results.filter((r) => r.action === 'created').length;
    const updatedCount = results.filter((r) => r.action === 'updated').length;

    return res.status(200).json({
      ok: true,
      created: createdCount,
      updated: updatedCount,
      results,
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err.message || 'Webhook processing error',
    });
  }
}
