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
  RotateCcw,
  Ban,
  PhoneOff,
  MapPinOff,
  Briefcase,
  FolderX,
  MessageCircle,
  SlidersHorizontal,
  XOctagon,
  CalendarPlus,
} from 'lucide-react';
import { api } from '../api/client';
import Modal from '../components/Modal';
import { sanitizeWhatsAppNumber } from '../utils/agreementContent';
import { downloadFollowUpCalendarReminder } from '../utils/notifications';
import {
  formatDate,
  formatDateTime,
  isFollowUpDueLocal,
  toDateTimeLocalInput,
} from '../utils/format';

const STATUS_BADGE = {
  New: 'badge-blue',
  'Follow-up': 'badge-amber',
  'Deal Close': 'badge-purple',
  'Not Interested': 'badge-red',
  'Deal Cancel': 'badge-red',
  'Not Contactable': 'badge-amber',
  'Wrong Category': 'badge-slate',
  'Out of Area': 'badge-slate',
  'Marketing / Job': 'badge-slate',
  Closed: 'badge-slate',
};

const OUTCOME_OPTIONS = [
  'New',
  'Follow-up',
  'Deal Close',
  'Not Interested',
  'Deal Cancel',
  'Not Contactable',
  'Wrong Category',
  'Out of Area',
  'Marketing / Job',
];

const JUSTDIAL_OUTCOMES = [
  { status: 'Deal Close', label: 'Deal Close', icon: CheckCircle2, color: '#059669' },
  { status: 'Not Interested', label: 'Not Interested', icon: Ban, color: '#dc2626' },
  { status: 'Deal Cancel', label: 'Deal Cancel', icon: XOctagon, color: '#dc2626' },
  { status: 'Not Contactable', label: 'Not Contactable', icon: PhoneOff, color: '#d97706' },
  { status: 'Wrong Category', label: 'Wrong Category', icon: FolderX, color: '#64748b' },
  { status: 'Out of Area', label: 'Out of Area', icon: MapPinOff, color: '#64748b' },
  { status: 'Marketing / Job', label: 'Marketing / Job', icon: Briefcase, color: '#64748b' },
];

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
  const [allLeads, setAllLeads] = useState([]);
  const [leads, setLeads] = useState([]);
  const [categories, setCategories] = useState([]);
  const [viewTab, setViewTab] = useState('Active'); // 'Active' | 'Due' | 'All'
  const [outcomeFilter, setOutcomeFilter] = useState('All');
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

  // Justdial-style Outcome / Status modal
  const [outcomeModal, setOutcomeModal] = useState(null);
  const [outcomeNote, setOutcomeNote] = useState('');

  // Convert ("Deal Done") modal
  const [convertModal, setConvertModal] = useState(null);
  const [selectedServices, setSelectedServices] = useState([]);
  const [createProject, setCreateProject] = useState(true);
  const [projectTitle, setProjectTitle] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [advanceAmount, setAdvanceAmount] = useState('');

  const effectiveStatus = outcomeFilter !== 'All' ? outcomeFilter : viewTab;

  const load = async () => {
    try {
      setPageError('');
      const params = { status: effectiveStatus, search };
      if (dateFilter) params.date = dateFilter;
      else if (monthFilter) params.month = monthFilter;

      const [filteredRows, allActiveRows, catRows] = await Promise.all([
        api.getLeads(params),
        api.getLeads({ status: 'All' }),
        api.getCategories(),
      ]);
      setLeads(filteredRows);
      setAllLeads(allActiveRows);
      setCategories(catRows);
      const dueCount = allActiveRows.filter(
        (l) => l.is_followup_due || isFollowUpDueLocal(l)
      ).length;
      onRefreshDue?.(dueCount);
    } catch (err) {
      setPageError(err.message || 'Failed to load leads.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [effectiveStatus, search, dateFilter, monthFilter]);

  useEffect(() => {
    const id = setInterval(() => {
      setTick((t) => t + 1);
    }, 30000);
    return () => clearInterval(id);
  }, []);

  const dueLeads = allLeads.filter(
    (l) => Boolean(l.is_followup_due) || isFollowUpDueLocal(l)
  );
  const activeCount = allLeads.filter((l) =>
    ['New', 'Follow-up', 'Not Contactable'].includes(l.status)
  ).length;

  useEffect(() => {
    onRefreshDue?.(dueLeads.length);
  }, [tick, allLeads.length]);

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

  const openOutcomeModal = (lead) => {
    setFormError('');
    setOutcomeNote(lead.follow_up_note || '');
    setOutcomeModal(lead);
  };

  const applyLeadOutcome = async (nextStatus) => {
    if (!outcomeModal || saving) return;
    setFormError('');
    setSaving(true);
    try {
      await api.updateLeadStatus(outcomeModal.id, nextStatus, outcomeNote);
      setOutcomeModal(null);
      await load();
    } catch (err) {
      setFormError(err.message || 'Could not update lead status.');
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
    setViewTab('Active');
    setOutcomeFilter('All');
    setSearch('');
  };

  const whatsAppUrlFor = (lead) => {
    const num = sanitizeWhatsAppNumber(lead.phone);
    if (!num) return '';
    const msg = `Hello ${lead.name}, this is Team Techno Dorbit regarding your inquiry${
      lead.note ? ` (${lead.note})` : ''
    }.`;
    return `https://wa.me/${num}?text=${encodeURIComponent(msg)}`;
  };

  const hasFilters =
    dateFilter || monthFilter || viewTab !== 'Active' || outcomeFilter !== 'All' || search;

  return (
    <div>
      {dueLeads.length > 0 && (
        <div className="leads-alert-strip">
          <div className="leads-alert-text">
            <BellRing size={17} />
            <span>
              {dueLeads.length} Follow-up{dueLeads.length > 1 ? 's' : ''} Due — Call Client
              {dueLeads.length > 1 ? 's' : ''} Now
            </span>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {viewTab !== 'Due' ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ borderColor: '#fca5a5', color: '#b91c1c' }}
                onClick={() => {
                  setOutcomeFilter('All');
                  setViewTab('Due');
                }}
              >
                Show Due Only
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setViewTab('Active')}
              >
                Show All Active
              </button>
            )}
          </div>
        </div>
      )}

      {pageError && <div className="error-text">{pageError}</div>}

      <div className="card panel">
        {/* Clean 3-Tab Switcher + Add Lead */}
        <div className="toolbar" style={{ marginBottom: 14 }}>
          <div className="leads-tabs" style={{ marginBottom: 0 }}>
            <button
              type="button"
              className={`leads-tab ${viewTab === 'Active' && outcomeFilter === 'All' ? 'active' : ''}`}
              onClick={() => {
                setOutcomeFilter('All');
                setViewTab('Active');
              }}
            >
              <span>Active</span>
              <span className="leads-tab-count">{activeCount}</span>
            </button>
            <button
              type="button"
              className={`leads-tab ${viewTab === 'Due' && outcomeFilter === 'All' ? 'active' : ''}`}
              onClick={() => {
                setOutcomeFilter('All');
                setViewTab('Due');
              }}
            >
              <span>Due Now</span>
              <span className={`leads-tab-count ${dueLeads.length > 0 ? 'due' : ''}`}>
                {dueLeads.length}
              </span>
            </button>
            <button
              type="button"
              className={`leads-tab ${viewTab === 'All' && outcomeFilter === 'All' ? 'active' : ''}`}
              onClick={() => {
                setOutcomeFilter('All');
                setViewTab('All');
              }}
            >
              <span>All Leads</span>
              <span className="leads-tab-count">{allLeads.length}</span>
            </button>
          </div>

          <button className="btn btn-primary" onClick={openAddLead}>
            <Plus size={16} /> Add Lead
          </button>
        </div>

        {/* Compact Filter Bar */}
        <div className="toolbar">
          <div className="toolbar-group" style={{ width: '100%' }}>
            <div className="search-box" style={{ flex: '1 1 220px' }}>
              <Search size={15} />
              <input
                className="input"
                style={{ width: '100%' }}
                placeholder="Search name, phone, note..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <select
              className="select compact"
              value={outcomeFilter}
              onChange={(e) => setOutcomeFilter(e.target.value)}
              title="Filter by lead status or Justdial outcome"
            >
              <option value="All">All Statuses</option>
              {OUTCOME_OPTIONS.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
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

            {hasFilters && (
              <button
                className="btn btn-secondary btn-sm"
                onClick={clearDateFilters}
                title="Reset all filters"
              >
                <RotateCcw size={13} /> Reset
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="empty-state">Loading leads...</div>
        ) : leads.length === 0 ? (
          <div className="empty-state">
            No leads match this filter. Converted deals appear in Customers.
          </div>
        ) : (
          <>
            <div className="table-wrap desktop-table">
              <table>
                <thead>
                  <tr>
                    <th>Client</th>
                    <th>Contact</th>
                    <th>Status &amp; Follow-up</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {leads.map((lead) => {
                    const isDue = Boolean(lead.is_followup_due) || isFollowUpDueLocal(lead);
                    const waUrl = whatsAppUrlFor(lead);
                    return (
                      <tr key={lead.id} className={isDue ? 'row-due-clean' : ''}>
                        <td>
                          <button
                            className="project-link-btn"
                            style={{ fontSize: 14.5 }}
                            onClick={() => openOutcomeModal(lead)}
                            title="Open Lead Actions & Outcomes"
                          >
                            {lead.name}
                          </button>
                          {lead.note && (
                            <div style={{ fontSize: 12.5, color: '#475569', marginTop: 3 }}>
                              {lead.note}
                            </div>
                          )}
                          <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 3 }}>
                            Added {formatDate(lead.created_at?.slice(0, 10))}
                            {lead.email ? ` · ${lead.email}` : ''}
                          </div>
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <a href={`tel:${lead.phone}`} className="phone-link">
                              {lead.phone}
                            </a>
                            {waUrl && (
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="btn btn-whatsapp btn-sm"
                                style={{ padding: '4px 8px' }}
                                title="Chat on WhatsApp"
                              >
                                <MessageCircle size={13} />
                              </a>
                            )}
                          </div>
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className={`badge ${STATUS_BADGE[lead.status] || 'badge-slate'}`}
                              style={{ border: 'none', cursor: 'pointer' }}
                              onClick={() => openOutcomeModal(lead)}
                            >
                              {lead.status}
                            </button>
                            {lead.follow_up_at && (
                              <span className={`badge ${isDue ? 'badge-red' : 'badge-amber'}`}>
                                <Clock size={12} />
                                {isDue ? 'Call Now' : formatDateTime(lead.follow_up_at)}
                              </span>
                            )}
                          </div>
                          {lead.follow_up_note && (
                            <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
                              {lead.follow_up_note}
                            </div>
                          )}
                        </td>
                        <td>
                          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, alignItems: 'center' }}>
                            <button
                              className="btn btn-secondary btn-sm"
                              onClick={() => openOutcomeModal(lead)}
                              title="Follow-up, Deal Close, Not Interested, Deal Cancel..."
                            >
                              <SlidersHorizontal size={13} /> Update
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
                const waUrl = whatsAppUrlFor(lead);
                return (
                  <div key={lead.id} className={`m-card ${isDue ? 'row-due-clean' : ''}`}>
                    <div className="m-card-head">
                      <div>
                        <button
                          className="project-link-btn"
                          style={{ fontSize: 15.5 }}
                          onClick={() => openOutcomeModal(lead)}
                        >
                          {lead.name}
                        </button>
                        {lead.note && (
                          <div style={{ fontSize: 12.5, color: '#475569', marginTop: 2 }}>
                            {lead.note}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        className={`badge ${STATUS_BADGE[lead.status] || 'badge-slate'}`}
                        style={{ border: 'none', cursor: 'pointer' }}
                        onClick={() => openOutcomeModal(lead)}
                      >
                        {lead.status}
                      </button>
                    </div>

                    <div className="m-card-meta">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        <a href={`tel:${lead.phone}`} className="phone-link" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <Phone size={13} /> {lead.phone}
                        </a>
                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="btn btn-whatsapp btn-sm"
                            style={{ minHeight: 30, padding: '4px 10px' }}
                          >
                            <MessageCircle size={13} /> WhatsApp
                          </a>
                        )}
                      </div>
                      <div style={{ fontSize: 12, color: '#64748b' }}>
                        Added {formatDate(lead.created_at?.slice(0, 10))}
                        {lead.email ? ` · ${lead.email}` : ''}
                      </div>
                      {lead.follow_up_at && (
                        <div style={{ marginTop: 3 }}>
                          <span className={`badge ${isDue ? 'badge-red' : 'badge-amber'}`}>
                            <Clock size={12} />
                            {isDue ? 'Call Now' : formatDateTime(lead.follow_up_at)}
                          </span>
                        </div>
                      )}
                      {lead.follow_up_note && (
                        <div style={{ fontSize: 12.5, color: '#64748b' }}>
                          {lead.follow_up_note}
                        </div>
                      )}
                    </div>

                    <div className="m-card-actions">
                      <button
                        className="btn btn-secondary btn-sm"
                        onClick={() => openOutcomeModal(lead)}
                      >
                        <SlidersHorizontal size={13} /> Update Status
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

      {/* Clean Lead Details & Status Outcomes Modal */}
      {outcomeModal && (
        <Modal
          title={outcomeModal.name}
          onClose={() => setOutcomeModal(null)}
          footer={
            <button className="btn btn-secondary" onClick={() => setOutcomeModal(null)}>
              Close
            </button>
          }
        >
          {formError && <div className="error-text">{formError}</div>}

          <div className="lead-modal-header-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
              <div style={{ fontSize: 13.5, color: '#475569', lineHeight: 1.45 }}>
                {outcomeModal.note || 'No requirement note added'}
              </div>
              <span className={`badge ${STATUS_BADGE[outcomeModal.status] || 'badge-slate'}`}>
                {outcomeModal.status}
              </span>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <a href={`tel:${outcomeModal.phone}`} className="btn btn-secondary btn-sm">
                <Phone size={13} /> Call
              </a>
              {whatsAppUrlFor(outcomeModal) && (
                <a
                  href={whatsAppUrlFor(outcomeModal)}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-whatsapp btn-sm"
                >
                  <MessageCircle size={13} /> WhatsApp
                </a>
              )}
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  const target = outcomeModal;
                  setOutcomeModal(null);
                  openEditLead(target);
                }}
              >
                <Edit3 size={13} /> Edit Lead
              </button>
            </div>
          </div>

          <div className="lead-primary-actions">
            <button
              type="button"
              className="lead-primary-btn followup"
              disabled={saving}
              onClick={() => {
                const target = outcomeModal;
                setOutcomeModal(null);
                openFollowUp(target);
              }}
            >
              <Clock size={16} />
              <span>Follow Up</span>
            </button>

            <button
              type="button"
              className="lead-primary-btn dealdone"
              disabled={saving}
              onClick={() => {
                const target = outcomeModal;
                setOutcomeModal(null);
                openConvert(target);
              }}
            >
              <CheckCircle2 size={16} />
              <span>Deal Done</span>
            </button>
          </div>

          <div className="form-field" style={{ marginBottom: 18 }}>
            <label className="form-label">Remark / Reason (Optional)</label>
            <input
              className="input"
              placeholder="e.g. Price issue, client cancelled, call back later..."
              value={outcomeNote}
              onChange={(e) => setOutcomeNote(e.target.value)}
            />
          </div>

          <div>
            <div className="jd-section-label">Or Mark Outcome As</div>
            <div className="jd-outcome-grid">
              {JUSTDIAL_OUTCOMES.map((opt) => {
                const Icon = opt.icon;
                const isActive = outcomeModal.status === opt.status;
                return (
                  <button
                    key={opt.status}
                    type="button"
                    className={`jd-outcome-btn ${isActive ? 'active' : ''}`}
                    disabled={saving}
                    onClick={() => applyLeadOutcome(opt.status)}
                  >
                    <Icon size={15} color={opt.color} />
                    <span>{opt.label}</span>
                  </button>
                );
              })}

              {outcomeModal.status !== 'New' && outcomeModal.status !== 'Follow-up' && (
                <button
                  type="button"
                  className="jd-outcome-btn"
                  disabled={saving}
                  onClick={() => applyLeadOutcome('New')}
                >
                  <RotateCcw size={15} color="#0284c7" />
                  <span>Reopen Lead</span>
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}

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
            <div className="form-field">
              <label className="form-label">Call Note</label>
              <input
                className="input"
                placeholder="e.g. Client asked to call back after 5 PM"
                value={followNote}
                onChange={(e) => setFollowNote(e.target.value)}
              />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={!followAt}
                onClick={() =>
                  downloadFollowUpCalendarReminder({
                    name: followModal.name,
                    phone: followModal.phone,
                    followUpAt: followAt,
                    note: followNote,
                  })
                }
              >
                <CalendarPlus size={14} /> Add Phone Alarm (.ics)
              </button>
              <span style={{ fontSize: 12, color: '#64748b' }}>
                Saves a native calendar alarm on your phone even if browser is closed.
              </span>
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
