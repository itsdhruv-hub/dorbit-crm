import { Router } from 'express';
import { getPool } from '../db.js';

const router = Router();

router.get('/', async (req, res, next) => {
  try {
    const pool = getPool();
    const currentMonth = new Date().toISOString().slice(0, 7);
    const month = req.query.month || currentMonth;
    const partnerId = req.query.partner_id;

    const [partners] = await pool.query(
      `SELECT
        p.id,
        p.name,
        COALESCE(SUM(w.amount), 0) AS total_added,
        COALESCE(SUM(CASE WHEN w.entry_month = ? THEN w.amount ELSE 0 END), 0) AS month_added
       FROM partners p
       LEFT JOIN wallet_entries w ON w.partner_id = p.id
       GROUP BY p.id
       ORDER BY p.id ASC`,
      [month]
    );

    let entrySql = `
      SELECT w.*, p.name AS partner_name
      FROM wallet_entries w
      JOIN partners p ON p.id = w.partner_id
      WHERE 1=1
    `;
    const params = [];

    if (req.query.month && req.query.month !== 'All') {
      entrySql += ' AND w.entry_month = ?';
      params.push(req.query.month);
    }
    if (partnerId && partnerId !== 'All') {
      entrySql += ' AND w.partner_id = ?';
      params.push(partnerId);
    }

    entrySql += ' ORDER BY w.entry_date DESC, w.id DESC';
    const [entries] = await pool.query(entrySql, params);

    const [[totals]] = await pool.query(
      `SELECT
        COALESCE(SUM(amount), 0) AS total_wallet,
        COALESCE(SUM(CASE WHEN entry_month = ? THEN amount ELSE 0 END), 0) AS selected_month_total
       FROM wallet_entries`,
      [month]
    );

    res.json({ partners, entries, totals, selected_month: month });
  } catch (err) {
    next(err);
  }
});

router.put('/partners/:id', async (req, res, next) => {
  try {
    const pool = getPool();
    const { name } = req.body;
    if (!name?.trim()) {
      return res.status(400).json({ error: 'Partner name is required.' });
    }
    const [result] = await pool.query('UPDATE partners SET name = ? WHERE id = ?', [
      name.trim(),
      req.params.id,
    ]);
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Partner not found.' });
    res.json({ id: Number(req.params.id), name: name.trim() });
  } catch (err) {
    next(err);
  }
});

router.post('/entries', async (req, res, next) => {
  try {
    const pool = getPool();
    const { partner_id, amount, entry_month, entry_date, note = '' } = req.body;
    const numAmount = Number(amount);

    if (!partner_id || !numAmount || numAmount <= 0) {
      return res.status(400).json({ error: 'Partner and positive amount are required.' });
    }

    const dateStr = entry_date || new Date().toISOString().slice(0, 10);
    const monthStr = entry_month || dateStr.slice(0, 7);

    const [result] = await pool.query(
      'INSERT INTO wallet_entries (partner_id, amount, entry_month, entry_date, note) VALUES (?, ?, ?, ?, ?)',
      [partner_id, numAmount, monthStr, dateStr, note.trim()]
    );

    const [[created]] = await pool.query(
      `SELECT w.*, p.name AS partner_name
       FROM wallet_entries w
       JOIN partners p ON p.id = w.partner_id
       WHERE w.id = ?`,
      [result.insertId]
    );
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.delete('/entries/:id', async (req, res, next) => {
  try {
    const pool = getPool();
    const [result] = await pool.query('DELETE FROM wallet_entries WHERE id = ?', [req.params.id]);
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Entry not found.' });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

export default router;
