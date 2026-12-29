import { useEffect, useState } from 'react';
import { Plus, Search, Tags, Edit3, Trash2, FolderPlus, FolderOpen, Eye, MessageCircle } from 'lucide-react';
import { api } from '../api/client';
import { uploadCustomerIdProof } from '../api/agreements';
import Modal from '../components/Modal';
import CustomerDetail from './CustomerDetail';
import { sanitizeWhatsAppNumber } from '../utils/agreementContent';
import { formatDate, todayDateKey } from '../utils/format';
import { PROJECT_STATUSES } from '../utils/projectStatus';

const COLOR_PRESETS = ['#0EA5E9', '#10B981', '#06B6D4', '#2563EB', '#6366F1', '#F59E0B', '#EC4899'];

export default function Customers({ onOpenProject, selectedCustomerId, onSelectCustomer }) {
  const [customers, setCustomers] = useState([]);
  const [categories, setCategories] = useState([]);
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pageError, setPageError] = useState('');

  const [custModal, setCustModal] = useState(null);
  const [custForm, setCustForm] = useState({
    name: '',
    company_name: '',
    project_name: '',
    phone: '',
    email: '',
    services: [],
  });
  const [idProofFile, setIdProofFile] = useState(null);
  const [formError, setFormError] = useState('');

  const [catModalOpen, setCatModalOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState('#0EA5E9');
  const [catError, setCatError] = useState('');

  // Quick Add Project from Customer
  const [projModal, setProjModal] = useState(null); // customer
  const [projForm, setProjForm] = useState({
    title: '',
    project_status: 'Ongoing',
    services: [],
    total_amount: '',
    advance_amount: '',
    notes: '',
  });

  const load = async () => {
    try {
      setPageError('');
      const [custRows, catRows] = await Promise.all([
        api.getCustomers({ category_id: categoryFilter, search }),
        api.getCategories(),
      ]);
      setCustomers(custRows);
      setCategories(catRows);
    } catch (err) {
      setPageError(err.message || 'Failed to load customers.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!selectedCustomerId) load();
  }, [categoryFilter, search, selectedCustomerId]);

  const openAddCustomer = () => {
    setFormError('');
    setIdProofFile(null);
    setCustForm({
      name: '',
      company_name: '',
      project_name: '',
      phone: '',
      email: '',
      services: categories[0]?.name ? [categories[0].name] : [],
    });
    setCustModal({ mode: 'add' });
  };

  const openEditCustomer = (c) => {
    setFormError('');
    setIdProofFile(null);
    setCustForm({
      name: c.name,
      company_name: c.company_name || '',
      project_name: c.project_name || '',
      phone: c.phone,
      email: c.email || '',
      services: c.services?.length ? c.services : c.category_name ? [c.category_name] : [],
    });
    setCustModal({ mode: 'edit', customer: c });
  };

  const toggleCustService = (name) => {
    setCustForm((prev) => ({
      ...prev,
      services: prev.services.includes(name)
        ? prev.services.filter((s) => s !== name)
        : [...prev.services, name],
    }));
  };

  const saveCustomer = async (e) => {
    e.preventDefault();
    if (saving) return;
    setFormError('');
    setSaving(true);
    try {
      const primaryCat = categories.find((cat) => cat.name === custForm.services[0]);
      const payload = {
        name: custForm.name,
        company_name: custForm.company_name,
        project_name: custForm.project_name,
        phone: custForm.phone,
        email: custForm.email,
        category_id: primaryCat?.id || null,
        services: custForm.services,
      };
      let savedCustomer;
      if (custModal.mode === 'add') {
        savedCustomer = await api.createCustomer(payload);
      } else {
        savedCustomer = await api.updateCustomer(custModal.customer.id, payload);
      }
      if (idProofFile && savedCustomer?.id) {
        await uploadCustomerIdProof(savedCustomer.id, idProofFile);
      }
      setCustModal(null);
      await load();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const deleteCustomer = async (c) => {
    if (!window.confirm(`Delete customer "${c.name}"? Their projects will also be removed.`)) return;
    try {
      setPageError('');
      await api.deleteCustomer(c.id);
      await load();
    } catch (err) {
      setPageError(err.message || 'Could not delete customer.');
    }
  };

  const addCategory = async (e) => {
    e.preventDefault();
    if (saving) return;
    setCatError('');
    setSaving(true);
    try {
      await api.createCategory({ name: newCatName, color: newCatColor });
      setNewCatName('');
      await load();
    } catch (err) {
      setCatError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const removeCategory = async (cat) => {
    if (!window.confirm(`Delete category "${cat.name}"?`)) return;
    try {
      setCatError('');
      await api.deleteCategory(cat.id);
      if (String(categoryFilter) === String(cat.id)) setCategoryFilter('All');
      await load();
    } catch (err) {
      setCatError(err.message || 'Could not delete category.');
    }
  };

  const openCreateProjectForCustomer = (c) => {
    setFormError('');
    setProjForm({
      title: `${c.name} Project`,
      project_status: 'Ongoing',
      services: c.services?.length ? c.services : c.category_name ? [c.category_name] : [],
      total_amount: '',
      advance_amount: '',
      notes: '',
    });
    setProjModal(c);
  };

  const toggleProjService = (name) => {
    setProjForm((prev) => ({
      ...prev,
      services: prev.services.includes(name)
        ? prev.services.filter((s) => s !== name)
        : [...prev.services, name],
    }));
  };

  const submitCustomerProject = async (e) => {
    e.preventDefault();
    if (saving) return;
    setFormError('');
    setSaving(true);
    try {
      const created = await api.createProject({
        title: projForm.title,
        customer_id: projModal.id,
        project_status: projForm.project_status,
        stage: projForm.project_status === 'Completed' ? 'Completed' : 'Planning',
        services: projForm.services,
        total_amount: Number(projForm.total_amount) || 0,
        advance_amount: Number(projForm.advance_amount) || 0,
        start_date: todayDateKey(),
        notes: projForm.notes,
      });
      setProjModal(null);
      onOpenProject?.(created.id);
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const getCategoryColor = (name) => {
    const found = categories.find((cat) => cat.name === name);
    return found?.color || '#0EA5E9';
  };

  if (selectedCustomerId) {
    return (
      <CustomerDetail
        customerId={selectedCustomerId}
        onBack={() => onSelectCustomer?.(null)}
        onOpenProject={onOpenProject}
      />
    );
  }

  return (
    <div className="card panel">
      {pageError && <div className="error-text">{pageError}</div>}
      <div className="toolbar">
        <div className="toolbar-group">
          <div className="search-box">
            <Search size={15} />
            <input
              className="input"
              placeholder="Search customer, phone, or project..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            className="select compact"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="All">All Categories</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
        </div>

        <div className="toolbar-group">
          <button className="btn btn-secondary" onClick={() => setCatModalOpen(true)}>
            <Tags size={15} /> Manage Categories
          </button>
          <button className="btn btn-primary" onClick={openAddCustomer}>
            <Plus size={16} /> Add Customer
          </button>
        </div>
      </div>

      {loading ? (
        <div className="empty-state">Loading customers...</div>
      ) : customers.length === 0 ? (
        <div className="empty-state">
          No customers yet. Mark a lead as &ldquo;Deal Done&rdquo; or click &ldquo;Add Customer&rdquo;.
        </div>
      ) : (
        <>
          <div className="table-wrap desktop-table">
            <table>
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Project / Website</th>
                  <th>Contact</th>
                  <th>Categories</th>
                  <th>Projects</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {customers.map((c) => {
                  const svcList = c.services?.length
                    ? c.services
                    : c.category_name
                      ? [c.category_name]
                      : [];
                  const waNum = sanitizeWhatsAppNumber(c.phone);
                  const showCompany =
                    c.company_name &&
                    c.company_name.trim().toLowerCase() !==
                      String(c.display_project_name || '').trim().toLowerCase();
                  return (
                    <tr key={c.id}>
                      <td>
                        <button
                          className="project-link-btn"
                          style={{ fontSize: 14.5 }}
                          onClick={() => onSelectCustomer?.(c.id)}
                          title="Open Customer Details & Client Agreement"
                        >
                          {c.name}
                        </button>
                        {showCompany && <div className="sub-meta">{c.company_name}</div>}
                        <div className="sub-meta" style={{ color: '#94a3b8', fontSize: 11.5 }}>
                          Added {formatDate(c.created_at?.slice(0, 10))}
                          {c.email ? ` · ${c.email}` : ''}
                        </div>
                      </td>
                      <td>
                        {c.display_project_name ? (
                          <span style={{ fontWeight: 500, color: '#334155' }}>
                            {c.display_project_name}
                          </span>
                        ) : (
                          <span style={{ color: '#94a3b8' }}>—</span>
                        )}
                      </td>
                      <td className="nowrap">
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                          <a href={`tel:${c.phone}`} className="phone-link">
                            {c.phone}
                          </a>
                          {waNum && (
                            <a
                              href={`https://wa.me/${waNum}`}
                              target="_blank"
                              rel="noreferrer"
                              className="btn btn-whatsapp btn-sm"
                              style={{ padding: '0 8px', height: 28 }}
                              title="Chat on WhatsApp"
                            >
                              <MessageCircle size={13} />
                            </a>
                          )}
                        </div>
                      </td>
                      <td>
                        {svcList.length > 0 ? (
                          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                            {svcList.map((svc) => {
                              const col = getCategoryColor(svc);
                              return (
                                <span
                                  key={svc}
                                  className="badge"
                                  style={{ background: `${col}18`, color: col }}
                                >
                                  {svc}
                                </span>
                              );
                            })}
                          </div>
                        ) : (
                          <span className="badge badge-slate">Uncategorized</span>
                        )}
                      </td>
                      <td className="nowrap">
                        {c.latest_project_id ? (
                          <button
                            className="btn btn-secondary btn-sm"
                            onClick={() => onOpenProject?.(c.latest_project_id)}
                            title="Open Project Description"
                          >
                            <FolderOpen size={13} /> {c.project_count} Open
                          </button>
                        ) : (
                          <span style={{ color: '#94a3b8' }}>0</span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div className="table-actions">
                          <button
                            className="btn btn-secondary btn-sm"
                            onClick={() => onSelectCustomer?.(c.id)}
                            title="Open Customer Details, ID Proof & Client Agreement"
                          >
                            <Eye size={13} /> Details
                          </button>
                          <button
                            className="btn btn-success btn-sm"
                            onClick={() => openCreateProjectForCustomer(c)}
                            title="Start a new project for this customer"
                          >
                            <FolderPlus size={13} /> Project
                          </button>
                          <button
                            className="btn btn-secondary btn-sm"
                            onClick={() => openEditCustomer(c)}
                            title="Edit customer"
                          >
                            <Edit3 size={13} />
                          </button>
                          <button
                            className="btn btn-danger-ghost btn-sm"
                            onClick={() => deleteCustomer(c)}
                            title="Delete customer"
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
            {customers.map((c) => {
              const svcList = c.services?.length
                ? c.services
                : c.category_name
                  ? [c.category_name]
                  : [];
              return (
                <div key={c.id} className="m-card">
                  <div className="m-card-head">
                    <div>
                      <button
                        className="project-link-btn"
                        style={{ fontSize: 15.5 }}
                        onClick={() => onSelectCustomer?.(c.id)}
                      >
                        {c.name}
                      </button>
                      {c.company_name && (
                        <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 2 }}>
                          {c.company_name}
                        </div>
                      )}
                    </div>
                    {c.display_project_name && (
                      <span className="badge badge-slate">{c.display_project_name}</span>
                    )}
                  </div>

                  <div className="m-card-meta">
                    <a href={`tel:${c.phone}`} className="phone-link">
                      {c.phone}
                    </a>
                    {c.email && <div>{c.email}</div>}
                    {svcList.length > 0 && (
                      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 4 }}>
                        {svcList.map((svc) => {
                          const col = getCategoryColor(svc);
                          return (
                            <span
                              key={svc}
                              className="badge"
                              style={{ background: `${col}18`, color: col }}
                            >
                              {svc}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="m-card-actions">
                    <button
                      className="btn btn-primary btn-sm"
                      onClick={() => onSelectCustomer?.(c.id)}
                    >
                      <Eye size={13} /> Details &amp; Agreement
                    </button>
                    <button
                      className="btn btn-success btn-sm"
                      onClick={() => openCreateProjectForCustomer(c)}
                    >
                      <FolderPlus size={13} /> + Project
                    </button>
                    {c.latest_project_id && (
                      <button
                        className="btn btn-secondary btn-sm"
                        onClick={() => onOpenProject?.(c.latest_project_id)}
                      >
                        <FolderOpen size={13} /> {c.project_count}
                      </button>
                    )}
                    <button
                      className="btn btn-secondary btn-sm"
                      style={{ flex: '0 0 auto' }}
                      onClick={() => openEditCustomer(c)}
                      aria-label="Edit customer"
                    >
                      <Edit3 size={14} />
                    </button>
                    <button
                      className="btn btn-danger-ghost btn-sm"
                      style={{ flex: '0 0 auto' }}
                      onClick={() => deleteCustomer(c)}
                      aria-label="Delete customer"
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

      {/* Add / Edit Customer Modal */}
      {custModal && (
        <Modal
          title={custModal.mode === 'add' ? 'Add Customer' : 'Edit Customer'}
          onClose={() => setCustModal(null)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setCustModal(null)}>
                Cancel
              </button>
              <button className="btn btn-primary" form="customer-form" type="submit" disabled={saving}>
                {saving ? 'Saving...' : 'Save Customer'}
              </button>
            </>
          }
        >
          {formError && <div className="error-text">{formError}</div>}
          <form id="customer-form" onSubmit={saveCustomer}>
            <div className="form-grid" style={{ marginBottom: 14 }}>
              <div className="form-field">
                <label className="form-label">Name *</label>
                <input
                  className="input"
                  required
                  value={custForm.name}
                  onChange={(e) => setCustForm({ ...custForm, name: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label className="form-label">Company Name</label>
                <input
                  className="input"
                  placeholder="Optional"
                  value={custForm.company_name}
                  onChange={(e) => setCustForm({ ...custForm, company_name: e.target.value })}
                />
              </div>
            </div>
            <div className="form-field">
              <label className="form-label">Project Name / Website (e.g. abc.com)</label>
              <input
                className="input"
                placeholder="e.g. abc.com"
                value={custForm.project_name}
                onChange={(e) => setCustForm({ ...custForm, project_name: e.target.value })}
              />
            </div>
            <div className="form-grid" style={{ marginBottom: 14 }}>
              <div className="form-field">
                <label className="form-label">Phone Number *</label>
                <input
                  className="input"
                  required
                  value={custForm.phone}
                  onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label className="form-label">Email</label>
                <input
                  className="input"
                  type="email"
                  value={custForm.email}
                  onChange={(e) => setCustForm({ ...custForm, email: e.target.value })}
                />
              </div>
            </div>
            <div className="form-field">
              <label className="form-label">Customer ID Proof Image (Optional)</label>
              <input
                className="input"
                type="file"
                accept="image/png,image/jpeg,image/jpg,image/webp"
                onChange={(e) => setIdProofFile(e.target.files?.[0] || null)}
              />
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label className="form-label">Categories / Services (select one or more)</label>
              <div className="service-pills">
                {categories.map((cat) => {
                  const selected = custForm.services.includes(cat.name);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      className={`service-pill ${selected ? 'selected' : ''}`}
                      onClick={() => toggleCustService(cat.name)}
                    >
                      {selected ? '✓ ' : ''}
                      {cat.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </form>
        </Modal>
      )}

      {/* Quick Create Project from Customer Modal */}
      {projModal && (
        <Modal
          title={`New Project — ${projModal.name}`}
          onClose={() => setProjModal(null)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setProjModal(null)}>
                Cancel
              </button>
              <button className="btn btn-primary" form="cust-proj-form" type="submit" disabled={saving}>
                {saving ? 'Creating...' : 'Create & Open Project'}
              </button>
            </>
          }
        >
          {formError && <div className="error-text">{formError}</div>}
          <form id="cust-proj-form" onSubmit={submitCustomerProject}>
            <div className="form-grid" style={{ marginBottom: 14 }}>
              <div className="form-field" style={{ marginBottom: 0 }}>
                <label className="form-label">Project Title *</label>
                <input
                  className="input"
                  required
                  value={projForm.title}
                  onChange={(e) => setProjForm({ ...projForm, title: e.target.value })}
                />
              </div>
              <div className="form-field" style={{ marginBottom: 0 }}>
                <label className="form-label">Project Status</label>
                <select
                  className="select"
                  value={projForm.project_status}
                  onChange={(e) => setProjForm({ ...projForm, project_status: e.target.value })}
                >
                  {PROJECT_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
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
                      onClick={() => toggleProjService(cat.name)}
                    >
                      {selected ? '✓ ' : ''}
                      {cat.name}
                    </button>
                  );
                })}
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
                <label className="form-label">Advance Received (₹)</label>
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
              <label className="form-label">Description / Scope</label>
              <textarea
                className="textarea"
                rows={2}
                placeholder="Details of work to be done..."
                value={projForm.notes}
                onChange={(e) => setProjForm({ ...projForm, notes: e.target.value })}
              />
            </div>
          </form>
        </Modal>
      )}

      {/* Admin Category Manager Modal */}
      {catModalOpen && (
        <Modal
          title="Admin — Customer Categories"
          onClose={() => setCatModalOpen(false)}
          footer={
            <button className="btn btn-secondary" onClick={() => setCatModalOpen(false)}>
              Done
            </button>
          }
        >
          {catError && <div className="error-text">{catError}</div>}
          <form onSubmit={addCategory} style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              className="input"
              style={{ flex: '1 1 200px' }}
              required
              placeholder="New category name (e.g. Mobile App)"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
            />
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {COLOR_PRESETS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setNewCatColor(c)}
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: '50%',
                    border: newCatColor === c ? '2px solid #0f172a' : '2px solid transparent',
                    background: c,
                    cursor: 'pointer',
                  }}
                  aria-label={`Color ${c}`}
                />
              ))}
            </div>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              Add
            </button>
          </form>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {categories.map((cat) => (
              <div
                key={cat.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '9px 12px',
                  border: '1px solid #e2e8f0',
                  borderRadius: 9,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span
                    style={{
                      width: 11,
                      height: 11,
                      borderRadius: '50%',
                      background: cat.color,
                    }}
                  />
                  <span style={{ fontWeight: 600, fontSize: 13.5 }}>{cat.name}</span>
                  <span style={{ fontSize: 12, color: '#64748b' }}>
                    ({cat.customer_count || 0} customers)
                  </span>
                </div>
                <button
                  className="btn btn-danger-ghost btn-sm"
                  onClick={() => removeCategory(cat)}
                  title="Delete category"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}
