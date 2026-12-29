import { useEffect, useState } from 'react';
import { Plus, Search, FileText, Download, Eye, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import Modal from '../components/Modal';
import ProjectDetail from './ProjectDetail';
import {
  formatCurrency,
  formatDate,
  getProjectRunningInfo,
  todayDateKey,
} from '../utils/format';
import { downloadInvoicePdf } from '../utils/invoicePdf';
import {
  PROJECT_STATUSES,
  getProjectStatusMeta,
  syncStageWithProjectStatus,
} from '../utils/projectStatus';

export default function Projects({ selectedProjectId, onSelectProject }) {
  const [projects, setProjects] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [categories, setCategories] = useState([]);
  const [statusFilter, setStatusFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pageError, setPageError] = useState('');

  const [projModal, setProjModal] = useState(false);
  const [otherNewService, setOtherNewService] = useState('');
  const [otherNewPrice, setOtherNewPrice] = useState('');
  const [projForm, setProjForm] = useState({
    title: '',
    customer_id: '',
    project_status: 'Ongoing',
    stage: 'Planning',
    services: [],
    extra_services: [],
    total_amount: '',
    advance_amount: '',
    start_date: todayDateKey(),
    notes: '',
  });
  const [formError, setFormError] = useState('');

  // Generate Invoice Modal
  const [invModal, setInvModal] = useState(null);
  const [invForm, setInvForm] = useState({
    invoice_number: '',
    issue_date: todayDateKey(),
    customer_name: '',
    customer_email: '',
    customer_phone: '',
    discount: 0,
    tax_percent: 0,
    advance_paid: 0,
    status: 'Paid',
    notes: 'Thank you for choosing Techno Dorbit!',
    items: [{ description: '', quantity: 1, rate: 0 }],
  });
  const [invError, setInvError] = useState('');
  const [savingInv, setSavingInv] = useState(false);

  const load = async () => {
    try {
      setPageError('');
      const [projRows, custRows, catRows] = await Promise.all([
        api.getProjects({ search }),
        api.getCustomers(),
        api.getCategories(),
      ]);
      setProjects(projRows);
      setCustomers(custRows);
      setCategories(catRows);
    } catch (err) {
      setPageError(err.message || 'Failed to load projects.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!selectedProjectId) load();
  }, [search, selectedProjectId]);

  const openAddProject = () => {
    setFormError('');
    setOtherNewService('');
    setOtherNewPrice('');
    const firstCust = customers[0];
    setProjForm({
      title: '',
      customer_id: firstCust?.id ? String(firstCust.id) : '',
      project_status: 'Ongoing',
      stage: 'Planning',
      services: firstCust?.services || [],
      extra_services: [],
      total_amount: '',
      advance_amount: '',
      start_date: todayDateKey(),
      notes: '',
    });
    setProjModal(true);
  };

  const addOtherNewProjService = () => {
    const trimmed = otherNewService.trim();
    if (!trimmed) return;
    const priceNum = Math.max(0, Number(otherNewPrice) || 0);
    setProjForm((prev) => {
      const nextTotal = (Number(prev.total_amount) || 0) + priceNum;
      return {
        ...prev,
        extra_services: [...prev.extra_services, { name: trimmed, price: priceNum }],
        total_amount: nextTotal > 0 ? String(nextTotal) : prev.total_amount,
      };
    });
    setOtherNewService('');
    setOtherNewPrice('');
  };

  const removeNewExtraService = (idx) => {
    setProjForm((prev) => {
      const target = prev.extra_services[idx];
      const nextTotal = Math.max(0, (Number(prev.total_amount) || 0) - (Number(target?.price) || 0));
      return {
        ...prev,
        extra_services: prev.extra_services.filter((_, i) => i !== idx),
        total_amount: nextTotal > 0 ? String(nextTotal) : '',
      };
    });
  };

  const toggleNewProjService = (name) => {
    setProjForm((prev) => ({
      ...prev,
      services: prev.services.includes(name)
        ? prev.services.filter((s) => s !== name)
        : [...prev.services, name],
    }));
  };

  const saveNewProject = async (e) => {
    e.preventDefault();
    if (saving) return;
    setFormError('');
    setSaving(true);
    try {
      const created = await api.createProject({
        ...projForm,
        customer_id: Number(projForm.customer_id),
        total_amount: Number(projForm.total_amount) || 0,
        advance_amount: Number(projForm.advance_amount) || 0,
      });
      setProjModal(false);
      onSelectProject?.(created.id);
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (projectId, nextStatus) => {
    try {
      setPageError('');
      const updated = await api.updateProjectStatus(projectId, nextStatus);
      setProjects((prev) => prev.map((p) => (p.id === projectId ? updated : p)));
    } catch (err) {
      setPageError(err.message || 'Could not update project status.');
    }
  };

  const statusTabOrder = ['Ongoing', 'Pending', 'Not Started', 'Finalize with Client', 'Completed'];
  const statusCounts = statusTabOrder.reduce((acc, st) => {
    acc[st] = projects.filter((p) => p.project_status === st).length;
    return acc;
  }, {});
  const visibleProjects =
    statusFilter === 'All'
      ? projects
      : projects.filter((p) => p.project_status === statusFilter);

  const deleteProject = async (p) => {
    if (!window.confirm(`Delete project "${p.title}"?`)) return;
    try {
      setPageError('');
      await api.deleteProject(p.id);
      await load();
    } catch (err) {
      setPageError(err.message || 'Could not delete project.');
    }
  };

  const openGenerateInvoice = async (project) => {
    setInvError('');
    try {
      const { invoice_number } = await api.getNextInvoiceNumber();
      const extraSvcs = project.extra_services || [];
      const extraNames = new Set(extraSvcs.map((e) => e.name));
      const baseSvcs = (project.services || []).filter((s) => !extraNames.has(s));
      const projectTotal = Number(project.total_amount) || 0;
      const extraTotal = extraSvcs.reduce((sum, e) => sum + (Number(e.price) || 0), 0);
      const baseTotal = Math.max(0, projectTotal - extraTotal);

      const defaultItems = [];
      if (baseTotal > 0 || extraSvcs.length === 0) {
        const label = baseSvcs.length
          ? `${project.title} (${baseSvcs.join(' + ')})`
          : project.title;
        defaultItems.push({
          description: label,
          quantity: 1,
          rate: baseTotal > 0 ? baseTotal : '',
        });
      } else if (baseSvcs.length > 0) {
        defaultItems.push({
          description: `${project.title} (${baseSvcs.join(' + ')})`,
          quantity: 1,
          rate: '',
        });
      }

      for (const extra of extraSvcs) {
        defaultItems.push({
          description: extra.name,
          quantity: 1,
          rate: Number(extra.price) > 0 ? Number(extra.price) : '',
        });
      }

      setInvForm({
        invoice_number,
        issue_date: todayDateKey(),
        customer_name: project.customer_name,
        customer_email: project.customer_email || '',
        customer_phone: project.customer_phone || '',
        discount: 0,
        tax_percent: 0,
        advance_paid: Number(project.advance_amount) || 0,
        status: 'Paid',
        notes: 'Thank you for choosing Techno Dorbit!',
        items: defaultItems,
      });
      setInvModal(project);
    } catch (err) {
      alert(err.message);
    }
  };

  const updateItem = (idx, field, val) => {
    setInvForm((prev) => {
      const next = [...prev.items];
      next[idx] = { ...next[idx], [field]: val };
      return { ...prev, items: next };
    });
  };

  const addItemRow = () => {
    setInvForm((prev) => ({
      ...prev,
      items: [...prev.items, { description: '', quantity: 1, rate: '' }],
    }));
  };

  const removeItemRow = (idx) => {
    setInvForm((prev) => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== idx),
    }));
  };

  const subtotal = invForm.items.reduce(
    (sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.rate) || 0),
    0
  );
  const taxable = Math.max(0, subtotal - (Number(invForm.discount) || 0));
  const taxAmt = (taxable * (Number(invForm.tax_percent) || 0)) / 100;
  const totalAmount = taxable + taxAmt;
  const balanceDue = Math.max(0, totalAmount - (Number(invForm.advance_paid) || 0));

  const submitInvoice = async (e) => {
    e.preventDefault();
    setInvError('');
    if (totalAmount <= 0) {
      setInvError('Please enter a valid price greater than 0.');
      return;
    }
    setSavingInv(true);
    try {
      const created = await api.createInvoice({
        invoice_number: invForm.invoice_number,
        project_id: invModal.id,
        customer_id: invModal.customer_id,
        customer_name: invForm.customer_name,
        customer_email: invForm.customer_email,
        customer_phone: invForm.customer_phone,
        issue_date: invForm.issue_date,
        discount: Number(invForm.discount) || 0,
        tax_percent: Number(invForm.tax_percent) || 0,
        advance_paid: Number(invForm.advance_paid) || 0,
        status: invForm.status,
        notes: invForm.notes,
        items: invForm.items.map((it) => ({
          description: it.description || invModal.title,
          quantity: Number(it.quantity) || 1,
          rate: Number(it.rate) || 0,
        })),
      });
      await downloadInvoicePdf(created);
      setInvModal(null);
      if (selectedProjectId) {
        // Trigger reload of detail page by toggling briefly or passing callback
        onSelectProject?.(null);
        setTimeout(() => onSelectProject?.(invModal.id), 10);
      } else {
        await load();
      }
    } catch (err) {
      setInvError(err.message);
    } finally {
      setSavingInv(false);
    }
  };

  const redownloadExistingPdf = async (invoiceId) => {
    try {
      const inv = await api.getInvoice(invoiceId);
      await downloadInvoicePdf(inv);
    } catch (err) {
      alert(err.message);
    }
  };

  return (
    <div>
      {selectedProjectId ? (
        <ProjectDetail
          projectId={selectedProjectId}
          onBack={() => onSelectProject?.(null)}
          onOpenInvoice={openGenerateInvoice}
        />
      ) : (
        <div className="card panel">
          {pageError && <div className="error-text">{pageError}</div>}

          <div className="toolbar" style={{ marginBottom: 14 }}>
            <div className="leads-tabs" style={{ marginBottom: 0 }}>
              <button
                type="button"
                className={`leads-tab ${statusFilter === 'All' ? 'active' : ''}`}
                onClick={() => setStatusFilter('All')}
              >
                <span>All</span>
                <span className="leads-tab-count">{projects.length}</span>
              </button>
              {statusTabOrder.map((st) => {
                const meta = getProjectStatusMeta(st);
                return (
                  <button
                    key={st}
                    type="button"
                    className={`leads-tab ${statusFilter === st ? 'active' : ''}`}
                    onClick={() => setStatusFilter(st)}
                  >
                    <span>{meta.shortLabel}</span>
                    <span className="leads-tab-count">{statusCounts[st] || 0}</span>
                  </button>
                );
              })}
            </div>

            <button className="btn btn-primary" onClick={openAddProject}>
              <Plus size={16} /> Add Project
            </button>
          </div>

          <div className="toolbar">
            <div className="search-box">
              <Search size={15} />
              <input
                className="input"
                placeholder="Search projects or clients..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          {loading ? (
            <div className="empty-state">Loading projects...</div>
          ) : visibleProjects.length === 0 ? (
            <div className="empty-state">
              {statusFilter === 'All'
                ? 'No projects found. Click "Add Project" or convert a lead with a project.'
                : `No projects marked "${statusFilter}".`}
            </div>
          ) : (
            <>
              <div className="table-wrap desktop-table">
                <table>
                  <thead>
                    <tr>
                      <th>Project (Click to Open)</th>
                      <th>Customer</th>
                      <th>Work / Services</th>
                      <th>Status</th>
                      <th>Advance / Price</th>
                      <th>Invoice</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleProjects.map((p) => {
                      const statusMeta = getProjectStatusMeta(p.project_status);
                      const running = getProjectRunningInfo(p);
                      const adv = Number(p.advance_amount || 0);
                      const tot = Number(p.total_amount || 0);
                      return (
                        <tr key={p.id}>
                          <td>
                            <button
                              className="project-link-btn"
                              onClick={() => onSelectProject?.(p.id)}
                              title="Open project description, work list & advance details"
                            >
                              {p.title}
                            </button>
                            <div className="sub-meta">
                              {running.label} · Started {formatDate(p.start_date)}
                            </div>
                          </td>
                          <td>
                            <div style={{ fontWeight: 500 }}>{p.customer_name}</div>
                            <div className="sub-meta">{p.customer_phone}</div>
                          </td>
                          <td>
                            {p.services?.length > 0 ? (
                              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                                {p.services.map((s) => (
                                  <span key={s} className="badge badge-blue">
                                    {s}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span style={{ color: '#94a3b8' }}>—</span>
                            )}
                          </td>
                          <td>
                            <select
                              className="select compact"
                              value={p.project_status}
                              onChange={(e) => handleStatusChange(p.id, e.target.value)}
                              style={{
                                backgroundColor: statusMeta.bg,
                                color: statusMeta.color,
                                fontWeight: 600,
                                borderColor: 'transparent',
                                minWidth: 162,
                                height: 34,
                                padding: '5px 28px 5px 10px',
                              }}
                            >
                              {PROJECT_STATUSES.map((st) => (
                                <option
                                  key={st}
                                  value={st}
                                  style={{ background: '#fff', color: '#0f172a' }}
                                >
                                  {st}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="nowrap">
                            {adv > 0 || tot > 0 ? (
                              <div style={{ fontSize: 12.5 }}>
                                {adv > 0 && (
                                  <div style={{ color: '#059669', fontWeight: 600 }}>
                                    Adv: {formatCurrency(adv)}
                                  </div>
                                )}
                                {tot > 0 && (
                                  <div style={{ color: '#64748b' }}>
                                    Total: {formatCurrency(tot)}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span style={{ color: '#94a3b8', fontSize: 12.5 }}>Click Details</span>
                            )}
                          </td>
                          <td>
                            {p.stage === 'Completed' ? (
                              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                <button
                                  className="btn btn-primary btn-sm"
                                  onClick={() => openGenerateInvoice(p)}
                                >
                                  <FileText size={13} /> Generate Invoice
                                </button>
                                {p.latest_invoice_id && (
                                  <button
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => redownloadExistingPdf(p.latest_invoice_id)}
                                    title={`Download ${p.latest_invoice_number}`}
                                  >
                                    <Download size={13} /> {p.latest_invoice_number}
                                  </button>
                                )}
                              </div>
                            ) : (
                              <span style={{ fontSize: 12, color: '#94a3b8' }}>
                                Complete to invoice
                              </span>
                            )}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <div className="table-actions">
                              <button
                                className="btn btn-secondary btn-sm"
                                onClick={() => onSelectProject?.(p.id)}
                                title="Open full project description & advance"
                              >
                                <Eye size={13} /> Details
                              </button>
                              <button
                                className="btn btn-danger-ghost btn-sm"
                                onClick={() => deleteProject(p)}
                                title="Delete project"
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
                {visibleProjects.map((p) => {
                  const statusMeta = getProjectStatusMeta(p.project_status);
                  const running = getProjectRunningInfo(p);
                  const adv = Number(p.advance_amount || 0);
                  const tot = Number(p.total_amount || 0);
                  return (
                    <div key={p.id} className="m-card">
                      <div className="m-card-head">
                        <div>
                          <button
                            className="project-link-btn"
                            style={{ fontSize: 15.5 }}
                            onClick={() => onSelectProject?.(p.id)}
                          >
                            {p.title}
                          </button>
                          <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 2 }}>
                            {p.customer_name} · {running.label}
                          </div>
                        </div>
                        <select
                          className="select"
                          value={p.project_status}
                          onChange={(e) => handleStatusChange(p.id, e.target.value)}
                          style={{
                            width: 'auto',
                            background: statusMeta.bg,
                            color: statusMeta.color,
                            fontWeight: 600,
                            borderColor: 'transparent',
                            padding: '5px 8px',
                            fontSize: 12,
                          }}
                        >
                          {PROJECT_STATUSES.map((st) => (
                            <option key={st} value={st} style={{ background: '#fff', color: '#0f172a' }}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="m-card-meta">
                        {p.services?.length > 0 && (
                          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                            {p.services.map((s) => (
                              <span key={s} className="badge badge-blue">
                                {s}
                              </span>
                            ))}
                          </div>
                        )}
                        {(adv > 0 || tot > 0) && (
                          <div style={{ display: 'flex', gap: 14, marginTop: 4, fontSize: 13 }}>
                            {tot > 0 && <span>Total: <strong>{formatCurrency(tot)}</strong></span>}
                            {adv > 0 && (
                              <span style={{ color: '#059669' }}>
                                Adv: <strong>{formatCurrency(adv)}</strong>
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="m-card-actions">
                        <button
                          className="btn btn-secondary btn-sm"
                          onClick={() => onSelectProject?.(p.id)}
                        >
                          <Eye size={13} /> Details
                        </button>
                        {p.stage === 'Completed' && (
                          <button
                            className="btn btn-primary btn-sm"
                            onClick={() => openGenerateInvoice(p)}
                          >
                            <FileText size={13} /> Invoice
                          </button>
                        )}
                        {p.latest_invoice_id && (
                          <button
                            className="btn btn-secondary btn-sm"
                            onClick={() => redownloadExistingPdf(p.latest_invoice_id)}
                          >
                            <Download size={13} /> PDF
                          </button>
                        )}
                        <button
                          className="btn btn-danger-ghost btn-sm"
                          style={{ flex: '0 0 auto' }}
                          onClick={() => deleteProject(p)}
                          aria-label="Delete project"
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
      )}

      {/* Add Project Modal */}
      {projModal && (
        <Modal
          title="Add New Project"
          onClose={() => setProjModal(false)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setProjModal(false)}>
                Cancel
              </button>
              <button className="btn btn-primary" form="project-form" type="submit" disabled={saving}>
                {saving ? 'Creating...' : 'Create & Open Project'}
              </button>
            </>
          }
        >
          {formError && <div className="error-text">{formError}</div>}
          <form id="project-form" onSubmit={saveNewProject}>
            <div className="form-field">
              <label className="form-label">Project Title *</label>
              <input
                className="input"
                required
                placeholder="e.g. E-Commerce Website + Logo"
                value={projForm.title}
                onChange={(e) => setProjForm({ ...projForm, title: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label className="form-label">Customer *</label>
              <select
                className="select"
                required
                value={projForm.customer_id}
                onChange={(e) => {
                  const cust = customers.find((c) => String(c.id) === e.target.value);
                  setProjForm({
                    ...projForm,
                    customer_id: e.target.value,
                    services: cust?.services || [],
                  });
                }}
              >
                <option value="">Select customer...</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label className="form-label">Project Status</label>
              <select
                className="select"
                value={projForm.project_status}
                onChange={(e) => {
                  const nextStatus = e.target.value;
                  setProjForm({
                    ...projForm,
                    project_status: nextStatus,
                    stage: syncStageWithProjectStatus(nextStatus, projForm.stage),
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
            <div className="form-field">
              <label className="form-label">Work / Services Included</label>
              <div className="service-pills">
                {categories.map((cat) => {
                  const selected = projForm.services.includes(cat.name);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      className={`service-pill ${selected ? 'selected' : ''}`}
                      onClick={() => toggleNewProjService(cat.name)}
                    >
                      {selected ? '✓ ' : ''}
                      {cat.name}
                    </button>
                  );
                })}
                {projForm.extra_services.map((extra, idx) => (
                  <button
                    key={`${extra.name}-${idx}`}
                    type="button"
                    className="service-pill selected"
                    onClick={() => removeNewExtraService(idx)}
                  >
                    ✓ {extra.name}
                    {extra.price > 0 ? ` (${formatCurrency(extra.price)})` : ''} ×
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                <input
                  className="input"
                  style={{ flex: '1 1 170px' }}
                  placeholder="Other service (e.g. Hosting)..."
                  value={otherNewService}
                  onChange={(e) => setOtherNewService(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addOtherNewProjService();
                    }
                  }}
                />
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="0.01"
                  style={{ flex: '1 1 100px', maxWidth: 130 }}
                  placeholder="Price (₹)"
                  value={otherNewPrice}
                  onChange={(e) => setOtherNewPrice(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addOtherNewProjService();
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={addOtherNewProjService}
                >
                  + Add
                </button>
              </div>
            </div>
            <div className="form-grid" style={{ marginBottom: 14 }}>
              <div className="form-field">
                <label className="form-label">Total Price (₹)</label>
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="0.01"
                  value={projForm.total_amount}
                  onChange={(e) => setProjForm({ ...projForm, total_amount: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label className="form-label">Advance Paid (₹)</label>
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="0.01"
                  value={projForm.advance_amount}
                  onChange={(e) => setProjForm({ ...projForm, advance_amount: e.target.value })}
                />
              </div>
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label className="form-label">Description / Notes</label>
              <textarea
                className="textarea"
                rows={2}
                placeholder="Scope or deliverables..."
                value={projForm.notes}
                onChange={(e) => setProjForm({ ...projForm, notes: e.target.value })}
              />
            </div>
          </form>
        </Modal>
      )}

      {/* Generate Invoice Modal */}
      {invModal && (
        <Modal
          wide
          title={`Generate Invoice — ${invModal.title}`}
          onClose={() => setInvModal(null)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setInvModal(null)}>
                Cancel
              </button>
              <button
                className="btn btn-primary"
                form="invoice-form"
                type="submit"
                disabled={savingInv}
              >
                <Download size={15} />
                {savingInv ? 'Generating...' : 'Generate Invoice & Download PDF'}
              </button>
            </>
          }
        >
          {invError && <div className="error-text">{invError}</div>}
          <form id="invoice-form" onSubmit={submitInvoice}>
            <div className="form-grid" style={{ marginBottom: 14 }}>
              <div className="form-field">
                <label className="form-label">Invoice Number *</label>
                <input
                  className="input"
                  required
                  value={invForm.invoice_number}
                  onChange={(e) => setInvForm({ ...invForm, invoice_number: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label className="form-label">Invoice Date *</label>
                <input
                  className="input"
                  type="date"
                  required
                  value={invForm.issue_date}
                  onChange={(e) => setInvForm({ ...invForm, issue_date: e.target.value })}
                />
              </div>
            </div>

            <div className="form-grid" style={{ marginBottom: 14 }}>
              <div className="form-field">
                <label className="form-label">Client Name *</label>
                <input
                  className="input"
                  required
                  value={invForm.customer_name}
                  onChange={(e) => setInvForm({ ...invForm, customer_name: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label className="form-label">Payment Status</label>
                <select
                  className="select"
                  value={invForm.status}
                  onChange={(e) => setInvForm({ ...invForm, status: e.target.value })}
                >
                  <option value="Paid">Paid</option>
                  <option value="Pending">Pending</option>
                </select>
              </div>
            </div>

            <div className="form-grid" style={{ marginBottom: 16 }}>
              <div className="form-field">
                <label className="form-label">Client Phone</label>
                <input
                  className="input"
                  value={invForm.customer_phone}
                  onChange={(e) => setInvForm({ ...invForm, customer_phone: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label className="form-label">Client Email</label>
                <input
                  className="input"
                  value={invForm.customer_email}
                  onChange={(e) => setInvForm({ ...invForm, customer_email: e.target.value })}
                />
              </div>
            </div>

            <div style={{ marginBottom: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <label className="form-label" style={{ margin: 0 }}>
                  Pricing Items
                </label>
                <button type="button" className="btn btn-secondary btn-sm" onClick={addItemRow}>
                  <Plus size={13} /> Add Extra Service
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {invForm.items.map((item, idx) => (
                  <div key={idx} className="invoice-item-row">
                    <input
                      className="input"
                      required
                      placeholder="Service description"
                      value={item.description}
                      onChange={(e) => updateItem(idx, 'description', e.target.value)}
                    />
                    <input
                      className="input"
                      type="number"
                      min="1"
                      step="1"
                      required
                      value={item.quantity}
                      onChange={(e) => updateItem(idx, 'quantity', e.target.value)}
                    />
                    <input
                      className="input"
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      placeholder="Price"
                      value={item.rate}
                      onChange={(e) => updateItem(idx, 'rate', e.target.value)}
                    />
                    <div style={{ fontWeight: 600, fontSize: 13, textAlign: 'right' }}>
                      {formatCurrency((Number(item.quantity) || 0) * (Number(item.rate) || 0))}
                    </div>
                    {invForm.items.length > 1 ? (
                      <button
                        type="button"
                        className="btn btn-danger-ghost btn-sm"
                        onClick={() => removeItemRow(idx)}
                      >
                        <Trash2 size={14} />
                      </button>
                    ) : (
                      <span />
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="form-grid" style={{ marginBottom: 14 }}>
              <div className="form-field">
                <label className="form-label">Discount (₹)</label>
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="0.01"
                  value={invForm.discount}
                  onChange={(e) => setInvForm({ ...invForm, discount: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label className="form-label">Tax / GST (%)</label>
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="0.01"
                  value={invForm.tax_percent}
                  onChange={(e) => setInvForm({ ...invForm, tax_percent: e.target.value })}
                />
              </div>
            </div>

            <div className="form-grid" style={{ marginBottom: 14 }}>
              <div className="form-field">
                <label className="form-label">Advance Already Paid (₹)</label>
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="0.01"
                  value={invForm.advance_paid}
                  onChange={(e) => setInvForm({ ...invForm, advance_paid: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label className="form-label">Notes / Payment Details</label>
                <input
                  className="input"
                  value={invForm.notes}
                  onChange={(e) => setInvForm({ ...invForm, notes: e.target.value })}
                />
              </div>
            </div>

            <div
              style={{
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: 10,
                padding: '12px 16px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 12,
              }}
            >
              <div>
                <div style={{ color: '#475569', fontSize: 12.5 }}>Final Invoice Total</div>
                <strong style={{ fontSize: 19, color: '#0284c7' }}>
                  {formatCurrency(totalAmount)}
                </strong>
              </div>
              {Number(invForm.advance_paid) > 0 && (
                <div style={{ textAlign: 'right' }}>
                  <div style={{ color: '#059669', fontSize: 12.5 }}>
                    Advance Paid: {formatCurrency(invForm.advance_paid)}
                  </div>
                  <strong style={{ fontSize: 16, color: '#0f172a' }}>
                    Balance Due: {formatCurrency(balanceDue)}
                  </strong>
                </div>
              )}
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
