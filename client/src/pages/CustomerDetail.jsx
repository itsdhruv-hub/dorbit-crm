import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Phone,
  Mail,
  Building2,
  Globe,
  Upload,
  Trash2,
  Eye,
  FileCheck2,
  Send,
  Copy,
  Check,
  Download,
  History,
  PlusCircle,
  ExternalLink,
  AlertCircle,
  ShieldCheck,
  FolderOpen,
  FileCode2,
} from 'lucide-react';
import { api } from '../api/client';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../lib/supabase';
import {
  createNewAgreementVersion,
  createOrPrepareAgreement,
  getCustomerFullDetails,
  markAgreementShared,
  removeCustomerIdProof,
  uploadCustomerIdProof,
  validateAgreementInputs,
} from '../api/agreements';
import Modal from '../components/Modal';
import { buildWhatsAppMessage, buildWhatsAppShareUrl } from '../utils/agreementContent';
import { generateStandaloneAgreementHtml } from '../utils/agreementHtml';
import { downloadPdfBlob, generateAgreementPdf } from '../utils/agreementPdf';
import { formatCurrency, formatDate, formatDateTime, getProjectRunningInfo } from '../utils/format';
import { getProjectStatusMeta } from '../utils/projectStatus';

const STATUS_BADGE = {
  Draft: 'badge-slate',
  Sent: 'badge-blue',
  Viewed: 'badge-amber',
  Signed: 'badge-green',
  Expired: 'badge-red',
};

export default function CustomerDetail({ customerId, onBack, onOpenProject }) {
  const [details, setDetails] = useState(null);
  const [categories, setCategories] = useState([]);
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionMsg, setActionMsg] = useState('');
  const [busy, setBusy] = useState(false);

  // Edit Customer info modal / inline
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({
    name: '',
    company_name: '',
    project_name: '',
    phone: '',
    email: '',
    services: [],
  });

  // ID Proof preview modal
  const [idPreviewOpen, setIdPreviewOpen] = useState(false);

  // Agreement History modal
  const [historyOpen, setHistoryOpen] = useState(false);

  // WhatsApp copied feedback
  const [copiedLink, setCopiedLink] = useState(false);
  const [lastSharePayload, setLastSharePayload] = useState(null);

  // Public Vercel base URL for WhatsApp agreement links
  const [publicBaseUrl, setPublicBaseUrl] = useState(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem('td_public_site_url') : '';
    const envUrl = import.meta.env.VITE_PUBLIC_SITE_URL || '';
    return saved || envUrl || (typeof window !== 'undefined' ? window.location.origin : '');
  });
  const [urlInput, setUrlInput] = useState(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem('td_public_site_url') : '';
    const envUrl = import.meta.env.VITE_PUBLIC_SITE_URL || '';
    return saved || envUrl || '';
  });

  const load = async () => {
    try {
      setError('');
      const [full, cats] = await Promise.all([
        getCustomerFullDetails(customerId),
        api.getCategories(),
      ]);
      setDetails(full);
      setCategories(cats);
      if (full.projects?.length > 0) {
        setSelectedProjectId((prev) =>
          prev && full.projects.some((p) => String(p.id) === String(prev))
            ? prev
            : String(full.projects[0].id)
        );
      } else {
        setSelectedProjectId('');
      }
      setEditForm({
        name: full.customer.name || '',
        company_name: full.customer.company_name || '',
        project_name: full.customer.project_name || '',
        phone: full.customer.phone || '',
        email: full.customer.email || '',
        services: full.customer.services || [],
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [customerId]);

  if (loading) return <div className="card panel">Loading customer details...</div>;
  if (!details) return <div className="error-text">{error || 'Customer not found.'}</div>;

  const { customer, projects, agreements, latestAgreement, versions, signatures, auditLogs, migrationRequired } =
    details;
  const activeProject =
    projects.find((p) => String(p.id) === String(selectedProjectId)) || projects[0] || null;

  const latestSignature = latestAgreement
    ? signatures.find(
        (s) =>
          s.agreement_id === latestAgreement.id &&
          s.version_number === latestAgreement.current_version
      ) || signatures.find((s) => s.agreement_id === latestAgreement.id)
    : null;

  const validation = validateAgreementInputs({ customer, project: activeProject });

  const normalizeBaseUrl = (raw) => String(raw || '').trim().replace(/\/+$/, '');

  const getPublicAgreementUrl = (token) => {
    const base = normalizeBaseUrl(publicBaseUrl) || window.location.origin;
    return `${base}/agreement/${token}`;
  };

  const handleSavePublicUrl = () => {
    const cleaned = normalizeBaseUrl(urlInput);
    if (cleaned && !/^https?:\/\//i.test(cleaned)) {
      setError('Please enter a valid URL starting with https:// (e.g. https://dorbit-crm.vercel.app).');
      return;
    }
    setError('');
    if (cleaned) {
      localStorage.setItem('td_public_site_url', cleaned);
      setPublicBaseUrl(cleaned);
      setActionMsg(`Saved Vercel link domain: ${cleaned}`);
    } else {
      localStorage.removeItem('td_public_site_url');
      setPublicBaseUrl(window.location.origin);
      setActionMsg('Cleared custom URL. Using current site domain.');
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const primaryCat = categories.find((c) => c.name === editForm.services[0]);
      await api.updateCustomer(customer.id, {
        ...editForm,
        category_id: primaryCat?.id || customer.category_id || null,
      });
      setEditOpen(false);
      setActionMsg('Customer details updated.');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleIdProofUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setBusy(true);
    try {
      await uploadCustomerIdProof(customer.id, file);
      setActionMsg('Customer ID Proof image uploaded.');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleIdProofRemove = async () => {
    if (!window.confirm('Remove this customer ID proof image?')) return;
    setBusy(true);
    try {
      await removeCustomerIdProof(customer.id);
      setActionMsg('Customer ID Proof removed.');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateDraftAgreement = async () => {
    setError('');
    setActionMsg('');
    if (!validation.valid) {
      setError(`Cannot create agreement — missing: ${validation.missing.join(', ')}.`);
      return;
    }
    setBusy(true);
    try {
      await createOrPrepareAgreement({ customer, project: activeProject, markSent: false });
      setActionMsg('Agreement draft created.');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleShareViaWhatsApp = async () => {
    setError('');
    setActionMsg('');
    if (!validation.valid) {
      setError(`Please complete required details before sharing: ${validation.missing.join(', ')}.`);
      return;
    }
    setBusy(true);
    try {
      let agr = latestAgreement;
      if (!agr || agr.status === 'Expired') {
        agr = await createOrPrepareAgreement({
          customer,
          project: activeProject,
          markSent: true,
        });
      } else {
        agr = await markAgreementShared(agr.id, customer.phone, 'Opened in WhatsApp');
      }

      const agreementUrl = getPublicAgreementUrl(agr.access_token);
      const whatsappUrl = buildWhatsAppShareUrl({
        phone: customer.phone,
        customerName: customer.name,
        projectName: agr.project_name || validation.projectName,
        agreementUrl,
      });
      const messageText = buildWhatsAppMessage({
        customerName: customer.name,
        projectName: agr.project_name || validation.projectName,
        agreementUrl,
      });

      setLastSharePayload({ agreementUrl, messageText, whatsappUrl });
      window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
      setActionMsg('Agreement prepared and WhatsApp share window opened.');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadHtmlAgreement = async () => {
    setError('');
    setActionMsg('');
    if (!validation.valid) {
      setError(`Please complete required details first: ${validation.missing.join(', ')}.`);
      return;
    }
    setBusy(true);
    try {
      let agr = latestAgreement;
      if (!agr || agr.status === 'Expired') {
        agr = await createOrPrepareAgreement({
          customer,
          project: activeProject,
          markSent: true,
        });
      }
      if (agr.status !== 'Signed') {
        agr = await markAgreementShared(agr.id, customer.phone, 'HTML File Downloaded for WhatsApp');
      }

      const { blob, filename } = await generateStandaloneAgreementHtml({
        agreement: agr,
        customer,
        supabaseUrl: SUPABASE_URL,
        supabasePublishableKey: SUPABASE_PUBLISHABLE_KEY,
      });
      downloadPdfBlob(blob, filename);
      setActionMsg(
        `Downloaded ${filename}. Send this HTML file in WhatsApp — when the client opens it and signs, it saves directly into your CRM!`
      );
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateNewVersion = async () => {
    if (!latestAgreement) return;
    if (
      !window.confirm(
        'Create a new agreement version? The original signed copy and signature will remain preserved.'
      )
    ) {
      return;
    }
    setError('');
    setBusy(true);
    try {
      await createNewAgreementVersion({
        existingAgreement: latestAgreement,
        customer,
        project: activeProject,
      });
      setActionMsg('New agreement version created. Original signed copy is preserved.');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadSignedPdf = async (agr = latestAgreement, sig = latestSignature) => {
    if (!agr) return;
    try {
      if (agr.signed_pdf_url) {
        const res = await fetch(agr.signed_pdf_url);
        if (res.ok) {
          const blob = await res.blob();
          downloadPdfBlob(blob, `${agr.agreement_code}-signed.pdf`);
          return;
        }
      }
      const { blob, filename } = await generateAgreementPdf({
        agreementCode: agr.agreement_code,
        versionNumber: agr.current_version,
        customerName: customer.name,
        companyName: customer.company_name,
        projectName: agr.project_name,
        selectedServices: agr.selected_services || [],
        quotationAmount: agr.quotation_amount,
        agreementDate: agr.agreement_date,
        signatoryName: sig?.signatory_name || customer.name,
        designation: sig?.designation || '',
        signatureDataUrl: sig?.signature_data || '',
        signedAt: agr.signed_at || sig?.signed_at,
        documentHash: sig?.document_hash || agr.document_hash,
      });
      downloadPdfBlob(blob, filename);
    } catch (err) {
      setError(err.message);
    }
  };

  const copyShareMessage = async (text) => {
    await navigator.clipboard.writeText(text);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  return (
    <div>
      <div className="toolbar" style={{ marginBottom: 16 }}>
        <button className="btn btn-secondary" onClick={onBack}>
          <ArrowLeft size={16} /> Back to Customers
        </button>
        <button className="btn btn-secondary" onClick={() => setEditOpen(true)}>
          Edit Customer Info
        </button>
      </div>

      {error && <div className="error-text">{error}</div>}
      {actionMsg && (
        <div
          style={{
            background: '#ecfdf5',
            border: '1px solid #a7f3d0',
            color: '#047857',
            padding: '10px 14px',
            borderRadius: 10,
            marginBottom: 16,
            fontSize: 13.5,
            fontWeight: 600,
          }}
        >
          {actionMsg}
        </div>
      )}

      <div className="detail-grid" style={{ marginBottom: 20 }}>
        {/* Left: Customer Info & Linked Projects */}
        <div className="card panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title" style={{ fontSize: 18 }}>
                {customer.name}
              </h2>
              {customer.company_name && (
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 13,
                    color: '#475569',
                    marginTop: 4,
                  }}
                >
                  <Building2 size={14} /> {customer.company_name}
                </div>
              )}
            </div>
            <span style={{ fontSize: 12.5, color: '#64748b' }}>
              Added {formatDate(customer.created_at?.slice(0, 10))}
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 18 }}>
            <a
              href={`tel:${customer.phone}`}
              className="phone-link"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 14 }}
            >
              <Phone size={15} /> {customer.phone}
            </a>
            {customer.email && (
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 14,
                  color: '#475569',
                }}
              >
                <Mail size={15} /> {customer.email}
              </div>
            )}
            {customer.project_name && (
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 14,
                  color: '#0369a1',
                  fontWeight: 600,
                }}
              >
                <Globe size={15} /> Project / Website: {customer.project_name}
              </div>
            )}
          </div>

          <div style={{ marginBottom: 18 }}>
            <div className="form-label" style={{ marginBottom: 6 }}>
              Selected Services
            </div>
            {customer.services?.length ? (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {customer.services.map((svc) => (
                  <span key={svc} className="badge badge-blue">
                    {svc}
                  </span>
                ))}
              </div>
            ) : (
              <span style={{ fontSize: 13, color: '#94a3b8' }}>No services selected</span>
            )}
          </div>

          <div>
            <div className="form-label" style={{ marginBottom: 8 }}>
              Linked Projects ({projects.length})
            </div>
            {projects.length === 0 ? (
              <div style={{ fontSize: 13, color: '#64748b' }}>
                No formal projects created yet.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {projects.map((p) => {
                  const statusMeta = getProjectStatusMeta(p.project_status);
                  const running = getProjectRunningInfo(p);
                  return (
                    <div
                      key={p.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '10px 12px',
                        border: '1px solid #e2e8f0',
                        borderRadius: 9,
                        gap: 10,
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 600, fontSize: 13.5 }}>{p.title}</span>
                          <span className={`badge ${statusMeta.badgeClass}`} style={{ fontSize: 11 }}>
                            {p.project_status}
                          </span>
                        </div>
                        <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
                          Stage: {p.stage} · {running.label}
                          {Number(p.total_amount) > 0
                            ? ` · Quote: ${formatCurrency(p.total_amount)}`
                            : ''}
                        </div>
                      </div>
                      <button
                        className="btn btn-secondary btn-sm"
                        onClick={() => onOpenProject?.(p.id)}
                      >
                        <FolderOpen size={13} /> Open
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Customer ID Proof Image */}
        <div className="card panel">
          <div className="panel-header" style={{ marginBottom: 12 }}>
            <h2 className="panel-title">Customer ID Proof</h2>
            <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
              <Upload size={13} /> {customer.id_proof_url ? 'Replace Image' : 'Upload ID Proof'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/jpg,image/webp"
                style={{ display: 'none' }}
                onChange={handleIdProofUpload}
                disabled={busy}
              />
            </label>
          </div>

          {customer.id_proof_url ? (
            <div>
              <div
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: 10,
                  overflow: 'hidden',
                  background: '#f8fafc',
                  cursor: 'pointer',
                }}
                onClick={() => setIdPreviewOpen(true)}
                title="Click to enlarge ID Proof"
              >
                <img
                  src={customer.id_proof_url}
                  alt={`${customer.name} ID Proof`}
                  style={{
                    width: '100%',
                    maxHeight: 220,
                    objectFit: 'contain',
                    display: 'block',
                  }}
                />
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() => setIdPreviewOpen(true)}
                >
                  <Eye size={13} /> Preview
                </button>
                <a
                  href={customer.id_proof_url}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-secondary btn-sm"
                >
                  <ExternalLink size={13} /> Open Full
                </a>
                <button
                  className="btn btn-danger-ghost btn-sm"
                  onClick={handleIdProofRemove}
                  disabled={busy}
                >
                  <Trash2 size={13} /> Remove
                </button>
              </div>
            </div>
          ) : (
            <div className="empty-state" style={{ padding: '28px 16px' }}>
              No ID proof uploaded yet. Upload Aadhaar, PAN, Passport, or Business ID image (PNG/JPG/WebP).
            </div>
          )}
        </div>
      </div>

      {/* New Isolated Section: Client Agreement */}
      <div className="card panel" style={{ borderTop: '3px solid #0d9488' }}>
        <div className="panel-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              className="stat-icon"
              style={{ background: '#0f172a', color: '#2dd4bf', width: 38, height: 38 }}
            >
              <FileCheck2 size={19} />
            </div>
            <div>
              <h2 className="panel-title" style={{ fontSize: 16 }}>
                Client Agreement
              </h2>
              <div style={{ fontSize: 12.5, color: '#64748b' }}>
                Personalized service agreement, WhatsApp signing link & immutable PDF archive
              </div>
            </div>
          </div>

          {!migrationRequired && (
            <div className="toolbar-group">
              {projects.length > 1 && (
                <select
                  className="select compact"
                  value={selectedProjectId}
                  onChange={(e) => setSelectedProjectId(e.target.value)}
                  title="Select project for agreement"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      Project: {p.title}
                    </option>
                  ))}
                </select>
              )}

              {!latestAgreement && (
                <button
                  className="btn btn-secondary"
                  onClick={handleCreateDraftAgreement}
                  disabled={busy}
                >
                  Create Agreement
                </button>
              )}

              {(!latestAgreement || latestAgreement.status !== 'Signed') && (
                <>
                  <button
                    className="btn btn-primary"
                    style={{ background: 'linear-gradient(135deg, #0f172a 0%, #0d9488 100%)' }}
                    onClick={handleDownloadHtmlAgreement}
                    disabled={busy}
                    title="Download interactive HTML Agreement file to send directly as a file on WhatsApp"
                  >
                    <FileCode2 size={15} />
                    Download HTML Agreement (WhatsApp File)
                  </button>
                  <button
                    className="btn btn-secondary"
                    onClick={handleShareViaWhatsApp}
                    disabled={busy}
                  >
                    <Send size={15} />
                    {latestAgreement ? 'Share Link via WhatsApp' : 'Share Agreement via WhatsApp'}
                  </button>
                </>
              )}

              {latestAgreement?.status === 'Signed' && (
                <button
                  className="btn btn-secondary"
                  onClick={handleCreateNewVersion}
                  disabled={busy}
                >
                  <PlusCircle size={15} /> Create New Version
                </button>
              )}

              {agreements.length > 0 && (
                <button className="btn btn-secondary" onClick={() => setHistoryOpen(true)}>
                  <History size={15} /> View Agreement History
                </button>
              )}
            </div>
          )}
        </div>

        {migrationRequired ? (
          <div className="error-text" style={{ marginBottom: 0 }}>
            Agreement tables are not created in Supabase yet. Run{' '}
            <code>supabase/agreement_migration.sql</code> in your Supabase SQL Editor to enable
            Client Agreements &amp; Digital E-Signatures.
          </div>
        ) : (
          <>
            {!validation.valid && (
              <div
                style={{
                  background: '#fffbeb',
                  border: '1px solid #fde68a',
                  color: '#92400e',
                  borderRadius: 10,
                  padding: '10px 14px',
                  fontSize: 13,
                  marginBottom: 16,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <AlertCircle size={16} />
                <span>
                  Missing essential CRM details for Agreement:{' '}
                  <strong>{validation.missing.join(', ')}</strong>. Click &ldquo;Edit Customer
                  Info&rdquo; or add a project to complete them.
                </span>
              </div>
            )}

            <div className="vercel-url-bar">
              <div style={{ fontSize: 12.5, color: '#475569', wordBreak: 'break-word' }}>
                <strong>WhatsApp Agreement Link Domain (Vercel):</strong>{' '}
                <span style={{ color: '#0369a1' }}>{publicBaseUrl}</span>
                {/^https?:\/\/(localhost|127\.0\.0\.1)/i.test(publicBaseUrl) && (
                  <span style={{ color: '#b45309', marginLeft: 8 }}>
                    (Enter your Vercel URL so the link opens on client phones)
                  </span>
                )}
              </div>
              <div className="vercel-url-controls">
                <input
                  className="input vercel-url-input"
                  placeholder="https://your-app.vercel.app"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleSavePublicUrl}
                >
                  Save Vercel URL
                </button>
              </div>
            </div>

            {lastSharePayload && (
              <div
                style={{
                  background: '#f0fdfa',
                  border: '1px solid #99f6e4',
                  borderRadius: 10,
                  padding: '12px 14px',
                  marginBottom: 16,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ fontSize: 13, color: '#115e59' }}>
                  <strong>Secure Signing Link Ready:</strong>{' '}
                  <a
                    href={lastSharePayload.agreementUrl}
                    target="_blank"
                    rel="noreferrer"
                    style={{ color: '#0f766e', wordBreak: 'break-all' }}
                  >
                    {lastSharePayload.agreementUrl}
                  </a>
                </div>
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() => copyShareMessage(lastSharePayload.messageText)}
                >
                  {copiedLink ? <Check size={13} /> : <Copy size={13} />}
                  {copiedLink ? 'Copied Message' : 'Copy WhatsApp Message'}
                </button>
              </div>
            )}

            {!latestAgreement ? (
              <div className="empty-state" style={{ padding: '26px 16px' }}>
                No agreement generated for {customer.name} yet. Click{' '}
                <strong>Share Agreement via WhatsApp</strong> to automatically fetch CRM details,
                create a secure signing link, and send it to {customer.phone || 'the client'}.
              </div>
            ) : (
              <div>
                <div className="stats-grid" style={{ marginBottom: 16 }}>
                  <div className="card stat-card">
                    <div>
                      <div className="stat-label">Agreement Status</div>
                      <div style={{ marginTop: 8 }}>
                        <span
                          className={`badge ${STATUS_BADGE[latestAgreement.status] || 'badge-slate'}`}
                          style={{ fontSize: 13, padding: '5px 12px' }}
                        >
                          {latestAgreement.status}
                        </span>
                      </div>
                      <div className="stat-sub">
                        WhatsApp: {latestAgreement.whatsapp_status || 'Not Sent'}
                      </div>
                    </div>
                  </div>

                  <div className="card stat-card">
                    <div>
                      <div className="stat-label">Agreement ID</div>
                      <div className="stat-value" style={{ fontSize: 17 }}>
                        {latestAgreement.agreement_code}
                      </div>
                      <div className="stat-sub">
                        Version v{latestAgreement.current_version} · Project:{' '}
                        {latestAgreement.project_name}
                      </div>
                    </div>
                  </div>

                  <div className="card stat-card">
                    <div>
                      <div className="stat-label">Sent Date</div>
                      <div className="stat-value" style={{ fontSize: 16 }}>
                        {latestAgreement.sent_at
                          ? formatDateTime(latestAgreement.sent_at)
                          : 'Not Sent'}
                      </div>
                      <div className="stat-sub">
                        Expires: {formatDate(latestAgreement.expires_at?.slice(0, 10))}
                      </div>
                    </div>
                  </div>

                  <div className="card stat-card">
                    <div>
                      <div className="stat-label">Signed Date &amp; Signatory</div>
                      <div className="stat-value" style={{ fontSize: 16 }}>
                        {latestAgreement.signed_at
                          ? formatDateTime(latestAgreement.signed_at)
                          : 'Pending Signature'}
                      </div>
                      <div className="stat-sub">
                        Signatory: {latestSignature?.signatory_name || '—'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Actions & Signature / PDF Preview */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 14,
                    flexWrap: 'wrap',
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: 10,
                    padding: '14px 16px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                    {latestSignature?.signature_data && (
                      <div
                        style={{
                          background: '#ffffff',
                          border: '1px solid #cbd5e1',
                          borderRadius: 8,
                          padding: '6px 10px',
                        }}
                      >
                        <div style={{ fontSize: 10.5, color: '#64748b', marginBottom: 3 }}>
                          Client E-Signature Preview
                        </div>
                        <img
                          src={latestSignature.signature_data}
                          alt="Client Signature"
                          style={{ height: 42, maxWidth: 160, objectFit: 'contain', display: 'block' }}
                        />
                      </div>
                    )}

                    <div>
                      <div style={{ fontSize: 13, fontWeight: 600, color: '#0f172a' }}>
                        {latestAgreement.status === 'Signed' ? (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#047857' }}>
                            <ShieldCheck size={15} /> Signed &amp; Immutable Record
                          </span>
                        ) : (
                          'Secure Client Agreement Link'
                        )}
                      </div>
                      <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
                        Services: {(latestAgreement.selected_services || []).join(', ')}
                        {Number(latestAgreement.quotation_amount) > 0
                          ? ` · Quotation: ${formatCurrency(latestAgreement.quotation_amount)}`
                          : ''}
                      </div>
                    </div>
                  </div>

                  <div className="toolbar-group">
                    <a
                      href={getPublicAgreementUrl(latestAgreement.access_token)}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-secondary btn-sm"
                    >
                      <Eye size={14} /> View Agreement
                    </a>

                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() =>
                        copyShareMessage(
                          buildWhatsAppMessage({
                            customerName: customer.name,
                            projectName: latestAgreement.project_name,
                            agreementUrl: getPublicAgreementUrl(latestAgreement.access_token),
                          })
                        )
                      }
                    >
                      <Copy size={14} /> Copy WhatsApp Msg
                    </button>

                    {latestAgreement.status === 'Signed' && (
                      <>
                        {latestAgreement.signed_pdf_url && (
                          <a
                            href={latestAgreement.signed_pdf_url}
                            target="_blank"
                            rel="noreferrer"
                            className="btn btn-secondary btn-sm"
                          >
                            <ExternalLink size={14} /> Preview PDF
                          </a>
                        )}
                        <button
                          className="btn btn-primary btn-sm"
                          onClick={() => handleDownloadSignedPdf(latestAgreement, latestSignature)}
                        >
                          <Download size={14} /> Download Signed PDF
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Edit Customer Profile Modal */}
      {editOpen && (
        <Modal
          title="Edit Customer Details"
          onClose={() => setEditOpen(false)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setEditOpen(false)}>
                Cancel
              </button>
              <button className="btn btn-primary" form="edit-cust-detail-form" type="submit" disabled={busy}>
                Save Changes
              </button>
            </>
          }
        >
          <form id="edit-cust-detail-form" onSubmit={handleSaveProfile}>
            <div className="form-grid" style={{ marginBottom: 14 }}>
              <div className="form-field">
                <label className="form-label">Customer Name *</label>
                <input
                  className="input"
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label className="form-label">Company Name</label>
                <input
                  className="input"
                  placeholder="Optional"
                  value={editForm.company_name}
                  onChange={(e) => setEditForm({ ...editForm, company_name: e.target.value })}
                />
              </div>
            </div>
            <div className="form-grid" style={{ marginBottom: 14 }}>
              <div className="form-field">
                <label className="form-label">WhatsApp / Phone *</label>
                <input
                  className="input"
                  required
                  value={editForm.phone}
                  onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label className="form-label">Email</label>
                <input
                  className="input"
                  type="email"
                  value={editForm.email}
                  onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                />
              </div>
            </div>
            <div className="form-field">
              <label className="form-label">Project Name / Website (e.g. abc.com)</label>
              <input
                className="input"
                placeholder="e.g. abc.com"
                value={editForm.project_name}
                onChange={(e) => setEditForm({ ...editForm, project_name: e.target.value })}
              />
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label className="form-label">Services</label>
              <div className="service-pills">
                {categories.map((cat) => {
                  const selected = editForm.services.includes(cat.name);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      className={`service-pill ${selected ? 'selected' : ''}`}
                      onClick={() =>
                        setEditForm((prev) => ({
                          ...prev,
                          services: selected
                            ? prev.services.filter((s) => s !== cat.name)
                            : [...prev.services, cat.name],
                        }))
                      }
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

      {/* ID Proof Enlarge Modal */}
      {idPreviewOpen && customer.id_proof_url && (
        <Modal
          wide
          title={`ID Proof — ${customer.name}`}
          onClose={() => setIdPreviewOpen(false)}
          footer={
            <button className="btn btn-secondary" onClick={() => setIdPreviewOpen(false)}>
              Close
            </button>
          }
        >
          <img
            src={customer.id_proof_url}
            alt="Customer ID Proof"
            style={{ width: '100%', maxHeight: '70vh', objectFit: 'contain' }}
          />
        </Modal>
      )}

      {/* Agreement History & Audit Trail Modal */}
      {historyOpen && (
        <Modal
          wide
          title={`Agreement History & Audit Trail — ${customer.name}`}
          onClose={() => setHistoryOpen(false)}
          footer={
            <button className="btn btn-secondary" onClick={() => setHistoryOpen(false)}>
              Close
            </button>
          }
        >
          <div style={{ marginBottom: 18 }}>
            <div className="form-label" style={{ marginBottom: 8 }}>
              Agreement Versions ({agreements.length})
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {agreements.map((agr) => {
                const sig = signatures.find((s) => s.agreement_id === agr.id);
                const ver = versions.find((v) => v.agreement_id === agr.id);
                return (
                  <div
                    key={agr.id}
                    style={{
                      border: '1px solid #e2e8f0',
                      borderRadius: 9,
                      padding: '10px 14px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 10,
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                        {agr.agreement_code} (v{agr.current_version}){' '}
                        <span
                          className={`badge ${STATUS_BADGE[agr.status] || 'badge-slate'}`}
                          style={{ marginLeft: 6 }}
                        >
                          {agr.status}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: '#64748b', marginTop: 3 }}>
                        Project: {ver?.project_name || agr.project_name} · Created:{' '}
                        {formatDateTime(agr.created_at)}
                        {sig ? ` · Signed by ${sig.signatory_name}` : ''}
                      </div>
                    </div>
                    {agr.status === 'Signed' && (
                      <button
                        className="btn btn-primary btn-sm"
                        onClick={() => handleDownloadSignedPdf(agr, sig)}
                      >
                        <Download size={13} /> Download PDF
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <div className="form-label" style={{ marginBottom: 8 }}>
              Audit Logs ({auditLogs.length})
            </div>
            <div
              style={{
                maxHeight: 240,
                overflowY: 'auto',
                border: '1px solid #e2e8f0',
                borderRadius: 9,
              }}
            >
              <table>
                <thead>
                  <tr>
                    <th>Event</th>
                    <th>Actor</th>
                    <th>Timestamp</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td style={{ fontWeight: 600, textTransform: 'capitalize' }}>
                        {log.event_type.replace('_', ' ')}
                      </td>
                      <td>{log.actor}</td>
                      <td style={{ color: '#64748b', fontSize: 12.5 }}>
                        {formatDateTime(log.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
