import { supabase } from '../lib/supabase';
import { currentMonthKey, isFollowUpDueLocal, todayDateKey } from '../utils/format';

function throwIfError(error) {
  if (error) throw new Error(error.message || 'Database error');
}

function toIsoFromLocalDateTime(val) {
  if (!val) return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? val : d.toISOString();
}

function localDateKeyFromIso(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return String(isoStr).slice(0, 10);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function parseServices(services, fallbackName) {
  let list = [];
  if (Array.isArray(services) && services.length > 0) {
    list = services;
  } else if (typeof services === 'string') {
    try {
      const parsed = JSON.parse(services);
      if (Array.isArray(parsed) && parsed.length > 0) list = parsed;
    } catch {
      // ignore
    }
  }
  const names = list
    .map((item) => (typeof item === 'string' ? item : item?.name))
    .filter(Boolean);
  if (names.length > 0) return names;
  return fallbackName ? [fallbackName] : [];
}

function parseExtraServices(services) {
  let list = [];
  if (Array.isArray(services)) list = services;
  else if (typeof services === 'string') {
    try {
      const parsed = JSON.parse(services);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      // ignore
    }
  }
  return list
    .filter((item) => item && typeof item === 'object' && item.name)
    .map((item) => ({ name: String(item.name), price: Number(item.price) || 0 }));
}

function serializeProjectServices(services = [], extraServices = []) {
  const extraNames = new Set(extraServices.map((e) => e.name));
  const baseNames = (Array.isArray(services) ? services : [])
    .map((s) => (typeof s === 'string' ? s : s?.name))
    .filter((n) => n && !extraNames.has(n));
  const extras = (Array.isArray(extraServices) ? extraServices : [])
    .filter((e) => e?.name?.trim())
    .map((e) => ({ name: e.name.trim(), price: Math.max(0, Number(e.price) || 0) }));
  return [...baseNames, ...extras];
}

const ACTIVE_LEAD_STATUSES = ['New', 'Follow-up', 'Not Contactable'];
const JD_TAG_RE = /\[JD_DATA\]([\s\S]*?)\[\/JD_DATA\]/;
const OUTCOME_TAG_RE = /^\[Outcome:\s*([^\]]+)\]\s*/;

export const JUSTDIAL_WEBHOOK_URL =
  'https://dorbit-crm.vercel.app/api/justdial-webhook?token=td-jd-2026-9687567294';

function stripEmptyObj(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) {
    const val = v === null || v === undefined ? '' : String(v).trim();
    if (val) out[k] = val;
  }
  return out;
}

function parseLeadOutcome(lead) {
  if (!lead) return lead;
  let text = String(lead.follow_up_note || '');
  let parsedStatus = lead.status;
  let jd =
    lead.jd_details && typeof lead.jd_details === 'object' ? { ...lead.jd_details } : {};

  const outMatch = text.match(OUTCOME_TAG_RE);
  if (outMatch) {
    if (lead.status === 'Closed') {
      parsedStatus = outMatch[1].trim();
    }
    text = text.slice(outMatch[0].length);
  }

  const jdMatch = text.match(JD_TAG_RE);
  if (jdMatch) {
    try {
      const parsedJd = JSON.parse(jdMatch[1]);
      if (parsedJd && typeof parsedJd === 'object') {
        jd = { ...parsedJd, ...jd };
      }
    } catch {
      // ignore malformed tag
    }
    text = text.replace(JD_TAG_RE, '').trim();
  }

  const cleanJd = stripEmptyObj({
    ...jd,
    company_name: lead.company_name || jd.company_name,
    location: lead.city_area || jd.location,
  });

  const source = lead.source === 'Justdial' || cleanJd.source === 'Justdial' ? 'Justdial' : 'Manual';

  return {
    ...lead,
    status: parsedStatus,
    follow_up_note: text.trim(),
    source,
    company_name: cleanJd.company_name || '',
    city_area: cleanJd.location || '',
    jd_details: cleanJd,
  };
}

function buildFollowUpNoteWithMeta({ existingRawNote, outcomeStatus, noteText }) {
  const parsed = parseLeadOutcome({ status: 'Closed', follow_up_note: existingRawNote || '' });
  const parts = [];
  if (outcomeStatus) {
    parts.push(`[Outcome: ${outcomeStatus}]`);
  }
  const cleanJd = stripEmptyObj(parsed.jd_details);
  if (Object.keys(cleanJd).length > 0) {
    parts.push(`[JD_DATA]${JSON.stringify(cleanJd)}[/JD_DATA]`);
  }
  if (String(noteText || '').trim()) {
    parts.push(String(noteText || '').trim());
  }
  return parts.join(' ').trim();
}

export const api = {
  async getDashboard(selectedYear) {
    const year = Number(selectedYear) || new Date().getFullYear();
    const today = todayDateKey();
    const monthPrefix = currentMonthKey();
    const yearPrefix = String(year);
    const currentYearPrefix = String(new Date().getFullYear());

    const [
      { data: invoices, error: invErr },
      { data: invoiceItems, error: itemErr },
      { data: expenses, error: expErr },
      { data: leads, error: leadErr },
      { count: totalCustomers, error: custErr },
      { data: projects, error: projErr },
      { data: categories, error: catErr },
      { data: walletEntries, error: walErr },
    ] = await Promise.all([
      supabase
        .from('invoices')
        .select('*, projects(title), customers(services, customer_categories(name))')
        .order('issue_date', { ascending: false })
        .order('id', { ascending: false }),
      supabase.from('invoice_items').select('*'),
      supabase.from('expenses').select('*'),
      supabase.from('leads').select('*').neq('status', 'Deal Done'),
      supabase.from('customers').select('*', { count: 'exact', head: true }),
      supabase
        .from('projects')
        .select('*, customers(name, services, customer_categories(name))')
        .order('updated_at', { ascending: false }),
      supabase.from('customer_categories').select('*').order('id', { ascending: true }),
      supabase.from('wallet_entries').select('amount'),
    ]);

    throwIfError(invErr || itemErr || expErr || leadErr || custErr || projErr || catErr || walErr);

    const invList = invoices || [];
    const itemList = invoiceItems || [];
    const expList = expenses || [];
    const leadList = leads || [];
    const projList = projects || [];
    const catList = categories || [];

    const earnings = {
      today: invList
        .filter((i) => i.issue_date === today)
        .reduce((s, i) => s + Number(i.total_amount || 0), 0),
      this_month: invList
        .filter((i) => String(i.issue_date).startsWith(monthPrefix))
        .reduce((s, i) => s + Number(i.total_amount || 0), 0),
      this_year: invList
        .filter((i) => String(i.issue_date).startsWith(currentYearPrefix))
        .reduce((s, i) => s + Number(i.total_amount || 0), 0),
      total: invList.reduce((s, i) => s + Number(i.total_amount || 0), 0),
    };

    const expenseSummary = {
      today: expList
        .filter((e) => e.expense_date === today)
        .reduce((s, e) => s + Number(e.amount || 0), 0),
      this_month: expList
        .filter((e) => String(e.expense_date).startsWith(monthPrefix))
        .reduce((s, e) => s + Number(e.amount || 0), 0),
      this_year: expList
        .filter((e) => String(e.expense_date).startsWith(currentYearPrefix))
        .reduce((s, e) => s + Number(e.amount || 0), 0),
      total: expList.reduce((s, e) => s + Number(e.amount || 0), 0),
    };

    const monthLabels = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const monthly_series = monthLabels.map((label, idx) => {
      const mKey = `${yearPrefix}-${String(idx + 1).padStart(2, '0')}`;
      return {
        month: idx + 1,
        label,
        earnings: invList
          .filter((i) => String(i.issue_date).startsWith(mKey))
          .reduce((s, i) => s + Number(i.total_amount || 0), 0),
        expenses: expList
          .filter((e) => String(e.expense_date).startsWith(mKey))
          .reduce((s, e) => s + Number(e.amount || 0), 0),
      };
    });

    const due_followups = leadList
      .filter((l) => isFollowUpDueLocal(l))
      .sort((a, b) => new Date(a.follow_up_at) - new Date(b.follow_up_at));

    const openLeads = leadList.filter((l) => l.status === 'New' || l.status === 'Follow-up').length;
    const activeProjects = projList.filter((p) => p.stage !== 'Completed');
    const completedProjects = projList.filter((p) => p.stage === 'Completed');

    // Service / Category revenue & quoted total breakdown
    const bucketMap = new Map();
    const resolveCanonicalCategory = (rawName) => {
      const clean = String(rawName || '').trim();
      if (!clean) return { name: 'Other', color: '#64748b' };
      const match = catList.find((c) => c.name.toLowerCase() === clean.toLowerCase());
      return match ? { name: match.name, color: match.color || '#0EA5E9' } : { name: clean, color: '#0EA5E9' };
    };
    const getBucket = (rawName) => {
      const { name, color } = resolveCanonicalCategory(rawName);
      const key = name.toLowerCase();
      if (!bucketMap.has(key)) {
        bucketMap.set(key, {
          name,
          color,
          total_value: 0,
          received: 0,
          pending: 0,
          project_count: 0,
          completed_count: 0,
        });
      }
      return bucketMap.get(key);
    };

    catList.forEach((cat) => getBucket(cat.name));

    const matchCategoryInText = (text, candidateNames) => {
      const hay = String(text || '').toLowerCase();
      if (!hay) return null;
      return candidateNames.find((cn) => hay.includes(cn.toLowerCase())) || null;
    };

    const allocateValues = (catNames, totalVal, recVal, explicitTotals = new Map()) => {
      const list = catNames.length ? catNames : ['Other'];
      if (list.length === 1) {
        const b = getBucket(list[0]);
        b.total_value += totalVal;
        b.received += recVal;
        return;
      }

      const assignedSum = Array.from(explicitTotals.values()).reduce((s, v) => s + v, 0);
      if (assignedSum > 0 && totalVal > 0) {
        const unallocated = list.filter((n) => !explicitTotals.has(n.toLowerCase()));
        const remDeal = Math.max(0, totalVal - assignedSum);
        const dealPerUnalloc = unallocated.length ? remDeal / unallocated.length : 0;
        list.forEach((name) => {
          const explicit = explicitTotals.get(name.toLowerCase());
          const partDeal =
            explicit !== undefined
              ? explicit + (unallocated.length ? 0 : remDeal / list.length)
              : dealPerUnalloc;
          const share = totalVal > 0 ? partDeal / totalVal : 1 / list.length;
          const b = getBucket(name);
          b.total_value += partDeal;
          b.received += recVal * share;
        });
        return;
      }

      const eachDeal = totalVal / list.length;
      const eachRec = recVal / list.length;
      list.forEach((name) => {
        const b = getBucket(name);
        b.total_value += eachDeal;
        b.received += eachRec;
      });
    };

    for (const p of projList) {
      const pInvoices = invList.filter((i) => i.project_id === p.id);
      const rawCats = parseServices(p.services);
      const fallbackCats = parseServices(
        p.customers?.services,
        p.customers?.customer_categories?.name
      );
      const chosenRaw = rawCats.length ? rawCats : fallbackCats.length ? fallbackCats : ['Other'];
      const seenKeys = new Set();
      const pCats = [];
      for (const c of chosenRaw) {
        const { name } = resolveCanonicalCategory(c);
        const k = name.toLowerCase();
        if (!seenKeys.has(k)) {
          seenKeys.add(k);
          pCats.push(name);
        }
      }

      const invoicedTotal = pInvoices.reduce((s, i) => s + Number(i.total_amount || 0), 0);
      const paidInvTotal = pInvoices
        .filter((i) => i.status === 'Paid')
        .reduce((s, i) => s + Number(i.total_amount || 0), 0);
      const pendingInvAdv = pInvoices
        .filter((i) => i.status !== 'Paid')
        .reduce((s, i) => s + Number(i.advance_paid || 0), 0);

      const dealValue = Math.max(Number(p.total_amount || 0), invoicedTotal);
      const receivedValue = Math.min(
        dealValue,
        Math.max(paidInvTotal + pendingInvAdv, Number(p.advance_amount || 0))
      );

      const explicitTotals = new Map();
      const extraSvcs = parseExtraServices(p.services);
      extraSvcs.forEach((ex) => {
        if (ex.price > 0) {
          const matched = matchCategoryInText(ex.name, pCats) || resolveCanonicalCategory(ex.name).name;
          const k = matched.toLowerCase();
          explicitTotals.set(k, (explicitTotals.get(k) || 0) + ex.price);
          if (!pCats.some((c) => c.toLowerCase() === k)) pCats.push(matched);
        }
      });

      const projInvIds = new Set(pInvoices.map((i) => i.id));
      itemList
        .filter((it) => projInvIds.has(it.invoice_id))
        .forEach((it) => {
          const matched = matchCategoryInText(it.description, pCats);
          if (matched && Number(it.amount || 0) > 0 && pInvoices.length > 0 && explicitTotals.size === 0) {
            const k = matched.toLowerCase();
            explicitTotals.set(k, (explicitTotals.get(k) || 0) + Number(it.amount || 0));
          }
        });

      allocateValues(pCats, dealValue, receivedValue, explicitTotals);
      pCats.forEach((name) => {
        const b = getBucket(name);
        b.project_count += 1;
        if (p.stage === 'Completed') b.completed_count += 1;
      });
    }

    for (const inv of invList.filter((i) => !i.project_id)) {
      const custCats = parseServices(inv.customers?.services, inv.customers?.customer_categories?.name);
      const invItems = itemList.filter((it) => it.invoice_id === inv.id);
      const allCatNames = catList.map((c) => c.name);
      let cats = custCats;
      if (!cats.length) {
        const fromItems = invItems
          .map((it) => matchCategoryInText(it.description, allCatNames))
          .filter(Boolean);
        cats = fromItems.length ? [...new Set(fromItems)] : ['Other'];
      }
      const invTotal = Number(inv.total_amount || 0);
      const invRec = inv.status === 'Paid' ? invTotal : Math.min(invTotal, Number(inv.advance_paid || 0));
      allocateValues(cats, invTotal, invRec);
    }

    const coreRank = (name) => {
      const lower = name.toLowerCase();
      if (lower === 'website') return 0;
      if (lower === 'graphic design') return 1;
      return 2;
    };

    const category_breakdown = Array.from(bucketMap.values())
      .map((b) => {
        const total_value = Number(b.total_value.toFixed(2));
        const received = Number(b.received.toFixed(2));
        return {
          ...b,
          total_value,
          received,
          pending: Number(Math.max(0, total_value - received).toFixed(2)),
        };
      })
      .sort((a, b) => {
        const ra = coreRank(a.name);
        const rb = coreRank(b.name);
        if (ra !== rb) return ra - rb;
        const activeA = a.project_count > 0 || a.total_value > 0 || a.received > 0 ? 0 : 1;
        const activeB = b.project_count > 0 || b.total_value > 0 || b.received > 0 ? 0 : 1;
        if (activeA !== activeB) return activeA - activeB;
        if (b.received !== a.received) return b.received - a.received;
        return b.total_value - a.total_value;
      });

    return {
      year,
      earnings,
      expenses: expenseSummary,
      monthly_series,
      due_followups,
      category_breakdown,
      counts: {
        total_leads: leadList.length,
        open_leads: openLeads,
        due_followups: due_followups.length,
        total_customers: totalCustomers || 0,
        active_projects: activeProjects.length,
        completed_projects: completedProjects.length,
        wallet_total: (walletEntries || []).reduce((s, w) => s + Number(w.amount || 0), 0),
      },
      recent_invoices: invList.slice(0, 5).map((i) => ({
        ...i,
        project_title: i.projects?.title || null,
      })),
      active_projects: activeProjects.slice(0, 5).map((p) => ({
        ...p,
        customer_name: p.customers?.name || '',
      })),
    };
  },

  // Leads
  async getLeads(params = {}) {
    const q = supabase
      .from('leads')
      .select('*')
      .neq('status', 'Deal Done')
      .order('created_at', { ascending: false });

    const { data, error } = await q;
    throwIfError(error);

    let rows = (data || []).map((raw) => {
      const l = parseLeadOutcome(raw);
      return {
        ...l,
        is_followup_due: isFollowUpDueLocal(l),
      };
    });

    if (params.status === 'Active') {
      rows = rows.filter((l) => ACTIVE_LEAD_STATUSES.includes(l.status));
    } else if (params.status === 'Due') {
      rows = rows.filter((l) => l.is_followup_due);
    } else if (params.status && params.status !== 'All') {
      rows = rows.filter((l) => l.status === params.status);
    }

    if (params.date) {
      rows = rows.filter((l) => localDateKeyFromIso(l.created_at) === params.date);
    } else if (params.month) {
      rows = rows.filter((l) => localDateKeyFromIso(l.created_at).startsWith(params.month));
    }

    if (params.search && params.search.trim()) {
      const term = params.search.trim().toLowerCase();
      rows = rows.filter(
        (l) =>
          l.name?.toLowerCase().includes(term) ||
          l.phone?.toLowerCase().includes(term) ||
          l.email?.toLowerCase().includes(term) ||
          l.note?.toLowerCase().includes(term) ||
          l.company_name?.toLowerCase().includes(term) ||
          l.city_area?.toLowerCase().includes(term)
      );
    }

    rows.sort((a, b) => {
      if (a.is_followup_due !== b.is_followup_due) return a.is_followup_due ? -1 : 1;
      if (a.follow_up_at && b.follow_up_at) {
        return new Date(a.follow_up_at) - new Date(b.follow_up_at);
      }
      if (a.follow_up_at) return -1;
      if (b.follow_up_at) return 1;
      return new Date(b.created_at) - new Date(a.created_at);
    });

    return rows;
  },

  async createLead(body) {
    if (!body.name?.trim() || !body.phone?.trim()) {
      throw new Error('Name and phone number are required.');
    }
    const followIso = toIsoFromLocalDateTime(body.follow_up_at);
    const { data, error } = await supabase
      .from('leads')
      .insert({
        name: body.name.trim(),
        phone: body.phone.trim(),
        email: (body.email || '').trim(),
        note: (body.note || '').trim(),
        status: followIso ? 'Follow-up' : 'New',
        follow_up_at: followIso,
        follow_up_note: (body.follow_up_note || '').trim(),
      })
      .select()
      .single();
    throwIfError(error);
    return { ...data, is_followup_due: isFollowUpDueLocal(data) };
  },

  async updateLead(id, body) {
    if (!body.name?.trim() || !body.phone?.trim()) {
      throw new Error('Name and phone number are required.');
    }
    const updatePayload = {
      name: body.name.trim(),
      phone: body.phone.trim(),
      email: (body.email || '').trim(),
      note: (body.note || '').trim(),
    };
    if (body.status) updatePayload.status = body.status;

    const { data, error } = await supabase
      .from('leads')
      .update(updatePayload)
      .eq('id', id)
      .select()
      .single();
    throwIfError(error);
    return { ...data, is_followup_due: isFollowUpDueLocal(data) };
  },

  async scheduleFollowUp(id, body) {
    const { data: existingRow } = await supabase
      .from('leads')
      .select('follow_up_note')
      .eq('id', id)
      .single();

    let payload;
    if (body.clear) {
      payload = {
        follow_up_at: null,
        follow_up_note: buildFollowUpNoteWithMeta({
          existingRawNote: existingRow?.follow_up_note,
          outcomeStatus: '',
          noteText: '',
        }),
        status: 'New',
      };
    } else {
      const followIso = toIsoFromLocalDateTime(body.follow_up_at);
      if (!followIso) throw new Error('Follow-up date and time are required.');
      payload = {
        follow_up_at: followIso,
        follow_up_note: buildFollowUpNoteWithMeta({
          existingRawNote: existingRow?.follow_up_note,
          outcomeStatus: '',
          noteText: body.follow_up_note || '',
        }),
        status: 'Follow-up',
      };
    }

    const { data, error } = await supabase
      .from('leads')
      .update(payload)
      .eq('id', id)
      .select()
      .single();
    throwIfError(error);
    const parsed = parseLeadOutcome(data);
    return { ...parsed, is_followup_due: isFollowUpDueLocal(parsed) };
  },

  async convertLead(id, body) {
    const { data: lead, error: leadErr } = await supabase
      .from('leads')
      .select('*')
      .eq('id', id)
      .single();
    throwIfError(leadErr);
    if (!lead) throw new Error('Lead not found.');
    if (lead.converted_customer_id) throw new Error('Lead is already converted.');

    const cleanServices = Array.isArray(body.services) ? body.services.filter(Boolean) : [];

    const { data: customer, error: custErr } = await supabase
      .from('customers')
      .insert({
        name: lead.name,
        phone: lead.phone,
        email: lead.email || '',
        category_id: body.category_id || null,
        services: cleanServices,
        lead_id: lead.id,
      })
      .select()
      .single();
    throwIfError(custErr);

    const { error: updErr } = await supabase
      .from('leads')
      .update({
        status: 'Deal Done',
        follow_up_at: null,
        converted_customer_id: customer.id,
      })
      .eq('id', lead.id);
    throwIfError(updErr);

    let project = null;
    if (body.create_project) {
      const adv = Math.max(0, Number(body.advance_amount) || 0);
      const tot = Math.max(0, Number(body.total_amount) || 0);
      const { data: createdProj, error: projErr } = await supabase
        .from('projects')
        .insert({
          title: body.project_title?.trim() || `${lead.name} Project`,
          customer_id: customer.id,
          stage: 'Planning',
          services: cleanServices,
          total_amount: tot,
          advance_amount: adv,
          advance_date: adv > 0 ? todayDateKey() : null,
          advance_note: (body.advance_note || '').trim(),
          start_date: todayDateKey(),
          notes: lead.note || '',
        })
        .select()
        .single();
      throwIfError(projErr);
      project = createdProj;
    }

    return { customer, project };
  },

  async updateLeadStatus(id, status, outcomeNote = '') {
    const cleanNote = String(outcomeNote || '').trim();
    const { data: existingRow } = await supabase
      .from('leads')
      .select('follow_up_note')
      .eq('id', id)
      .single();

    const directPayload = {
      status,
      follow_up_at: null,
      follow_up_note: buildFollowUpNoteWithMeta({
        existingRawNote: existingRow?.follow_up_note,
        outcomeStatus: '',
        noteText: cleanNote,
      }),
    };

    const { data, error } = await supabase
      .from('leads')
      .update(directPayload)
      .eq('id', id)
      .select()
      .single();

    if (!error) {
      const parsed = parseLeadOutcome(data);
      return { ...parsed, is_followup_due: isFollowUpDueLocal(parsed) };
    }

    // Fallback when remote Supabase leads_status_check hasn't been expanded yet
    if (String(error.message || '').includes('leads_status_check')) {
      const encodedNote = buildFollowUpNoteWithMeta({
        existingRawNote: existingRow?.follow_up_note,
        outcomeStatus: status,
        noteText: cleanNote,
      });
      const { data: fbData, error: fbErr } = await supabase
        .from('leads')
        .update({
          status: 'Closed',
          follow_up_at: null,
          follow_up_note: encodedNote,
        })
        .eq('id', id)
        .select()
        .single();
      throwIfError(fbErr);
      const parsed = parseLeadOutcome(fbData);
      return { ...parsed, is_followup_due: isFollowUpDueLocal(parsed) };
    }

    throwIfError(error);
  },

  async deleteLead(id) {
    const { error } = await supabase.from('leads').delete().eq('id', id);
    throwIfError(error);
    return { success: true };
  },

  // Customers & Categories
  async getCategories() {
    const [{ data: cats, error: catErr }, { data: custs, error: custErr }] = await Promise.all([
      supabase.from('customer_categories').select('*').order('name', { ascending: true }),
      supabase.from('customers').select('id, category_id, services'),
    ]);
    throwIfError(catErr || custErr);

    return (cats || []).map((cat) => {
      const count = (custs || []).filter((c) => {
        const svcs = parseServices(c.services);
        return c.category_id === cat.id || svcs.includes(cat.name);
      }).length;
      return { ...cat, customer_count: count };
    });
  },

  async createCategory(body) {
    if (!body.name?.trim()) throw new Error('Category name is required.');
    const { data, error } = await supabase
      .from('customer_categories')
      .insert({ name: body.name.trim(), color: body.color || '#0EA5E9' })
      .select()
      .single();
    throwIfError(error);
    return { ...data, customer_count: 0 };
  },

  async deleteCategory(id) {
    const { error } = await supabase.from('customer_categories').delete().eq('id', id);
    throwIfError(error);
    return { success: true };
  },

  async getCustomers(params = {}) {
    const [{ data: custs, error: cErr }, { data: projs, error: pErr }] = await Promise.all([
      supabase
        .from('customers')
        .select('*, customer_categories(name, color)')
        .order('created_at', { ascending: false }),
      supabase.from('projects').select('id, customer_id, title').order('id', { ascending: false }),
    ]);
    throwIfError(cErr || pErr);

    let rows = (custs || []).map((c) => {
      const custProjects = (projs || []).filter((p) => p.customer_id === c.id);
      const catName = c.customer_categories?.name || null;
      const linkedTitles = custProjects.map((p) => p.title).filter(Boolean);
      const displayProjectName = c.project_name?.trim() || linkedTitles[0] || '';
      return {
        ...c,
        category_name: catName,
        category_color: c.customer_categories?.color || null,
        services: parseServices(c.services, catName),
        project_count: custProjects.length,
        latest_project_id: custProjects[0]?.id || null,
        display_project_name: displayProjectName,
        all_project_names: [c.project_name, ...linkedTitles].filter(Boolean),
      };
    });

    if (params.category_id && params.category_id !== 'All') {
      const catId = Number(params.category_id);
      const { data: catRow } = await supabase
        .from('customer_categories')
        .select('name')
        .eq('id', catId)
        .maybeSingle();
      rows = rows.filter(
        (c) => c.category_id === catId || (catRow && c.services.includes(catRow.name))
      );
    }

    if (params.search && params.search.trim()) {
      const term = params.search.trim().toLowerCase();
      rows = rows.filter(
        (c) =>
          c.name?.toLowerCase().includes(term) ||
          c.company_name?.toLowerCase().includes(term) ||
          c.phone?.toLowerCase().includes(term) ||
          c.email?.toLowerCase().includes(term) ||
          c.all_project_names?.some((pn) => pn.toLowerCase().includes(term))
      );
    }

    return rows;
  },

  async createCustomer(body) {
    if (!body.name?.trim() || !body.phone?.trim()) {
      throw new Error('Customer name and phone are required.');
    }
    const cleanServices = Array.isArray(body.services) ? body.services.filter(Boolean) : [];
    const { data, error } = await supabase
      .from('customers')
      .insert({
        name: body.name.trim(),
        company_name: (body.company_name || '').trim(),
        project_name: (body.project_name || '').trim(),
        phone: body.phone.trim(),
        email: (body.email || '').trim(),
        category_id: body.category_id || null,
        services: cleanServices,
      })
      .select()
      .single();
    throwIfError(error);
    return { ...data, services: cleanServices, project_count: 0 };
  },

  async updateCustomer(id, body) {
    if (!body.name?.trim() || !body.phone?.trim()) {
      throw new Error('Customer name and phone are required.');
    }
    const cleanServices = Array.isArray(body.services) ? body.services.filter(Boolean) : [];
    const payload = {
      name: body.name.trim(),
      phone: body.phone.trim(),
      email: (body.email || '').trim(),
      category_id: body.category_id || null,
      services: cleanServices,
    };
    if (body.company_name !== undefined) payload.company_name = body.company_name.trim();
    if (body.project_name !== undefined) payload.project_name = body.project_name.trim();

    const { data, error } = await supabase
      .from('customers')
      .update(payload)
      .eq('id', id)
      .select()
      .single();
    throwIfError(error);
    return { ...data, services: cleanServices };
  },

  async deleteCustomer(id) {
    const { error } = await supabase.from('customers').delete().eq('id', id);
    throwIfError(error);
    return { success: true };
  },

  // Projects
  async getProjects(params = {}) {
    const [{ data: projs, error: pErr }, { data: invs, error: iErr }] = await Promise.all([
      supabase
        .from('projects')
        .select('*, customers(name, phone, email, services, customer_categories(name, color))')
        .order('updated_at', { ascending: false })
        .order('id', { ascending: false }),
      supabase.from('invoices').select('id, project_id, invoice_number').order('id', { ascending: false }),
    ]);
    throwIfError(pErr || iErr);

    let rows = (projs || []).map((p) => {
      const cust = p.customers || {};
      const custCat = cust.customer_categories?.name || null;
      const svcs = parseServices(p.services);
      const fallbackSvcs = parseServices(cust.services, custCat);
      const latestInv = (invs || []).find((i) => i.project_id === p.id);
      return {
        ...p,
        customer_name: cust.name || '',
        customer_phone: cust.phone || '',
        customer_email: cust.email || '',
        category_name: custCat,
        services: svcs.length ? svcs : fallbackSvcs,
        extra_services: parseExtraServices(p.services),
        latest_invoice_id: latestInv?.id || null,
        latest_invoice_number: latestInv?.invoice_number || null,
      };
    });

    if (params.stage && params.stage !== 'All') {
      rows = rows.filter((p) => p.stage === params.stage);
    }
    if (params.customer_id) {
      rows = rows.filter((p) => Number(p.customer_id) === Number(params.customer_id));
    }
    if (params.search && params.search.trim()) {
      const term = params.search.trim().toLowerCase();
      rows = rows.filter(
        (p) =>
          p.title?.toLowerCase().includes(term) ||
          p.customer_name?.toLowerCase().includes(term)
      );
    }

    return rows;
  },

  async getProject(id) {
    const [{ data: p, error: pErr }, { data: invoices, error: iErr }] = await Promise.all([
      supabase
        .from('projects')
        .select('*, customers(name, phone, email, services, customer_categories(name, color))')
        .eq('id', id)
        .single(),
      supabase
        .from('invoices')
        .select('*')
        .eq('project_id', id)
        .order('issue_date', { ascending: false })
        .order('id', { ascending: false }),
    ]);
    throwIfError(pErr || iErr);

    const cust = p.customers || {};
    const custCat = cust.customer_categories?.name || null;
    const svcs = parseServices(p.services);
    const fallbackSvcs = parseServices(cust.services, custCat);

    return {
      ...p,
      customer_name: cust.name || '',
      customer_phone: cust.phone || '',
      customer_email: cust.email || '',
      category_name: custCat,
      services: svcs.length ? svcs : fallbackSvcs,
      extra_services: parseExtraServices(p.services),
      invoices: invoices || [],
    };
  },

  async createProject(body) {
    if (!body.title?.trim() || !body.customer_id) {
      throw new Error('Project title and customer are required.');
    }
    const serializedServices = serializeProjectServices(body.services, body.extra_services);
    const adv = Math.max(0, Number(body.advance_amount) || 0);
    const tot = Math.max(0, Number(body.total_amount) || 0);

    const { data, error } = await supabase
      .from('projects')
      .insert({
        title: body.title.trim(),
        customer_id: Number(body.customer_id),
        stage: body.stage || 'Planning',
        services: serializedServices,
        total_amount: tot,
        advance_amount: adv,
        advance_date: body.advance_date || (adv > 0 ? todayDateKey() : null),
        advance_note: (body.advance_note || '').trim(),
        start_date: body.start_date || todayDateKey(),
        notes: (body.notes || '').trim(),
      })
      .select()
      .single();
    throwIfError(error);
    return data;
  },

  async updateProject(id, body) {
    if (!body.title?.trim() || !body.customer_id) {
      throw new Error('Project title and customer are required.');
    }
    const serializedServices = serializeProjectServices(body.services, body.extra_services);
    const adv = Math.max(0, Number(body.advance_amount) || 0);
    const tot = Math.max(0, Number(body.total_amount) || 0);

    const { data, error } = await supabase
      .from('projects')
      .update({
        title: body.title.trim(),
        customer_id: Number(body.customer_id),
        stage: body.stage || 'Planning',
        services: serializedServices,
        total_amount: tot,
        advance_amount: adv,
        advance_date: body.advance_date || null,
        advance_note: (body.advance_note || '').trim(),
        start_date: body.start_date || null,
        notes: (body.notes || '').trim(),
      })
      .eq('id', id)
      .select()
      .single();
    throwIfError(error);
    return {
      ...data,
      services: parseServices(data.services),
      extra_services: parseExtraServices(data.services),
    };
  },

  async updateProjectStage(id, stage) {
    const { data, error } = await supabase
      .from('projects')
      .update({ stage })
      .eq('id', id)
      .select('*, customers(name, phone, email, services, customer_categories(name, color))')
      .single();
    throwIfError(error);

    const cust = data.customers || {};
    const custCat = cust.customer_categories?.name || null;
    const svcs = parseServices(data.services);
    const fallbackSvcs = parseServices(cust.services, custCat);

    const { data: invs } = await supabase
      .from('invoices')
      .select('id, invoice_number')
      .eq('project_id', id)
      .order('id', { ascending: false })
      .limit(1);

    return {
      ...data,
      customer_name: cust.name || '',
      customer_phone: cust.phone || '',
      customer_email: cust.email || '',
      category_name: custCat,
      services: svcs.length ? svcs : fallbackSvcs,
      extra_services: parseExtraServices(data.services),
      latest_invoice_id: invs?.[0]?.id || null,
      latest_invoice_number: invs?.[0]?.invoice_number || null,
    };
  },

  async deleteProject(id) {
    const { error } = await supabase.from('projects').delete().eq('id', id);
    throwIfError(error);
    return { success: true };
  },

  // Invoices
  async getNextInvoiceNumber() {
    const year = new Date().getFullYear();
    const { data, error } = await supabase
      .from('invoices')
      .select('id')
      .order('id', { ascending: false })
      .limit(1);
    throwIfError(error);
    const maxId = data?.[0]?.id || 0;
    return { invoice_number: `TD-${year}-${String(maxId + 1).padStart(3, '0')}` };
  },

  async getInvoices() {
    const { data, error } = await supabase
      .from('invoices')
      .select('*, projects(title)')
      .order('issue_date', { ascending: false })
      .order('id', { ascending: false });
    throwIfError(error);
    return (data || []).map((i) => ({ ...i, project_title: i.projects?.title || null }));
  },

  async getInvoice(id) {
    const [{ data: inv, error: iErr }, { data: items, error: itErr }] = await Promise.all([
      supabase.from('invoices').select('*, projects(title)').eq('id', id).single(),
      supabase.from('invoice_items').select('*').eq('invoice_id', id).order('id', { ascending: true }),
    ]);
    throwIfError(iErr || itErr);
    return {
      ...inv,
      project_title: inv.projects?.title || null,
      items: items || [],
    };
  },

  async createInvoice(body) {
    if (!body.invoice_number?.trim() || !body.customer_name?.trim() || !body.issue_date) {
      throw new Error('Invoice number, customer name, and issue date are required.');
    }
    const sanitizedItems = (body.items || []).map((item) => {
      const qty = Math.max(0, Number(item.quantity) || 1);
      const rate = Math.max(0, Number(item.rate) || 0);
      return {
        description: String(item.description || 'Service').trim(),
        quantity: qty,
        rate,
        amount: Number((qty * rate).toFixed(2)),
      };
    });
    if (sanitizedItems.length === 0) throw new Error('At least one invoice item is required.');

    const subtotal = Number(sanitizedItems.reduce((s, i) => s + i.amount, 0).toFixed(2));
    const taxPct = Math.max(0, Number(body.tax_percent) || 0);
    const discount = Math.max(0, Number(body.discount) || 0);
    const advancePaid = Math.max(0, Number(body.advance_paid) || 0);
    const taxable = Math.max(0, subtotal - discount);
    const totalAmount = Number((taxable + (taxable * taxPct) / 100).toFixed(2));

    const { data: inv, error: invErr } = await supabase
      .from('invoices')
      .insert({
        invoice_number: body.invoice_number.trim(),
        project_id: body.project_id || null,
        customer_id: body.customer_id || null,
        customer_name: body.customer_name.trim(),
        customer_email: (body.customer_email || '').trim(),
        customer_phone: (body.customer_phone || '').trim(),
        issue_date: body.issue_date,
        subtotal,
        tax_percent: taxPct,
        discount,
        advance_paid: advancePaid,
        total_amount: totalAmount,
        status: body.status === 'Pending' ? 'Pending' : 'Paid',
        notes: (body.notes || '').trim(),
      })
      .select('*, projects(title)')
      .single();
    throwIfError(invErr);

    const { data: createdItems, error: itemsErr } = await supabase
      .from('invoice_items')
      .insert(sanitizedItems.map((it) => ({ ...it, invoice_id: inv.id })))
      .select();
    throwIfError(itemsErr);

    return {
      ...inv,
      project_title: inv.projects?.title || null,
      items: createdItems || [],
    };
  },

  async updateInvoiceStatus(id, status) {
    const nextStatus = status === 'Pending' ? 'Pending' : 'Paid';
    const { data, error } = await supabase
      .from('invoices')
      .update({ status: nextStatus })
      .eq('id', id)
      .select()
      .single();
    throwIfError(error);
    return data;
  },

  async deleteInvoice(id) {
    const { error } = await supabase.from('invoices').delete().eq('id', id);
    throwIfError(error);
    return { success: true };
  },

  // Wallet
  async getWallet(params = {}) {
    const month = params.month || currentMonthKey();
    const [{ data: partners, error: pErr }, { data: allEntries, error: eErr }] = await Promise.all([
      supabase.from('partners').select('*').order('id', { ascending: true }),
      supabase
        .from('wallet_entries')
        .select('*, partners(name)')
        .order('entry_date', { ascending: false })
        .order('id', { ascending: false }),
    ]);
    throwIfError(pErr || eErr);

    const all = (allEntries || []).map((e) => ({
      ...e,
      partner_name: e.partners?.name || '',
    }));

    const partnerSummaries = (partners || []).map((p) => {
      const pEntries = all.filter((e) => e.partner_id === p.id);
      return {
        ...p,
        total_added: pEntries.reduce((s, e) => s + Number(e.amount || 0), 0),
        month_added: pEntries
          .filter((e) => e.entry_month === month)
          .reduce((s, e) => s + Number(e.amount || 0), 0),
      };
    });

    let filtered = all;
    if (params.month && params.month !== 'All') {
      filtered = filtered.filter((e) => e.entry_month === params.month);
    }
    if (params.partner_id && params.partner_id !== 'All') {
      filtered = filtered.filter((e) => Number(e.partner_id) === Number(params.partner_id));
    }

    return {
      partners: partnerSummaries,
      entries: filtered,
      totals: {
        total_wallet: all.reduce((s, e) => s + Number(e.amount || 0), 0),
        selected_month_total: all
          .filter((e) => e.entry_month === month)
          .reduce((s, e) => s + Number(e.amount || 0), 0),
      },
      selected_month: month,
    };
  },

  async renamePartner(id, name) {
    if (!name?.trim()) throw new Error('Partner name is required.');
    const { data, error } = await supabase
      .from('partners')
      .update({ name: name.trim() })
      .eq('id', id)
      .select()
      .single();
    throwIfError(error);
    return data;
  },

  async addWalletEntry(body) {
    const amt = Number(body.amount);
    if (!body.partner_id || !amt || amt <= 0) {
      throw new Error('Partner and positive amount are required.');
    }
    const dateStr = body.entry_date || todayDateKey();
    const monthStr = body.entry_month || dateStr.slice(0, 7);
    const { data, error } = await supabase
      .from('wallet_entries')
      .insert({
        partner_id: Number(body.partner_id),
        amount: amt,
        entry_month: monthStr,
        entry_date: dateStr,
        note: (body.note || '').trim(),
      })
      .select()
      .single();
    throwIfError(error);
    return data;
  },

  async updateWalletEntry(id, body) {
    const amt = Number(body.amount);
    if (!body.partner_id || !amt || amt <= 0) {
      throw new Error('Partner and positive amount are required.');
    }
    const dateStr = body.entry_date || todayDateKey();
    const monthStr = body.entry_month || dateStr.slice(0, 7);
    const { data, error } = await supabase
      .from('wallet_entries')
      .update({
        partner_id: Number(body.partner_id),
        amount: amt,
        entry_month: monthStr,
        entry_date: dateStr,
        note: (body.note || '').trim(),
      })
      .eq('id', id)
      .select()
      .single();
    throwIfError(error);
    return data;
  },

  async deleteWalletEntry(id) {
    const { error } = await supabase.from('wallet_entries').delete().eq('id', id);
    throwIfError(error);
    return { success: true };
  },

  // Expenses
  async getExpenses(params = {}) {
    const { data, error } = await supabase
      .from('expenses')
      .select('*')
      .order('expense_date', { ascending: false })
      .order('id', { ascending: false });
    throwIfError(error);

    const all = data || [];
    const today = todayDateKey();
    const monthPrefix = currentMonthKey();
    const yearPrefix = String(new Date().getFullYear());

    const summary = {
      today_total: all
        .filter((e) => e.expense_date === today)
        .reduce((s, e) => s + Number(e.amount || 0), 0),
      month_total: all
        .filter((e) => String(e.expense_date).startsWith(monthPrefix))
        .reduce((s, e) => s + Number(e.amount || 0), 0),
      year_total: all
        .filter((e) => String(e.expense_date).startsWith(yearPrefix))
        .reduce((s, e) => s + Number(e.amount || 0), 0),
      all_time_total: all.reduce((s, e) => s + Number(e.amount || 0), 0),
    };

    let filtered = all;
    if (params.month && params.month !== 'All') {
      filtered = filtered.filter((e) => String(e.expense_date).startsWith(params.month));
    }
    if (params.category && params.category !== 'All') {
      filtered = filtered.filter((e) => e.category === params.category);
    }

    return { expenses: filtered, summary };
  },

  async createExpense(body) {
    const amt = Number(body.amount);
    if (!body.title?.trim() || !amt || amt <= 0) {
      throw new Error('Expense title and positive amount are required.');
    }
    const { data, error } = await supabase
      .from('expenses')
      .insert({
        title: body.title.trim(),
        category: (body.category || 'General').trim(),
        amount: amt,
        expense_date: body.expense_date || todayDateKey(),
        note: (body.note || '').trim(),
      })
      .select()
      .single();
    throwIfError(error);
    return data;
  },

  async updateExpense(id, body) {
    const amt = Number(body.amount);
    if (!body.title?.trim() || !amt || amt <= 0) {
      throw new Error('Expense title and positive amount are required.');
    }
    const { data, error } = await supabase
      .from('expenses')
      .update({
        title: body.title.trim(),
        category: (body.category || 'General').trim(),
        amount: amt,
        expense_date: body.expense_date,
        note: (body.note || '').trim(),
      })
      .eq('id', id)
      .select()
      .single();
    throwIfError(error);
    return data;
  },

  async deleteExpense(id) {
    const { error } = await supabase.from('expenses').delete().eq('id', id);
    throwIfError(error);
    return { success: true };
  },
};
