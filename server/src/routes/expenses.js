import { Router } from 'express';
import { getPool } from '../db.js';

const router = Router();

router.get('/', async (req, res, next) => {
  try {
    const pool = getPool();
    const { month, category } = req.query;

    let sql = 'SELECT * FROM expenses WHERE 1=1';
    const params = [];

    if (month && month !== 'All') {
      sql += " AND DATE_FORMAT(expense_date, '%Y-%m') = ?";
      params.push(month);
    }
    if (category && category !== 'All') {
      sql += ' AND category = ?';
      params.push(category);
    }

    sql += ' ORDER BY expense_date DESC, id DESC';
    const [rows] = await pool.query(sql, params);

    const [[summary]] = await pool.query(`
      SELECT
        COALESCE(SUM(CASE WHEN expense_date = CURDATE() THEN amount ELSE 0 END), 0) AS today_total,
        COALESCE(SUM(CASE WHEN YEAR(expense_date) = YEAR(CURDATE()) AND MONTH(expense_date) = MONTH(CURDATE()) THEN amount ELSE 0 END), 0) AS month_total,
        COALESCE(SUM(CASE WHEN YEAR(expense_date) = YEAR(CURDATE()) THEN amount ELSE 0 END), 0) AS year_total,
        COALESCE(SUM(amount), 0) AS all_time_total
      FROM expenses
    `);

    res.json({ expenses: rows, summary });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const pool = getPool();
    const { title, category = 'General', amount, expense_date, note = '' } = req.body;
    const numAmount = Number(amount);

    if (!title?.trim() || !numAmount || numAmount <= 0) {
      return res.status(400).json({ error: 'Expense title and positive amount are required.' });
    }

    const dateStr = expense_date || new Date().toISOString().slice(0, 10);
    const [result] = await pool.query(
      'INSERT INTO expenses (title, category, amount, expense_date, note) VALUES (?, ?, ?, ?, ?)',
      [title.trim(), category.trim() || 'General', numAmount, dateStr, note.trim()]
    );

    const [[created]] = await pool.query('SELECT * FROM expenses WHERE id = ?', [result.insertId]);
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const pool = getPool();
    const { title, category = 'General', amount, expense_date, note = '' } = req.body;
    const numAmount = Number(amount);

    if (!title?.trim() || !numAmount || numAmount <= 0) {
      return res.status(400).json({ error: 'Expense title and positive amount are required.' });
    }

    await pool.query(
      'UPDATE expenses SET title = ?, category = ?, amount = ?, expense_date = ?, note = ? WHERE id = ?',
      [title.trim(), category.trim() || 'General', numAmount, expense_date, note.trim(), req.params.id]
    );
    const [[updated]] = await pool.query('SELECT * FROM expenses WHERE id = ?', [req.params.id]);
    if (!updated) return res.status(404).json({ error: 'Expense not found.' });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const pool = getPool();
    const [result] = await pool.query('DELETE FROM expenses WHERE id = ?', [req.params.id]);
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Expense not found.' });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

export default router;
