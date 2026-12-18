import { useEffect, useState } from 'react';
import {
  Plus,
  Search,
  Phone,
  Clock,
  CheckCircle2,
  Trash2,
  Edit3,
  BellRing,
  XCircle,
  RotateCcw,
} from 'lucide-react';
import { api } from '../api/client';
import Modal from '../components/Modal';
import {
  formatDateTime,
  isFollowUpDueLocal,
  toDateTimeLocalInput,
} from '../utils/format';

const STATUS_BADGE = {
  New: 'badge-blue',
  'Follow-up': 'badge-amber',
  Closed: 'badge-slate',
};

function quickDateTimeAfter(hours) {
  const d = new Date(Date.now() + hours * 3600 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function quickTomorrowAt11() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T11:00`;
}

export default function Leads({ onRefreshDue }) {
  const [leads, setLeads] = useState([]);
  const [categories, setCategories] = useState([]);
  const [statusFilter, setStatusFilter] = useState('All');
  const [dateFilter, setDateFilter] = useState('');
  const [monthFilter, setMonthFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pageError, setPageError] = useState('');
  const [tick, setTick] = useState(0);

  // Add/Edit Lead modal
  const [leadModal, setLeadModal] = useState(null);
  const [leadForm, setLeadForm] = useState({ name: '', phone: '', email: '', note: '' });
  const [formError, setFormError] = useState('');

  // Follow-up modal
  const [followModal, setFollowModal] = useState(null);
  const [followAt, setFollowAt] = useState('');
  const [followNote, setFollowNote] = useState('');

  // Convert ("Deal Done") modal
  const [convertModal, setConvertModal] = useState(null);
  const [selectedServices, setSelectedServices] = useState([]);
  const [createProject, setCreateProject] = useState(true);
  const [projectTitle, setProjectTitle] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [advanceAmount, setAdvanceAmount] = useState('');

  const load = async () => {
    try {
      setPageError('');
      const params = { status: statusFilter, search };
      if (dateFilter) params.date = dateFilter;
      else if (monthFilter) params.month = monthFilter;

      const [leadRows, catRows] = await Promise.all([
        api.getLeads(params),
        api.getCategories(),
      ]);
      setLeads(leadRows);
      setCategories(catRows);
      const dueCount = leadRows.filter((l) => l.is_followup_due || isFollowUpDueLocal(l)).length;
      onRefreshDue?.(dueCount);
    } catch (err) {
      setPageError(err.message || 'Failed to load leads.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [statusFilter, search, dateFilter, monthFilter]);

  useEffect(() => {
    const id = setInterval(() => {
      setTick((t) => t + 1);
    }, 30000);
    return () => clearInterval(id);
  }, []);

  const dueLeads = leads.filter((l) => Boolean(l.is_followup_due) || isFollowUpDueLocal(l));

  useEffect(() => {
    onRefreshDue?.(dueLeads.length);
  }, [tick, leads.length]);

  const openAddLead = () => {
    setFormError('');
    setLeadForm({ name: '', phone: '', email: '', note: '' });
    setLeadModal({ mode: 'add' });
  };

  const openEditLead = (lead) => {
    setFormError('');
    setLeadForm({
      name: lead.name,
      phone: lead.phone,
      email: lead.email || '',
      note: lead.note || '',
    });
    setLeadModal({ mode: 'edit', lead });
  };

  const saveLead = async (e) => {
    e.preventDefault();
    if (saving) return;
    setFormError('');
    setSaving(true);
    try {
      if (leadModal.mode === 'add') {
        await api.createLead(leadForm);
      } else {
        await api.updateLead(leadModal.lead.id, leadForm);
      }
      setLeadModal(null);
      await load();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const openFollowUp = (lead) => {
    setFormError('');
    setFollowAt(toDateTimeLocalInput(lead.follow_up_at) || quickDateTimeAfter(2));
    setFollowNote(lead.follow_up_note || '');
    setFollowModal(lead);
  };

  const saveFollowUp = async (e) => {
    e.preventDefault();
    if (saving) return;
    setFormError('');
    setSaving(true);
    try {
      await api.scheduleFollowUp(followModal.id, {
        follow_up_at: followAt,
        follow_up_note: followNote,
      });
      setFollowModal(null);
      await load();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const clearFollowUp = async (leadId) => {
    if (saving) return;
    setSaving(true);
    try {
      await api.scheduleFollowUp(leadId, { clear: true });
      setFollowModal(null);
      await load();
    } catch (err) {
      setPageError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const openConvert = (lead) => {
    setFormError('');
    setSelectedServices(categories[0]?.name ? [categories[0].name] : []);
    setCreateProject(true);
    setProjectTitle(`${lead.name} Project`);
    setTotalAmount('');
    setAdvanceAmount('');
    setConvertModal(lead);
  };

  const toggleService = (catName) => {
    setSelectedServices((prev) =>
      prev.includes(catName) ? prev.filter((s) => s !== catName) : [...prev, catName]
    );
  };

  const confirmConvert = async (e) => {
    e.preventDefault();
    if (saving) return;
    setFormError('');
    if (selectedServices.length === 0) {
      setFormError('Please select at least one service/category.');
      return;
    }
    const primaryCat = categories.find((c) => c.name === selectedServices[0]);
    setSaving(true);
    try {
      await api.convertLead(convertModal.id, {
        category_id: primaryCat?.id || null,
        services: selectedServices,
        create_project: createProject,
        project_title: projectTitle,
        total_amount: Number(totalAmount) || 0,
        advance_amount: Number(advanceAmount) || 0,
      });
      setConvertModal(null);
      await load();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (lead) => {
    if (!window.confirm(`Delete lead "${lead.name}"?`)) return;
    try {
      setPageError('');
      await api.deleteLead(lead.id);
      await load();
    } catch (err) {
      setPageError(err.message || 'Could not delete lead.');
    }
  };

  const clearDateFilters = () => {
    setDateFilter('');
    setMonthFilter('');
    setStatusFilter('All');
    setSearch('');
  };

  return (
    <div>
      {dueLeads.length > 0 && (
        <div className="due-banner">
          <div className="due-banner-head">
            <BellRing size={17} />
            <span>
              Follow-up Time Done! Call {dueLeads.length} Client
              {dueLeads.length > 1 ? 's' : ''} Now
            </span>
          </div>
          <div className="due-items">
            {dueLeads.map((lead) => (
              <div key={lead.id} className="due-item">
                <div>
                  <strong>{lead.name}</strong>{' '}
                  <span className="badge badge-red" style={{ marginLeft: 6 }}>
                    Due: {formatDateTime(lead.follow_up_at)}
                  </span>
                  {lead.follow_up_note && (
                    <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 3 }}>
                      {lead.follow_up_note}
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <a href={`tel:${lead.phone}`} className="btn btn-secondary btn-sm">
                    <Phone size={13} /> {lead.phone}
                  </a>
                  <button className="btn btn-warning btn-sm" onClick={() => openFollowUp(lead)}>
                    <Clock size={13} /> Reschedule
                  </button>
                  <button className="btn btn-success btn-sm" onClick={() => openConvert(lead)}>
                    <CheckCircle2 size={13} /> Deal Done
                  </button>
                  <button
                    className="btn btn-secondary btn-sm"
                    onClick={() => clearFollowUp(lead.id)}
                    title="Clear follow-up reminder"
                  >
                    <XCircle size={13} /> Clear
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {pageError && <div className="error-text">{pageError}</div>}
      <div className="card panel">
        <div className="toolbar">
          <div className="toolbar-group">
            <div className="search-box">
              <Search size={15} />
              <input
                className="input"
                placeholder="Search name, phone, email..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <select
              className="select compact"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="All">All Active Leads</option>
              <option value="New">New</option>
              <option value="Follow-up">Follow-up</option>
              <option value="Closed">Closed</option>
            </select>

            <input
              type="date"
              className="input"
              style={{ width: 'auto' }}
              title="Filter by specific Day"
              value={dateFilter}
              onChange={(e) => {
                setDateFilter(e.target.value);
                if (e.target.value) setMonthFilter('');
              }}
            />

            <input
              type="month"
              className="input"
              style={{ width: 'auto' }}
              title="Filter by Month"
              value={monthFilter}
              onChange={(e) => {
                setMonthFilter(e.target.value);
                if (e.target.value) setDateFilter('');
              }}
            />

            {(dateFilter || monthFilter || statusFilter !== 'All' || search) && (
              <button
                className="btn btn-secondary btn-sm"
                onClick={clearDateFilters}
                title="Reset all filters"
              >
                <RotateCcw size={13} /> Reset
              </button>
            )}
          </div>

          <button className="btn btn-primary" onClick={openAddLead}>
            <Plus size={16} /> Add Lead
          </button>
        </div>

        {loading ? (
          <div className="empty-state">Loading leads...</div>
        ) : leads.length === 0 ? (
          <div className="empty-state">
            No active leads match this filter. Converted leads move automatically to the Customers page.
          </div>
        ) : (
          <>
            <div className="table-wrap desktop-table">
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Phone</th>
                    <th>Email</th>
                    <th>Added Date</th>
                    <th>Status</th>
                    <th>Follow-up</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {leads.map((lead) => {
                    const isDue = Boolean(lead.is_followup_due) || isFollowUpDueLocal(lead);
                    return (
                      <tr key={lead.id} className={isDue ? 'row-due' : ''}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{lead.name}</div>
                          {lead.note && (
                            <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
                              {lead.note}
                            </div>
                          )}
                        </td>
                        <td>
                          <a href={`tel:${lead.phone}`} className="phone-link">
                            {lead.phone}
                          </a>
                        </td>
                        <td style={{ color: '#475569' }}>{lead.email || '—'}</td>
                        <td style={{ color: '#64748b', fontSize: 12.5, whiteSpace: 'nowrap' }}>
                          {formatDateTime(lead.created_at)}
                        </td>
                        <td>
                          <span className={`badge ${STATUS_BADGE[lead.status] || 'badge-slate'}`}>
                            {lead.status}
                          </span>
                        </td>
                        <td>
                          {lead.follow_up_at ? (
                            <div>
                              <span className={`badge ${isDue ? 'badge-red' : 'badge-amber'}`}>
                                <Clock size={12} />
                                {isDue ? 'Call Now (Time Done)' : formatDateTime(lead.follow_up_at)}
                              </span>
                              {lead.follow_up_note && (
                                <div style={{ fontSize: 12, color: '#64748b', marginTop: 3 }}>
                                  {lead.follow_up_note}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span style={{ color: '#94a3b8' }}>—</span>
                          )}
                        </td>
                        <td>
                          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, flexWrap: 'wrap' }}>
                            <button
                              className="btn btn-warning btn-sm"
                              onClick={() => openFollowUp(lead)}
                              title="Set follow-up call reminder"
                            >
                              <Clock size={13} /> Follow-up
                            </button>
                            <button
                              className="btn btn-success btn-sm"
                              onClick={() => openConvert(lead)}
                              title="Mark deal done & move to Customers"
                            >
                              <CheckCircle2 size={13} /> Deal Done
                            </button>
                            <button
                              className="btn btn-secondary btn-sm"
                              onClick={() => openEditLead(lead)}
                              title="Edit lead"
                            >
                              <Edit3 size={13} />
                            </button>
                            <button
                              className="btn btn-danger-ghost btn-sm"
                              onClick={() => handleDelete(lead)}
                              title="Delete lead"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mobile-cards">
              {leads.map((lead) => {
                const isDue = Boolean(lead.is_followup_due) || isFollowUpDueLocal(lead);
                return (
                  <div key={lead.id} className={`m-card ${isDue ? 'row-due' : ''}`}>
                    <div className="m-card-head">
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 15 }}>{lead.name}</div>
                        {lead.note && (
                          <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 2 }}>
                            {lead.note}
                          </div>
                        )}
                      </div>
                      <span className={`badge ${STATUS_BADGE[lead.status] || 'badge-slate'}`}>
                        {lead.status}
                      </span>
                    </div>

                    <div className="m-card-meta">
                      <div>
                        <a href={`tel:${lead.phone}`} className="phone-link" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <Phone size={13} /> {lead.phone}
                        </a>
                      </div>
                      {lead.email && <div>Email: {lead.email}</div>}
                      <div style={{ fontSize: 12, color: '#64748b' }}>
                        Added: {formatDateTime(lead.created_at)}
                      </div>
                      {lead.follow_up_at && (
                        <div style={{ marginTop: 4 }}>
                          <span className={`badge ${isDue ? 'badge-red' : 'badge-amber'}`}>
                            <Clock size={12} />
                            {isDue ? 'Call Now (Time Done)' : formatDateTime(lead.follow_up_at)}
                          </span>
                          {lead.follow_up_note && (
                            <div style={{ fontSize: 12, color: '#64748b', marginTop: 3 }}>
                              {lead.follow_up_note}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="m-card-actions">
                      <button
                        className="btn btn-warning btn-sm"
                        onClick={() => openFollowUp(lead)}
                      >
                        <Clock size={13} /> Follow-up
                      </button>
                      <button
                        className="btn btn-success btn-sm"
                        onClick={() => openConvert(lead)}
                      >
                        <CheckCircle2 size={13} /> Deal Done
                      </button>
                      <button
                        className="btn btn-secondary btn-sm"
                        style={{ flex: '0 0 auto' }}
                        onClick={() => openEditLead(lead)}
                        aria-label="Edit lead"
                      >
                        <Edit3 size={14} />
                      </button>
                      <button
                        className="btn btn-danger-ghost btn-sm"
                        style={{ flex: '0 0 auto' }}
                        onClick={() => handleDelete(lead)}
                        aria-label="Delete lead"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Add / Edit Lead Modal */}
      {leadModal && (
        <Modal
          title={leadModal.mode === 'add' ? 'Add New Lead' : 'Edit Lead'}
          onClose={() => setLeadModal(null)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setLeadModal(null)}>
                Cancel
              </button>
              <button className="btn btn-primary" form="lead-form" type="submit" disabled={saving}>
                {saving ? 'Saving...' : 'Save Lead'}
              </button>
            </>
          }
        >
          {formError && <div className="error-text">{formError}</div>}
          <form id="lead-form" onSubmit={saveLead}>
            <div className="form-field">
              <label className="form-label">Name *</label>
              <input
                className="input"
                required
                placeholder="Client full name"
                value={leadForm.name}
                onChange={(e) => setLeadForm({ ...leadForm, name: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label className="form-label">Phone Number *</label>
              <input
                className="input"
                required
                placeholder="+91 98765 43210"
                value={leadForm.phone}
                onChange={(e) => setLeadForm({ ...leadForm, phone: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label className="form-label">Email</label>
              <input
                className="input"
                type="email"
                placeholder="client@company.com"
                value={leadForm.email}
                onChange={(e) => setLeadForm({ ...leadForm, email: e.target.value })}
              />
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label className="form-label">Requirement / Note</label>
              <input
                className="input"
                placeholder="e.g. Website, CRM, Logo..."
                value={leadForm.note}
                onChange={(e) => setLeadForm({ ...leadForm, note: e.target.value })}
              />
            </div>
          </form>
        </Modal>
      )}

      {/* Schedule Follow-up Modal */}
      {followModal && (
        <Modal
          title={`Follow-up Call — ${followModal.name}`}
          onClose={() => setFollowModal(null)}
          footer={
            <>
              {followModal.follow_up_at && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ marginRight: 'auto' }}
                  onClick={() => clearFollowUp(followModal.id)}
                >
                  Clear Follow-up
                </button>
              )}
              <button className="btn btn-secondary" onClick={() => setFollowModal(null)}>
                Cancel
              </button>
              <button className="btn btn-primary" form="followup-form" type="submit" disabled={saving}>
                {saving ? 'Saving...' : 'Save Follow-up'}
              </button>
            </>
          }
        >
          {formError && <div className="error-text">{formError}</div>}
          <form id="followup-form" onSubmit={saveFollowUp}>
            <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setFollowAt(quickDateTimeAfter(1))}
              >
                In 1 Hour
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setFollowAt(quickDateTimeAfter(3))}
              >
                In 3 Hours
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setFollowAt(quickTomorrowAt11())}
              >
                Tomorrow 11 AM
              </button>
            </div>
            <div className="form-field">
              <label className="form-label">Follow-up Date & Time *</label>
              <input
                className="input"
                type="datetime-local"
                required
                value={followAt}
                onChange={(e) => setFollowAt(e.target.value)}
              />
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label className="form-label">Call Note</label>
              <input
                className="input"
                placeholder="e.g. Client asked to call back after 5 PM"
                value={followNote}
                onChange={(e) => setFollowNote(e.target.value)}
              />
            </div>
          </form>
        </Modal>
      )}

      {/* Deal Done -> Convert to Customer Modal */}
      {convertModal && (
        <Modal
          title={`Deal Done — Move "${convertModal.name}" to Customers`}
          onClose={() => setConvertModal(null)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setConvertModal(null)}>
                Cancel
              </button>
              <button className="btn btn-primary" form="convert-form" type="submit" disabled={saving}>
                {saving ? 'Converting...' : 'Confirm & Move to Customers'}
              </button>
            </>
          }
        >
          {formError && <div className="error-text">{formError}</div>}
          <form id="convert-form" onSubmit={confirmConvert}>
            <div className="form-field">
              <label className="form-label">Select Services / Categories (can pick multiple) *</label>
              <div className="service-pills">
                {categories.map((c) => {
                  const selected = selectedServices.includes(c.name);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      className={`service-pill ${selected ? 'selected' : ''}`}
                      onClick={() => toggleService(c.name)}
                    >
                      {selected ? '✓ ' : ''}
                      {c.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="form-field">
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13.5, fontWeight: 500 }}>
                <input
                  type="checkbox"
                  checked={createProject}
                  onChange={(e) => setCreateProject(e.target.checked)}
                />
                Also start a Project in Projects page
              </label>
            </div>

            {createProject && (
              <>
                <div className="form-field">
                  <label className="form-label">Project Title</label>
                  <input
                    className="input"
                    required
                    value={projectTitle}
                    onChange={(e) => setProjectTitle(e.target.value)}
                  />
                </div>
                <div className="form-grid">
                  <div className="form-field">
                    <label className="form-label">Total Deal Price (₹)</label>
                    <input
                      className="input"
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Optional"
                      value={totalAmount}
                      onChange={(e) => setTotalAmount(e.target.value)}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Advance Paid (₹)</label>
                    <input
                      className="input"
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0"
                      value={advanceAmount}
                      onChange={(e) => setAdvanceAmount(e.target.value)}
                    />
                  </div>
                </div>
              </>
            )}
          </form>
        </Modal>
      )}
    </div>
  );
}
