export const MUSE_SERVICE_OPTIONS = [
  'Website',
  'Logo Design',
  'E-Commerce Website',
  'CRM / ERP System',
  'Graphic Design',
  'Software',
  'Brochure & Print',
  'Other',
];

export const MUSE_CONNECTOR_SETUP_PROMPT = `Create a Custom Connector for a new remote MCP server, then connect to it:
- Name: Techno Dorbit CRM
- Transport: remote streamable HTTP
- URL: https://dorbit-crm.vercel.app/api/muse-mcp
- Auth: Bearer API Key`;

export const MUSE_PROMPT_TEMPLATE = `Update my Daily CRM lead finder to run **Monday to Saturday at 10:00 AM IST** (SKIP Sundays — no leads needed on Sunday) — strictly ONLY for **Vadodara** and **Ahmedabad** (do NOT include Surat, Rajkot, or any other city).

Strict Quality-First Rule: NEVER pad with weak leads. Save only 2 to 6 ultra-qualified, verified leads per day (if fewer pass today, save only those that genuinely pass).

1. First call list_muse_leads on Techno Dorbit CRM so you skip any business we already saved.
2. Search in this strict priority order for customers genuinely wanting Website, Logo Design, E-Commerce Website, or CRM / ERP System:
   - Priority A (Highest Intent — Active Buyers): Recent public posts (< 21 days) on Threads, LinkedIn, X, Facebook, or Reddit (r/ahmedabad, r/vadodara) where a real business owner in Vadodara or Ahmedabad is actively asking to hire for Website, Logo Design, E-Commerce, or CRM/ERP.
   - Priority B (Urgent Proven Need Only): Active Vadodara or Ahmedabad businesses where they ALREADY tried to build online or have undeniable urgency (for example: website/domain is 404, parked, expired, or stuck on "Coming soon"; actively running ads/promos linking to a broken site or WhatsApp-only; or high-volume brand with 500+ comments/inquiries managing orders manually on DM/WhatsApp). Skip ordinary businesses with working sites.
3. Strict 6-Point Verification Checklist (ALL 6 must pass before saving):
   - City Check: Strictly Vadodara or Ahmedabad ONLY.
   - Buyer Check: Confirm they are a real business owner/startup (SKIP all agencies, freelancers, students, bots, and self-promo posts).
   - Background Check: Verify across 2+ public sources (Threads/Instagram + Google Business / website / IndiaMART / LinkedIn) that the business is real, active, and recent.
   - Contact Check: Real, publicly listed 10-digit Indian phone/WhatsApp number (prefer mobile/WhatsApp so we can call directly; only use verified business email if phone isn't public — never guess or use dummy numbers).
   - Source Check: Exact public post or business URL in source_url.
   - Proof in Notes: Label clearly as [Priority A: Active Buyer Post] or [Priority B: Urgent Gap], plus the exact 2-source background proof and service wanted.
4. Save verified leads directly using save_muse_leads on Techno Dorbit CRM, and clearly state in your summary which leads are Priority A vs Priority B.`;

export const MUSE_THREADS_BUYER_PROMPT = `Search public posts from the last 14 days on Threads (threads.net / threads.com), LinkedIn, X (Twitter), and local communities ONLY for **Vadodara** and **Ahmedabad** (do NOT search Surat, Rajkot, or other cities) for real business owners actively posting that they WANT to hire someone for:
- Website / Website Redesign
- Logo Design / Branding
- E-Commerce Website / Online Store
- CRM / ERP System / Custom Software

Strict Background Check & Quality Rules (quality over quantity — even 1 or 2 real leads is great):
1. First call list_muse_leads on Techno Dorbit CRM to skip anyone already saved.
2. City Filter: Strictly Vadodara or Ahmedabad ONLY.
3. Spam/Agency Filter: SKIP web/marketing agencies, freelancers, students ("I make websites", "DM for logo"), bots/empty profiles, vague "free website" posts, and posts older than 30 days.
4. Background Verification: Check the poster's Threads/LinkedIn profile, linked Instagram bio, company website, or Google Business listing to verify they run a real business, brand, or serious startup.
5. Contact Trace: Pull their real public 10-digit Indian phone/WhatsApp number from their profile/bio/website/Google listing (or verified business email if phone isn't public — never guess).
6. In notes, write: (a) what they posted & date, (b) 2-source background verification proof, and (c) exact service wanted.
7. Put the exact Threads/LinkedIn post URL in source_url and save only genuinely qualified buyers using save_muse_leads on Techno Dorbit CRM.`;

export function cleanText(val) {
  if (val === null || val === undefined) return '';
  return String(val).replace(/\s+/g, ' ').trim();
}

export function extractDigits10(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanText(email));
}

export function detectServiceWanted(raw) {
  const t = cleanText(raw).toLowerCase();
  if (!t) return 'Website';
  if (
    t.includes('e-commerce') ||
    t.includes('ecommerce') ||
    t.includes('online store') ||
    t.includes('shopify') ||
    t.includes('woo')
  ) {
    return 'E-Commerce Website';
  }
  if (t.includes('crm') || t.includes('erp')) return 'CRM / ERP System';
  if (t.includes('logo')) return 'Logo Design';
  if (t.includes('graphic') || t.includes('branding') || t.includes('social media')) {
    return 'Graphic Design';
  }
  if (t.includes('brochure') || t.includes('print') || t.includes('flyer') || t.includes('catalog')) {
    return 'Brochure & Print';
  }
  if (t.includes('software') || t.includes('mobile app') || t.includes('app development')) {
    return 'Software';
  }
  if (t.includes('website') || t.includes('web design') || t.includes('landing page') || t.includes('web')) {
    return 'Website';
  }
  return MUSE_SERVICE_OPTIONS.find((opt) => opt.toLowerCase() === t) || 'Other';
}

export function getVerificationMeta({ phone, email, verification_status }) {
  const hasPhone = extractDigits10(phone).length >= 10;
  const hasEmail = isValidEmail(email);

  if (hasPhone && hasEmail) {
    return {
      key: 'both',
      label: 'Phone & Email',
      badgeClass: 'badge-green',
    };
  }
  if (hasPhone) {
    return {
      key: 'phone',
      label: 'Phone Verified',
      badgeClass: 'badge-blue',
    };
  }
  if (hasEmail) {
    return {
      key: 'email',
      label: 'Email Verified',
      badgeClass: 'badge-purple',
    };
  }
  if (verification_status && verification_status !== 'Needs Contact') {
    return {
      key: 'verified',
      label: verification_status,
      badgeClass: 'badge-blue',
    };
  }
  return {
    key: 'unverified',
    label: 'Needs Contact',
    badgeClass: 'badge-amber',
  };
}

function normalizeParsedItem(item) {
  const name = cleanText(
    item.name || item.client_name || item.contact_name || item.company_name || item.business_name
  );
  const company_name = cleanText(item.company_name || item.business_name || item.company || name);
  const phone = cleanText(item.phone || item.mobile || item.whatsapp || item.contact);
  const email = cleanText(item.email || item.mail);
  const city_area = cleanText(item.city_area || item.city || item.location || item.area);
  const rawService = cleanText(item.service_wanted || item.service || item.requirement || item.category);
  const notes = cleanText(item.notes || item.note || item.summary || item.reason || item.requirement);
  const source_url = cleanText(item.source_url || item.website || item.url);
  const service_wanted = detectServiceWanted(rawService || notes);

  return {
    name: name || company_name || (phone ? `Muse Lead (${phone})` : email),
    company_name,
    phone,
    email,
    city_area,
    service_wanted,
    notes: notes || service_wanted,
    source_url,
  };
}

function tryParseJsonBlocks(rawText) {
  const fenced = rawText.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : rawText).trim();
  if (!candidate.startsWith('{') && !candidate.startsWith('[')) return null;

  try {
    const parsed = JSON.parse(candidate);
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.leads)
        ? parsed.leads
        : [parsed];
    const normalized = list
      .filter((item) => item && typeof item === 'object')
      .map(normalizeParsedItem)
      .filter((item) => item.name || item.phone || item.email);
    return normalized.length ? normalized : null;
  } catch {
    return null;
  }
}

function parsePlainBlock(block) {
  const lines = block
    .split(/\r?\n/)
    .map((l) => l.replace(/^[\s*\-•\d.)]+/, '').trim())
    .filter(Boolean);
  if (!lines.length) return null;

  const fullText = lines.join(' | ');
  const emailMatch = fullText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  const urlMatch = fullText.match(/https?:\/\/[^\s|,;)]+/i);
  const phoneMatch = fullText.match(/(?:\+?\d[\d\s\-()]{8,16}\d)/);

  let name = '';
  let company_name = '';
  let city_area = '';
  let serviceRaw = '';
  const extraNotes = [];

  for (const line of lines) {
    const kv = line.match(/^([a-zA-Z\s/]{2,26}):\s*(.+)$/);
    if (kv) {
      const key = kv[1].trim().toLowerCase();
      const val = kv[2].trim();
      if (key.includes('company') || key.includes('business') || key.includes('firm')) {
        company_name = company_name || val;
      } else if (key.includes('name') || key.includes('client') || key.includes('contact person')) {
        name = name || val;
      } else if (key.includes('city') || key.includes('location') || key.includes('area')) {
        city_area = city_area || val;
      } else if (
        key.includes('service') ||
        key.includes('requirement') ||
        key.includes('need') ||
        key.includes('want') ||
        key.includes('category')
      ) {
        serviceRaw = serviceRaw || val;
      } else if (
        !key.includes('phone') &&
        !key.includes('mobile') &&
        !key.includes('whatsapp') &&
        !key.includes('email') &&
        !key.includes('mail') &&
        !key.includes('url') &&
        !key.includes('source')
      ) {
        extraNotes.push(val);
      }
    } else if (!name && !line.includes('@') && !/^https?:\/\//i.test(line)) {
      const stripped = line
        .replace(emailMatch?.[0] || '', '')
        .replace(phoneMatch?.[0] || '', '')
        .replace(urlMatch?.[0] || '', '')
        .replace(/[-|–]+/g, ' ')
        .trim();
      if (stripped) name = stripped;
    } else {
      extraNotes.push(line);
    }
  }

  const phone = phoneMatch ? cleanText(phoneMatch[0]) : '';
  const email = emailMatch ? cleanText(emailMatch[0]) : '';
  const source_url = urlMatch ? cleanText(urlMatch[0]) : '';
  const finalName = name || company_name;

  if (!finalName && !phone && !email) return null;

  return normalizeParsedItem({
    name: finalName,
    company_name: company_name || finalName,
    phone,
    email,
    city_area,
    service_wanted: serviceRaw || fullText,
    notes: extraNotes.join(' · ') || serviceRaw,
    source_url,
  });
}

export function parseMuseImportText(rawText) {
  const input = String(rawText || '').trim();
  if (!input) return [];

  const fromJson = tryParseJsonBlocks(input);
  if (fromJson) return fromJson;

  // Split by blank lines, horizontal dividers, or numbered items (e.g. "1. Business", "2. Business")
  const normalized = input.replace(/\n(?=\d+[.)]\s+)/g, '\n\n');
  const blocks = normalized
    .split(/\n{2,}|^-{3,}$/m)
    .map((b) => b.trim())
    .filter(Boolean);

  return blocks.map(parsePlainBlock).filter(Boolean);
}
