(() => {
  const DEFAULT_WEBHOOK =
    'https://dorbit-crm.vercel.app/api/justdial-webhook?token=td-jd-2026-9687567294';

  const sentSignatures = new Map();
  let syncTimer = null;
  let activeModalSignature = '';

  function clean(text) {
    return String(text || '').replace(/\s+/g, ' ').trim();
  }

  function extractPhoneFromElement(root) {
    if (!root) return '';
    // 1. Check tel: and wa.me links inside the card
    const anchors = root.querySelectorAll('a[href]');
    for (const a of anchors) {
      const href = a.getAttribute('href') || '';
      if (href.startsWith('tel:')) {
        const p = clean(href.replace(/^tel:/i, ''));
        if (p.replace(/\D/g, '').length >= 10) return p;
      }
      if (href.includes('wa.me/') || href.includes('whatsapp.com')) {
        const m = href.match(/(?:wa\.me\/|phone=)(\+?\d{10,13})/);
        if (m) return m[1];
      }
    }

    // 2. Check visible phone text pills (e.g. 7069800271 or +91 98765 43210)
    const text = clean(root.innerText);
    const phoneMatch = text.match(/(?:\+91[\s-]?)?[6-9]\d{9}\b/);
    if (phoneMatch) return clean(phoneMatch[0]);
    return '';
  }

  function detectStatusFromText(text) {
    const t = clean(text).toUpperCase();
    if (t.includes('FOLLOW UP')) return 'Follow-up';
    if (t.includes('NOT INTERESTED')) return 'Not Interested';
    if (t.includes('DEAL CLOSE')) return 'Deal Close';
    if (t.includes('NOT CONTACTABLE')) return 'Not Contactable';
    if (t.includes('WRONG CATEGORY')) return 'Wrong Category';
    if (t.includes('OUT OF AREA')) return 'Out of Area';
    if (t.includes('MARKETING / JOB') || t.includes('MARKETING/JOB')) return 'Marketing / Job';
    return 'New';
  }

  function parseSectionText(rawText) {
    const lines = String(rawText || '')
      .split(/\r?\n/)
      .map((l) => clean(l))
      .filter(Boolean);
    if (lines.length < 2) return null;

    const fullText = lines.join('\n');
    if (!fullText.includes('Enquiry Source') && !fullText.includes('Query') && !fullText.includes('Send Quotation')) {
      return null;
    }

    // Find name: line just below status / "Verified Leads" and before city/category
    let name = '';
    let location = '';
    let category = '';
    let query = '';
    let enquirySource = '';
    let callbackText = '';
    let jdTimestamp = '';

    const ignorePrefix = new Set([
      'VERIFIED LEADS',
      'FOLLOW UP',
      'NOT INTERESTED',
      'GRABBED',
      'DEAL CLOSE',
      'NOT CONTACTABLE',
      'WRONG CATEGORY',
      'OUT OF AREA',
      'MARKETING / JOB',
      'ADD NOTE',
      'SEND SPECIAL PRICE',
      'ADD REMINDER',
      'SHARE',
      'SEND QUOTATION',
      'HIDE DETAILS',
      'VIEW DETAILS',
    ]);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const upper = line.toUpperCase();

      if (/^(Today|Yesterday|\d{1,2}\s+[A-Za-z]+),?\s+\d{1,2}:\d{2}/i.test(line)) {
        if (!jdTimestamp) jdTimestamp = line;
        continue;
      }
      if (/Callback at|Call Back/i.test(line)) {
        callbackText = line;
        continue;
      }
      if (upper === 'QUERY' && lines[i + 1]) {
        query = lines[i + 1];
        continue;
      }
      if (upper === 'ENQUIRY SOURCE' && lines[i + 1]) {
        enquirySource = lines[i + 1];
        continue;
      }

      if (
        !name &&
        line.length >= 2 &&
        line.length <= 50 &&
        !ignorePrefix.has(upper) &&
        !/^\d{10}$/.test(line.replace(/\D/g, '')) &&
        !line.includes('Connected') &&
        !line.includes('had a call') &&
        !line.includes('enquired for')
      ) {
        const cleanedName = line.replace(/^[☆\u2606\u2605\s]+/, '').trim();
        if (cleanedName && !ignorePrefix.has(cleanedName.toUpperCase())) {
          name = cleanedName;
          const next1 = lines[i + 1] || '';
          const next2 = lines[i + 2] || '';
          if (
            next1 &&
            !ignorePrefix.has(next1.toUpperCase()) &&
            !/^Add Note/i.test(next1) &&
            !/^\d{10}$/.test(next1.replace(/\D/g, ''))
          ) {
            location = next1;
          }
          if (
            next2 &&
            !ignorePrefix.has(next2.toUpperCase()) &&
            !/^Add Note/i.test(next2) &&
            !/^(Query|Enquiry Source)/i.test(next2) &&
            !next2.includes('Website Type')
          ) {
            category = next2;
          }
        }
      }
    }

    if (!name) return null;

    return {
      name,
      location,
      category,
      query,
      enquiry_source: enquirySource,
      callback_text: callbackText,
      jd_timestamp: jdTimestamp,
      status: detectStatusFromText(lines.slice(0, 6).join(' ')),
    };
  }

  function extractVisibleLeads() {
    const cards = [];
    const candidates = document.querySelectorAll('section, article, li, div');
    const seenTexts = new Set();

    for (const el of candidates) {
      if (el.offsetParent === null) continue;
      const text = el.innerText || '';
      if (
        text.length < 40 ||
        text.length > 2200 ||
        !text.includes('Enquiry Source')
      ) {
        continue;
      }
      // Pick the innermost card wrapper containing Enquiry Source + Query/Send Quotation
      const nestedMatch = el.querySelectorAll('div, section');
      let hasSmallerCard = false;
      for (const child of nestedMatch) {
        const ct = child.innerText || '';
        if (
          child !== el &&
          ct.includes('Enquiry Source') &&
          (ct.includes('Query') || ct.includes('Send Quotation')) &&
          ct.length >= 40
        ) {
          hasSmallerCard = true;
          break;
        }
      }
      if (hasSmallerCard) continue;

      const normalized = clean(text);
      if (seenTexts.has(normalized)) continue;
      seenTexts.add(normalized);

      const parsed = parseSectionText(text);
      if (!parsed) continue;

      const phone = extractPhoneFromElement(el);
      cards.push({
        ...parsed,
        phone,
        external_id: `jd_${clean(parsed.name).toLowerCase()}_${clean(parsed.location).toLowerCase()}_${clean(phone || parsed.jd_timestamp).toLowerCase()}`.replace(/[^a-z0-9_]/g, '_'),
      });
    }

    return cards;
  }

  function extractBusinessOwnerModal() {
    const dialogs = document.querySelectorAll('[role="dialog"], .modal, div');
    for (const dlg of dialogs) {
      if (dlg.offsetParent === null) continue;
      const txt = dlg.innerText || '';
      if (
        !txt.includes('Business Owner Details') ||
        txt.length > 2500
      ) {
        continue;
      }
      // Prefer the tightest container wrapping "Business Owner Details"
      const childMatch = Array.from(dlg.querySelectorAll('div')).some(
        (ch) => ch !== dlg && (ch.innerText || '').includes('Business Owner Details') && (ch.innerText || '').length >= 40
      );
      if (childMatch) continue;

      const lines = txt
        .split(/\r?\n/)
        .map((l) => clean(l))
        .filter((l) => l && l !== 'Business Owner Details' && l !== '×');

      if (!lines.length) continue;

      const name = lines[0] || '';
      let businessRole = '';
      let companyName = '';
      let location = '';
      let yearsInBusiness = '';
      let rating = '';
      let b2b = '';
      let categoriesDealsWith = '';
      let recentlyEnquiredFor = '';

      for (let i = 1; i < lines.length; i++) {
        const line = lines[i];
        const lower = line.toLowerCase();
        if (lower.includes('business owner') && !businessRole) {
          businessRole = line;
        } else if (/years? in business/i.test(line)) {
          yearsInBusiness = line;
        } else if (/^\d+(\.\d+)?\s*[★*]?/.test(line) && line.length < 25) {
          rating = line;
        } else if (lower === 'b2b' || lower === 'b2c') {
          b2b = line.toUpperCase();
        } else if (lower.startsWith('categories deals with')) {
          categoriesDealsWith = line.replace(/^categories deals with:?\s*/i, '') || lines[i + 1] || '';
        } else if (lower.startsWith('recently enquired for')) {
          recentlyEnquiredFor = line.replace(/^recently enquired for:?\s*/i, '') || lines[i + 1] || '';
        } else if (!companyName && !line.startsWith('📍') && i <= 3) {
          companyName = line;
        } else if (!location && (line.includes(',') || line.startsWith('📍'))) {
          location = line.replace(/^📍\s*/, '');
        }
      }

      if (!name) continue;
      return {
        name,
        phone: extractPhoneFromElement(dlg),
        company_name: companyName,
        city_area: location,
        business_role: businessRole,
        years_in_business: yearsInBusiness,
        rating,
        b2b,
        categories_deals_with: categoriesDealsWith,
        recently_enquired_for: recentlyEnquiredFor,
        category: recentlyEnquiredFor || categoriesDealsWith.split(',')[0] || '',
      };
    }
    return null;
  }

  async function pushLeadsToCrm(leads) {
    if (!leads.length) return { created: 0, updated: 0 };
    const stored = await chrome.storage.local.get(['autoSync', 'webhookUrl']);
    const url = stored.webhookUrl || DEFAULT_WEBHOOK;

    const toSend = [];
    for (const lead of leads) {
      const sig = JSON.stringify(lead);
      if (sentSignatures.get(lead.external_id || lead.name) === sig) continue;
      toSend.push(lead);
    }

    if (!toSend.length) return { created: 0, updated: 0, skipped: true };

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ leads: toSend }),
    });
    const data = await res.json();
    if (res.ok && data?.ok) {
      for (const lead of toSend) {
        sentSignatures.set(lead.external_id || lead.name, JSON.stringify(lead));
      }
      await chrome.storage.local.set({
        lastSyncAt: new Date().toISOString(),
        lastSyncStats: {
          created: data.created || 0,
          updated: data.updated || 0,
          totalSeen: leads.length,
        },
      });
    }
    return data;
  }

  async function scanAndSync(force = false) {
    try {
      const stored = await chrome.storage.local.get(['autoSync']);
      if (!force && stored.autoSync === false) return { skipped: true };

      const cards = extractVisibleLeads();
      const modalLead = extractBusinessOwnerModal();

      if (modalLead) {
        const modalSig = JSON.stringify(modalLead);
        if (force || modalSig !== activeModalSignature) {
          activeModalSignature = modalSig;
          // Merge with matching visible card if one matches name/location
          const matchCard = cards.find(
            (c) => c.name.toLowerCase() === modalLead.name.toLowerCase()
          );
          if (matchCard) {
            Object.assign(matchCard, {
              ...matchCard,
              ...modalLead,
              phone: matchCard.phone || modalLead.phone || '',
              location: modalLead.city_area || matchCard.location || '',
            });
          } else {
            cards.unshift(modalLead);
          }
        }
      }

      if (cards.length > 0) {
        return await pushLeadsToCrm(cards);
      }
      return { ok: true, created: 0, updated: 0, totalSeen: 0 };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  const observer = new MutationObserver(() => {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      scanAndSync(false);
    }, 1400);
  });

  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
  }

  setTimeout(() => scanAndSync(false), 2000);
  setInterval(() => scanAndSync(false), 12000);

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'TD_SYNC_NOW') {
      sentSignatures.clear();
      activeModalSignature = '';
      scanAndSync(true).then(sendResponse);
      return true;
    }
    return false;
  });
})();
