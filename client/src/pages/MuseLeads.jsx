import { useEffect, useMemo, useState } from 'react';
import {
  Sparkles,
  Plus,
  Search,
  Phone,
  Mail,
  MessageCircle,
  ArrowRight,
  Trash2,
  Edit3,
  Link2,
  Copy,
  Check,
  ExternalLink,
  CheckCircle2,
  Eye,
  MapPin,
} from 'lucide-react';
import {
  api,
  MUSE_API_TOKEN,
  MUSE_MCP_URL,
  MUSE_OPENAPI_URL,
  MUSE_WEBHOOK_URL,
} from '../api/client';
import Modal from '../components/Modal';
import { sanitizeWhatsAppNumber } from '../utils/agreementContent';
import { formatDate } from '../utils/format';
import {
  MUSE_CONNECTOR_SETUP_PROMPT,
  MUSE_PROMPT_TEMPLATE,
  MUSE_THREADS_BUYER_PROMPT,
  MUSE_SERVICE_OPTIONS,
  getVerificationMeta,
  parseMuseImportText,
} from '../utils/museParser';

const SERVICE_BADGE = {
  Website: 'badge-blue',
  'Logo Design': 'badge-green',
  'E-Commerce Website': 'badge-purple',
  'CRM / ERP System': 'badge-amber',
  'Graphic Design': 'badge-blue',
  Software: 'badge-purple',
  'Brochure & Print': 'badge-slate',
  Other: 'badge-slate',
};

const KNOWN_CITIES = ['Vadodara', 'Ahmedabad', 'Surat', 'Rajkot', 'Mumbai', 'Pune', 'Delhi'];

function extractCityBucket(cityArea) {
  const raw = String(cityArea || '').trim();
  if (!raw) return '';
  const lower = raw.toLowerCase();
  const known = KNOWN_CITIES.find((c) => lower.includes(c.toLowerCase()));
  if (known) return known;
  const parts = raw.split(',').map((s) => s.trim()).filter(Boolean);
  return parts[parts.length - 1] || raw;
}

function parseMuseNoteDisplay(rawNote, explicitTier = '') {
  const text = String(rawNote || '').trim();
  const tier = String(explicitTier || '').trim();
  let priority = null;
  if (/priority\s*a/i.test(tier) || /priority\s*a/i.test(text.slice(0, 60))) {
    priority = { key: 'A', label: 'Priority A', badgeClass: 'badge-green' };
  } else if (/priority\s*b/i.test(tier) || /priority\s*b/i.test(text.slice(0, 60))) {
    priority = { key: 'B', label: 'Priority B', badgeClass: 'badge-amber' };
  }

  let summary = text
    .replace(/^\[?Priority\s*[AB][^.\]]*\]?[.\s:-]*/i, '')
    .replace(/^Checked\s+\d{4}-\d{2}-\d{2}\.?\s*/i, '')
    .replace(/^Urgent\s+prospect,\s*not\s+intent-verified\.?\s*/i, '')
    .replace(/^Checked\s+\d{4}-\d{2}-\d{2}\.?\s*/i, '')
    .trim();

  return { priority, summary: summary || text };
}

export default function MuseLeads({ onNavigate, onRefreshCounts }) {
  const [leads, setLeads] = useState([]);
  const [priorityFilter, setPriorityFilter] = useState('All');
  const [serviceFilter, setServiceFilter] = useState('All');
  const [cityFilter, setCityFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pageError, setPageError] = useState('');
  const [flashMsg, setFlashMsg] = useState('');

  // Full Proof / Verification Details modal
  const [detailLead, setDetailLead] = useState(null);

  // Import / Add / Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState('paste'); // 'paste' | 'manual'
  const [editingLead, setEditingLead] = useState(null);
  const [pasteText, setPasteText] = useState('');
  const [form, setForm] = useState({
    name: '',
    company_name: '',
    phone: '',
    email: '',
    city_area: '',
    service_wanted: 'Website',
    source_url: '',
    note: '',
  });
  const [formError, setFormError] = useState('');

  // Connect Muse modal
  const [connectOpen, setConnectOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState('');
  const [webhookStatus, setWebhookStatus] = useState('');

  const load = async () => {
    try {
      setPageError('');
      const rows = await api.getMuseLeads({ service: serviceFilter, search });
      setLeads(rows);
      onRefreshCounts?.();
    } catch (err) {
      setPageError(err.message || 'Failed to load Muse AI leads.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [serviceFilter, search]);

  const parsedPreview = useMemo(() => parseMuseImportText(pasteText), [pasteText]);

  const cityCounts = useMemo(() => {
    const map = new Map();
    for (const l of leads) {
      const city = extractCityBucket(l.city_area);
      if (city) map.set(city, (map.get(city) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [leads]);

  const priorityCounts = useMemo(() => {
    let a = 0;
    let b = 0;
    for (const l of leads) {
      const { priority } = parseMuseNoteDisplay(l.note, l.jd_details?.priority_tier);
      if (priority?.key === 'A') a += 1;
      else if (priority?.key === 'B') b += 1;
    }
    return { a, b };
  }, [leads]);

  const visibleLeads = useMemo(() => {
    return leads.filter((l) => {
      if (cityFilter !== 'All' && extractCityBucket(l.city_area) !== cityFilter) return false;
      if (priorityFilter !== 'All') {
        const { priority } = parseMuseNoteDisplay(l.note, l.jd_details?.priority_tier);
        if (priority?.key !== priorityFilter) return false;
      }
      return true;
    });
  }, [leads, cityFilter, priorityFilter]);

  const showFlash = (msg) => {
    setFlashMsg(msg);
    setTimeout(() => setFlashMsg(''), 3500);
  };

  const copyValue = (key, text) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 2000);
  };

  const openImportModal = () => {
    setEditingLead(null);
    setFormError('');
    setPasteText('');
    setModalTab('paste');
    setForm({
      name: '',
      company_name: '',
      phone: '',
      email: '',
      city_area: '',
      service_wanted: 'Website',
      source_url: '',
      note: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (lead) => {
    setEditingLead(lead);
    setFormError('');
    setModalTab('manual');
    setForm({
      name: lead.name || '',
      company_name: lead.company_name || '',
      phone: lead.phone || '',
      email: lead.email || '',
      city_area: lead.city_area || '',
      service_wanted: lead.service_wanted || 'Website',
      source_url: lead.source_url || '',
      note: lead.note || '',
    });
    setModalOpen(true);
  };

  const handleSavePaste = async (e) => {
    e.preventDefault();
    if (saving) return;
    setFormError('');
    if (!parsedPreview.length) {
      setFormError('Could not detect any lead details. Paste Muse AI results or JSON above.');
      return;
    }
    setSaving(true);
    try {
      const res = await api.saveMuseLeads(parsedPreview);
      setModalOpen(false);
      await load();
      showFlash(
        `Saved ${res.created} new${res.updated ? ` and updated ${res.updated}` : ''} Muse AI lead(s).`
      );
    } catch (err) {
      setFormError(err.message || 'Could not import Muse AI leads.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveManual = async (e) => {
    e.preventDefault();
    if (saving) return;
    setFormError('');
    if (!form.name.trim() && !form.company_name.trim()) {
      setFormError('Client or Business name is required.');
      return;
    }
    if (!form.phone.trim() && !form.email.trim()) {
      setFormError('Provide at least a phone number or email address.');
      return;
    }

    setSaving(true);
    try {
      if (editingLead) {
        await api.updateMuseLead(editingLead.id, form);
        showFlash('Muse AI lead updated.');
      } else {
        await api.saveMuseLeads([{ ...form, notes: form.note }]);
        showFlash('Muse AI lead saved.');
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      setFormError(err.message || 'Could not save lead.');
    } finally {
      setSaving(false);
    }
  };

  const handlePromote = async (lead) => {
    try {
      setPageError('');
      await api.promoteMuseLeadToCrm(lead.id);
      await load();
      showFlash(`Moved "${lead.name}" to your main Leads pipeline.`);
    } catch (err) {
      setPageError(err.message || 'Could not move lead to CRM Leads.');
    }
  };

  const handleDelete = async (lead) => {
    if (!window.confirm(`Delete Muse AI lead "${lead.name}"?`)) return;
    try {
      setPageError('');
      await api.deleteLead(lead.id);
      await load();
    } catch (err) {
      setPageError(err.message || 'Could not delete lead.');
    }
  };

  const whatsAppUrlFor = (lead) => {
    const num = sanitizeWhatsAppNumber(lead.phone);
    if (!num) return '';
    const svc = lead.service_wanted ? ` regarding ${lead.service_wanted}` : '';
    const msg = `Hello ${lead.name}, this is Team Techno Dorbit reaching out${svc}.`;
    return `https://wa.me/${num}?text=${encodeURIComponent(msg)}`;
  };

  return (
    <div>
      {pageError && <div className="error-text">{pageError}</div>}
      {flashMsg && (
        <div
          style={{
            background: '#ecfdf5',
            border: '1px solid #a7f3d0',
            color: '#047857',
            padding: '10px 14px',
            borderRadius: 10,
            marginBottom: 14,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 13.5,
            fontWeight: 600,
          }}
        >
          <CheckCircle2 size={16} /> {flashMsg}
        </div>
      )}

      <div className="card panel">
        <div className="toolbar" style={{ marginBottom: 14 }}>
          <div className="toolbar-group">
            <div className="search-box">
              <Search size={15} />
              <input
                className="input"
                placeholder="Search client, phone, email, city..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select
              className="select compact"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
            >
              <option value="All">All Priorities ({leads.length})</option>
              <option value="A">Priority A · Active Buyers ({priorityCounts.a})</option>
              <option value="B">Priority B · High-Impact ({priorityCounts.b})</option>
            </select>
            <select
              className="select compact"
              value={cityFilter}
              onChange={(e) => setCityFilter(e.target.value)}
            >
              <option value="All">All Cities ({leads.length})</option>
              {cityCounts.map(([city, count]) => (
                <option key={city} value={city}>
                  {city} ({count})
                </option>
              ))}
            </select>
            <select
              className="select compact"
              value={serviceFilter}
              onChange={(e) => setServiceFilter(e.target.value)}
            >
              <option value="All">All Services</option>
              {MUSE_SERVICE_OPTIONS.map((svc) => (
                <option key={svc} value={svc}>
                  {svc}
                </option>
              ))}
            </select>
          </div>

          <div className="toolbar-group">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setWebhookStatus('');
                setConnectOpen(true);
              }}
            >
              <Link2 size={15} /> Connect Muse
            </button>
            <button type="button" className="btn btn-primary" onClick={openImportModal}>
              <Plus size={16} /> Import / Add Lead
            </button>
          </div>
        </div>

        {loading ? (
          <div className="empty-state">Loading Muse AI leads...</div>
        ) : visibleLeads.length === 0 ? (
          <div className="empty-state">
            <div style={{ fontWeight: 600, color: '#0f172a', marginBottom: 6 }}>
              {leads.length === 0 ? 'No Muse AI leads yet' : `No leads found in ${cityFilter}`}
            </div>
            <div style={{ fontSize: 13, color: '#64748b', marginBottom: 14 }}>
              Paste leads found by Muse AI on your iPhone, or connect the Muse webhook to receive
              verified leads here automatically.
            </div>
            <div style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setConnectOpen(true)}
              >
                <Sparkles size={14} /> Get Muse Prompt &amp; Webhook
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={openImportModal}>
                <Plus size={14} /> Import from Muse AI
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="table-wrap desktop-table">
              <table>
                <thead>
                  <tr>
                    <th>Client / Business</th>
                    <th>Service</th>
                    <th>Contact</th>
                    <th>Verification Summary</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleLeads.map((lead) => {
                    const ver = getVerificationMeta(lead);
                    const waUrl = whatsAppUrlFor(lead);
                    const svc = lead.service_wanted || 'Website';
                    const { priority, summary } = parseMuseNoteDisplay(lead.note, lead.jd_details?.priority_tier);
                    const showSeparateCompany =
                      lead.company_name &&
                      lead.company_name.trim().toLowerCase() !==
                        String(lead.name || '').trim().toLowerCase();
                    return (
                      <tr key={lead.id}>
                        <td style={{ minWidth: 200 }}>
                          <button
                            type="button"
                            className="project-link-btn"
                            onClick={() => setDetailLead(lead)}
                            title="View full verification details"
                          >
                            {lead.name}
                          </button>
                          <div className="sub-meta">
                            {[
                              showSeparateCompany ? lead.company_name : '',
                              lead.city_area,
                              `Added ${formatDate(lead.created_at?.slice(0, 10))}`,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        </td>
                        <td className="nowrap">
                          <span className={`badge ${SERVICE_BADGE[svc] || 'badge-blue'}`}>
                            {svc}
                          </span>
                        </td>
                        <td className="nowrap">
                          {lead.phone && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <a href={`tel:${lead.phone}`} className="phone-link">
                                <Phone size={12} /> {lead.phone}
                              </a>
                              {waUrl && (
                                <a
                                  href={waUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="btn btn-whatsapp btn-sm"
                                  style={{ padding: '0 7px', height: 24 }}
                                  title="Chat on WhatsApp"
                                >
                                  <MessageCircle size={12} />
                                </a>
                              )}
                            </div>
                          )}
                          {lead.email && (
                            <div className="sub-meta" style={{ marginTop: lead.phone ? 2 : 0 }}>
                              <a
                                href={`mailto:${lead.email}`}
                                style={{
                                  color: '#475569',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  textDecoration: 'none',
                                }}
                              >
                                <Mail size={11} /> {lead.email}
                              </a>
                            </div>
                          )}
                          {!lead.phone && !lead.email && (
                            <span className={`badge ${ver.badgeClass}`}>{ver.label}</span>
                          )}
                        </td>
                        <td style={{ maxWidth: 340, minWidth: 220 }}>
                          <div
                            className="line-clamp-2"
                            style={{ fontSize: 12.5, color: '#334155', lineHeight: 1.45 }}
                          >
                            {summary || '—'}
                          </div>
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 10,
                              marginTop: 4,
                              flexWrap: 'wrap',
                            }}
                          >
                            {priority && (
                              <span
                                className={`badge ${priority.badgeClass}`}
                                style={{ fontSize: 10.5, padding: '1px 6px' }}
                              >
                                {priority.label}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => setDetailLead(lead)}
                              style={{
                                background: 'none',
                                border: 'none',
                                padding: 0,
                                fontSize: 12,
                                fontWeight: 600,
                                color: '#0284c7',
                                cursor: 'pointer',
                              }}
                            >
                              Full proof
                            </button>
                            {lead.source_url && (
                              <a
                                href={lead.source_url}
                                target="_blank"
                                rel="noreferrer"
                                style={{
                                  fontSize: 12,
                                  color: '#64748b',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 3,
                                  textDecoration: 'none',
                                }}
                              >
                                <ExternalLink size={11} /> Source
                              </a>
                            )}
                          </div>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div className="table-actions">
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => handlePromote(lead)}
                              title="Move into main Leads tab for follow-ups & deal conversion"
                            >
                              Move to Leads <ArrowRight size={13} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => setDetailLead(lead)}
                              title="View full background proof & contact options"
                            >
                              <Eye size={13} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => openEditModal(lead)}
                              title="Edit lead"
                            >
                              <Edit3 size={13} />
                            </button>
                            <button
                              type="button"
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
              {visibleLeads.map((lead) => {
                const ver = getVerificationMeta(lead);
                const waUrl = whatsAppUrlFor(lead);
                const svc = lead.service_wanted || 'Website';
                const { priority, summary } = parseMuseNoteDisplay(lead.note, lead.jd_details?.priority_tier);
                return (
                  <div key={lead.id} className="m-card">
                    <div className="m-card-head">
                      <div>
                        <button
                          type="button"
                          className="project-link-btn"
                          style={{ fontSize: 15 }}
                          onClick={() => setDetailLead(lead)}
                        >
                          {lead.name}
                        </button>
                        {lead.city_area && (
                          <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 2 }}>
                            {lead.city_area}
                          </div>
                        )}
                      </div>
                      <span className={`badge ${SERVICE_BADGE[svc] || 'badge-blue'}`}>{svc}</span>
                    </div>

                    <div className="m-card-meta">
                      {priority && <span className={`badge ${priority.badgeClass}`}>{priority.label}</span>}
                      <span className={`badge ${ver.badgeClass}`}>{ver.label}</span>
                      {lead.phone && (
                        <a href={`tel:${lead.phone}`} className="phone-link">
                          {lead.phone}
                        </a>
                      )}
                      {lead.email && (
                        <span style={{ fontSize: 12.5, color: '#475569' }}>{lead.email}</span>
                      )}
                      {summary && (
                        <div
                          className="line-clamp-2"
                          style={{ fontSize: 12.5, color: '#475569', width: '100%' }}
                        >
                          {summary}
                        </div>
                      )}
                    </div>

                    <div className="m-card-actions">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => handlePromote(lead)}
                      >
                        Move to Leads <ArrowRight size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setDetailLead(lead)}
                      >
                        <Eye size={13} /> Proof
                      </button>
                      {waUrl && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="btn btn-whatsapp btn-sm"
                        >
                          <MessageCircle size={13} />
                        </a>
                      )}
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => openEditModal(lead)}
                      >
                        <Edit3 size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger-ghost btn-sm"
                        style={{ flex: '0 0 auto' }}
                        onClick={() => handleDelete(lead)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Full Verification & Contact Details Modal */}
      {detailLead && (() => {
        const ver = getVerificationMeta(detailLead);
        const waUrl = whatsAppUrlFor(detailLead);
        const svc = detailLead.service_wanted || 'Website';
        const { priority } = parseMuseNoteDisplay(
          detailLead.note,
          detailLead.jd_details?.priority_tier
        );
        return (
          <Modal
            wide
            title={detailLead.name}
            onClose={() => setDetailLead(null)}
            footer={
              <>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    const target = detailLead;
                    setDetailLead(null);
                    openEditModal(target);
                  }}
                >
                  <Edit3 size={14} /> Edit
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setDetailLead(null)}>
                  Close
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={async () => {
                    const target = detailLead;
                    setDetailLead(null);
                    await handlePromote(target);
                  }}
                >
                  Move to Leads <ArrowRight size={14} />
                </button>
              </>
            }
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <span className={`badge ${SERVICE_BADGE[svc] || 'badge-blue'}`}>{svc}</span>
                {priority && <span className={`badge ${priority.badgeClass}`}>{priority.label}</span>}
                <span className={`badge ${ver.badgeClass}`}>{ver.label}</span>
                {detailLead.city_area && (
                  <span className="badge badge-slate">
                    <MapPin size={12} /> {detailLead.city_area}
                  </span>
                )}
              </div>

              <div className="jd-biz-card" style={{ marginBottom: 0 }}>
                <div className="jd-biz-title">Verified Contact &amp; Source</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  {detailLead.phone && (
                    <a href={`tel:${detailLead.phone}`} className="btn btn-secondary btn-sm">
                      <Phone size={13} /> {detailLead.phone}
                    </a>
                  )}
                  {waUrl && (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-whatsapp btn-sm"
                    >
                      <MessageCircle size={13} /> WhatsApp
                    </a>
                  )}
                  {detailLead.email && (
                    <a href={`mailto:${detailLead.email}`} className="btn btn-secondary btn-sm">
                      <Mail size={13} /> {detailLead.email}
                    </a>
                  )}
                  {detailLead.source_url && (
                    <a
                      href={detailLead.source_url}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-secondary btn-sm"
                    >
                      <ExternalLink size={13} /> Open Verified Source
                    </a>
                  )}
                </div>
              </div>

              <div className="jd-biz-card" style={{ marginBottom: 0 }}>
                <div className="jd-biz-title">Background Check &amp; Buying Signal</div>
                <div
                  style={{
                    fontSize: 13.5,
                    color: '#1e293b',
                    lineHeight: 1.6,
                    whiteSpace: 'pre-wrap',
                  }}
                >
                  {detailLead.note || 'No detailed notes recorded.'}
                </div>
              </div>
            </div>
          </Modal>
        );
      })()}

      {/* Import / Add / Edit Muse AI Lead Modal */}
      {modalOpen && (
        <Modal
          wide={modalTab === 'paste' && !editingLead}
          title={editingLead ? 'Edit Muse AI Lead' : 'Import / Add Muse AI Leads'}
          onClose={() => setModalOpen(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
                Cancel
              </button>
              {modalTab === 'paste' && !editingLead ? (
                <button
                  type="submit"
                  form="muse-paste-form"
                  className="btn btn-primary"
                  disabled={saving || parsedPreview.length === 0}
                >
                  {saving
                    ? 'Saving...'
                    : `Save ${parsedPreview.length || ''} Lead${parsedPreview.length === 1 ? '' : 's'}`}
                </button>
              ) : (
                <button type="submit" form="muse-manual-form" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Saving...' : editingLead ? 'Save Changes' : 'Save Lead'}
                </button>
              )}
            </>
          }
        >
          {!editingLead && (
            <div className="leads-tabs" style={{ marginBottom: 14 }}>
              <button
                type="button"
                className={`leads-tab ${modalTab === 'paste' ? 'active' : ''}`}
                onClick={() => {
                  setFormError('');
                  setModalTab('paste');
                }}
              >
                Paste from Muse AI
              </button>
              <button
                type="button"
                className={`leads-tab ${modalTab === 'manual' ? 'active' : ''}`}
                onClick={() => {
                  setFormError('');
                  setModalTab('manual');
                }}
              >
                Manual Entry
              </button>
            </div>
          )}

          {formError && <div className="error-text">{formError}</div>}

          {modalTab === 'paste' && !editingLead ? (
            <form id="muse-paste-form" onSubmit={handleSavePaste}>
              <div className="form-field">
                <label className="form-label">
                  Paste Muse AI Response (JSON or plain text list from your iPhone)
                </label>
                <textarea
                  className="textarea"
                  rows={6}
                  placeholder={`Paste response from Muse AI here, e.g.:\n1. Patel Ceramic Studio\nPhone: +91 98765 43210 | Email: info@patelceramics.in\nCity: Morbi, Gujarat\nService: E-Commerce Website\nNotes: Verified business needing online catalog`}
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                />
              </div>

              {parsedPreview.length > 0 && (
                <div>
                  <div className="form-label" style={{ marginBottom: 8 }}>
                    Detected {parsedPreview.length} Verified Lead{parsedPreview.length === 1 ? '' : 's'}
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                      maxHeight: 220,
                      overflowY: 'auto',
                    }}
                  >
                    {parsedPreview.map((item, idx) => {
                      const ver = getVerificationMeta(item);
                      return (
                        <div
                          key={idx}
                          style={{
                            border: '1px solid #e2e8f0',
                            borderRadius: 9,
                            padding: '9px 12px',
                            background: '#f8fafc',
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: 8,
                              flexWrap: 'wrap',
                            }}
                          >
                            <strong style={{ fontSize: 13.5 }}>{item.name}</strong>
                            <div style={{ display: 'flex', gap: 6 }}>
                              <span className={`badge ${SERVICE_BADGE[item.service_wanted] || 'badge-blue'}`}>
                                {item.service_wanted}
                              </span>
                              <span className={`badge ${ver.badgeClass}`}>{ver.label}</span>
                            </div>
                          </div>
                          <div style={{ fontSize: 12.5, color: '#475569', marginTop: 4 }}>
                            {[item.phone, item.email, item.city_area].filter(Boolean).join(' · ') ||
                              'No phone/email detected'}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </form>
          ) : (
            <form id="muse-manual-form" onSubmit={handleSaveManual}>
              <div className="form-grid" style={{ marginBottom: 14 }}>
                <div className="form-field" style={{ marginBottom: 0 }}>
                  <label className="form-label">Client / Contact Name *</label>
                  <input
                    className="input"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                  />
                </div>
                <div className="form-field" style={{ marginBottom: 0 }}>
                  <label className="form-label">Service Wanted</label>
                  <select
                    className="select"
                    value={form.service_wanted}
                    onChange={(e) => setForm({ ...form, service_wanted: e.target.value })}
                  >
                    {MUSE_SERVICE_OPTIONS.map((svc) => (
                      <option key={svc} value={svc}>
                        {svc}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="form-grid" style={{ marginBottom: 14 }}>
                <div className="form-field" style={{ marginBottom: 0 }}>
                  <label className="form-label">Phone / WhatsApp</label>
                  <input
                    className="input"
                    placeholder="+91 ..."
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  />
                </div>
                <div className="form-field" style={{ marginBottom: 0 }}>
                  <label className="form-label">Email</label>
                  <input
                    className="input"
                    type="email"
                    placeholder="client@company.com"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                  />
                </div>
              </div>

              <div className="form-grid" style={{ marginBottom: 14 }}>
                <div className="form-field" style={{ marginBottom: 0 }}>
                  <label className="form-label">Business / Company Name</label>
                  <input
                    className="input"
                    value={form.company_name}
                    onChange={(e) => setForm({ ...form, company_name: e.target.value })}
                  />
                </div>
                <div className="form-field" style={{ marginBottom: 0 }}>
                  <label className="form-label">City / Area</label>
                  <input
                    className="input"
                    value={form.city_area}
                    onChange={(e) => setForm({ ...form, city_area: e.target.value })}
                  />
                </div>
              </div>

              <div className="form-field">
                <label className="form-label">Verified Source URL (Optional)</label>
                <input
                  className="input"
                  placeholder="https://..."
                  value={form.source_url}
                  onChange={(e) => setForm({ ...form, source_url: e.target.value })}
                />
              </div>

              <div className="form-field" style={{ marginBottom: 0 }}>
                <label className="form-label">Requirement Details</label>
                <textarea
                  className="textarea"
                  rows={3}
                  placeholder="Client wants an E-Commerce website / CRM / Logo design..."
                  value={form.note}
                  onChange={(e) => setForm({ ...form, note: e.target.value })}
                />
              </div>
            </form>
          )}
        </Modal>
      )}

      {/* Connect Muse AI Modal */}
      {connectOpen && (
        <Modal
          wide
          title="Connect iPhone Muse AI to Techno Dorbit CRM"
          onClose={() => setConnectOpen(false)}
          footer={
            <button type="button" className="btn btn-secondary" onClick={() => setConnectOpen(false)}>
              Close
            </button>
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="jd-biz-card" style={{ marginBottom: 0 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  marginBottom: 8,
                }}
              >
                <div className="jd-biz-title" style={{ margin: 0 }}>
                  1. Connect via iPhone Muse Custom Connector (MCP)
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => copyValue('connector', MUSE_CONNECTOR_SETUP_PROMPT)}
                >
                  {copiedKey === 'connector' ? <Check size={13} /> : <Copy size={13} />}
                  {copiedKey === 'connector' ? 'Copied' : 'Copy Setup'}
                </button>
              </div>
              <p style={{ margin: '0 0 8px', fontSize: 12.5, color: '#475569', lineHeight: 1.5 }}>
                In <strong>Muse on your iPhone</strong> (or <strong>Settings → Connectors</strong>),
                send this setup message in Muse chat or enter the MCP Server URL &amp; Bearer API Key
                when prompted:
              </p>
              <pre
                style={{
                  margin: '0 0 10px',
                  padding: 10,
                  borderRadius: 8,
                  background: '#ffffff',
                  border: '1px solid #e2e8f0',
                  fontSize: 12,
                  whiteSpace: 'pre-wrap',
                  color: '#334155',
                  fontFamily: 'inherit',
                }}
              >
                {MUSE_CONNECTOR_SETUP_PROMPT}
              </pre>

              <div className="form-grid" style={{ marginBottom: 10 }}>
                <div className="form-field" style={{ marginBottom: 0 }}>
                  <label className="form-label">MCP Server URL</label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input className="input" readOnly value={MUSE_MCP_URL} style={{ fontSize: 12 }} />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => copyValue('mcp', MUSE_MCP_URL)}
                    >
                      {copiedKey === 'mcp' ? <Check size={13} /> : <Copy size={13} />}
                    </button>
                  </div>
                </div>
                <div className="form-field" style={{ marginBottom: 0 }}>
                  <label className="form-label">Bearer API Key / Token</label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input className="input" readOnly value={MUSE_API_TOKEN} style={{ fontSize: 12 }} />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => copyValue('token', MUSE_API_TOKEN)}
                    >
                      {copiedKey === 'token' ? <Check size={13} /> : <Copy size={13} />}
                    </button>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={async () => {
                    setWebhookStatus('Testing live MCP & Webhook endpoints...');
                    try {
                      const res = await fetch(MUSE_MCP_URL, {
                        method: 'GET',
                        headers: { Authorization: `Bearer ${MUSE_API_TOKEN}` },
                      });
                      const json = await res.json();
                      setWebhookStatus(
                        res.ok && json?.ok
                          ? `MCP Connector is LIVE! Available tools: ${(json.tools || []).join(', ')}`
                          : json?.error || `HTTP ${res.status} — Deploy latest code to Vercel first.`
                      );
                    } catch (err) {
                      setWebhookStatus(
                        `Not reachable yet (${err.message}). Push changes to GitHub so Vercel deploys /api/muse-mcp.`
                      );
                    }
                  }}
                >
                  Test MCP Connector
                </button>
                {onNavigate && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setConnectOpen(false);
                      onNavigate('leads');
                    }}
                  >
                    Open Main Leads
                  </button>
                )}
              </div>
              {webhookStatus && (
                <div style={{ marginTop: 8, fontSize: 12.5, color: '#0369a1', fontWeight: 500 }}>
                  {webhookStatus}
                </div>
              )}
            </div>

            <div className="jd-biz-card" style={{ marginBottom: 0 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  marginBottom: 8,
                }}
              >
                <div className="jd-biz-title" style={{ margin: 0 }}>
                  2. Threads &amp; Active Buyer Posts Prompt (High Intent)
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => copyValue('threadsPrompt', MUSE_THREADS_BUYER_PROMPT)}
                >
                  {copiedKey === 'threadsPrompt' ? <Check size={13} /> : <Copy size={13} />}
                  {copiedKey === 'threadsPrompt' ? 'Copied' : 'Copy Threads Prompt'}
                </button>
              </div>
              <pre
                style={{
                  margin: 0,
                  padding: 10,
                  borderRadius: 8,
                  background: '#ffffff',
                  border: '1px solid #e2e8f0',
                  fontSize: 12,
                  whiteSpace: 'pre-wrap',
                  color: '#334155',
                  fontFamily: 'inherit',
                }}
              >
                {MUSE_THREADS_BUYER_PROMPT}
              </pre>
            </div>

            <div className="jd-biz-card" style={{ marginBottom: 0 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  marginBottom: 8,
                }}
              >
                <div className="jd-biz-title" style={{ margin: 0 }}>
                  3. Daily Vadodara &amp; Ahmedabad Priority A &amp; B Prompt (Mon–Sat)
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => copyValue('prompt', MUSE_PROMPT_TEMPLATE)}
                >
                  {copiedKey === 'prompt' ? <Check size={13} /> : <Copy size={13} />}
                  {copiedKey === 'prompt' ? 'Copied' : 'Copy Prompt'}
                </button>
              </div>
              <pre
                style={{
                  margin: 0,
                  padding: 10,
                  borderRadius: 8,
                  background: '#ffffff',
                  border: '1px solid #e2e8f0',
                  fontSize: 12,
                  whiteSpace: 'pre-wrap',
                  color: '#334155',
                  fontFamily: 'inherit',
                }}
              >
                {MUSE_PROMPT_TEMPLATE}
              </pre>
            </div>

            <div className="jd-biz-card" style={{ marginBottom: 0 }}>
              <div className="jd-biz-title">4. REST Webhook &amp; OpenAPI URL (Alternative)</div>
              <div className="form-label" style={{ marginBottom: 4 }}>
                Webhook Endpoint (POST JSON)
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 }}>
                <input className="input" readOnly value={MUSE_WEBHOOK_URL} style={{ fontSize: 12 }} />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => copyValue('webhook', MUSE_WEBHOOK_URL)}
                >
                  {copiedKey === 'webhook' ? <Check size={14} /> : <Copy size={14} />}
                  {copiedKey === 'webhook' ? 'Copied' : 'Copy'}
                </button>
              </div>

              <div className="form-label" style={{ marginBottom: 4 }}>
                OpenAPI 3.0 Schema URL
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input className="input" readOnly value={MUSE_OPENAPI_URL} style={{ fontSize: 12 }} />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => copyValue('openapi', MUSE_OPENAPI_URL)}
                >
                  {copiedKey === 'openapi' ? <Check size={14} /> : <Copy size={14} />}
                  {copiedKey === 'openapi' ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
