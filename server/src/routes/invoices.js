import { Router } from 'express';
import { getPool } from '../db.js';

const router = Router();

router.get('/next-number', async (req, res, next) => {
  try {
    const pool = getPool();
    const year = new Date().getFullYear();
    const [[{ maxId }]] = await pool.query('SELECT COALESCE(MAX(id), 0) AS maxId FROM invoices');
    const nextSeq = String(maxId + 1).padStart(3, '0');
    res.json({ invoice_number: `TD-${year}-${nextSeq}` });
  } catch (err) {
    next(err);
  }
});

router.get('/', async (req, res, next) => {
  try {
    const pool = getPool();
    const [rows] = await pool.query(
      `SELECT i.*, p.title AS project_title
       FROM invoices i
       LEFT JOIN projects p ON p.id = i.project_id
       ORDER BY i.issue_date DESC, i.id DESC`
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const pool = getPool();
    const [[invoice]] = await pool.query(
      `SELECT i.*, p.title AS project_title
       FROM invoices i
       LEFT JOIN projects p ON p.id = i.project_id
       WHERE i.id = ?`,
      [req.params.id]
    );
    if (!invoice) return res.status(404).json({ error: 'Invoice not found.' });

    const [items] = await pool.query('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY id ASC', [
      invoice.id,
    ]);
    res.json({ ...invoice, items });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    const {
      invoice_number,
      project_id = null,
      customer_id = null,
      customer_name,
      customer_email = '',
      customer_phone = '',
      issue_date,
      tax_percent = 0,
      discount = 0,
      advance_paid = 0,
      status = 'Paid',
      notes = '',
      items = [],
    } = req.body;

    if (!invoice_number?.trim() || !customer_name?.trim() || !issue_date) {
      return res.status(400).json({ error: 'Invoice number, customer name, and issue date are required.' });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'At least one invoice item is required.' });
    }

    const sanitizedItems = items.map((item) => {
      const qty = Math.max(0, Number(item.quantity) || 1);
      const rate = Math.max(0, Number(item.rate) || 0);
      return {
        description: String(item.description || 'Service').trim(),
        quantity: qty,
        rate,
        amount: Number((qty * rate).toFixed(2)),
      };
    });

    const subtotal = Number(sanitizedItems.reduce((sum, i) => sum + i.amount, 0).toFixed(2));
    const safeTaxPct = Math.max(0, Number(tax_percent) || 0);
    const safeDiscount = Math.max(0, Number(discount) || 0);
    const safeAdvance = Math.max(0, Number(advance_paid) || 0);
    const taxable = Math.max(0, subtotal - safeDiscount);
    const taxAmount = (taxable * safeTaxPct) / 100;
    const total_amount = Number((taxable + taxAmount).toFixed(2));

    await conn.beginTransaction();

    const [invRes] = await conn.query(
      `INSERT INTO invoices
        (invoice_number, project_id, customer_id, customer_name, customer_email, customer_phone, issue_date, subtotal, tax_percent, discount, advance_paid, total_amount, status, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        invoice_number.trim(),
        project_id || null,
        customer_id || null,
        customer_name.trim(),
        customer_email.trim(),
        customer_phone.trim(),
        issue_date,
        subtotal,
        safeTaxPct,
        safeDiscount,
        safeAdvance,
        total_amount,
        status === 'Pending' ? 'Pending' : 'Paid',
        notes.trim(),
      ]
    );

    const invoiceId = invRes.insertId;
    const itemValues = sanitizedItems.map((i) => [invoiceId, i.description, i.quantity, i.rate, i.amount]);
    await conn.query(
      'INSERT INTO invoice_items (invoice_id, description, quantity, rate, amount) VALUES ?',
      [itemValues]
    );

    await conn.commit();

    const [[created]] = await pool.query(
      `SELECT i.*, p.title AS project_title
       FROM invoices i
       LEFT JOIN projects p ON p.id = i.project_id
       WHERE i.id = ?`,
      [invoiceId]
    );
    const [createdItems] = await pool.query('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY id ASC', [
      invoiceId,
    ]);

    res.status(201).json({ ...created, items: createdItems });
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Invoice number already exists.' });
    }
    next(err);
  } finally {
    conn.release();
  }
});

router.patch('/:id/status', async (req, res, next) => {
  try {
    const pool = getPool();
    const { status } = req.body;
    const nextStatus = status === 'Pending' ? 'Pending' : 'Paid';
    const [result] = await pool.query('UPDATE invoices SET status = ? WHERE id = ?', [
      nextStatus,
      req.params.id,
    ]);
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Invoice not found.' });
    res.json({ id: Number(req.params.id), status: nextStatus });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const pool = getPool();
    const [result] = await pool.query('DELETE FROM invoices WHERE id = ?', [req.params.id]);
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Invoice not found.' });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

export default router;
