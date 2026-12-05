import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatDate, formatPdfMoney } from './format';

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

export async function downloadInvoicePdf(invoice) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const logoData = await loadLogoDataUrl();

  // Header band (dark slate so the Techno Dorbit logo pops crisply)
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 108, 'F');

  // Accent stripe
  doc.setFillColor(14, 165, 233);
  doc.rect(0, 108, pageWidth, 4, 'F');

  if (logoData) {
    doc.addImage(logoData, 'PNG', 40, 20, 68, 68);
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text('TECHNO DORBIT', logoData ? 122 : 40, 48);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(148, 163, 184);
  doc.text('Software | Website | CRM & ERP | Graphic Design', logoData ? 122 : 40, 68);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text('INVOICE', pageWidth - 40, 48, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(56, 189, 248);
  doc.text(`#${invoice.invoice_number}`, pageWidth - 40, 68, { align: 'right' });

  // Bill To & Invoice Info
  let y = 142;
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('BILL TO', 40, y);
  doc.text('INVOICE DETAILS', pageWidth - 210, y);

  y += 16;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(invoice.customer_name || 'Client', 40, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  let billY = y + 16;
  if (invoice.customer_phone) {
    doc.text(`Phone: ${invoice.customer_phone}`, 40, billY);
    billY += 15;
  }
  if (invoice.customer_email) {
    doc.text(`Email: ${invoice.customer_email}`, 40, billY);
    billY += 15;
  }
  if (invoice.project_title) {
    doc.text(`Project: ${invoice.project_title}`, 40, billY);
    billY += 15;
  }

  let infoY = y;
  doc.setTextColor(71, 85, 105);
  doc.text(`Issue Date: ${formatDate(invoice.issue_date)}`, pageWidth - 210, infoY);
  infoY += 16;
  doc.text(`Status: ${invoice.status || 'Paid'}`, pageWidth - 210, infoY);

  const tableStartY = Math.max(billY, infoY) + 22;

  const items = invoice.items || [];
  autoTable(doc, {
    startY: tableStartY,
    head: [['#', 'Description', 'Qty', 'Rate', 'Amount']],
    body: items.map((item, idx) => [
      idx + 1,
      item.description,
      Number(item.quantity),
      formatPdfMoney(item.rate),
      formatPdfMoney(item.amount),
    ]),
    styles: {
      font: 'helvetica',
      fontSize: 10,
      cellPadding: 9,
      textColor: [15, 23, 42],
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { cellWidth: 32 },
      2: { halign: 'right', cellWidth: 55 },
      3: { halign: 'right', cellWidth: 100 },
      4: { halign: 'right', cellWidth: 105 },
    },
    margin: { left: 40, right: 40 },
  });

  let finalY = doc.lastAutoTable.finalY + 24;

  // Totals block
  const rightX = pageWidth - 40;
  const labelX = pageWidth - 210;
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text('Subtotal:', labelX, finalY);
  doc.text(formatPdfMoney(invoice.subtotal), rightX, finalY, { align: 'right' });

  if (Number(invoice.discount) > 0) {
    finalY += 18;
    doc.text('Discount:', labelX, finalY);
    doc.text(`- ${formatPdfMoney(invoice.discount)}`, rightX, finalY, { align: 'right' });
  }

  if (Number(invoice.tax_percent) > 0) {
    finalY += 18;
    const taxable = Math.max(0, Number(invoice.subtotal) - Number(invoice.discount || 0));
    const taxAmt = (taxable * Number(invoice.tax_percent)) / 100;
    doc.text(`Tax (${Number(invoice.tax_percent)}%):`, labelX, finalY);
    doc.text(formatPdfMoney(taxAmt), rightX, finalY, { align: 'right' });
  }

  finalY += 12;
  doc.setDrawColor(226, 232, 240);
  doc.line(labelX, finalY, rightX, finalY);
  finalY += 20;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(14, 165, 233);
  doc.text('Total Amount:', labelX, finalY);
  doc.text(formatPdfMoney(invoice.total_amount), rightX, finalY, { align: 'right' });

  const advancePaid = Number(invoice.advance_paid || 0);
  if (advancePaid > 0) {
    finalY += 20;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(5, 150, 105);
    doc.text('Advance Received:', labelX, finalY);
    doc.text(`- ${formatPdfMoney(advancePaid)}`, rightX, finalY, { align: 'right' });

    finalY += 18;
    const balance = Math.max(0, Number(invoice.total_amount) - advancePaid);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text('Balance Due:', labelX, finalY);
    doc.text(formatPdfMoney(balance), rightX, finalY, { align: 'right' });
  }

  if (invoice.notes) {
    finalY += 34;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text('NOTES', 40, finalY);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(51, 65, 85);
    const wrapped = doc.splitTextToSize(invoice.notes, pageWidth - 80);
    doc.text(wrapped, 40, finalY + 15);
  }

  // Footer
  const pageHeight = doc.internal.pageSize.getHeight();
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(148, 163, 184);
  doc.text('Thank you for choosing Techno Dorbit!', pageWidth / 2, pageHeight - 32, {
    align: 'center',
  });

  doc.save(`${invoice.invoice_number}.pdf`);
}
