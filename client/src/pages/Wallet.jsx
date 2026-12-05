import { useEffect, useState } from 'react';
import { Plus, Edit3, Trash2, Wallet as WalletIcon, Check } from 'lucide-react';
import { api } from '../api/client';
import Modal from '../components/Modal';
import { currentMonthKey, formatCurrency, formatDate, todayDateKey } from '../utils/format';

export default function Wallet() {
  const [data, setData] = useState({ partners: [], entries: [], totals: {} });
  const [month, setMonth] = useState(currentMonthKey());
  const [partnerFilter, setPartnerFilter] = useState('All');
  const [loading, setLoading] = useState(true);

  const [editingPartnerId, setEditingPartnerId] = useState(null);
  const [partnerNameInput, setPartnerNameInput] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    partner_id: '',
    amount: '',
    entry_month: currentMonthKey(),
    entry_date: todayDateKey(),
    note: '',
  });
  const [formError, setFormError] = useState('');

  const load = async () => {
    try {
      const res = await api.getWallet({ month, partner_id: partnerFilter });
      setData(res);
      if (!form.partner_id && res.partners?.[0]) {
        setForm((f) => ({ ...f, partner_id: String(res.partners[0].id) }));
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [month, partnerFilter]);

  const startRename = (p) => {
    setEditingPartnerId(p.id);
    setPartnerNameInput(p.name);
  };

  const saveRename = async (id) => {
    if (!partnerNameInput.trim()) return;
    await api.renamePartner(id, partnerNameInput.trim());
    setEditingPartnerId(null);
    await load();
  };

  const openAdd = () => {
    setFormError('');
    setForm({
      partner_id: data.partners?.[0]?.id ? String(data.partners[0].id) : '',
      amount: '',
      entry_month: month === 'All' ? currentMonthKey() : month,
      entry_date: todayDateKey(),
      note: '',
    });
    setModalOpen(true);
  };

  const submitEntry = async (e) => {
    e.preventDefault();
    setFormError('');
    try {
      await api.addWalletEntry({
        ...form,
        partner_id: Number(form.partner_id),
        amount: Number(form.amount),
      });
      setModalOpen(false);
      await load();
    } catch (err) {
      setFormError(err.message);
    }
  };

  const deleteEntry = async (id) => {
    if (!window.confirm('Delete this wallet entry?')) return;
    await api.deleteWalletEntry(id);
    await load();
  };

  return (
    <div>
      {/* 3 Partners Summary Cards */}
      <div className="stats-grid-3">
        {data.partners.map((p) => (
          <div key={p.id} className="card stat-card">
            <div style={{ flex: 1 }}>
              {editingPartnerId === p.id ? (
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <input
                    className="input"
                    style={{ padding: '5px 8px', fontSize: 13 }}
                    value={partnerNameInput}
                    onChange={(e) => setPartnerNameInput(e.target.value)}
                    autoFocus
                  />
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={() => saveRename(p.id)}
                    title="Save partner name"
                  >
                    <Check size={14} />
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span className="stat-label" style={{ fontWeight: 600, color: '#0f172a' }}>
                    {p.name}
                  </span>
                  <button
                    className="btn-danger-ghost"
                    style={{ padding: 3 }}
                    onClick={() => startRename(p)}
                    title="Edit partner name"
                  >
                    <Edit3 size={13} />
                  </button>
                </div>
              )}

              <div className="stat-value">
                {formatCurrency(month === 'All' ? p.total_added : p.month_added)}
              </div>
              <div className="stat-sub">
                {month === 'All'
                  ? 'All-time added'
                  : `${month} added · Total: ${formatCurrency(p.total_added)}`}
              </div>
            </div>
            <div className="stat-icon" style={{ background: '#e0f2fe', color: '#0284c7' }}>
              <WalletIcon size={20} />
            </div>
          </div>
        ))}
      </div>

      {/* Entries Table */}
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
                Show All Months
              </button>
            )}
            <select
              className="select compact"
              value={partnerFilter}
              onChange={(e) => setPartnerFilter(e.target.value)}
            >
              <option value="All">All 3 Partners</option>
              {data.partners.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="toolbar-group">
            <span style={{ fontSize: 13.5, color: '#475569', fontWeight: 600 }}>
              Total Wallet: {formatCurrency(data.totals?.total_wallet)}
            </span>
            <button className="btn btn-primary" onClick={openAdd}>
              <Plus size={16} /> Add Money to Wallet
            </button>
          </div>
        </div>

        {loading ? (
          <div className="empty-state">Loading wallet entries...</div>
        ) : data.entries.length === 0 ? (
          <div className="empty-state">
            No wallet entries for this filter. Click &ldquo;Add Money to Wallet&rdquo; to record a partner deposit.
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Partner Name</th>
                  <th>Month</th>
                  <th>Date</th>
                  <th>Amount Added</th>
                  <th>Note</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.entries.map((entry) => (
                  <tr key={entry.id}>
                    <td style={{ fontWeight: 600 }}>{entry.partner_name}</td>
                    <td>
                      <span className="badge badge-blue">{entry.entry_month}</span>
                    </td>
                    <td style={{ color: '#64748b' }}>{formatDate(entry.entry_date)}</td>
                    <td style={{ fontWeight: 700, color: '#059669' }}>
                      + {formatCurrency(entry.amount)}
                    </td>
                    <td style={{ color: '#475569' }}>{entry.note || '—'}</td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        className="btn btn-danger-ghost btn-sm"
                        onClick={() => deleteEntry(entry.id)}
                        title="Delete entry"
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalOpen && (
        <Modal
          title="Add Partner Wallet Money"
          onClose={() => setModalOpen(false)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setModalOpen(false)}>
                Cancel
              </button>
              <button className="btn btn-primary" form="wallet-form" type="submit">
                Save Entry
              </button>
            </>
          }
        >
          {formError && <div className="error-text">{formError}</div>}
          <form id="wallet-form" onSubmit={submitEntry}>
            <div className="form-field">
              <label className="form-label">Partner *</label>
              <select
                className="select"
                required
                value={form.partner_id}
                onChange={(e) => setForm({ ...form, partner_id: e.target.value })}
              >
                {data.partners.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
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
                placeholder="e.g. 25000"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
              />
            </div>
            <div className="form-grid" style={{ marginBottom: 14 }}>
              <div className="form-field">
                <label className="form-label">Month *</label>
                <input
                  className="input"
                  type="month"
                  required
                  value={form.entry_month}
                  onChange={(e) => setForm({ ...form, entry_month: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label className="form-label">Date *</label>
                <input
                  className="input"
                  type="date"
                  required
                  value={form.entry_date}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      entry_date: e.target.value,
                      entry_month: e.target.value ? e.target.value.slice(0, 7) : form.entry_month,
                    })
                  }
                />
              </div>
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label className="form-label">Note</label>
              <input
                className="input"
                placeholder="e.g. Monthly capital contribution"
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
