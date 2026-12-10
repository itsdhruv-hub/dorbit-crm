import jsPDF from 'jspdf';
import { AGREEMENT_CLAUSES, TECHNO_DORBIT_POLICIES } from './agreementContent';
import { formatDate, formatDateTime, formatPdfMoney } from './format';

async function loadLogoDataUrl() {
  try {
    const res = await fetch('/logo.png');
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function generateAgreementPdf({
  agreementCode,
  versionNumber = 1,
  customerName,
  companyName,
  projectName,
  selectedServices = [],
  quotationAmount = 0,
  agreementDate,
  signatoryName,
  designation = '',
  signatureDataUrl,
  signedAt,
  documentHash,
}) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 42;
  const contentWidth = pageWidth - margin * 2;
  const logoData = await loadLogoDataUrl();

  const drawPageChrome = (pageNum) => {
    if (pageNum === 1) {
      // Premium dark navy header with teal accent bar
      doc.setFillColor(11, 23, 42);
      doc.rect(0, 0, pageWidth, 98, 'F');
      doc.setFillColor(13, 148, 136);
      doc.rect(0, 98, pageWidth, 4, 'F');

      if (logoData) {
        doc.addImage(logoData, 'PNG', margin, 16, 64, 64);
      }

      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(18);
      doc.text('TECHNO DORBIT', logoData ? margin + 78 : margin, 44);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(148, 163, 184);
      doc.text('Software | Website | CRM & ERP | Graphic Design', logoData ? margin + 78 : margin, 62);

      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.text('CLIENT SERVICE AGREEMENT', pageWidth - margin, 44, { align: 'right' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(45, 212, 191);
      doc.text(`${agreementCode} · v${versionNumber}`, pageWidth - margin, 62, { align: 'right' });
    } else {
      doc.setFillColor(11, 23, 42);
      doc.rect(0, 0, pageWidth, 42, 'F');
      doc.setFillColor(13, 148, 136);
      doc.rect(0, 42, pageWidth, 2.5, 'F');

      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text('TECHNO DORBIT — CLIENT SERVICE AGREEMENT', margin, 26);
      doc.setTextColor(45, 212, 191);
      doc.setFont('helvetica', 'normal');
      doc.text(agreementCode, pageWidth - margin, 26, { align: 'right' });
    }
  };

  let pageNumber = 1;
  drawPageChrome(pageNumber);
  let y = 124;

  const ensureSpace = (needed) => {
    if (y + needed > pageHeight - 54) {
      doc.addPage();
      pageNumber += 1;
      drawPageChrome(pageNumber);
      y = 66;
    }
  };

  // Summary Info Card
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, y, contentWidth, 94, 6, 6, 'FD');

  const col1X = margin + 14;
  const col2X = margin + contentWidth / 2 + 8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(13, 148, 136);
  doc.text('CLIENT & PROJECT DETAILS', col1X, y + 18);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`Client Name: ${customerName || '—'}`, col1X, y + 36);
  doc.text(`Company: ${companyName || '—'}`, col1X, y + 52);
  doc.text(`Project: ${projectName || '—'}`, col1X, y + 68);

  doc.text(`Agreement Date: ${formatDate(agreementDate)}`, col2X, y + 36);
  doc.text(
    `Quotation Amount: ${Number(quotationAmount) > 0 ? formatPdfMoney(quotationAmount) : 'As per approved quote'}`,
    col2X,
    y + 52
  );
  const svcText = selectedServices?.length ? selectedServices.join(', ') : 'As agreed';
  const wrappedSvcs = doc.splitTextToSize(`Services: ${svcText}`, contentWidth / 2 - 22);
  doc.text(wrappedSvcs.slice(0, 2), col2X, y + 68);

  y += 112;

  // Clauses A - K
  for (const clause of AGREEMENT_CLAUSES) {
    const bodyLines = [];
    for (const p of clause.paragraphs) {
      const lines = doc.splitTextToSize(p, contentWidth - 10);
      bodyLines.push(...lines, '');
    }
    const blockHeight = 20 + bodyLines.length * 12.5;
    ensureSpace(Math.min(blockHeight, 120));

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(11, 23, 42);
    doc.text(`${clause.code}. ${clause.title}`, margin, y);
    y += 14;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.2);
    doc.setTextColor(51, 65, 85);

    for (const p of clause.paragraphs) {
      const lines = doc.splitTextToSize(p, contentWidth);
      ensureSpace(lines.length * 12.5 + 8);
      doc.text(lines, margin, y);
      y += lines.length * 12.5 + 4;
    }
    y += 6;
  }

  // Policy links box
  ensureSpace(64);
  doc.setFillColor(240, 253, 250);
  doc.setDrawColor(153, 246, 228);
  doc.roundedRect(margin, y, contentWidth, 54, 5, 5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 118, 110);
  doc.text('TECHNO DORBIT OFFICIAL POLICIES', margin + 12, y + 16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(14, 116, 144);
  doc.textWithLink(`Terms & Conditions: ${TECHNO_DORBIT_POLICIES.termsUrl}`, margin + 12, y + 30, {
    url: TECHNO_DORBIT_POLICIES.termsUrl,
  });
  doc.textWithLink(`Refund Policy: ${TECHNO_DORBIT_POLICIES.refundUrl}`, margin + 12, y + 42, {
    url: TECHNO_DORBIT_POLICIES.refundUrl,
  });
  doc.textWithLink(`Privacy Policy: ${TECHNO_DORBIT_POLICIES.privacyUrl}`, margin + 275, y + 30, {
    url: TECHNO_DORBIT_POLICIES.privacyUrl,
  });

  y += 72;

  // Signature & Verification Block
  ensureSpace(165);
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(13, 148, 136);
  doc.roundedRect(margin, y, contentWidth, 142, 6, 6, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(11, 23, 42);
  doc.text('ELECTRONIC ACCEPTANCE & DIGITAL SIGNATURE', margin + 14, y + 20);

  if (signatureDataUrl) {
    try {
      const imgType = signatureDataUrl.includes('image/jpeg') || signatureDataUrl.includes('image/jpg')
        ? 'JPEG'
        : 'PNG';
      doc.setFillColor(255, 255, 255);
      doc.rect(margin + 14, y + 30, 180, 62, 'F');
      doc.addImage(signatureDataUrl, imgType, margin + 18, y + 34, 172, 54);
    } catch {
      // skip if signature format unsupported
    }
  }

  const infoX = margin + 215;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`Signatory Name: ${signatoryName || '—'}`, infoX, y + 42);
  doc.text(`Designation: ${designation || 'Authorized Signatory'}`, infoX, y + 58);
  doc.text(`Signed Date & Time: ${signedAt ? formatDateTime(signedAt) : '—'}`, infoX, y + 74);
  doc.text(`Agreement ID: ${agreementCode}`, infoX, y + 90);

  doc.setFontSize(7.8);
  doc.setTextColor(100, 116, 139);
  const hashLine = `Verification Ref (SHA-256): ${documentHash || 'Recorded'}`;
  doc.text(doc.splitTextToSize(hashLine, contentWidth - 28), margin + 14, y + 112);
  doc.text(
    'Note: Electronic acceptance record captured via Techno Dorbit CRM (not an Aadhaar eSign / DSC).',
    margin + 14,
    y + 132
  );

  // Page footers
  const totalPages = doc.internal.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `Techno Dorbit Client Service Agreement · ${agreementCode} · Page ${p} of ${totalPages}`,
      pageWidth / 2,
      pageHeight - 22,
      { align: 'center' }
    );
  }

  const filename = `${agreementCode}-signed.pdf`;
  const blob = doc.output('blob');
  return { blob, filename };
}

export function downloadPdfBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
