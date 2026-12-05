import { Router } from 'express';
import { getPool } from '../db.js';

const router = Router();

function parseServices(rawServices, fallbackCategoryName) {
  if (rawServices) {
    try {
      const parsed = JSON.parse(rawServices);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch {
      // ignore malformed json
    }
  }
  return fallbackCategoryName ? [fallbackCategoryName] : [];
}

function formatCustomer(row) {
  if (!row) return row;
  return {
    ...row,
    services: parseServices(row.services, row.category_name),
  };
}

router.get('/categories', async (req, res, next) => {
  try {
    const pool = getPool();
    const [rows] = await pool.query(
      `SELECT cat.*, COUNT(c.id) AS customer_count
       FROM customer_categories cat
       LEFT JOIN customers c ON c.category_id = cat.id OR c.services LIKE CONCAT('%"', cat.name, '"%')
       GROUP BY cat.id
       ORDER BY cat.name ASC`
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

router.post('/categories', async (req, res, next) => {
  try {
    const pool = getPool();
    const { name, color = '#0EA5E9' } = req.body;
    if (!name?.trim()) {
      return res.status(400).json({ error: 'Category name is required.' });
    }
    const [result] = await pool.query(
      'INSERT INTO customer_categories (name, color) VALUES (?, ?)',
      [name.trim(), color]
    );
    const [[created]] = await pool.query('SELECT * FROM customer_categories WHERE id = ?', [
      result.insertId,
    ]);
    res.status(201).json({ ...created, customer_count: 0 });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Category already exists.' });
    }
    next(err);
  }
});

router.delete('/categories/:id', async (req, res, next) => {
  try {
    const pool = getPool();
    const [result] = await pool.query('DELETE FROM customer_categories WHERE id = ?', [
      req.params.id,
    ]);
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Category not found.' });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

router.get('/', async (req, res, next) => {
  try {
    const pool = getPool();
    const { category_id, search } = req.query;
    let sql = `
      SELECT
        c.*,
        cat.name AS category_name,
        cat.color AS category_color,
        COUNT(p.id) AS project_count,
        (SELECT p2.id FROM projects p2 WHERE p2.customer_id = c.id ORDER BY p2.id DESC LIMIT 1) AS latest_project_id
      FROM customers c
      LEFT JOIN customer_categories cat ON cat.id = c.category_id
      LEFT JOIN projects p ON p.customer_id = c.id
      WHERE 1=1
    `;
    const params = [];

    if (category_id && category_id !== 'All') {
      const [[catRow]] = await pool.query('SELECT name FROM customer_categories WHERE id = ?', [
        category_id,
      ]);
      if (catRow) {
        sql += ' AND (c.category_id = ? OR c.services LIKE ?)';
        params.push(category_id, `%"${catRow.name}"%`);
      } else {
        sql += ' AND c.category_id = ?';
        params.push(category_id);
      }
    }
    if (search && search.trim()) {
      const term = `%${search.trim()}%`;
      sql += ' AND (c.name LIKE ? OR c.phone LIKE ? OR c.email LIKE ?)';
      params.push(term, term, term);
    }

    sql += ' GROUP BY c.id ORDER BY c.created_at DESC';
    const [rows] = await pool.query(sql, params);
    res.json(rows.map(formatCustomer));
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const pool = getPool();
    const { name, phone, email = '', category_id = null, services = [] } = req.body;
    if (!name?.trim() || !phone?.trim()) {
      return res.status(400).json({ error: 'Customer name and phone are required.' });
    }

    const cleanServices = Array.isArray(services) ? services.filter(Boolean) : [];
    const servicesJson = cleanServices.length ? JSON.stringify(cleanServices) : null;

    const [result] = await pool.query(
      'INSERT INTO customers (name, phone, email, category_id, services) VALUES (?, ?, ?, ?, ?)',
      [name.trim(), phone.trim(), email.trim(), category_id || null, servicesJson]
    );
    const [[created]] = await pool.query(
      `SELECT c.*, cat.name AS category_name, cat.color AS category_color, 0 AS project_count, NULL AS latest_project_id
       FROM customers c
       LEFT JOIN customer_categories cat ON cat.id = c.category_id
       WHERE c.id = ?`,
      [result.insertId]
    );
    res.status(201).json(formatCustomer(created));
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const pool = getPool();
    const { name, phone, email = '', category_id = null, services = [] } = req.body;
    if (!name?.trim() || !phone?.trim()) {
      return res.status(400).json({ error: 'Customer name and phone are required.' });
    }

    const cleanServices = Array.isArray(services) ? services.filter(Boolean) : [];
    const servicesJson = cleanServices.length ? JSON.stringify(cleanServices) : null;

    await pool.query(
      'UPDATE customers SET name = ?, phone = ?, email = ?, category_id = ?, services = ? WHERE id = ?',
      [name.trim(), phone.trim(), email.trim(), category_id || null, servicesJson, req.params.id]
    );
    const [[updated]] = await pool.query(
      `SELECT c.*, cat.name AS category_name, cat.color AS category_color,
       (SELECT COUNT(*) FROM projects p WHERE p.customer_id = c.id) AS project_count,
       (SELECT p2.id FROM projects p2 WHERE p2.customer_id = c.id ORDER BY p2.id DESC LIMIT 1) AS latest_project_id
       FROM customers c
       LEFT JOIN customer_categories cat ON cat.id = c.category_id
       WHERE c.id = ?`,
      [req.params.id]
    );
    if (!updated) return res.status(404).json({ error: 'Customer not found.' });
    res.json(formatCustomer(updated));
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const pool = getPool();
    const [result] = await pool.query('DELETE FROM customers WHERE id = ?', [req.params.id]);
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Customer not found.' });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

export default router;
