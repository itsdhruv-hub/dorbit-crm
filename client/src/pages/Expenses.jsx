import { useEffect, useState } from 'react';
import { Plus, Edit3, Trash2, Receipt, CalendarDays, TrendingDown } from 'lucide-react';
import { api } from '../api/client';
import Modal from '../components/Modal';
import { currentMonthKey, formatCurrency, formatDate, todayDateKey } from '../utils/format';

const EXPENSE_CATEGORIES = [
  'Office & Rent',
  'Software & Hosting',
  'Salaries & Freelance',
  'Marketing & Ads',
  'Utilities & Internet',
  'Travel & Meetings',
  'General',
];

export default function Expenses() {
  const [expenses, setExpenses] = useState([]);
  const [summary, setSummary] = useState({});
  const [month, setMonth] = useState(currentMonthKey());
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pageError, setPageError] = useState('');

  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({
    title: '',
    category: 'General',
    amount: '',
    expense_date: todayDateKey(),
    note: '',
  });
  const [formError, setFormError] = useState('');

  const load = async () => {
    try {
      setPageError('');
      const res = await api.getExpenses({ month, category: categoryFilter });
      setExpenses(res.expenses || []);
      setSummary(res.summary || {});
    } catch (err) {
      setPageError(err.message || 'Failed to load expenses.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [month, categoryFilter]);

  const openAdd = () => {
    setFormError('');
    setForm({
      title: '',
      category: 'General',
      amount: '',
      expense_date: todayDateKey(),
      note: '',
    });
    setModal({ mode: 'add' });
  };

  const openEdit = (exp) => {
    setFormError('');
    setForm({
      title: exp.title,
      category: exp.category,
      amount: exp.amount,
      expense_date: exp.expense_date,
      note: exp.note || '',
    });
    setModal({ mode: 'edit', expense: exp });
  };

  const saveExpense = async (e) => {
    e.preventDefault();
    if (saving) return;
    setFormError('');
    setSaving(true);
    try {
      const payload = { ...form, amount: Number(form.amount) };
      if (modal.mode === 'add') {
        await api.createExpense(payload);
      } else {
        await api.updateExpense(modal.expense.id, payload);
      }
      setModal(null);
      await load();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const deleteExpense = async (exp) => {
    if (!window.confirm(`Delete expense "${exp.title}"?`)) return;
    try {
      setPageError('');
      await api.deleteExpense(exp.id);
      await load();
    } catch (err) {
      setPageError(err.message || 'Could not delete expense.');
    }
  };

  return (
    <div>
      {pageError && <div className="error-text">{pageError}</div>}
      <div className="stats-grid-3">
        <div className="card stat-card">
          <div>
            <div className="stat-label">Today&apos;s Expenses</div>
            <div className="stat-value">{formatCurrency(summary.today_total)}</div>
          </div>
          <div className="stat-icon" style={{ background: '#fee2e2', color: '#dc2626' }}>
            <Receipt size={20} />
          </div>
        </div>

        <div className="card stat-card">
          <div>
            <div className="stat-label">This Month&apos;s Expenses</div>
            <div className="stat-value">{formatCurrency(summary.month_total)}</div>
          </div>
          <div className="stat-icon" style={{ background: '#fef3c7', color: '#d97706' }}>
            <CalendarDays size={20} />
          </div>
        </div>

        <div className="card stat-card">
          <div>
            <div className="stat-label">This Year&apos;s Expenses</div>
            <div className="stat-value">{formatCurrency(summary.year_total)}</div>
            <div className="stat-sub">All-time: {formatCurrency(summary.all_time_total)}</div>
          </div>
          <div className="stat-icon" style={{ background: '#f1f5f9', color: '#475569' }}>
            <TrendingDown size={20} />
          </div>
        </div>
      </div>

      <div className="card panel">
        <div className="toolbar">
          <div className="toolbar-group">
            <input
              type="month"
              className="input"
              style={{ width: 'auto' }}
              value={month === 'All' ? '' : month}
              onChange={(e) => setMonth(e.target.value || 'All')}
            />
            {month !== 'All' && (
              <button className="btn btn-secondary btn-sm" onClick={() => setMonth('All')}>
                All Months
              </button>
            )}
            <select
              className="select compact"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="All">All Categories</option>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <button className="btn btn-primary" onClick={openAdd}>
            <Plus size={16} /> Add Expense
          </button>
        </div>

        {loading ? (
          <div className="empty-state">Loading expenses...</div>
        ) : expenses.length === 0 ? (
          <div className="empty-state">No company expenses recorded for this period.</div>
        ) : (
          <>
            <div className="table-wrap desktop-table">
              <table>
                <thead>
                  <tr>
                    <th>Title</th>
                    <th>Category</th>
                    <th>Date</th>
                    <th>Amount</th>
                    <th>Note</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {expenses.map((exp) => (
                    <tr key={exp.id}>
                      <td style={{ fontWeight: 600 }}>{exp.title}</td>
                      <td>
                        <span className="badge badge-slate">{exp.category}</span>
                      </td>
                      <td className="nowrap" style={{ color: '#64748b' }}>{formatDate(exp.expense_date)}</td>
                      <td className="nowrap" style={{ fontWeight: 700, color: '#dc2626' }}>
                        {formatCurrency(exp.amount)}
                      </td>
                      <td style={{ color: '#475569' }}>{exp.note || '—'}</td>
                      <td style={{ textAlign: 'right' }}>
                        <div className="table-actions">
                          <button
                            className="btn btn-secondary btn-sm"
                            onClick={() => openEdit(exp)}
                            title="Edit expense"
                          >
                            <Edit3 size={13} />
                          </button>
                          <button
                            className="btn btn-danger-ghost btn-sm"
                            onClick={() => deleteExpense(exp)}
                            title="Delete expense"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mobile-cards">
              {expenses.map((exp) => (
                <div key={exp.id} className="m-card">
                  <div className="m-card-head">
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 15 }}>{exp.title}</div>
                      <span className="badge badge-slate" style={{ marginTop: 4 }}>
                        {exp.category}
                      </span>
                    </div>
                    <div style={{ fontWeight: 700, fontSize: 16, color: '#dc2626' }}>
                      {formatCurrency(exp.amount)}
                    </div>
                  </div>
                  <div className="m-card-meta">
                    <div>Date: {formatDate(exp.expense_date)}</div>
                    {exp.note && <div>Note: {exp.note}</div>}
                  </div>
                  <div className="m-card-actions">
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => openEdit(exp)}
                    >
                      <Edit3 size={13} /> Edit
                    </button>
                    <button
                      className="btn btn-danger-ghost btn-sm"
                      style={{ flex: '0 0 auto' }}
                      onClick={() => deleteExpense(exp)}
                      aria-label="Delete expense"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {modal && (
        <Modal
          title={modal.mode === 'add' ? 'Add Company Expense' : 'Edit Expense'}
          onClose={() => setModal(null)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setModal(null)}>
                Cancel
              </button>
              <button className="btn btn-primary" form="expense-form" type="submit" disabled={saving}>
                {saving ? 'Saving...' : 'Save Expense'}
              </button>
            </>
          }
        >
          {formError && <div className="error-text">{formError}</div>}
          <form id="expense-form" onSubmit={saveExpense}>
            <div className="form-field">
              <label className="form-label">Expense Title *</label>
              <input
                className="input"
                required
                placeholder="e.g. Office Wi-Fi, Adobe Subscription"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </div>
            <div className="form-grid" style={{ marginBottom: 14 }}>
              <div className="form-field">
                <label className="form-label">Category</label>
                <select
                  className="select"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                >
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-field">
                <label className="form-label">Amount (₹) *</label>
                <input
                  className="input"
                  type="number"
                  min="1"
                  step="0.01"
                  required
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                />
              </div>
            </div>
            <div className="form-field">
              <label className="form-label">Date *</label>
              <input
                className="input"
                type="date"
                required
                value={form.expense_date}
                onChange={(e) => setForm({ ...form, expense_date: e.target.value })}
              />
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label className="form-label">Note</label>
              <input
                className="input"
                placeholder="Optional details..."
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
              />
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
