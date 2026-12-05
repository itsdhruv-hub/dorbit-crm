import { Router } from 'express';
import { getPool } from '../db.js';

const router = Router();

const VALID_STAGES = ['Planning', 'Design', 'Development', 'Review', 'Completed'];

function parseServices(raw, fallbackRaw) {
  for (const candidate of [raw, fallbackRaw]) {
    if (candidate) {
      try {
        const parsed = JSON.parse(candidate);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch {
        // ignore
      }
    }
  }
  return [];
}

function formatProject(row) {
  if (!row) return row;
  const services = parseServices(row.services, row.customer_services);
  return {
    ...row,
    services: services.length ? services : row.category_name ? [row.category_name] : [],
  };
}

const BASE_SELECT = `
  SELECT
    p.*,
    c.name AS customer_name,
    c.phone AS customer_phone,
    c.email AS customer_email,
    c.services AS customer_services,
    cat.name AS category_name,
    cat.color AS category_color,
    (SELECT i.id FROM invoices i WHERE i.project_id = p.id ORDER BY i.id DESC LIMIT 1) AS latest_invoice_id,
    (SELECT i.invoice_number FROM invoices i WHERE i.project_id = p.id ORDER BY i.id DESC LIMIT 1) AS latest_invoice_number
  FROM projects p
  JOIN customers c ON c.id = p.customer_id
  LEFT JOIN customer_categories cat ON cat.id = c.category_id
`;

router.get('/', async (req, res, next) => {
  try {
    const pool = getPool();
    const { stage, search, customer_id } = req.query;

    let sql = `${BASE_SELECT} WHERE 1=1`;
    const params = [];

    if (stage && stage !== 'All') {
      sql += ' AND p.stage = ?';
      params.push(stage);
    }
    if (customer_id) {
      sql += ' AND p.customer_id = ?';
      params.push(customer_id);
    }
    if (search && search.trim()) {
      const term = `%${search.trim()}%`;
      sql += ' AND (p.title LIKE ? OR c.name LIKE ?)';
      params.push(term, term);
    }

    sql += ' ORDER BY p.updated_at DESC, p.id DESC';
    const [rows] = await pool.query(sql, params);
    res.json(rows.map(formatProject));
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const pool = getPool();
    const [[project]] = await pool.query(`${BASE_SELECT} WHERE p.id = ?`, [req.params.id]);
    if (!project) return res.status(404).json({ error: 'Project not found.' });

    const [invoices] = await pool.query(
      'SELECT * FROM invoices WHERE project_id = ? ORDER BY issue_date DESC, id DESC',
      [project.id]
    );

    res.json({ ...formatProject(project), invoices });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const pool = getPool();
    const {
      title,
      customer_id,
      stage = 'Planning',
      services = [],
      total_amount = 0,
      advance_amount = 0,
      advance_date = null,
      advance_note = '',
      start_date = null,
      notes = '',
    } = req.body;

    if (!title?.trim() || !customer_id) {
      return res.status(400).json({ error: 'Project title and customer are required.' });
    }
    const safeStage = VALID_STAGES.includes(stage) ? stage : 'Planning';
    const cleanServices = Array.isArray(services) ? services.filter(Boolean) : [];
    const servicesJson = cleanServices.length ? JSON.stringify(cleanServices) : null;
    const adv = Math.max(0, Number(advance_amount) || 0);
    const tot = Math.max(0, Number(total_amount) || 0);

    const [result] = await pool.query(
      `INSERT INTO projects
        (title, customer_id, stage, services, total_amount, advance_amount, advance_date, advance_note, start_date, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        title.trim(),
        customer_id,
        safeStage,
        servicesJson,
        tot,
        adv,
        advance_date || (adv > 0 ? new Date().toISOString().slice(0, 10) : null),
        (advance_note || '').trim(),
        start_date || new Date().toISOString().slice(0, 10),
        (notes || '').trim(),
      ]
    );

    const [[created]] = await pool.query(`${BASE_SELECT} WHERE p.id = ?`, [result.insertId]);
    res.status(201).json(formatProject(created));
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/stage', async (req, res, next) => {
  try {
    const pool = getPool();
    const { stage } = req.body;
    if (!VALID_STAGES.includes(stage)) {
      return res.status(400).json({ error: 'Invalid project stage.' });
    }
    const [result] = await pool.query('UPDATE projects SET stage = ? WHERE id = ?', [
      stage,
      req.params.id,
    ]);
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Project not found.' });

    const [[updated]] = await pool.query(`${BASE_SELECT} WHERE p.id = ?`, [req.params.id]);
    res.json(formatProject(updated));
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const pool = getPool();
    const {
      title,
      customer_id,
      stage,
      services = [],
      total_amount = 0,
      advance_amount = 0,
      advance_date = null,
      advance_note = '',
      start_date = null,
      notes = '',
    } = req.body;

    if (!title?.trim() || !customer_id) {
      return res.status(400).json({ error: 'Project title and customer are required.' });
    }

    const safeStage = VALID_STAGES.includes(stage) ? stage : 'Planning';
    const cleanServices = Array.isArray(services) ? services.filter(Boolean) : [];
    const servicesJson = cleanServices.length ? JSON.stringify(cleanServices) : null;
    const adv = Math.max(0, Number(advance_amount) || 0);
    const tot = Math.max(0, Number(total_amount) || 0);

    await pool.query(
      `UPDATE projects
       SET title = ?, customer_id = ?, stage = ?, services = ?, total_amount = ?, advance_amount = ?, advance_date = ?, advance_note = ?, start_date = ?, notes = ?
       WHERE id = ?`,
      [
        title.trim(),
        customer_id,
        safeStage,
        servicesJson,
        tot,
        adv,
        advance_date || null,
        (advance_note || '').trim(),
        start_date || null,
        (notes || '').trim(),
        req.params.id,
      ]
    );

    const [[updated]] = await pool.query(`${BASE_SELECT} WHERE p.id = ?`, [req.params.id]);
    if (!updated) return res.status(404).json({ error: 'Project not found.' });
    res.json(formatProject(updated));
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const pool = getPool();
    const [result] = await pool.query('DELETE FROM projects WHERE id = ?', [req.params.id]);
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Project not found.' });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

export default router;
