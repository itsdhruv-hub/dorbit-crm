import { Router } from 'express';
import { getPool } from '../db.js';

const router = Router();

function formatMySqlDateTime(value) {
  if (!value) return null;
  const cleaned = String(value).trim().replace('T', ' ');
  return cleaned.length === 16 ? `${cleaned}:00` : cleaned.slice(0, 19);
}

router.get('/', async (req, res, next) => {
  try {
    const pool = getPool();
    const { status, search, date, month } = req.query;
    let sql = `
      SELECT
        l.*,
        (l.follow_up_at IS NOT NULL AND l.follow_up_at <= NOW() AND l.status IN ('New', 'Follow-up')) AS is_followup_due
      FROM leads l
      WHERE l.status != 'Deal Done'
    `;
    const params = [];

    if (status && status !== 'All') {
      sql += ' AND l.status = ?';
      params.push(status);
    }
    if (date && date.trim()) {
      sql += ' AND DATE(l.created_at) = ?';
      params.push(date.trim());
    } else if (month && month.trim()) {
      sql += " AND DATE_FORMAT(l.created_at, '%Y-%m') = ?";
      params.push(month.trim());
    }
    if (search && search.trim()) {
      const term = `%${search.trim()}%`;
      sql += ' AND (l.name LIKE ? OR l.phone LIKE ? OR l.email LIKE ?)';
      params.push(term, term, term);
    }

    sql += `
      ORDER BY
        (l.follow_up_at IS NOT NULL AND l.follow_up_at <= NOW() AND l.status IN ('New', 'Follow-up')) DESC,
        l.follow_up_at IS NULL ASC,
        l.follow_up_at ASC,
        l.created_at DESC
    `;

    const [rows] = await pool.query(sql, params);
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const pool = getPool();
    const { name, phone, email = '', note = '', follow_up_at = null, follow_up_note = '' } = req.body;

    if (!name?.trim() || !phone?.trim()) {
      return res.status(400).json({ error: 'Name and phone number are required.' });
    }

    const formattedFollowUp = formatMySqlDateTime(follow_up_at);
    const status = formattedFollowUp ? 'Follow-up' : 'New';

    const [result] = await pool.query(
      `INSERT INTO leads (name, phone, email, note, status, follow_up_at, follow_up_note)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        name.trim(),
        phone.trim(),
        email.trim(),
        note.trim(),
        status,
        formattedFollowUp,
        follow_up_note.trim(),
      ]
    );

    const [[created]] = await pool.query(
      `SELECT *, (follow_up_at IS NOT NULL AND follow_up_at <= NOW() AND status IN ('New', 'Follow-up')) AS is_followup_due
       FROM leads WHERE id = ?`,
      [result.insertId]
    );
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const pool = getPool();
    const { id } = req.params;
    const { name, phone, email, note, status } = req.body;

    if (!name?.trim() || !phone?.trim()) {
      return res.status(400).json({ error: 'Name and phone number are required.' });
    }

    await pool.query(
      `UPDATE leads SET name = ?, phone = ?, email = ?, note = ?, status = COALESCE(?, status) WHERE id = ?`,
      [name.trim(), phone.trim(), (email || '').trim(), (note || '').trim(), status || null, id]
    );

    const [[updated]] = await pool.query(
      `SELECT *, (follow_up_at IS NOT NULL AND follow_up_at <= NOW() AND status IN ('New', 'Follow-up')) AS is_followup_due
       FROM leads WHERE id = ?`,
      [id]
    );
    if (!updated) return res.status(404).json({ error: 'Lead not found.' });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/followup', async (req, res, next) => {
  try {
    const pool = getPool();
    const { id } = req.params;
    const { follow_up_at, follow_up_note = '', clear = false } = req.body;

    if (clear) {
      await pool.query(
        `UPDATE leads SET follow_up_at = NULL, follow_up_note = '', status = IF(status = 'Follow-up', 'New', status) WHERE id = ?`,
        [id]
      );
    } else {
      const formatted = formatMySqlDateTime(follow_up_at);
      if (!formatted) {
        return res.status(400).json({ error: 'Follow-up date and time are required.' });
      }
      await pool.query(
        `UPDATE leads SET follow_up_at = ?, follow_up_note = ?, status = 'Follow-up' WHERE id = ?`,
        [formatted, follow_up_note.trim(), id]
      );
    }

    const [[updated]] = await pool.query(
      `SELECT *, (follow_up_at IS NOT NULL AND follow_up_at <= NOW() AND status IN ('New', 'Follow-up')) AS is_followup_due
       FROM leads WHERE id = ?`,
      [id]
    );
    if (!updated) return res.status(404).json({ error: 'Lead not found.' });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/convert', async (req, res, next) => {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    const { id } = req.params;
    const {
      category_id,
      services = [],
      create_project = false,
      project_title = '',
      total_amount = 0,
      advance_amount = 0,
      advance_note = '',
    } = req.body;

    await conn.beginTransaction();

    const [[lead]] = await conn.query('SELECT * FROM leads WHERE id = ? FOR UPDATE', [id]);
    if (!lead) {
      await conn.rollback();
      return res.status(404).json({ error: 'Lead not found.' });
    }
    if (lead.converted_customer_id) {
      await conn.rollback();
      return res.status(400).json({ error: 'Lead is already converted to a customer.' });
    }

    const cleanServices = Array.isArray(services) ? services.filter(Boolean) : [];
    const servicesJson = cleanServices.length ? JSON.stringify(cleanServices) : null;

    const [custRes] = await conn.query(
      `INSERT INTO customers (name, phone, email, category_id, services, lead_id) VALUES (?, ?, ?, ?, ?, ?)`,
      [lead.name, lead.phone, lead.email || '', category_id || null, servicesJson, lead.id]
    );
    const customerId = custRes.insertId;

    await conn.query(
      `UPDATE leads SET status = 'Deal Done', follow_up_at = NULL, converted_customer_id = ? WHERE id = ?`,
      [customerId, lead.id]
    );

    let project = null;
    if (create_project) {
      const title = project_title?.trim() || `${lead.name} Project`;
      const adv = Math.max(0, Number(advance_amount) || 0);
      const tot = Math.max(0, Number(total_amount) || 0);
      const [projRes] = await conn.query(
        `INSERT INTO projects
          (title, customer_id, stage, services, total_amount, advance_amount, advance_date, advance_note, start_date, notes)
         VALUES (?, ?, 'Planning', ?, ?, ?, ?, ?, CURDATE(), ?)`,
        [
          title,
          customerId,
          servicesJson,
          tot,
          adv,
          adv > 0 ? new Date().toISOString().slice(0, 10) : null,
          advance_note.trim(),
          lead.note || '',
        ]
      );
      const [[createdProj]] = await conn.query('SELECT * FROM projects WHERE id = ?', [projRes.insertId]);
      project = createdProj;
    }

    await conn.commit();

    const [[customer]] = await pool.query(
      `SELECT c.*, cat.name AS category_name, cat.color AS category_color
       FROM customers c
       LEFT JOIN customer_categories cat ON cat.id = c.category_id
       WHERE c.id = ?`,
      [customerId]
    );

    res.status(201).json({ customer, project });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const pool = getPool();
    const [result] = await pool.query('DELETE FROM leads WHERE id = ?', [req.params.id]);
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Lead not found.' });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

export default router;
