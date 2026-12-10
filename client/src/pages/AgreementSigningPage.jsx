import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  PenTool,
  Upload,
  RotateCcw,
  Trash2,
  ShieldCheck,
  ExternalLink,
  AlertTriangle,
} from 'lucide-react';
import {
  fetchAgreementByToken,
  logClientPdfDownload,
  storeSignedPdfInCrm,
  submitClientSignature,
  uploadSignatureImageForClient,
} from '../api/agreements';
import {
  AGREEMENT_CLAUSES,
  TECHNO_DORBIT_POLICIES,
  computeAgreementHash,
} from '../utils/agreementContent';
import { downloadPdfBlob, generateAgreementPdf } from '../utils/agreementPdf';
import { formatCurrency, formatDate, formatDateTime } from '../utils/format';

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Could not read signature image.'));
    reader.readAsDataURL(file);
  });
}

export default function AgreementSigningPage({ token }) {
  const [agreement, setAgreement] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Signing state
  const [signatoryName, setSignatoryName] = useState('');
  const [designation, setDesignation] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [sigMode, setSigMode] = useState('draw'); // 'draw' | 'upload'

  // Draw canvas state
  const canvasRef = useRef(null);
  const isDrawingRef = useRef(false);
  const [hasDrawn, setHasDrawn] = useState(false);
  const [drawnPreview, setDrawnPreview] = useState('');

  // Upload signature state
  const [uploadedFile, setUploadedFile] = useState(null);
  const [uploadedDataUrl, setUploadedDataUrl] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [finalPdfBlob, setFinalPdfBlob] = useState(null);
  const [finalPdfName, setFinalPdfName] = useState('');

  const load = async () => {
    try {
      setError('');
      const data = await fetchAgreementByToken(token);
      if (!data) {
        setError('This agreement link is invalid or no longer available.');
      } else {
        setAgreement(data);
        if (data.customer_name && !signatoryName) {
          setSignatoryName(data.customer_name);
        }
      }
    } catch (err) {
      setError(err.message || 'Could not load agreement.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [token]);

  // Initialize crisp canvas
  useEffect(() => {
    if (sigMode !== 'draw' || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ratio = Math.max(window.devicePixelRatio || 1, 1);
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0) return;
    canvas.width = rect.width * ratio;
    canvas.height = rect.height * ratio;
    const ctx = canvas.getContext('2d');
    ctx.scale(ratio, ratio);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, rect.width, rect.height);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }, [sigMode, agreement?.status]);

  const getPointerPos = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e) => {
    if (!canvasRef.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const ctx = canvasRef.current.getContext('2d');
    const pos = getPointerPos(e);
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
    isDrawingRef.current = true;
    setHasDrawn(true);
  };

  const handlePointerMove = (e) => {
    if (!isDrawingRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    const pos = getPointerPos(e);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    if (!isDrawingRef.current || !canvasRef.current) return;
    isDrawingRef.current = false;
    setDrawnPreview(canvasRef.current.toDataURL('image/png'));
  };

  const clearCanvas = () => {
    if (!canvasRef.current) return;
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, rect.width, rect.height);
    setHasDrawn(false);
    setDrawnPreview('');
  };

  const handleUploadChange = async (e) => {
    const file = e.target.files?.[0];
    setSubmitError('');
    if (!file) return;
    const allowed = ['image/png', 'image/jpeg', 'image/jpg'];
    if (!allowed.includes(file.type)) {
      setSubmitError('Please upload a PNG, JPG, or JPEG signature image.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setSubmitError('Signature image must be 2 MB or smaller.');
      return;
    }
    try {
      const dataUrl = await fileToDataUrl(file);
      setUploadedFile(file);
      setUploadedDataUrl(dataUrl);
    } catch (err) {
      setSubmitError(err.message);
    }
  };

  const clearUpload = () => {
    setUploadedFile(null);
    setUploadedDataUrl('');
  };

  const activeSignatureData = sigMode === 'draw' ? drawnPreview : uploadedDataUrl;

  const handleSignSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');

    if (!accepted) {
      setSubmitError('Please check the agreement acceptance box before signing.');
      return;
    }
    if (!signatoryName.trim()) {
      setSubmitError('Please enter the Signatory Full Name.');
      return;
    }
    if (!activeSignatureData) {
      setSubmitError(
        sigMode === 'draw'
          ? 'Please draw your signature on the pad.'
          : 'Please upload a PNG, JPG, or JPEG signature image.'
      );
      return;
    }

    setSubmitting(true);
    try {
      if (sigMode === 'upload' && uploadedFile) {
        await uploadSignatureImageForClient(token, uploadedFile);
      }

      const signedTimestamp = new Date().toISOString();
      const docHash = await computeAgreementHash({
        agreement_code: agreement.agreement_code,
        version: agreement.current_version,
        customer_name: agreement.customer_name,
        project_name: agreement.project_name,
        selected_services: agreement.selected_services,
        signatory_name: signatoryName.trim(),
        signed_at: signedTimestamp,
      });

      const signResult = await submitClientSignature({
        token,
        signatoryName: signatoryName.trim(),
        designation: designation.trim(),
        signatureType: sigMode,
        signatureData: activeSignatureData,
        termsAccepted: accepted,
        documentHash: docHash,
      });

      const { blob, filename } = await generateAgreementPdf({
        agreementCode: agreement.agreement_code,
        versionNumber: agreement.current_version,
        customerName: agreement.customer_name,
        companyName: agreement.company_name,
        projectName: agreement.project_name,
        selectedServices: agreement.selected_services || [],
        quotationAmount: agreement.quotation_amount,
        agreementDate: agreement.agreement_date,
        signatoryName: signatoryName.trim(),
        designation: designation.trim(),
        signatureDataUrl: activeSignatureData,
        signedAt: signResult?.signed_at || signedTimestamp,
        documentHash: signResult?.document_hash || docHash,
      });

      setFinalPdfBlob(blob);
      setFinalPdfName(filename);

      // Save CRM Copy automatically in Supabase Storage & link to customer/project
      await storeSignedPdfInCrm({
        token,
        agreementCode: agreement.agreement_code,
        pdfBlob: blob,
        documentHash: signResult?.document_hash || docHash,
      });

      await load();
    } catch (err) {
      setSubmitError(err.message || 'Failed to complete signature.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadClientCopy = async () => {
    try {
      if (finalPdfBlob) {
        downloadPdfBlob(finalPdfBlob, finalPdfName);
      } else if (agreement?.signed_pdf_url) {
        const res = await fetch(agreement.signed_pdf_url);
        if (res.ok) {
          const blob = await res.blob();
          downloadPdfBlob(blob, `${agreement.agreement_code}-signed.pdf`);
        } else {
          window.open(agreement.signed_pdf_url, '_blank', 'noopener,noreferrer');
        }
      } else if (agreement) {
        const { blob, filename } = await generateAgreementPdf({
          agreementCode: agreement.agreement_code,
          versionNumber: agreement.current_version,
          customerName: agreement.customer_name,
          companyName: agreement.company_name,
          projectName: agreement.project_name,
          selectedServices: agreement.selected_services || [],
          quotationAmount: agreement.quotation_amount,
          agreementDate: agreement.agreement_date,
          signatoryName: agreement.signature?.signatory_name || agreement.customer_name,
          designation: agreement.signature?.designation || '',
          signatureDataUrl: agreement.signature?.signature_data || '',
          signedAt: agreement.signed_at,
          documentHash: agreement.document_hash,
        });
        downloadPdfBlob(blob, filename);
      }
      await logClientPdfDownload(token);
    } catch (err) {
      alert(err.message);
    }
  };

  if (loading) {
    return (
      <div className="agreement-shell">
        <div className="agreement-container">
          <div className="card panel" style={{ textAlign: 'center', padding: 40 }}>
            Loading Client Service Agreement...
          </div>
        </div>
      </div>
    );
  }

  if (error || !agreement) {
    return (
      <div className="agreement-shell">
        <div className="agreement-container">
          <div className="card panel" style={{ textAlign: 'center', padding: 40 }}>
            <AlertTriangle size={36} color="#dc2626" style={{ marginBottom: 10 }} />
            <h2 style={{ margin: '0 0 8px' }}>Agreement Unavailable</h2>
            <p style={{ color: '#64748b', margin: 0 }}>{error || 'Invalid agreement link.'}</p>
          </div>
        </div>
      </div>
    );
  }

  const isSigned = agreement.status === 'Signed';
  const isExpired = agreement.status === 'Expired';
  const clauses = agreement.terms_snapshot?.clauses?.length
    ? agreement.terms_snapshot.clauses
    : AGREEMENT_CLAUSES;

  return (
    <div className="agreement-shell">
      <div className="agreement-container">
        {/* Dark Navy & Teal Header */}
        <header className="agreement-hero">
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <img src="/logo.png" alt="Techno Dorbit" className="agreement-logo" />
            <div>
              <div style={{ fontSize: 20, fontWeight: 800, color: '#ffffff', letterSpacing: '-0.02em' }}>
                TECHNO DORBIT
              </div>
              <div style={{ fontSize: 12.5, color: '#5eead4', fontWeight: 500 }}>
                Client Service Agreement &amp; Electronic Acceptance
              </div>
            </div>
          </div>

          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#ffffff' }}>
              {agreement.agreement_code} (v{agreement.current_version})
            </div>
            <div style={{ marginTop: 4 }}>
              <span
                className={`badge ${
                  isSigned ? 'badge-green' : isExpired ? 'badge-red' : 'badge-blue'
                }`}
              >
                {agreement.status}
              </span>
            </div>
          </div>
        </header>

        {/* Client & Project Summary Card */}
        <section className="card panel" style={{ marginBottom: 18 }}>
          <div className="agreement-meta-grid">
            <div>
              <div className="stat-label">Client Name</div>
              <div style={{ fontWeight: 700, fontSize: 15, marginTop: 3 }}>
                {agreement.customer_name}
              </div>
              {agreement.company_name && (
                <div style={{ fontSize: 13, color: '#475569', marginTop: 2 }}>
                  {agreement.company_name}
                </div>
              )}
            </div>

            <div>
              <div className="stat-label">Project Name</div>
              <div style={{ fontWeight: 700, fontSize: 15, marginTop: 3, color: '#0f766e' }}>
                {agreement.project_name}
              </div>
            </div>

            <div>
              <div className="stat-label">Agreement Date</div>
              <div style={{ fontWeight: 600, fontSize: 14, marginTop: 3 }}>
                {formatDate(agreement.agreement_date)}
              </div>
            </div>

            <div>
              <div className="stat-label">Project Quotation</div>
              <div style={{ fontWeight: 700, fontSize: 15, marginTop: 3 }}>
                {Number(agreement.quotation_amount) > 0
                  ? formatCurrency(agreement.quotation_amount)
                  : 'As per approved quotation'}
              </div>
            </div>
          </div>

          <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid #e2e8f0' }}>
            <div className="stat-label" style={{ marginBottom: 6 }}>
              Selected Services
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {(agreement.selected_services || []).map((svc) => (
                <span key={svc} className="badge badge-blue">
                  {svc}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* Agreement Terms */}
        <section className="card panel" style={{ marginBottom: 18 }}>
          <h2 className="panel-title" style={{ fontSize: 16, marginBottom: 14 }}>
            Service Agreement Terms &amp; Conditions
          </h2>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {clauses.map((c) => (
              <div
                key={c.code}
                style={{
                  paddingBottom: 12,
                  borderBottom: '1px solid #f1f5f9',
                }}
              >
                <h3 style={{ margin: '0 0 6px', fontSize: 14, fontWeight: 700, color: '#0f172a' }}>
                  {c.code}. {c.title}
                </h3>
                {c.paragraphs.map((p, idx) => (
                  <p
                    key={idx}
                    style={{
                      margin: idx === 0 ? 0 : '6px 0 0',
                      fontSize: 13.5,
                      lineHeight: 1.6,
                      color: '#334155',
                    }}
                  >
                    {p}
                  </p>
                ))}
              </div>
            ))}
          </div>

          <div
            style={{
              marginTop: 14,
              background: '#f0fdfa',
              border: '1px solid #99f6e4',
              borderRadius: 10,
              padding: '12px 14px',
              display: 'flex',
              gap: 16,
              flexWrap: 'wrap',
              fontSize: 13,
            }}
          >
            <strong style={{ color: '#0f766e' }}>Official Policies:</strong>
            <a
              href={TECHNO_DORBIT_POLICIES.termsUrl}
              target="_blank"
              rel="noreferrer"
              className="phone-link"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
            >
              Terms &amp; Conditions <ExternalLink size={12} />
            </a>
            <a
              href={TECHNO_DORBIT_POLICIES.refundUrl}
              target="_blank"
              rel="noreferrer"
              className="phone-link"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
            >
              Refund Policy <ExternalLink size={12} />
            </a>
            <a
              href={TECHNO_DORBIT_POLICIES.privacyUrl}
              target="_blank"
              rel="noreferrer"
              className="phone-link"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
            >
              Privacy Policy <ExternalLink size={12} />
            </a>
          </div>
        </section>

        {/* Status / Signing Section */}
        {isExpired ? (
          <section className="card panel" style={{ borderLeft: '4px solid #ef4444' }}>
            <h2 className="panel-title" style={{ color: '#b91c1c' }}>
              This Agreement Link Has Expired
            </h2>
            <p style={{ margin: '6px 0 0', fontSize: 13.5, color: '#475569' }}>
              Please contact Team Techno Dorbit to request an updated signing link.
            </p>
          </section>
        ) : isSigned ? (
          <section
            className="card panel"
            style={{ border: '1px solid #a7f3d0', borderTop: '4px solid #10b981' }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 14,
                flexWrap: 'wrap',
              }}
            >
              <div>
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    color: '#047857',
                    fontWeight: 700,
                    fontSize: 17,
                  }}
                >
                  <CheckCircle2 size={22} /> Agreement Signed &amp; Confirmed
                </div>
                <div style={{ fontSize: 13.5, color: '#475569', marginTop: 6 }}>
                  Signed by <strong>{agreement.signature?.signatory_name || agreement.customer_name}</strong>
                  {agreement.signature?.designation ? ` (${agreement.signature.designation})` : ''} on{' '}
                  {formatDateTime(agreement.signed_at || agreement.signature?.signed_at)}
                </div>
                {agreement.document_hash && (
                  <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 4, wordBreak: 'break-all' }}>
                    Verification Ref (SHA-256): {agreement.document_hash}
                  </div>
                )}
              </div>

              <button
                className="btn btn-primary"
                style={{ background: 'linear-gradient(135deg, #0f172a 0%, #0d9488 100%)' }}
                onClick={handleDownloadClientCopy}
              >
                <Download size={16} /> Download Signed PDF
              </button>
            </div>

            {agreement.signature?.signature_data && (
              <div
                style={{
                  marginTop: 16,
                  padding: 12,
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 10,
                  display: 'inline-block',
                }}
              >
                <div style={{ fontSize: 11.5, color: '#64748b', marginBottom: 4 }}>
                  Recorded Digital Signature
                </div>
                <img
                  src={agreement.signature.signature_data}
                  alt="Client Signature"
                  style={{ maxHeight: 72, maxWidth: 240, objectFit: 'contain', display: 'block' }}
                />
              </div>
            )}
          </section>
        ) : (
          <section className="card panel" style={{ borderTop: '4px solid #0d9488' }}>
            <h2 className="panel-title" style={{ fontSize: 16, marginBottom: 14 }}>
              Digital E-Signature &amp; Acceptance
            </h2>

            {submitError && <div className="error-text">{submitError}</div>}

            <form onSubmit={handleSignSubmit}>
              <div className="form-grid" style={{ marginBottom: 14 }}>
                <div className="form-field">
                  <label className="form-label">Signatory Full Name *</label>
                  <input
                    className="input"
                    required
                    placeholder="Enter your full name"
                    value={signatoryName}
                    onChange={(e) => setSignatoryName(e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">Designation (Optional)</label>
                  <input
                    className="input"
                    placeholder="e.g. Founder, Director, Manager"
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-field">
                <label className="form-label">Digital Signature *</label>
                <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${sigMode === 'draw' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setSigMode('draw')}
                  >
                    <PenTool size={14} /> Draw Signature
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${sigMode === 'upload' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setSigMode('upload')}
                  >
                    <Upload size={14} /> Upload Signature Image
                  </button>
                </div>

                {sigMode === 'draw' ? (
                  <div>
                    <div className="signature-pad-wrap">
                      <canvas
                        ref={canvasRef}
                        className="signature-canvas"
                        onPointerDown={handlePointerDown}
                        onPointerMove={handlePointerMove}
                        onPointerUp={handlePointerUp}
                        onPointerCancel={handlePointerUp}
                      />
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginTop: 8,
                        gap: 10,
                        flexWrap: 'wrap',
                      }}
                    >
                      <span style={{ fontSize: 12, color: '#64748b' }}>
                        Draw using mouse, stylus, or finger above
                      </span>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={clearCanvas}
                        >
                          <Trash2 size={13} /> Clear
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={clearCanvas}
                        >
                          <RotateCcw size={13} /> Redraw
                        </button>
                      </div>
                    </div>
                    {hasDrawn && drawnPreview && (
                      <div style={{ marginTop: 10 }}>
                        <div style={{ fontSize: 11.5, color: '#64748b', marginBottom: 4 }}>
                          Signature Preview:
                        </div>
                        <img
                          src={drawnPreview}
                          alt="Signature Preview"
                          style={{
                            height: 56,
                            border: '1px solid #cbd5e1',
                            borderRadius: 6,
                            background: '#fff',
                          }}
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  <div>
                    {!uploadedDataUrl ? (
                      <label className="signature-upload-box">
                        <Upload size={22} color="#0d9488" />
                        <span style={{ fontWeight: 600, fontSize: 13.5 }}>
                          Click to upload signature image (PNG, JPG, JPEG · Max 2 MB)
                        </span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/jpg"
                          style={{ display: 'none' }}
                          onChange={handleUploadChange}
                        />
                      </label>
                    ) : (
                      <div
                        style={{
                          border: '1px solid #cbd5e1',
                          borderRadius: 10,
                          padding: 12,
                          background: '#f8fafc',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 12,
                          flexWrap: 'wrap',
                        }}
                      >
                        <img
                          src={uploadedDataUrl}
                          alt="Uploaded Signature Preview"
                          style={{
                            maxHeight: 80,
                            maxWidth: 240,
                            objectFit: 'contain',
                            background: '#fff',
                            padding: 6,
                            borderRadius: 6,
                            border: '1px solid #e2e8f0',
                          }}
                        />
                        <div style={{ display: 'flex', gap: 8 }}>
                          <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                            Replace
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/jpg"
                              style={{ display: 'none' }}
                              onChange={handleUploadChange}
                            />
                          </label>
                          <button
                            type="button"
                            className="btn btn-danger-ghost btn-sm"
                            onClick={clearUpload}
                          >
                            <Trash2 size={14} /> Remove
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div
                style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 10,
                  padding: '12px 14px',
                  marginBottom: 16,
                }}
              >
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 10,
                    cursor: 'pointer',
                    fontSize: 13.5,
                    fontWeight: 600,
                    color: '#0f172a',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={accepted}
                    onChange={(e) => setAccepted(e.target.checked)}
                    style={{ marginTop: 3 }}
                  />
                  <span>
                    I have read and agree to the Client Service Agreement, Terms &amp; Conditions,
                    and Privacy Policy.
                  </span>
                </label>
                <div style={{ fontSize: 12, color: '#64748b', marginTop: 8, paddingLeft: 24 }}>
                  <ShieldCheck size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                  Signing Date &amp; Time: {formatDateTime(new Date().toISOString())} · Recorded as
                  an electronic acceptance record (not an Aadhaar eSign or certified DSC).
                </div>
              </div>

              <button
                type="submit"
                className="btn btn-primary"
                style={{
                  width: '100%',
                  padding: '12px 18px',
                  fontSize: 15,
                  background: 'linear-gradient(135deg, #0f172a 0%, #0d9488 100%)',
                }}
                disabled={submitting || !accepted || !activeSignatureData || !signatoryName.trim()}
              >
                {submitting ? 'Finalizing Agreement & Generating PDF...' : 'Accept & Sign Agreement'}
              </button>
            </form>
          </section>
        )}
      </div>
    </div>
  );
}
