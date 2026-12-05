import { Router } from 'express';
import { getPool } from '../db.js';

const router = Router();

router.get('/', async (req, res, next) => {
  try {
    const pool = getPool();
    const year = Number(req.query.year) || new Date().getFullYear();

    const [[earnings]] = await pool.query(`
      SELECT
        COALESCE(SUM(CASE WHEN issue_date = CURDATE() THEN total_amount ELSE 0 END), 0) AS today,
        COALESCE(SUM(CASE WHEN YEAR(issue_date) = YEAR(CURDATE()) AND MONTH(issue_date) = MONTH(CURDATE()) THEN total_amount ELSE 0 END), 0) AS this_month,
        COALESCE(SUM(CASE WHEN YEAR(issue_date) = YEAR(CURDATE()) THEN total_amount ELSE 0 END), 0) AS this_year,
        COALESCE(SUM(total_amount), 0) AS total
      FROM invoices
    `);

    const [[expenses]] = await pool.query(`
      SELECT
        COALESCE(SUM(CASE WHEN expense_date = CURDATE() THEN amount ELSE 0 END), 0) AS today,
        COALESCE(SUM(CASE WHEN YEAR(expense_date) = YEAR(CURDATE()) AND MONTH(expense_date) = MONTH(CURDATE()) THEN amount ELSE 0 END), 0) AS this_month,
        COALESCE(SUM(CASE WHEN YEAR(expense_date) = YEAR(CURDATE()) THEN amount ELSE 0 END), 0) AS this_year,
        COALESCE(SUM(amount), 0) AS total
      FROM expenses
    `);

    const [monthlyEarnings] = await pool.query(
      `SELECT MONTH(issue_date) AS m, COALESCE(SUM(total_amount), 0) AS total
       FROM invoices
       WHERE YEAR(issue_date) = ?
       GROUP BY MONTH(issue_date)`,
      [year]
    );

    const [monthlyExpenses] = await pool.query(
      `SELECT MONTH(expense_date) AS m, COALESCE(SUM(amount), 0) AS total
       FROM expenses
       WHERE YEAR(expense_date) = ?
       GROUP BY MONTH(expense_date)`,
      [year]
    );

    const monthLabels = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const earnMap = new Map(monthlyEarnings.map((r) => [Number(r.m), Number(r.total)]));
    const expMap = new Map(monthlyExpenses.map((r) => [Number(r.m), Number(r.total)]));

    const monthly_series = monthLabels.map((label, idx) => ({
      month: idx + 1,
      label,
      earnings: earnMap.get(idx + 1) || 0,
      expenses: expMap.get(idx + 1) || 0,
    }));

    const [due_followups] = await pool.query(`
      SELECT id, name, phone, email, follow_up_at, follow_up_note
      FROM leads
      WHERE follow_up_at IS NOT NULL
        AND follow_up_at <= NOW()
        AND status IN ('New', 'Follow-up')
      ORDER BY follow_up_at ASC
    `);

    const [[leadCounts]] = await pool.query(
      "SELECT COUNT(*) AS total_leads, SUM(CASE WHEN status IN ('New','Follow-up') THEN 1 ELSE 0 END) AS open_leads FROM leads"
    );
    const [[customerCounts]] = await pool.query('SELECT COUNT(*) AS total_customers FROM customers');
    const [[projectCounts]] = await pool.query(
      "SELECT SUM(CASE WHEN stage != 'Completed' THEN 1 ELSE 0 END) AS active_projects, SUM(CASE WHEN stage = 'Completed' THEN 1 ELSE 0 END) AS completed_projects FROM projects"
    );
    const [[walletTotals]] = await pool.query('SELECT COALESCE(SUM(amount), 0) AS wallet_total FROM wallet_entries');

    const [recent_invoices] = await pool.query(`
      SELECT i.id, i.invoice_number, i.customer_name, i.issue_date, i.total_amount, i.status, p.title AS project_title
      FROM invoices i
      LEFT JOIN projects p ON p.id = i.project_id
      ORDER BY i.issue_date DESC, i.id DESC
      LIMIT 5
    `);

    const [active_projects] = await pool.query(`
      SELECT p.id, p.title, p.stage, p.start_date, c.name AS customer_name
      FROM projects p
      JOIN customers c ON c.id = p.customer_id
      WHERE p.stage != 'Completed'
      ORDER BY p.updated_at DESC
      LIMIT 5
    `);

    res.json({
      year,
      earnings,
      expenses,
      monthly_series,
      due_followups,
      counts: {
        total_leads: Number(leadCounts.total_leads || 0),
        open_leads: Number(leadCounts.open_leads || 0),
        due_followups: due_followups.length,
        total_customers: Number(customerCounts.total_customers || 0),
        active_projects: Number(projectCounts.active_projects || 0),
        completed_projects: Number(projectCounts.completed_projects || 0),
        wallet_total: Number(walletTotals.wallet_total || 0),
      },
      recent_invoices,
      active_projects,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
