import { AGREEMENT_CLAUSES, TECHNO_DORBIT_POLICIES } from './agreementContent';
import { formatCurrency, formatDate } from './format';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJson(obj) {
  return JSON.stringify(obj).replace(/<\//g, '<\\/');
}

async function loadLogoDataUrl() {
  try {
    const res = await fetch('/logo.png');
    if (!res.ok) return '';
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result || '');
      reader.onerror = () => resolve('');
      reader.readAsDataURL(blob);
    });
  } catch {
    return '';
  }
}

export async function generateStandaloneAgreementHtml({
  agreement,
  customer,
  supabaseUrl,
  supabasePublishableKey,
}) {
  const logoDataUrl = await loadLogoDataUrl();
  const services = agreement.selected_services || [];
  const clausesHtml = AGREEMENT_CLAUSES.map(
    (c) => `
      <div class="clause">
        <h3>${escapeHtml(c.code)}. ${escapeHtml(c.title)}</h3>
        ${c.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('')}
      </div>
    `
  ).join('');

  const config = {
    supabaseUrl,
    supabaseKey: supabasePublishableKey,
    token: agreement.access_token,
    agreementCode: agreement.agreement_code,
    version: agreement.current_version || 1,
    customerName: customer.name || '',
    companyName: customer.company_name || '',
    projectName: agreement.project_name || '',
    selectedServices: services,
    quotationAmount: Number(agreement.quotation_amount || 0),
    agreementDate: agreement.agreement_date || '',
    logoDataUrl,
    clauses: AGREEMENT_CLAUSES,
    policies: TECHNO_DORBIT_POLICIES,
  };

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Techno Dorbit Agreement - ${escapeHtml(agreement.agreement_code)}</title>
  <script src="https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js"></script>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #f1f5f9; color: #0f172a; padding: 20px 14px 48px; }
    .container { max-width: 840px; margin: 0 auto; }
    .hero { background: linear-gradient(135deg, #0b172a 0%, #112a46 60%, #0f4c5c 100%); border-bottom: 4px solid #0d9488; border-radius: 14px; padding: 20px 24px; color: #fff; display: flex; justify-content: space-between; align-items: center; gap: 14px; flex-wrap: wrap; margin-bottom: 18px; }
    .hero-left { display: flex; align-items: center; gap: 14px; }
    .hero img { width: 52px; height: 52px; object-fit: contain; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 20px; margin-bottom: 16px; }
    .meta-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 14px; }
    .label { font-size: 12px; color: #64748b; font-weight: 600; }
    .val { font-size: 15px; font-weight: 700; margin-top: 3px; }
    .badges { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; background: #e0f2fe; color: #0369a1; }
    .badge-green { background: #dcfce7; color: #15803d; }
    .badge-red { background: #fee2e2; color: #b91c1c; }
    .clause { padding-bottom: 12px; margin-bottom: 12px; border-bottom: 1px solid #f1f5f9; }
    .clause h3 { margin: 0 0 6px; font-size: 14px; color: #0f172a; }
    .clause p { margin: 4px 0 0; font-size: 13.5px; line-height: 1.6; color: #334155; }
    .policy-box { background: #f0fdfa; border: 1px solid #99f6e4; border-radius: 10px; padding: 12px 14px; font-size: 13px; display: flex; gap: 14px; flex-wrap: wrap; }
    .policy-box a { color: #0f766e; font-weight: 600; text-decoration: none; }
    .policy-box a:hover { text-decoration: underline; }
    .form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px; }
    @media (max-width: 600px) { .form-grid { grid-template-columns: 1fr; } }
    .field label { display: block; font-size: 12.5px; font-weight: 600; color: #334155; margin-bottom: 5px; }
    .input { width: 100%; padding: 9px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px; }
    .tabs { display: flex; gap: 8px; margin-bottom: 10px; }
    .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 9px 14px; border-radius: 8px; font-size: 13.5px; font-weight: 600; border: 1px solid #cbd5e1; background: #fff; color: #0f172a; cursor: pointer; }
    .btn-primary { background: linear-gradient(135deg, #0f172a 0%, #0d9488 100%); color: #fff; border-color: transparent; }
    .btn-primary:disabled { opacity: 0.55; cursor: not-allowed; }
    .pad-wrap { border: 1.5px dashed #94a3b8; border-radius: 10px; overflow: hidden; background: #fff; }
    canvas { width: 100%; height: 170px; display: block; touch-action: none; cursor: crosshair; }
    .err { background: #fef2f2; border: 1px solid #fecaca; color: #b91c1c; padding: 10px 12px; border-radius: 8px; font-size: 13px; margin-bottom: 12px; display: none; }
    .ok-box { background: #ecfdf5; border: 1px solid #a7f3d0; border-top: 4px solid #10b981; border-radius: 12px; padding: 20px; display: none; }
    .accept-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px 14px; margin: 14px 0; }
    .accept-box label { display: flex; align-items: flex-start; gap: 10px; cursor: pointer; font-weight: 600; font-size: 13.5px; }
    @media print { .no-print { display: none !important; } body { background: #fff; padding: 0; } }
  </style>
</head>
<body>
  <div class="container">
    <div class="hero">
      <div class="hero-left">
        ${logoDataUrl ? `<img src="${logoDataUrl}" alt="Techno Dorbit" />` : ''}
        <div>
          <div style="font-size:20px;font-weight:800;">TECHNO DORBIT</div>
          <div style="font-size:12.5px;color:#5eead4;">Client Service Agreement &amp; Electronic Acceptance</div>
        </div>
      </div>
      <div style="text-align:right;">
        <div style="font-weight:700;font-size:13.5px;">${escapeHtml(agreement.agreement_code)} (v${agreement.current_version || 1})</div>
        <span id="statusBadge" class="badge" style="margin-top:5px;">${escapeHtml(agreement.status)}</span>
      </div>
    </div>

    <div class="card">
      <div class="meta-grid">
        <div><div class="label">Client Name</div><div class="val">${escapeHtml(customer.name)}</div>${customer.company_name ? `<div style="font-size:12.5px;color:#475569;">${escapeHtml(customer.company_name)}</div>` : ''}</div>
        <div><div class="label">Project Name</div><div class="val" style="color:#0f766e;">${escapeHtml(agreement.project_name)}</div></div>
        <div><div class="label">Agreement Date</div><div class="val">${escapeHtml(formatDate(agreement.agreement_date))}</div></div>
        <div><div class="label">Quotation Amount</div><div class="val">${Number(agreement.quotation_amount) > 0 ? escapeHtml(formatCurrency(agreement.quotation_amount)) : 'As per approved quote'}</div></div>
      </div>
      <div style="margin-top:14px;padding-top:12px;border-top:1px solid #e2e8f0;">
        <div class="label">Selected Services</div>
        <div class="badges">${services.map((s) => `<span class="badge">${escapeHtml(s)}</span>`).join('')}</div>
      </div>
    </div>

    <div class="card">
      <h2 style="margin:0 0 14px;font-size:16px;">Service Agreement Terms &amp; Conditions</h2>
      ${clausesHtml}
      <div class="policy-box">
        <strong style="color:#0f766e;">Official Policies:</strong>
        <a href="${TECHNO_DORBIT_POLICIES.termsUrl}" target="_blank" rel="noreferrer">Terms &amp; Conditions</a>
        <a href="${TECHNO_DORBIT_POLICIES.refundUrl}" target="_blank" rel="noreferrer">Refund Policy</a>
        <a href="${TECHNO_DORBIT_POLICIES.privacyUrl}" target="_blank" rel="noreferrer">Privacy Policy</a>
      </div>
    </div>

    <div id="signedBox" class="ok-box">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
        <div>
          <div style="color:#047857;font-weight:700;font-size:17px;">Agreement Signed &amp; Saved to Techno Dorbit CRM</div>
          <div id="signedMeta" style="font-size:13.5px;color:#334155;margin-top:6px;"></div>
          <div id="signedHash" style="font-size:11.5px;color:#64748b;margin-top:4px;word-break:break-all;"></div>
        </div>
        <button id="downloadPdfBtn" type="button" class="btn btn-primary no-print">Download Signed PDF</button>
      </div>
      <div style="margin-top:14px;background:#fff;border:1px solid #cbd5e1;border-radius:8px;padding:10px;display:inline-block;">
        <div style="font-size:11px;color:#64748b;margin-bottom:4px;">Digital Signature</div>
        <img id="signedSigImg" alt="Signature" style="max-height:70px;max-width:240px;display:block;" />
      </div>
    </div>

    <div id="signCard" class="card no-print" style="border-top:4px solid #0d9488;">
      <h2 style="margin:0 0 14px;font-size:16px;">Digital E-Signature &amp; Acceptance</h2>
      <div id="errBox" class="err"></div>
      <form id="signForm">
        <div class="form-grid">
          <div class="field">
            <label>Signatory Full Name *</label>
            <input id="sigName" class="input" required value="${escapeHtml(customer.name)}" placeholder="Enter full name" />
          </div>
          <div class="field">
            <label>Designation (Optional)</label>
            <input id="sigDesig" class="input" placeholder="e.g. Founder, Director" />
          </div>
        </div>

        <div class="field">
          <label>Digital Signature *</label>
          <div class="tabs">
            <button type="button" id="tabDraw" class="btn btn-primary">Draw Signature</button>
            <button type="button" id="tabUpload" class="btn">Upload Signature Image</button>
          </div>
          <div id="drawPane">
            <div class="pad-wrap"><canvas id="sigCanvas"></canvas></div>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;">
              <span style="font-size:12px;color:#64748b;">Draw using mouse or finger above</span>
              <button type="button" id="clearCanvasBtn" class="btn">Clear / Redraw</button>
            </div>
          </div>
          <div id="uploadPane" style="display:none;">
            <input id="sigFile" type="file" accept="image/png,image/jpeg,image/jpg" class="input" />
            <img id="uploadPreview" alt="Preview" style="display:none;max-height:75px;margin-top:10px;border:1px solid #cbd5e1;padding:6px;border-radius:6px;background:#fff;" />
          </div>
        </div>

        <div class="accept-box">
          <label>
            <input id="acceptChk" type="checkbox" style="margin-top:3px;" />
            <span>I have read and agree to the Client Service Agreement, Terms &amp; Conditions, and Privacy Policy.</span>
          </label>
        </div>

        <button id="submitBtn" type="submit" class="btn btn-primary" style="width:100%;padding:12px;font-size:15px;">
          Accept &amp; Sign Agreement
        </button>
      </form>
    </div>
  </div>

  <script>
    const CFG = ${safeJson(config)};
    const rpcHeaders = {
      'apikey': CFG.supabaseKey,
      'Authorization': 'Bearer ' + CFG.supabaseKey,
      'Content-Type': 'application/json'
    };

    let mode = 'draw';
    let hasDrawn = false;
    let uploadedDataUrl = '';
    let finalPdfBlob = null;
    let finalSigData = '';
    let finalSignedAt = '';
    let finalHash = '';
    let finalSignatory = '';
    let finalDesig = '';

    const canvas = document.getElementById('sigCanvas');
    const ctx = canvas.getContext('2d');
    let drawing = false;

    function initCanvas() {
      const r = Math.max(window.devicePixelRatio || 1, 1);
      const rect = canvas.getBoundingClientRect();
      if (!rect.width) return;
      canvas.width = rect.width * r;
      canvas.height = rect.height * r;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.scale(r, r);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, rect.width, rect.height);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
    }
    setTimeout(initCanvas, 50);

    function pos(e) {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      const p = pos(e);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      drawing = true;
      hasDrawn = true;
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!drawing) return;
      const p = pos(e);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    });
    canvas.addEventListener('pointerup', () => { drawing = false; });
    canvas.addEventListener('pointercancel', () => { drawing = false; });

    document.getElementById('clearCanvasBtn').onclick = () => { hasDrawn = false; initCanvas(); };
    document.getElementById('tabDraw').onclick = () => {
      mode = 'draw';
      document.getElementById('tabDraw').className = 'btn btn-primary';
      document.getElementById('tabUpload').className = 'btn';
      document.getElementById('drawPane').style.display = 'block';
      document.getElementById('uploadPane').style.display = 'none';
      setTimeout(initCanvas, 30);
    };
    document.getElementById('tabUpload').onclick = () => {
      mode = 'upload';
      document.getElementById('tabUpload').className = 'btn btn-primary';
      document.getElementById('tabDraw').className = 'btn';
      document.getElementById('drawPane').style.display = 'none';
      document.getElementById('uploadPane').style.display = 'block';
    };

    document.getElementById('sigFile').onchange = (e) => {
      const f = e.target.files[0];
      if (!f) return;
      if (!['image/png','image/jpeg','image/jpg'].includes(f.type)) {
        showErr('Only PNG, JPG, or JPEG images allowed.');
        return;
      }
      if (f.size > 2 * 1024 * 1024) {
        showErr('Signature image must be 2 MB or smaller.');
        return;
      }
      const reader = new FileReader();
      reader.onloadend = () => {
        uploadedDataUrl = reader.result;
        const img = document.getElementById('uploadPreview');
        img.src = uploadedDataUrl;
        img.style.display = 'block';
      };
      reader.readAsDataURL(f);
    };

    function showErr(msg) {
      const b = document.getElementById('errBox');
      b.textContent = msg;
      b.style.display = msg ? 'block' : 'none';
    }

    async function sha256(obj) {
      const bytes = new TextEncoder().encode(JSON.stringify(obj));
      const d = await crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }

    async function callRpc(fn, body) {
      const res = await fetch(CFG.supabaseUrl + '/rest/v1/rpc/' + fn, {
        method: 'POST',
        headers: rpcHeaders,
        body: JSON.stringify(body)
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.message || 'Request failed');
      return json;
    }

    function buildPdfBlob() {
      if (!window.jspdf || !window.jspdf.jsPDF) return null;
      const { jsPDF } = window.jspdf;
      const doc = new jsPDF({ unit: 'pt', format: 'a4' });
      const w = doc.internal.pageSize.getWidth();
      const h = doc.internal.pageSize.getHeight();
      const m = 42;
      const cw = w - m * 2;
      let page = 1;
      function chrome(p) {
        if (p === 1) {
          doc.setFillColor(11, 23, 42); doc.rect(0, 0, w, 96, 'F');
          doc.setFillColor(13, 148, 136); doc.rect(0, 96, w, 4, 'F');
          if (CFG.logoDataUrl) { try { doc.addImage(CFG.logoDataUrl, 'PNG', m, 16, 62, 62); } catch {} }
          doc.setTextColor(255,255,255); doc.setFont('helvetica','bold'); doc.setFontSize(18);
          doc.text('TECHNO DORBIT', CFG.logoDataUrl ? m + 76 : m, 44);
          doc.setFont('helvetica','normal'); doc.setFontSize(9.5); doc.setTextColor(148,163,184);
          doc.text('Software | Website | CRM & ERP | Graphic Design', CFG.logoDataUrl ? m + 76 : m, 62);
          doc.setTextColor(255,255,255); doc.setFont('helvetica','bold'); doc.setFontSize(13);
          doc.text('CLIENT SERVICE AGREEMENT', w - m, 44, { align: 'right' });
          doc.setTextColor(45,212,191); doc.setFont('helvetica','normal'); doc.setFontSize(9.5);
          doc.text(CFG.agreementCode + ' · v' + CFG.version, w - m, 62, { align: 'right' });
        } else {
          doc.setFillColor(11,23,42); doc.rect(0,0,w,40,'F');
          doc.setFillColor(13,148,136); doc.rect(0,40,w,2.5,'F');
          doc.setTextColor(255,255,255); doc.setFont('helvetica','bold'); doc.setFontSize(10);
          doc.text('TECHNO DORBIT — CLIENT SERVICE AGREEMENT', m, 25);
        }
      }
      chrome(1);
      let y = 122;
      function space(n) { if (y + n > h - 50) { doc.addPage(); page++; chrome(page); y = 62; } }
      doc.setFillColor(248,250,252); doc.setDrawColor(203,213,225); doc.roundedRect(m, y, cw, 82, 6, 6, 'FD');
      doc.setTextColor(15,23,42); doc.setFont('helvetica','normal'); doc.setFontSize(9.5);
      doc.text('Client: ' + CFG.customerName, m + 12, y + 24);
      doc.text('Company: ' + (CFG.companyName || '—'), m + 12, y + 42);
      doc.text('Project: ' + CFG.projectName, m + 12, y + 60);
      doc.text('Date: ' + CFG.agreementDate, m + cw/2, y + 24);
      doc.text('Services: ' + (CFG.selectedServices.join(', ') || 'As agreed'), m + cw/2, y + 42);
      y += 102;
      for (const c of CFG.clauses) {
        space(50);
        doc.setFont('helvetica','bold'); doc.setFontSize(10.5); doc.setTextColor(11,23,42);
        doc.text(c.code + '. ' + c.title, m, y); y += 14;
        doc.setFont('helvetica','normal'); doc.setFontSize(9.2); doc.setTextColor(51,65,85);
        for (const p of c.paragraphs) {
          const lines = doc.splitTextToSize(p, cw);
          space(lines.length * 12.5 + 8);
          doc.text(lines, m, y);
          y += lines.length * 12.5 + 4;
        }
        y += 5;
      }
      space(150);
      doc.setFillColor(248,250,252); doc.setDrawColor(13,148,136); doc.roundedRect(m, y, cw, 130, 6, 6, 'FD');
      doc.setFont('helvetica','bold'); doc.setFontSize(10); doc.setTextColor(11,23,42);
      doc.text('ELECTRONIC ACCEPTANCE & DIGITAL SIGNATURE', m + 12, y + 20);
      if (finalSigData) { try { doc.addImage(finalSigData, finalSigData.includes('jpeg') ? 'JPEG' : 'PNG', m + 12, y + 30, 170, 56); } catch {} }
      doc.setFont('helvetica','normal'); doc.setFontSize(9.5);
      doc.text('Signatory: ' + finalSignatory, m + 205, y + 42);
      doc.text('Designation: ' + (finalDesig || 'Authorized Signatory'), m + 205, y + 58);
      doc.text('Signed At: ' + new Date(finalSignedAt).toLocaleString(), m + 205, y + 74);
      doc.setFontSize(7.8); doc.setTextColor(100,116,139);
      doc.text('Ref (SHA-256): ' + finalHash, m + 12, y + 108);
      return doc.output('blob');
    }

    function showSignedView(sigName, desig, signedAt, sigData, hash) {
      finalSignatory = sigName; finalDesig = desig; finalSignedAt = signedAt; finalSigData = sigData; finalHash = hash;
      document.getElementById('signCard').style.display = 'none';
      const box = document.getElementById('signedBox');
      box.style.display = 'block';
      document.getElementById('statusBadge').textContent = 'Signed';
      document.getElementById('statusBadge').className = 'badge badge-green';
      document.getElementById('signedMeta').textContent = 'Signed by ' + sigName + (desig ? ' (' + desig + ')' : '') + ' on ' + new Date(signedAt).toLocaleString();
      document.getElementById('signedHash').textContent = 'Verification Ref (SHA-256): ' + hash;
      if (sigData) document.getElementById('signedSigImg').src = sigData;
    }

    // Check live status when client opens this HTML file
    callRpc('get_agreement_by_token', { p_token: CFG.token }).then((data) => {
      if (!data) return;
      document.getElementById('statusBadge').textContent = data.status;
      if (data.status === 'Signed' && data.signature) {
        showSignedView(data.signature.signatory_name, data.signature.designation, data.signed_at, data.signature.signature_data, data.document_hash);
      } else if (data.status === 'Expired') {
        document.getElementById('statusBadge').className = 'badge badge-red';
        document.getElementById('signForm').style.display = 'none';
        showErr('This agreement link has expired. Please contact Team Techno Dorbit.');
      }
    }).catch(() => {});

    document.getElementById('downloadPdfBtn').onclick = () => {
      const blob = finalPdfBlob || buildPdfBlob();
      if (blob) {
        const u = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = u; a.download = CFG.agreementCode + '-signed.pdf';
        document.body.appendChild(a); a.click(); a.remove();
      } else {
        window.print();
      }
      callRpc('log_agreement_download', { p_token: CFG.token }).catch(() => {});
    };

    document.getElementById('signForm').onsubmit = async (e) => {
      e.preventDefault();
      showErr('');
      const name = document.getElementById('sigName').value.trim();
      const desig = document.getElementById('sigDesig').value.trim();
      const chk = document.getElementById('acceptChk').checked;
      const sigData = mode === 'draw' ? (hasDrawn ? canvas.toDataURL('image/png') : '') : uploadedDataUrl;

      if (!name) return showErr('Signatory Full Name is required.');
      if (!sigData) return showErr('Please draw or upload your signature.');
      if (!chk) return showErr('Please check the acceptance checkbox.');

      const btn = document.getElementById('submitBtn');
      btn.disabled = true; btn.textContent = 'Signing & Saving to CRM...';

      try {
        const nowIso = new Date().toISOString();
        const hash = await sha256({ code: CFG.agreementCode, project: CFG.projectName, name, nowIso });
        const res = await callRpc('sign_agreement_by_token', {
          p_token: CFG.token,
          p_signatory_name: name,
          p_designation: desig,
          p_signature_type: mode,
          p_signature_data: sigData,
          p_terms_accepted: true,
          p_document_hash: hash,
          p_user_agent: navigator.userAgent.slice(0, 250)
        });
        showSignedView(name, desig, res.signed_at || nowIso, sigData, res.document_hash || hash);
        finalPdfBlob = buildPdfBlob();
        if (finalPdfBlob) {
          const pdfPath = 'agreements/' + CFG.agreementCode + '-' + CFG.token.slice(0, 10) + '.pdf';
          const upRes = await fetch(CFG.supabaseUrl + '/storage/v1/object/crm-documents/' + pdfPath, {
            method: 'POST',
            headers: { 'apikey': CFG.supabaseKey, 'Authorization': 'Bearer ' + CFG.supabaseKey, 'Content-Type': 'application/pdf' },
            body: finalPdfBlob
          });
          if (upRes.ok) {
            const pubUrl = CFG.supabaseUrl + '/storage/v1/object/public/crm-documents/' + pdfPath;
            await callRpc('attach_signed_agreement_pdf', {
              p_token: CFG.token,
              p_pdf_path: pdfPath,
              p_pdf_url: pubUrl,
              p_document_hash: res.document_hash || hash
            });
          }
        }
      } catch (err) {
        showErr(err.message || 'Could not complete signing.');
        btn.disabled = false; btn.textContent = 'Accept & Sign Agreement';
      }
    };
  </script>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const filename = `${agreement.agreement_code}-Agreement-Sign.html`;
  return { blob, filename };
}
