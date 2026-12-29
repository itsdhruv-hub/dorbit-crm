import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Save,
  FileText,
  Download,
  Phone,
  Mail,
  CheckCircle2,
  Trash2,
  Clock,
} from 'lucide-react';
import { api } from '../api/client';
import {
  formatCurrency,
  formatDate,
  getProjectRunningInfo,
  todayDateKey,
} from '../utils/format';
import {
  PROJECT_STATUSES,
  getProjectStatusMeta,
  syncProjectStatusWithStage,
  syncStageWithProjectStatus,
} from '../utils/projectStatus';

const STAGES = ['Planning', 'Design', 'Development', 'Review', 'Completed'];

export default function ProjectDetail({ projectId, onBack, onOpenInvoice }) {
  const [project, setProject] = useState(null);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    title: '',
    project_status: 'Ongoing',
    stage: 'Planning',
    services: [],
    extra_services: [],
    start_date: '',
    total_amount: '',
    advance_amount: '',
    advance_date: '',
    advance_note: '',
    notes: '',
  });
  const [otherService, setOtherService] = useState('');
  const [otherPrice, setOtherPrice] = useState('');

  const load = async () => {
    try {
      setError('');
      const [proj, cats] = await Promise.all([api.getProject(projectId), api.getCategories()]);
      setProject(proj);
      setCategories(cats);
      const extraSvcs = proj.extra_services || [];
      const extraNames = new Set(extraSvcs.map((e) => e.name));
      setForm({
        title: proj.title || '',
        project_status: proj.project_status || 'Ongoing',
        stage: proj.stage || 'Planning',
        services: (proj.services || []).filter((s) => !extraNames.has(s)),
        extra_services: extraSvcs,
        start_date: proj.start_date || todayDateKey(),
        total_amount: proj.total_amount ? String(proj.total_amount) : '',
        advance_amount: proj.advance_amount ? String(proj.advance_amount) : '',
        advance_date: proj.advance_date || '',
        advance_note: proj.advance_note || '',
        notes: proj.notes || '',
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [projectId]);

  const toggleService = (name) => {
    setForm((prev) => ({
      ...prev,
      services: prev.services.includes(name)
        ? prev.services.filter((s) => s !== name)
        : [...prev.services, name],
    }));
  };

  const addOtherService = () => {
    const trimmed = otherService.trim();
    if (!trimmed) return;
    const priceNum = Math.max(0, Number(otherPrice) || 0);
    setForm((prev) => {
      const nextTotal = (Number(prev.total_amount) || 0) + priceNum;
      return {
        ...prev,
        extra_services: [...prev.extra_services, { name: trimmed, price: priceNum }],
        total_amount: nextTotal > 0 ? String(nextTotal) : prev.total_amount,
      };
    });
    setOtherService('');
    setOtherPrice('');
  };

  const removeExtraService = (idx) => {
    setForm((prev) => {
      const target = prev.extra_services[idx];
      const nextExtras = prev.extra_services.filter((_, i) => i !== idx);
      const nextTotal = Math.max(0, (Number(prev.total_amount) || 0) - (Number(target?.price) || 0));
      return {
        ...prev,
        extra_services: nextExtras,
        total_amount: nextTotal > 0 ? String(nextTotal) : '',
      };
    });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg('');
    setError('');
    try {
      const updated = await api.updateProject(projectId, {
        title: form.title,
        customer_id: project.customer_id,
        project_status: form.project_status,
        stage: form.stage,
        services: form.services,
        extra_services: form.extra_services,
        total_amount: Number(form.total_amount) || 0,
        advance_amount: Number(form.advance_amount) || 0,
        advance_date: form.advance_date || (Number(form.advance_amount) > 0 ? todayDateKey() : null),
        advance_note: form.advance_note,
        start_date: form.start_date,
        notes: form.notes,
      });
      setProject((prev) => ({ ...prev, ...updated }));
      setSavedMsg('Project details & advance saved!');
      setTimeout(() => setSavedMsg(''), 3000);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const totalNum = Number(form.total_amount) || 0;
  const advNum = Number(form.advance_amount) || 0;
  const remaining = Math.max(0, totalNum - advNum);

  if (loading) return <div className="card panel">Loading project details...</div>;
  if (!project) return <div className="error-text">{error || 'Project not found.'}</div>;

  const statusMeta = getProjectStatusMeta(form.project_status);
  const runningInfo = getProjectRunningInfo({
    ...project,
    project_status: form.project_status,
    start_date: form.start_date,
  });

  return (
    <div>
      <div className="toolbar" style={{ marginBottom: 16 }}>
        <button className="btn btn-secondary" onClick={onBack}>
          <ArrowLeft size={16} /> Back to Projects
        </button>

        <div className="toolbar-group">
          {form.stage === 'Completed' && (
            <button
              className="btn btn-primary"
              onClick={() =>
                onOpenInvoice({
                  ...project,
                  ...form,
                  services: [...form.services, ...form.extra_services.map((e) => e.name)],
                  extra_services: form.extra_services,
                  total_amount: totalNum,
                  advance_amount: advNum,
                })
              }
            >
              <FileText size={16} /> Generate Invoice
            </button>
          )}
        </div>
      </div>

      {error && <div className="error-text">{error}</div>}
      {savedMsg && (
        <div
          style={{
            background: '#ecfdf5',
            border: '1px solid #a7f3d0',
            color: '#047857',
            padding: '10px 14px',
            borderRadius: 10,
            marginBottom: 16,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 13.5,
            fontWeight: 600,
          }}
        >
          <CheckCircle2 size={16} /> {savedMsg}
        </div>
      )}

      <form onSubmit={handleSave} className="detail-grid">
        {/* Left: Project Work, Services & Description */}
        <div className="card panel">
          <div className="panel-header" style={{ flexWrap: 'wrap', gap: 8 }}>
            <h2 className="panel-title">Project Work & Description</h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span className={`badge ${statusMeta.badgeClass}`}>{form.project_status}</span>
              <span className="badge badge-slate">
                <Clock size={12} /> {runningInfo.label}
              </span>
            </div>
          </div>

          <div className="form-field">
            <label className="form-label">Project Title *</label>
            <input
              className="input"
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </div>

          <div className="form-grid" style={{ marginBottom: 14 }}>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label className="form-label">Project Status</label>
              <select
                className="select"
                value={form.project_status}
                onChange={(e) => {
                  const nextStatus = e.target.value;
                  setForm({
                    ...form,
                    project_status: nextStatus,
                    stage: syncStageWithProjectStatus(nextStatus, form.stage),
                  });
                }}
              >
                {PROJECT_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label className="form-label">Project Stage</label>
              <select
                className="select"
                value={form.stage}
                onChange={(e) => {
                  const nextStage = e.target.value;
                  setForm({
                    ...form,
                    stage: nextStage,
                    project_status: syncProjectStatusWithStage(nextStage, form.project_status),
                  });
                }}
              >
                {STAGES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-field">
            <label className="form-label">
              Work / Services Included (select all work done for this client)
            </label>
            <div className="service-pills">
              {categories.map((cat) => {
                const selected = form.services.includes(cat.name);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    className={`service-pill ${selected ? 'selected' : ''}`}
                    onClick={() => toggleService(cat.name)}
                  >
                    {selected ? '✓ ' : ''}
                    {cat.name}
                  </button>
                );
              })}
              {form.extra_services.map((extra, idx) => (
                <button
                  key={`${extra.name}-${idx}`}
                  type="button"
                  className="service-pill selected"
                  onClick={() => removeExtraService(idx)}
                  title="Click to remove extra service"
                >
                  ✓ {extra.name}
                  {extra.price > 0 ? ` (${formatCurrency(extra.price)})` : ''} ×
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
              <input
                className="input"
                style={{ flex: '1 1 200px' }}
                placeholder="Other service (e.g. Hosting, Extra Page)..."
                value={otherService}
                onChange={(e) => setOtherService(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addOtherService();
                  }
                }}
              />
              <input
                className="input"
                type="number"
                min="0"
                step="0.01"
                style={{ width: 120 }}
                placeholder="Price (₹)"
                value={otherPrice}
                onChange={(e) => setOtherPrice(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addOtherService();
                  }
                }}
              />
              <button type="button" className="btn btn-secondary btn-sm" onClick={addOtherService}>
                + Add
              </button>
            </div>
          </div>

          <div className="form-field">
            <label className="form-label">Start Date</label>
            <input
              className="input"
              type="date"
              style={{ maxWidth: 220 }}
              value={form.start_date}
              onChange={(e) => setForm({ ...form, start_date: e.target.value })}
            />
          </div>

          <div className="form-field" style={{ marginBottom: 18 }}>
            <label className="form-label">Project Description & Client Requirements</label>
            <textarea
              className="textarea"
              rows={5}
              placeholder="Write full scope: pages needed, logo concepts, features, deadlines..."
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
          </div>

          <button type="submit" className="btn btn-primary" disabled={saving}>
            <Save size={15} /> {saving ? 'Saving...' : 'Save Project Details'}
          </button>
        </div>

        {/* Right: Client Details + Advance Payment + Invoices */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="card panel">
            <div className="panel-header" style={{ marginBottom: 12 }}>
              <h2 className="panel-title">Client Details</h2>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 16, fontWeight: 700 }}>{project.customer_name}</div>
              <a
                href={`tel:${project.customer_phone}`}
                className="phone-link"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 13.5 }}
              >
                <Phone size={14} /> {project.customer_phone}
              </a>
              {project.customer_email && (
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 13.5, color: '#475569' }}>
                  <Mail size={14} /> {project.customer_email}
                </div>
              )}
            </div>
          </div>

          <div className="card panel">
            <div className="panel-header" style={{ marginBottom: 12 }}>
              <h2 className="panel-title">Pricing & Advance Payment</h2>
            </div>

            <div className="form-grid" style={{ marginBottom: 12 }}>
              <div className="form-field">
                <label className="form-label">Total Deal Amount (₹)</label>
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="0"
                  value={form.total_amount}
                  onChange={(e) => setForm({ ...form, total_amount: e.target.value })}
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
                  value={form.advance_amount}
                  onChange={(e) => setForm({ ...form, advance_amount: e.target.value })}
                />
              </div>
            </div>

            <div className="form-grid" style={{ marginBottom: 14 }}>
              <div className="form-field">
                <label className="form-label">Advance Date</label>
                <input
                  className="input"
                  type="date"
                  value={form.advance_date}
                  onChange={(e) => setForm({ ...form, advance_date: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label className="form-label">Payment Mode / Note</label>
                <input
                  className="input"
                  placeholder="UPI / Cash / Bank"
                  value={form.advance_note}
                  onChange={(e) => setForm({ ...form, advance_note: e.target.value })}
                />
              </div>
            </div>

            <div
              style={{
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: 10,
                padding: '10px 14px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontSize: 13.5,
              }}
            >
              <span style={{ color: '#475569', fontWeight: 600 }}>Remaining Balance</span>
              <strong style={{ fontSize: 16, color: remaining > 0 ? '#0284c7' : '#059669' }}>
                {formatCurrency(remaining)}
              </strong>
            </div>
          </div>

          <div className="card panel">
            <div className="panel-header" style={{ marginBottom: 12 }}>
              <h2 className="panel-title">Invoices</h2>
              {form.stage !== 'Completed' && (
                <span style={{ fontSize: 12, color: '#64748b' }}>
                  Mark stage Completed to generate invoice
                </span>
              )}
            </div>

            {project.invoices?.length ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {project.invoices.map((inv) => (
                  <div
                    key={inv.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '9px 12px',
                      border: '1px solid #e2e8f0',
                      borderRadius: 9,
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 13.5 }}>{inv.invoice_number}</div>
                      <div style={{ fontSize: 12, color: '#64748b' }}>
                        {formatDate(inv.issue_date)} · {formatCurrency(inv.total_amount)}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className={`badge ${inv.status === 'Paid' ? 'badge-green' : 'badge-amber'}`}
                        style={{ border: 'none', cursor: 'pointer' }}
                        title="Click to toggle Paid / Pending"
                        onClick={async () => {
                          try {
                            const nextStatus = inv.status === 'Paid' ? 'Pending' : 'Paid';
                            await api.updateInvoiceStatus(inv.id, nextStatus);
                            await load();
                          } catch (err) {
                            setError(err.message);
                          }
                        }}
                      >
                        {inv.status}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={async () => {
                          try {
                            const { downloadInvoicePdf } = await import('../utils/invoicePdf');
                            const full = await api.getInvoice(inv.id);
                            await downloadInvoicePdf(full);
                          } catch (err) {
                            setError(err.message);
                          }
                        }}
                      >
                        <Download size={13} /> PDF
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger-ghost btn-sm"
                        title="Delete invoice"
                        onClick={async () => {
                          if (!window.confirm(`Delete invoice ${inv.invoice_number}?`)) return;
                          try {
                            await api.deleteInvoice(inv.id);
                            await load();
                          } catch (err) {
                            setError(err.message);
                          }
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ fontSize: 13, color: '#64748b' }}>No invoices generated yet.</div>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}
