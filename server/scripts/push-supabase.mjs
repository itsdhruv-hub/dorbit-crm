import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import mysql from 'mysql2/promise';
import { createClient } from '@supabase/supabase-js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const schemaPath = path.resolve(__dirname, '../../supabase/schema.sql');

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SECRET_KEY = process.env.SUPABASE_SECRET_KEY;
const SUPABASE_DB_URL = process.env.SUPABASE_DB_URL;
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@technodorbit.com';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'TechnoDorbit@2026';

if (!SUPABASE_URL || !SUPABASE_SECRET_KEY || !SUPABASE_DB_URL) {
  console.error('Missing SUPABASE_URL, SUPABASE_SECRET_KEY, or SUPABASE_DB_URL env vars.');
  process.exit(1);
}

const sql = fs.readFileSync(schemaPath, 'utf8');

const pgClient = new pg.Client({
  connectionString: SUPABASE_DB_URL,
  ssl: { rejectUnauthorized: false },
});

await pgClient.connect();
console.log('Connected to Supabase Postgres.');

await pgClient.query(sql);
console.log('Schema, RLS policies, and seed defaults applied to Supabase.');

// Optional: migrate existing local XAMPP data if Supabase has 0 leads/customers/projects
async function migrateFromXamppIfNeeded() {
  const { rows: leadCheck } = await pgClient.query('SELECT COUNT(*)::int AS cnt FROM public.leads');
  const { rows: custCheck } = await pgClient.query('SELECT COUNT(*)::int AS cnt FROM public.customers');
  if (leadCheck[0].cnt > 0 || custCheck[0].cnt > 0) {
    console.log('Supabase already has data; skipping XAMPP data migration.');
    return;
  }

  let mConn;
  try {
    mConn = await mysql.createConnection({
      host: '127.0.0.1',
      port: 3306,
      user: 'root',
      password: '',
      database: 'techno_dorbit_crm',
      dateStrings: true,
    });
  } catch {
    console.log('Local XAMPP MySQL not available; skipping data copy.');
    return;
  }

  try {
    // Categories
    const [mCats] = await mConn.query('SELECT * FROM customer_categories');
    const catIdMap = new Map();
    for (const c of mCats) {
      const { rows } = await pgClient.query(
        `INSERT INTO public.customer_categories (name, color)
         VALUES ($1, $2)
         ON CONFLICT (name) DO UPDATE SET color = EXCLUDED.color
         RETURNING id`,
        [c.name, c.color]
      );
      catIdMap.set(c.id, rows[0].id);
    }

    // Partners
    const [mPartners] = await mConn.query('SELECT * FROM partners ORDER BY id ASC');
    const { rows: pgPartners } = await pgClient.query('SELECT * FROM public.partners ORDER BY id ASC');
    const partnerIdMap = new Map();
    for (let i = 0; i < mPartners.length; i++) {
      if (pgPartners[i]) {
        partnerIdMap.set(mPartners[i].id, pgPartners[i].id);
      }
    }

    // Customers
    const [mCusts] = await mConn.query('SELECT * FROM customers ORDER BY id ASC');
    const custIdMap = new Map();
    for (const c of mCusts) {
      let services = [];
      if (c.services) {
        try {
          services = JSON.parse(c.services);
        } catch {
          services = [];
        }
      }
      const { rows } = await pgClient.query(
        `INSERT INTO public.customers (name, phone, email, category_id, services, created_at)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6)
         RETURNING id`,
        [
          c.name,
          c.phone,
          c.email || '',
          c.category_id ? catIdMap.get(c.category_id) || null : null,
          JSON.stringify(services),
          c.created_at,
        ]
      );
      custIdMap.set(c.id, rows[0].id);
    }

    // Leads
    const [mLeads] = await mConn.query('SELECT * FROM leads ORDER BY id ASC');
    for (const l of mLeads) {
      await pgClient.query(
        `INSERT INTO public.leads
          (name, phone, email, note, status, follow_up_at, follow_up_note, converted_customer_id, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          l.name,
          l.phone,
          l.email || '',
          l.note || '',
          l.status,
          l.follow_up_at || null,
          l.follow_up_note || '',
          l.converted_customer_id ? custIdMap.get(l.converted_customer_id) || null : null,
          l.created_at,
          l.updated_at,
        ]
      );
    }

    // Projects
    const [mProjs] = await mConn.query('SELECT * FROM projects ORDER BY id ASC');
    const projIdMap = new Map();
    for (const p of mProjs) {
      let services = [];
      if (p.services) {
        try {
          services = JSON.parse(p.services);
        } catch {
          services = [];
        }
      }
      const mappedCust = custIdMap.get(p.customer_id);
      if (!mappedCust) continue;
      const { rows } = await pgClient.query(
        `INSERT INTO public.projects
          (title, customer_id, stage, services, total_amount, advance_amount, advance_date, advance_note, start_date, notes, created_at, updated_at)
         VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8, $9, $10, $11, $12)
         RETURNING id`,
        [
          p.title,
          mappedCust,
          p.stage,
          JSON.stringify(services),
          Number(p.total_amount || 0),
          Number(p.advance_amount || 0),
          p.advance_date || null,
          p.advance_note || '',
          p.start_date || null,
          p.notes || '',
          p.created_at,
          p.updated_at,
        ]
      );
      projIdMap.set(p.id, rows[0].id);
    }

    // Invoices & items
    const [mInvs] = await mConn.query('SELECT * FROM invoices ORDER BY id ASC');
    const invIdMap = new Map();
    for (const inv of mInvs) {
      const { rows } = await pgClient.query(
        `INSERT INTO public.invoices
          (invoice_number, project_id, customer_id, customer_name, customer_email, customer_phone, issue_date, subtotal, tax_percent, discount, advance_paid, total_amount, status, notes, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
         ON CONFLICT (invoice_number) DO NOTHING
         RETURNING id`,
        [
          inv.invoice_number,
          inv.project_id ? projIdMap.get(inv.project_id) || null : null,
          inv.customer_id ? custIdMap.get(inv.customer_id) || null : null,
          inv.customer_name,
          inv.customer_email || '',
          inv.customer_phone || '',
          inv.issue_date,
          Number(inv.subtotal || 0),
          Number(inv.tax_percent || 0),
          Number(inv.discount || 0),
          Number(inv.advance_paid || 0),
          Number(inv.total_amount || 0),
          inv.status,
          inv.notes || '',
          inv.created_at,
        ]
      );
      if (rows[0]) invIdMap.set(inv.id, rows[0].id);
    }

    const [mItems] = await mConn.query('SELECT * FROM invoice_items ORDER BY id ASC');
    for (const it of mItems) {
      const mappedInv = invIdMap.get(it.invoice_id);
      if (!mappedInv) continue;
      await pgClient.query(
        `INSERT INTO public.invoice_items (invoice_id, description, quantity, rate, amount)
         VALUES ($1, $2, $3, $4, $5)`,
        [mappedInv, it.description, Number(it.quantity), Number(it.rate), Number(it.amount)]
      );
    }

    // Wallet entries
    const [mWallet] = await mConn.query('SELECT * FROM wallet_entries ORDER BY id ASC');
    for (const w of mWallet) {
      const mappedP = partnerIdMap.get(w.partner_id);
      if (!mappedP) continue;
      await pgClient.query(
        `INSERT INTO public.wallet_entries (partner_id, amount, entry_month, entry_date, note, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [mappedP, Number(w.amount), w.entry_month, w.entry_date, w.note || '', w.created_at]
      );
    }

    // Expenses
    const [mExp] = await mConn.query('SELECT * FROM expenses ORDER BY id ASC');
    for (const ex of mExp) {
      await pgClient.query(
        `INSERT INTO public.expenses (title, category, amount, expense_date, note, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [ex.title, ex.category, Number(ex.amount), ex.expense_date, ex.note || '', ex.created_at]
      );
    }

    console.log(
      `Migrated from XAMPP: ${mLeads.length} leads, ${mCusts.length} customers, ${mProjs.length} projects, ${mInvs.length} invoices.`
    );
  } finally {
    await mConn.end();
  }
}

await migrateFromXamppIfNeeded();
await pgClient.end();

// Ensure admin login user exists in Supabase Auth
const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const { data: listData, error: listErr } = await supabaseAdmin.auth.admin.listUsers();
if (listErr) {
  console.error('Auth listUsers error:', listErr.message);
  process.exit(1);
}

const existing = listData.users.find((u) => u.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase());
if (existing) {
  const { error: updErr } = await supabaseAdmin.auth.admin.updateUserById(existing.id, {
    password: ADMIN_PASSWORD,
    email_confirm: true,
  });
  if (updErr) {
    console.error('Auth updateUser error:', updErr.message);
    process.exit(1);
  }
  console.log(`Updated existing Supabase Auth user: ${ADMIN_EMAIL}`);
} else {
  const { error: createErr } = await supabaseAdmin.auth.admin.createUser({
    email: ADMIN_EMAIL,
    password: ADMIN_PASSWORD,
    email_confirm: true,
    user_metadata: { role: 'admin', company: 'Techno Dorbit' },
  });
  if (createErr) {
    console.error('Auth createUser error:', createErr.message);
    process.exit(1);
  }
  console.log(`Created Supabase Auth user: ${ADMIN_EMAIL}`);
}
