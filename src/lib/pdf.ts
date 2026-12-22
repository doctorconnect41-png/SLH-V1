import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  Appointment,
  DEFAULT_BRANDING,
  Distributor,
  Doctor,
  EntityBranding,
  HospitalBrandingConfig,
  Invoice,
  LabOrder,
  Patient,
  PharmacyPurchase,
  PharmacySale,
  Prescription,
  SplitPayment,
} from './types';

let activeBranding: HospitalBrandingConfig = DEFAULT_BRANDING;

export function setActiveBranding(cfg: HospitalBrandingConfig) {
  activeBranding = cfg;
}

export function getActiveBranding(): HospitalBrandingConfig {
  return activeBranding;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = (hex || '#0F766E').replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [15, 118, 110];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function imageFormatFromDataUrl(url: string): 'PNG' | 'JPEG' | 'WEBP' {
  if (url.startsWith('data:image/jpeg') || url.startsWith('data:image/jpg')) return 'JPEG';
  if (url.startsWith('data:image/webp')) return 'WEBP';
  return 'PNG';
}

function tryAddLogo(doc: jsPDF, dataUrl: string | undefined, x: number, y: number, sizeMm: number): boolean {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return false;
  try {
    doc.addImage(dataUrl, imageFormatFromDataUrl(dataUrl), x, y, sizeMm, sizeMm, undefined, 'FAST');
    return true;
  } catch {
    return false;
  }
}

function contactLine(e: EntityBranding): string {
  const parts: string[] = [];
  if (e.phone) parts.push(`Tel: ${e.phone}`);
  if (e.email) parts.push(e.email);
  if (e.website) parts.push(e.website);
  return parts.join('  |  ');
}

function regLine(e: EntityBranding): string {
  const parts: string[] = [];
  if (e.regNo) parts.push(`${e.licenseLabel || 'Reg'}: ${e.regNo}`);
  if (e.gstin) parts.push(`GSTIN: ${e.gstin}`);
  return parts.join('  |  ');
}

/**
 * Renders a customizable A4 letterhead according to entity settings.
 * Returns the recommended Y coordinate (mm) where the document body should start.
 */
function drawLetterhead(doc: jsPDF, title: string, entity: EntityBranding): number {
  const [r, g, b] = hexToRgb(entity.accentColor);
  const topOffset = Math.max(0, Math.min(60, entity.topMarginMm || 0));
  const logoSize = Math.max(10, Math.min(34, entity.logoSizeMm || 18));
  const titlePt = Math.max(10, Math.min(20, entity.headerFontSizePt || 14));
  const hasLogo = Boolean(entity.showLogo && entity.logoDataUrl);

  // Pre-printed stationery mode: leave exact vertical gap blank for physical letterhead pad
  if (entity.letterheadStyle === 'preprinted') {
    const startY = Math.max(16, topOffset);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(r, g, b);
    doc.text(title.toUpperCase(), 196, startY + 2, { align: 'right' });
    if (entity.showDivider) {
      doc.setDrawColor(226, 232, 240);
      doc.line(14, startY + 5, 196, startY + 5);
    }
    return startY + 10;
  }

  // Modern colored full-bleed header band
  if (entity.letterheadStyle === 'modern-band') {
    const bandTop = topOffset;
    const bandHeight = Math.max(28, logoSize + 12);
    doc.setFillColor(r, g, b);
    doc.rect(0, bandTop, 210, bandHeight, 'F');

    let textX = 14;
    let textAlign: 'left' | 'center' | 'right' = 'left';
    let maxW = 135;

    if (hasLogo && entity.logoPosition === 'left') {
      tryAddLogo(doc, entity.logoDataUrl, 14, bandTop + (bandHeight - logoSize) / 2, logoSize);
      textX = 14 + logoSize + 5;
      maxW = 132 - logoSize;
    } else if (hasLogo && entity.logoPosition === 'right') {
      tryAddLogo(doc, entity.logoDataUrl, 196 - logoSize, bandTop + (bandHeight - logoSize) / 2, logoSize);
      maxW = 132 - logoSize;
    } else if (hasLogo && entity.logoPosition === 'center') {
      tryAddLogo(doc, entity.logoDataUrl, 105 - logoSize / 2, bandTop + 3, Math.min(logoSize, 14));
      textX = 105;
      textAlign = 'center';
      maxW = 176;
    }

    const nameY =
      hasLogo && entity.logoPosition === 'center'
        ? bandTop + Math.min(logoSize, 14) + 8
        : bandTop + 11;

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(entity.name.length > 36 ? Math.min(titlePt, 12.5) : titlePt);
    doc.text(entity.name, textX, nameY, { align: textAlign, maxWidth: maxW });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    if (entity.tagline) {
      doc.text(entity.tagline, textX, nameY + 5, { align: textAlign, maxWidth: maxW });
    }
    const addrY = entity.tagline ? nameY + 10 : nameY + 5.5;
    if (entity.address) {
      doc.text(entity.address, textX, addrY, { align: textAlign, maxWidth: maxW });
    }
    const cLine = [contactLine(entity), regLine(entity)].filter(Boolean).join('  |  ');
    if (cLine) {
      doc.setFontSize(7);
      doc.text(cLine, textX, addrY + 4.5, { align: textAlign, maxWidth: 180 });
    }

    if (!(hasLogo && entity.logoPosition === 'right') && !(hasLogo && entity.logoPosition === 'center')) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text(title.toUpperCase(), 196, bandTop + 11, { align: 'right' });
    }

    const endY = bandTop + bandHeight + 6;
    if (hasLogo && (entity.logoPosition === 'right' || entity.logoPosition === 'center')) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(r, g, b);
      doc.text(title.toUpperCase(), 196, endY - 1, { align: 'right' });
      return endY + 4;
    }
    return endY;
  }

  // Centered formal letterhead
  if (entity.letterheadStyle === 'centered') {
    let curY = topOffset;
    if (entity.showTopBar) {
      doc.setFillColor(r, g, b);
      doc.rect(0, curY, 210, 3.5, 'F');
      curY += 7;
    } else {
      curY += 8;
    }

    if (hasLogo) {
      tryAddLogo(doc, entity.logoDataUrl, 105 - logoSize / 2, curY, logoSize);
      curY += logoSize + 5;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(entity.name.length > 36 ? Math.min(titlePt, 13) : titlePt);
    doc.setTextColor(15, 23, 42);
    doc.text(entity.name, 105, curY, { align: 'center', maxWidth: 180 });
    curY += 4.8;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    if (entity.tagline) {
      doc.setTextColor(r, g, b);
      doc.text(entity.tagline, 105, curY, { align: 'center', maxWidth: 175 });
      curY += 4.4;
    }
    doc.setTextColor(100, 116, 139);
    if (entity.address) {
      doc.text(entity.address, 105, curY, { align: 'center', maxWidth: 175 });
      curY += 4.2;
    }
    const cLine = contactLine(entity);
    if (cLine) {
      doc.setFontSize(7.6);
      doc.text(cLine, 105, curY, { align: 'center', maxWidth: 180 });
      curY += 3.8;
    }
    const rLine = regLine(entity);
    if (rLine) {
      doc.setFontSize(7.4);
      doc.text(rLine, 105, curY, { align: 'center', maxWidth: 180 });
      curY += 3.8;
    }

    if (entity.showDivider) {
      doc.setDrawColor(r, g, b);
      doc.setLineWidth(0.5);
      doc.line(14, curY + 0.5, 196, curY + 0.5);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.line(14, curY + 1.8, 196, curY + 1.8);
      curY += 4.5;
    } else {
      curY += 2.5;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(r, g, b);
    doc.text(title.toUpperCase(), 196, curY + 2, { align: 'right' });
    return curY + 7;
  }

  // Classic & Minimal styles
  let curY = topOffset;
  if (entity.showTopBar && entity.letterheadStyle === 'classic') {
    doc.setFillColor(r, g, b);
    doc.rect(0, curY, 210, 4, 'F');
    curY += 9;
  } else {
    curY += 10;
  }

  let textX = 14;
  let rightEdge = 196;
  let logoBottom = curY;

  if (hasLogo) {
    if (entity.logoPosition === 'left') {
      tryAddLogo(doc, entity.logoDataUrl, 14, curY - 2, logoSize);
      textX = 14 + logoSize + 4.5;
      logoBottom = curY - 2 + logoSize;
    } else if (entity.logoPosition === 'right') {
      tryAddLogo(doc, entity.logoDataUrl, 196 - logoSize, curY - 2, logoSize);
      rightEdge = 196 - logoSize - 4.5;
      logoBottom = curY - 2 + logoSize;
    } else {
      tryAddLogo(doc, entity.logoDataUrl, 105 - logoSize / 2, curY - 2, Math.min(logoSize, 16));
      curY += Math.min(logoSize, 16) + 2;
      logoBottom = curY;
    }
  }

  const maxNameWidth = entity.logoPosition === 'left' ? 128 - (hasLogo ? logoSize : 0) : 138;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(entity.name.length > 34 ? Math.min(titlePt, 12.5) : titlePt);
  doc.setTextColor(15, 23, 42);
  doc.text(entity.name, textX, curY + 4, { maxWidth: maxNameWidth });

  let metaY = curY + 9;
  doc.setFont('helvetica', 'normal');
  if (entity.tagline) {
    doc.setFontSize(7.8);
    doc.setTextColor(r, g, b);
    doc.text(entity.tagline, textX, metaY, { maxWidth: 145 });
    metaY += 4.3;
  }
  doc.setFontSize(7.8);
  doc.setTextColor(100, 116, 139);
  if (entity.address) {
    doc.text(entity.address, textX, metaY, { maxWidth: 145 });
    metaY += 4.1;
  }
  const cLine = contactLine(entity);
  if (cLine) {
    doc.text(cLine, textX, metaY, { maxWidth: 155 });
    metaY += 3.9;
  }
  const rLine = regLine(entity);
  if (rLine) {
    doc.setFontSize(7.3);
    doc.text(rLine, textX, metaY, { maxWidth: 155 });
    metaY += 3.6;
  }

  // Document title on right
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(r, g, b);
  if (hasLogo && entity.logoPosition === 'right') {
    doc.text(title.toUpperCase(), rightEdge, curY + 4, { align: 'right' });
  } else {
    doc.text(title.toUpperCase(), 196, curY + 4, { align: 'right' });
  }

  const lineY = Math.max(metaY + 1.5, logoBottom + 3);
  if (entity.showDivider) {
    doc.setDrawColor(entity.letterheadStyle === 'minimal' ? r : 226, entity.letterheadStyle === 'minimal' ? g : 232, entity.letterheadStyle === 'minimal' ? b : 240);
    doc.setLineWidth(entity.letterheadStyle === 'minimal' ? 0.45 : 0.25);
    doc.line(14, lineY, 196, lineY);
    doc.setLineWidth(0.2);
  }
  return lineY + 7;
}

function drawFooter(doc: jsPDF, entity: EntityBranding, leftNote?: string) {
  const bottomMargin = Math.max(8, Math.min(40, entity.bottomMarginMm || 14));
  const [r, g, b] = hexToRgb(entity.accentColor);
  const sigY = 297 - bottomMargin - 12;

  if (entity.signatureLabel) {
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(entity.signatureLabel, 196, sigY, { align: 'right' });
  }
  if (leftNote) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(leftNote, 14, sigY);
  }

  if (entity.showFooter && entity.letterheadStyle !== 'preprinted') {
    const footY = 297 - Math.max(7, bottomMargin * 0.55);
    doc.setDrawColor(226, 232, 240);
    doc.line(14, footY - 4, 196, footY - 4);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    if (entity.footerText) {
      doc.text(entity.footerText, 105, footY, { align: 'center', maxWidth: 180 });
    }
    doc.setFillColor(r, g, b);
    doc.rect(0, 295.2, 210, 1.8, 'F');
  }
}

export function downloadSampleLetterheadPdf(
  entity: EntityBranding,
  kind: 'hospital' | 'pharmacy' | 'lab'
) {
  const doc = new jsPDF({ format: 'a4' });
  const titleMap = {
    hospital: 'Sample Prescription / Invoice',
    pharmacy: 'Sample Pharmacy Invoice',
    lab: 'Sample Laboratory Report',
  };
  const startY = drawLetterhead(doc, titleMap[kind], entity);

  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.text('Patient: Ramesh Kumar (Sample)', 14, startY + 2);
  doc.setFont('helvetica', 'normal');
  doc.text('Patient ID: SLH-2026-001   |   Age / Gender: 48 / Male', 14, startY + 8);
  doc.text(`Date: ${new Date().toISOString().slice(0, 10)}`, 196, startY + 2, { align: 'right' });
  doc.text('Ref No: SAMPLE-001', 196, startY + 8, { align: 'right' });

  const [r, g, b] = hexToRgb(entity.accentColor);
  autoTable(doc, {
    startY: startY + 15,
    head: [['Item / Description', 'Details', 'Value / Amount']],
    body: [
      [kind === 'lab' ? 'HbA1c (Glycated Hemoglobin)' : kind === 'pharmacy' ? 'Metformin 500mg SR (Tab)' : 'Diabetology Consultation', kind === 'lab' ? 'Ref: < 5.7%' : 'Sample entry', kind === 'lab' ? '6.8 % (High)' : 'INR 500.00'],
      [kind === 'lab' ? 'Fasting Blood Glucose' : kind === 'pharmacy' ? 'Glimepiride 1mg (Tab)' : 'Follow-up Check', kind === 'lab' ? 'Ref: 70–100 mg/dL' : 'Sample entry', kind === 'lab' ? '124 mg/dL (High)' : 'INR 200.00'],
    ],
    headStyles: { fillColor: [r, g, b], textColor: 255, fontSize: 9 },
    bodyStyles: { fontSize: 9, textColor: [15, 23, 42] },
  });

  drawFooter(doc, entity, `Preview generated from Hospital Profile settings (${entity.letterheadStyle})`);
  doc.save(`Letterhead_Sample_${kind}.pdf`);
}

export function downloadPrescriptionPdf(rx: Prescription, patient?: Patient, override?: EntityBranding) {
  const entity = override || activeBranding.hospital;
  const [r, g, b] = hexToRgb(entity.accentColor);
  const doc = new jsPDF({ format: 'a4' });
  const startY = drawLetterhead(doc, 'Prescription', entity);

  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.text(`Patient: ${rx.patientName}`, 14, startY + 2);
  doc.setFont('helvetica', 'normal');
  doc.text(`Patient ID: ${rx.patientCode || patient?.patientCode || rx.patientId}`, 14, startY + 8);
  if (patient) {
    doc.text(`Age / Gender: ${patient.age ?? '-'} / ${patient.gender}   |   Phone: ${patient.phone}`, 14, startY + 14);
  }

  doc.setFont('helvetica', 'bold');
  doc.text(`Rx No: ${rx.rxNumber}`, 196, startY + 2, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.text(`Date: ${rx.date}`, 196, startY + 8, { align: 'right' });
  doc.text(`Doctor: ${rx.doctorName}`, 196, startY + 14, { align: 'right' });
  if (rx.doctorQualifications || rx.doctorRegNo) {
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(`${rx.doctorQualifications || ''}  ${rx.doctorRegNo ? 'Reg: ' + rx.doctorRegNo : ''}`.trim(), 196, startY + 19, {
      align: 'right',
    });
  }

  doc.setDrawColor(226, 232, 240);
  doc.line(14, startY + 23, 196, startY + 23);

  let y = startY + 30;
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  if (rx.symptoms) {
    doc.setFont('helvetica', 'bold');
    doc.text('Symptoms:', 14, y);
    doc.setFont('helvetica', 'normal');
    doc.text(rx.symptoms, 38, y, { maxWidth: 156 });
    y += 9;
  }
  doc.setFont('helvetica', 'bold');
  doc.text('Diagnosis:', 14, y);
  doc.setFont('helvetica', 'normal');
  doc.text(rx.diagnosis, 38, y, { maxWidth: 156 });
  y += 10;

  autoTable(doc, {
    startY: y,
    head: [['Medicine', 'Dosage', 'Frequency', 'Duration', 'Qty', 'Instructions']],
    body: rx.medicines.map((m) => [
      `${m.name}${m.genericName ? `\n(${m.genericName})` : ''}`,
      m.dosage,
      m.frequency,
      m.duration,
      String(m.quantity),
      `${m.foodTiming}${m.instructions ? ' — ' + m.instructions : ''}`,
    ]),
    headStyles: { fillColor: [r, g, b], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [15, 23, 42] },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  const finalY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || y + 30) + 10;

  if (rx.labTestsRecommended && rx.labTestsRecommended.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text('Recommended Lab Tests:', 14, finalY);
    doc.setFont('helvetica', 'normal');
    doc.text(rx.labTestsRecommended.join(', '), 14, finalY + 6, { maxWidth: 180 });
  }

  if (rx.instructions) {
    const iy = rx.labTestsRecommended?.length ? finalY + 18 : finalY;
    doc.setFont('helvetica', 'bold');
    doc.text('Advice / Instructions:', 14, iy);
    doc.setFont('helvetica', 'normal');
    doc.text(rx.instructions, 14, iy + 6, { maxWidth: 180 });
  }

  const leftNote = rx.followUpDate ? `Follow-up Date: ${rx.followUpDate}` : undefined;
  drawFooter(doc, { ...entity, signatureLabel: `${rx.doctorName} · ${entity.signatureLabel || 'Signature'}` }, leftNote);

  doc.save(`Prescription_${rx.rxNumber}.pdf`);
}

function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildStandalonePrintableHtml(bodyHtml: string, accentColor?: string): string {
  const accent = escapeHtml(accentColor || '#0F766E');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Shri Lakshmi Hospital - Print</title>
  <style>
    @page { size: A4; margin: 12mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { margin: 0; padding: 20px; background: #f1f5f9; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; font-size: 9.5pt; line-height: 1.4; color: #0f172a; }
    .toolbar { max-width: 820px; margin: 0 auto 14px; display: flex; justify-content: flex-end; gap: 8px; }
    .btn { padding: 8px 16px; border-radius: 8px; border: none; background: ${accent}; color: #fff; font-size: 13px; font-weight: 600; cursor: pointer; }
    .page { max-width: 820px; margin: 0 auto; background: #fff; padding: 24px 28px; border-radius: 8px; box-shadow: 0 4px 16px rgba(15,23,42,0.1); }
    .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 12px; font-size: 9pt; }
    .meta-right { text-align: right; }
    .banner { background: #f1f5f9; border-left: 3px solid ${accent}; padding: 7px 10px; display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 8px; font-weight: 700; font-size: 9.5pt; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
    th { background: ${accent}; color: #fff; text-align: left; padding: 6px 8px; font-size: 8.5pt; font-weight: 600; border: 1px solid ${accent}; }
    td { padding: 5px 8px; font-size: 8.8pt; border: 1px solid #e2e8f0; vertical-align: top; }
    tr.section td { background: #f0fdfa; color: #0f766e; font-weight: 700; font-size: 8.2pt; }
    td.mono, .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
    .remarks { margin-top: 8px; padding: 7px 10px; border: 1px solid #e2e8f0; background: #f8fafc; font-size: 8.5pt; }
    .report-block { page-break-inside: avoid; margin-bottom: 14px; }
    @media print {
      body { background: #fff; padding: 0; }
      .toolbar { display: none !important; }
      .page { max-width: none; padding: 0; border-radius: 0; box-shadow: none; }
    }
  </style>
</head>
<body>
  <div class="toolbar"><button class="btn" onclick="window.print()">Print</button></div>
  <div class="page">${bodyHtml}</div>
  <script>window.addEventListener('load', function(){ setTimeout(function(){ try { window.print(); } catch(e){} }, 180); });</script>
</body>
</html>`;
}

function openStandalonePrintTab(bodyHtml: string, accentColor?: string): void {
  const html = buildStandalonePrintableHtml(bodyHtml, accentColor);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function printHtmlSection(bodyHtml: string, accentColor?: string, _onDownloadPdf?: () => void): void {
  const accent = escapeHtml(accentColor || '#0F766E');
  document.getElementById('hms-print-root')?.remove();
  document.getElementById('hms-print-style')?.remove();
  document.getElementById('hms-print-preview-overlay')?.remove();
  document.getElementById('hms-print-preview-style')?.remove();

  const style = document.createElement('style');
  style.id = 'hms-print-style';
  style.textContent = `
    #hms-print-root { display: none; }
    @media print {
      @page { size: A4; margin: 12mm; }
      html, body {
        height: auto !important;
        min-height: 0 !important;
        overflow: visible !important;
        background: #ffffff !important;
        background-image: none !important;
        margin: 0 !important;
        padding: 0 !important;
        color: #0f172a !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      body > *:not(#hms-print-root) { display: none !important; }
      #hms-print-root {
        display: block !important;
        position: static !important;
        width: 100% !important;
        margin: 0 !important;
        padding: 0 !important;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif !important;
        font-size: 9.5pt !important;
        line-height: 1.4 !important;
        color: #0f172a !important;
        background: #ffffff !important;
      }
      #hms-print-root * {
        box-sizing: border-box !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      #hms-print-root .meta-grid { display: grid !important; grid-template-columns: 1fr 1fr !important; gap: 12px !important; margin-bottom: 12px !important; font-size: 9pt !important; }
      #hms-print-root .meta-right { text-align: right !important; }
      #hms-print-root .banner { background: #f1f5f9 !important; border-left: 3px solid ${accent} !important; padding: 7px 10px !important; display: flex !important; align-items: flex-start !important; justify-content: space-between !important; gap: 12px !important; margin-bottom: 8px !important; font-weight: 700 !important; font-size: 9.5pt !important; }
      #hms-print-root table { width: 100% !important; border-collapse: collapse !important; margin-bottom: 10px !important; }
      #hms-print-root th { background: ${accent} !important; color: #ffffff !important; text-align: left !important; padding: 6px 8px !important; font-size: 8.5pt !important; font-weight: 600 !important; border: 1px solid ${accent} !important; }
      #hms-print-root td { padding: 5px 8px !important; font-size: 8.8pt !important; border: 1px solid #e2e8f0 !important; vertical-align: top !important; }
      #hms-print-root tr.section td { background: #f0fdfa !important; color: #0f766e !important; font-weight: 700 !important; font-size: 8.2pt !important; }
      #hms-print-root td.mono, #hms-print-root .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace !important; }
      #hms-print-root .remarks { margin-top: 8px !important; padding: 7px 10px !important; border: 1px solid #e2e8f0 !important; background: #f8fafc !important; font-size: 8.5pt !important; }
      #hms-print-root .report-block { page-break-inside: avoid !important; margin-bottom: 14px !important; }
    }
  `;

  const container = document.createElement('div');
  container.id = 'hms-print-root';
  container.innerHTML = bodyHtml;

  document.head.appendChild(style);
  document.body.prepend(container);

  let beforePrintFired = false;
  let cleanedUp = false;
  const cleanup = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    container.remove();
    style.remove();
    window.removeEventListener('beforeprint', onBeforePrint);
    window.removeEventListener('afterprint', cleanup);
  };
  const onBeforePrint = () => {
    beforePrintFired = true;
  };
  window.addEventListener('beforeprint', onBeforePrint, { once: true });
  window.addEventListener('afterprint', cleanup, { once: true });

  // Call synchronously inside user click gesture so browsers allow the print dialog.
  try {
    window.print();
  } catch {
    beforePrintFired = false;
  }

  // If embedded inside a sandboxed iframe that blocked window.print() synchronously,
  // open a standalone print tab synchronously inside the same user click gesture (no download, no modal).
  if (!beforePrintFired && window.self !== window.top) {
    cleanup();
    openStandalonePrintTab(bodyHtml, accentColor);
  }
}

function buildPrintLetterheadHtml(title: string, entity: EntityBranding): string {
  const accent = escapeHtml(entity.accentColor || '#0F766E');
  const topGapMm = Math.max(0, Math.min(60, entity.topMarginMm || 0));
  if (entity.letterheadStyle === 'preprinted') {
    return `
      <div style="padding-top:${Math.max(12, topGapMm)}mm;padding-bottom:8px;margin-bottom:12px;border-bottom:${entity.showDivider ? '1px solid #cbd5e1' : 'none'};text-align:right;">
        <span style="font-size:11px;font-weight:700;letter-spacing:0.06em;color:${accent};text-transform:uppercase;">${escapeHtml(title)}</span>
      </div>`;
  }
  const hasLogo = Boolean(entity.showLogo && entity.logoDataUrl && entity.logoDataUrl.startsWith('data:image/'));
  const logoPx = Math.max(36, Math.min(84, Math.round((entity.logoSizeMm || 18) * 3)));
  const titlePt = Math.max(12, Math.min(20, entity.headerFontSizePt || 14));
  const isBand = entity.letterheadStyle === 'modern-band';
  const cLine = contactLine(entity);
  const rLine = regLine(entity);
  const logoHtml = hasLogo
    ? `<img src="${escapeHtml(entity.logoDataUrl)}" alt="" style="width:${logoPx}px;height:${logoPx}px;object-fit:contain;flex-shrink:0;border-radius:4px;" />`
    : '';
  const textColor = isBand ? '#ffffff' : '#0f172a';
  const mutedColor = isBand ? 'rgba(255,255,255,0.9)' : '#475569';
  const bgStyle = isBand ? `background:${accent};padding:14px 16px;border-radius:4px;` : `padding-top:${topGapMm}mm;padding-bottom:10px;border-bottom:${entity.showDivider ? `2px solid ${accent}` : 'none'};`;
  const topBar = !isBand && entity.showTopBar ? `<div style="height:4px;background:${accent};margin-bottom:10px;"></div>` : '';
  return `
    ${topBar}
    <div style="${bgStyle}margin-bottom:14px;display:flex;align-items:center;justify-content:space-between;gap:14px;">
      <div style="display:flex;align-items:center;gap:12px;min-width:0;">
        ${entity.logoPosition !== 'right' ? logoHtml : ''}
        <div style="min-width:0;">
          <div style="font-size:${titlePt}pt;font-weight:700;color:${textColor};line-height:1.2;">${escapeHtml(entity.name)}</div>
          ${entity.tagline ? `<div style="font-size:8.5pt;color:${mutedColor};margin-top:2px;">${escapeHtml(entity.tagline)}</div>` : ''}
          ${entity.address ? `<div style="font-size:8pt;color:${mutedColor};margin-top:3px;">${escapeHtml(entity.address)}</div>` : ''}
          ${cLine ? `<div style="font-size:8pt;color:${mutedColor};margin-top:1px;">${escapeHtml(cLine)}</div>` : ''}
          ${rLine ? `<div style="font-size:7.5pt;color:${mutedColor};margin-top:1px;">${escapeHtml(rLine)}</div>` : ''}
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:10px;flex-shrink:0;text-align:right;">
        <div style="font-size:9.5pt;font-weight:700;letter-spacing:0.05em;text-transform:uppercase;color:${isBand ? '#ffffff' : accent};">${escapeHtml(title)}</div>
        ${entity.logoPosition === 'right' ? logoHtml : ''}
      </div>
    </div>`;
}

function buildPrintFooterHtml(entity: EntityBranding, leftNote?: string): string {
  const bottomMm = Math.max(0, Math.min(40, entity.bottomMarginMm || 0));
  return `
    <div style="margin-top:28px;padding-bottom:${bottomMm}mm;border-top:1px solid #cbd5e1;padding-top:10px;display:flex;align-items:flex-end;justify-content:space-between;gap:16px;font-size:8pt;color:#475569;">
      <div>
        ${leftNote ? `<div style="font-weight:600;color:#334155;">${escapeHtml(leftNote)}</div>` : ''}
        ${entity.showFooter && entity.footerText ? `<div style="margin-top:3px;color:#64748b;">${escapeHtml(entity.footerText)}</div>` : ''}
      </div>
      <div style="text-align:center;min-width:160px;">
        <div style="border-bottom:1px solid #94a3b8;height:26px;margin-bottom:4px;"></div>
        <div style="font-weight:600;color:#334155;">${escapeHtml(entity.signatureLabel || 'Authorized Signatory')}</div>
      </div>
    </div>`;
}

function buildLabParamsRowsHtml(order: LabOrder): string {
  const params = order.parameters || [];
  const hasSections = params.some((p) => Boolean(p.section));
  let lastSection = '';
  return params
    .map((p) => {
      let sectionRow = '';
      if (hasSections && p.section && p.section !== lastSection) {
        lastSection = p.section;
        sectionRow = `<tr class="section"><td colspan="4">${escapeHtml(p.section)}</td></tr>`;
      }
      return `${sectionRow}<tr><td>${escapeHtml(p.name)}</td><td class="mono" style="font-weight:600;">${escapeHtml(p.value || '-')}</td><td class="mono">${escapeHtml(p.unit || '-')}</td><td class="mono">${escapeHtml(p.refRange || '-')}</td></tr>`;
    })
    .join('');
}

function buildLabReportPdf(order: LabOrder, patient?: Patient, override?: EntityBranding): jsPDF {
  const entity = override || activeBranding.lab;
  const [r, g, b] = hexToRgb(entity.accentColor);
  const doc = new jsPDF({ format: 'a4' });
  const startY = drawLetterhead(doc, 'Laboratory Report', entity);

  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.text(`Patient: ${order.patientName}`, 14, startY + 2);
  doc.setFont('helvetica', 'normal');
  doc.text(`Patient ID: ${patient?.patientCode || order.patientId}`, 14, startY + 8);
  if (patient) {
    doc.text(`Age / Gender: ${patient.age ?? '-'} / ${patient.gender}`, 14, startY + 14);
  }
  doc.text(`Referring Doctor: ${order.doctorName || 'Self / OPD'}`, 14, startY + 20);

  doc.setFont('helvetica', 'bold');
  doc.text(`Order No: ${order.orderNo}`, 196, startY + 2, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.text(`Sample Barcode: ${order.sampleBarcode || '-'}`, 196, startY + 8, { align: 'right' });
  const sampleLines = doc.splitTextToSize(`Sample Type: ${order.sampleType || '-'}`, 78);
  doc.text(sampleLines.slice(0, 2), 196, startY + 14, { align: 'right' });
  doc.text(`Report Date: ${order.orderedDate}`, 196, startY + (sampleLines.length > 1 ? 23 : 20), { align: 'right' });

  const headerTop = startY + (sampleLines.length > 1 ? 29 : 26);
  const titleLines = doc.splitTextToSize(`${order.testName}  (${order.category || 'Diagnostics'})`, 132);
  const bannerHeight = Math.max(9, titleLines.length * 4.8 + 4);
  doc.setFillColor(241, 245, 249);
  doc.rect(14, headerTop, 182, bannerHeight, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(titleLines.length > 1 ? 9 : 10);
  doc.text(titleLines, 18, headerTop + 5.8);
  doc.setFontSize(9.5);
  doc.text(`Status: ${order.reportStatus}`, 192, headerTop + 5.8, { align: 'right' });

  const params = order.parameters || [];
  const hasSections = params.some((p) => Boolean(p.section));
  const tableBody: Array<Array<string | { content: string; colSpan: number; styles: Record<string, unknown> }>> = [];
  let lastSection = '';
  for (const p of params) {
    if (hasSections && p.section && p.section !== lastSection) {
      lastSection = p.section;
      tableBody.push([
        {
          content: p.section,
          colSpan: 4,
          styles: {
            fillColor: [240, 253, 250],
            textColor: [15, 118, 110],
            fontStyle: 'bold',
            fontSize: 8.5,
          },
        },
      ]);
    }
    tableBody.push([
      p.name,
      p.value || '-',
      p.unit || '-',
      p.refRange || '-',
    ]);
  }

  autoTable(doc, {
    startY: headerTop + bannerHeight + 4,
    head: [['Parameter', 'Result', 'Unit', 'Reference Range']],
    body: tableBody,
    headStyles: { fillColor: [r, g, b], textColor: 255, fontSize: 9 },
    bodyStyles: { fontSize: 9, textColor: [15, 23, 42] },
  });

  const finalY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || startY + 85) + 10;
  if (order.remarks) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('Clinical Remarks:', 14, finalY);
    doc.setFont('helvetica', 'normal');
    doc.text(order.remarks, 14, finalY + 6, { maxWidth: 180 });
  }

  drawFooter(
    doc,
    entity,
    `Technician: ${order.technicianName || 'Lab Desk'}   |   Verified By: ${order.verifiedBy || 'Pending'}`
  );

  return doc;
}

export function downloadLabReportPdf(order: LabOrder, patient?: Patient, override?: EntityBranding) {
  const doc = buildLabReportPdf(order, patient, override);
  doc.save(`LabReport_${order.orderNo}.pdf`);
}

export function printLabReportPdf(order: LabOrder, patient?: Patient, override?: EntityBranding) {
  const entity = override || activeBranding.lab;
  const body = `
    ${buildPrintLetterheadHtml('Laboratory Report', entity)}
    <div class="meta-grid">
      <div>
        <div><strong>Patient:</strong> ${escapeHtml(order.patientName)}</div>
        <div><strong>Patient ID:</strong> ${escapeHtml(patient?.patientCode || order.patientId)}</div>
        ${patient ? `<div><strong>Age / Gender:</strong> ${escapeHtml(patient.age ?? '-')} / ${escapeHtml(patient.gender)}</div>` : ''}
        <div><strong>Referring Doctor:</strong> ${escapeHtml(order.doctorName || 'Self / OPD')}</div>
      </div>
      <div class="meta-right">
        <div><strong>Order No:</strong> ${escapeHtml(order.orderNo)}</div>
        <div><strong>Sample Barcode:</strong> ${escapeHtml(order.sampleBarcode || '-')}</div>
        <div><strong>Sample Type:</strong> ${escapeHtml(order.sampleType || '-')}</div>
        <div><strong>Report Date:</strong> ${escapeHtml(order.orderedDate)}</div>
      </div>
    </div>
    <div class="banner">
      <span>${escapeHtml(order.testName)} (${escapeHtml(order.category || 'Diagnostics')})</span>
      <span style="white-space:nowrap;">Status: ${escapeHtml(order.reportStatus)}</span>
    </div>
    <table>
      <thead>
        <tr>
          <th style="width:40%;">Parameter</th>
          <th style="width:20%;">Result</th>
          <th style="width:15%;">Unit</th>
          <th style="width:25%;">Reference Range</th>
        </tr>
      </thead>
      <tbody>${buildLabParamsRowsHtml(order)}</tbody>
    </table>
    ${order.remarks ? `<div class="remarks"><strong>Clinical Remarks:</strong> ${escapeHtml(order.remarks)}</div>` : ''}
    ${buildPrintFooterHtml(entity, `Technician: ${order.technicianName || 'Lab Desk'}  |  Verified By: ${order.verifiedBy || 'Pending'}`)}
  `;
  printHtmlSection(body, entity.accentColor, () => downloadLabReportPdf(order, patient, override));
}

export function downloadInvoicePdf(inv: Invoice, override?: EntityBranding) {
  const entity = override || activeBranding.hospital;
  const [r, g, b] = hexToRgb(entity.accentColor);
  const doc = new jsPDF({ format: 'a4' });
  const startY = drawLetterhead(doc, 'Tax Invoice / Receipt', entity);

  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.text(`Billed To: ${inv.patientName}`, 14, startY + 2);
  doc.setFont('helvetica', 'normal');
  doc.text(`Patient ID: ${inv.patientId}`, 14, startY + 8);
  doc.text(`Category: ${inv.category}`, 14, startY + 14);

  doc.setFont('helvetica', 'bold');
  doc.text(`Invoice No: ${inv.invoiceNo}`, 196, startY + 2, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.text(`Date: ${inv.date}`, 196, startY + 8, { align: 'right' });
  doc.text(`Status: ${inv.paymentStatus} (${inv.paymentMode || 'Cash'})`, 196, startY + 14, { align: 'right' });

  autoTable(doc, {
    startY: startY + 22,
    head: [['Description', 'Qty', 'Unit Price (INR)', 'GST %', 'Amount (INR)']],
    body: inv.items.map((item) => [
      item.name,
      String(item.qty),
      item.unitPrice.toFixed(2),
      `${item.gstPercent ?? 0}%`,
      item.amount.toFixed(2),
    ]),
    headStyles: { fillColor: [r, g, b], textColor: 255, fontSize: 9 },
    bodyStyles: { fontSize: 9 },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
    },
  });

  const y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || startY + 80) + 10;
  doc.setFontSize(9.5);
  const discLabel =
    inv.discountType === 'percent' && inv.discountValue
      ? `Discount (${inv.discountValue}%)`
      : 'Discount';
  doc.text(`Subtotal: INR ${(inv.subtotal ?? inv.totalAmount).toFixed(2)}`, 196, y, { align: 'right' });
  doc.text(`${discLabel}: INR ${(inv.discount ?? 0).toFixed(2)}`, 196, y + 6, { align: 'right' });
  doc.text(`GST: INR ${(inv.gstAmount ?? 0).toFixed(2)}`, 196, y + 12, { align: 'right' });
  if (inv.depositApplied) {
    doc.text(`Deposit Applied: INR ${inv.depositApplied.toFixed(2)}`, 196, y + 18, { align: 'right' });
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`Total: INR ${inv.totalAmount.toFixed(2)}`, 196, y + 26, { align: 'right' });
  doc.setFontSize(9.5);
  doc.text(`Paid: INR ${inv.paidAmount.toFixed(2)}   |   Balance Due: INR ${inv.balanceDue.toFixed(2)}`, 196, y + 33, {
    align: 'right',
  });
  if (inv.splitPayments && inv.splitPayments.length > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(
      `Split: ${inv.splitPayments.map((s) => `${s.mode === 'Credit' ? 'Due' : s.mode}: INR ${s.amount.toFixed(2)}`).join(' | ')}`,
      196,
      y + 39,
      { align: 'right' }
    );
  }

  drawFooter(
    doc,
    entity,
    `${entity.gstin ? `GSTIN: ${entity.gstin}  |  ` : ''}Cashier: ${inv.cashierName || 'Billing Desk'}`
  );

  doc.save(`Invoice_${inv.invoiceNo}.pdf`);
}

export function printInvoicePdf(inv: Invoice, override?: EntityBranding) {
  const entity = override || activeBranding.hospital;
  const accent = escapeHtml(entity.accentColor || '#0F766E');
  const rowsHtml = (inv.items || [])
    .map(
      (item) => `<tr>
        <td>${escapeHtml(item.name)}</td>
        <td class="mono" style="text-align:right;">${escapeHtml(item.qty)}</td>
        <td class="mono" style="text-align:right;">${escapeHtml(inr(item.unitPrice))}</td>
        <td class="mono" style="text-align:right;">${escapeHtml(`${item.gstPercent ?? 0}%`)}</td>
        <td class="mono" style="text-align:right;">${escapeHtml(inr(item.amount))}</td>
      </tr>`
    )
    .join('');

  const body = `
    ${buildPrintLetterheadHtml('Tax Invoice / Receipt', entity)}
    <div class="meta-grid">
      <div>
        <div><strong>Billed To:</strong> ${escapeHtml(inv.patientName)}</div>
        <div><strong>Patient ID:</strong> <span class="mono">${escapeHtml(inv.patientId)}</span></div>
        <div><strong>Category:</strong> ${escapeHtml(inv.category)}</div>
      </div>
      <div class="meta-right">
        <div><strong>Invoice No:</strong> <span class="mono">${escapeHtml(inv.invoiceNo)}</span></div>
        <div><strong>Date:</strong> <span class="mono">${escapeHtml(inv.date)}</span></div>
        <div><strong>Status:</strong> ${escapeHtml(inv.paymentStatus)} (${escapeHtml(inv.paymentMode || 'Cash')})</div>
      </div>
    </div>
    <table>
      <thead>
        <tr>
          <th style="width:44%;">Description</th>
          <th style="width:10%;text-align:right;">Qty</th>
          <th style="width:18%;text-align:right;">Unit Price</th>
          <th style="width:10%;text-align:right;">GST %</th>
          <th style="width:18%;text-align:right;">Amount</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    <div style="margin-top:10px;display:flex;justify-content:flex-end;">
      <table style="width:290px;margin-bottom:0;">
        <tbody>
          <tr><td>Subtotal</td><td class="mono" style="text-align:right;">${escapeHtml(inr(inv.subtotal ?? inv.totalAmount))}</td></tr>
          <tr><td>${escapeHtml(inv.discountType === 'percent' && inv.discountValue ? `Discount (${inv.discountValue}%)` : 'Discount')}</td><td class="mono" style="text-align:right;">${escapeHtml(inr(inv.discount ?? 0))}</td></tr>
          <tr><td>GST</td><td class="mono" style="text-align:right;">${escapeHtml(inr(inv.gstAmount ?? 0))}</td></tr>
          ${inv.depositApplied ? `<tr><td>Deposit Applied</td><td class="mono" style="text-align:right;">${escapeHtml(inr(inv.depositApplied))}</td></tr>` : ''}
          <tr><td><strong>Total Amount</strong></td><td class="mono" style="text-align:right;font-weight:700;color:${accent};">${escapeHtml(inr(inv.totalAmount))}</td></tr>
          <tr><td>Paid</td><td class="mono" style="text-align:right;">${escapeHtml(inr(inv.paidAmount))}</td></tr>
          ${inv.splitPayments && inv.splitPayments.length > 0 ? `<tr><td colspan="2" style="font-size:7.6pt;color:#475569;">${escapeHtml(`Split: ${inv.splitPayments.map((s) => `${s.mode === 'Credit' ? 'Due' : s.mode}: ${inr(s.amount)}`).join(' · ')}`)}</td></tr>` : ''}
          <tr><td style="font-weight:700;">Balance Due</td><td class="mono" style="text-align:right;font-weight:700;">${escapeHtml(inr(inv.balanceDue))}</td></tr>
        </tbody>
      </table>
    </div>
    ${inv.notes ? `<div class="remarks"><strong>Notes:</strong> ${escapeHtml(inv.notes)}</div>` : ''}
    ${buildPrintFooterHtml(entity, `${entity.gstin ? `GSTIN: ${entity.gstin} · ` : ''}Cashier: ${inv.cashierName || 'Billing Desk'}`)}
  `;
  printHtmlSection(body, entity.accentColor, () => downloadInvoicePdf(inv, override));
}

export function downloadPharmacySalePdf(sale: PharmacySale, override?: EntityBranding) {
  const entity = override || activeBranding.pharmacy;
  const [r, g, b] = hexToRgb(entity.accentColor);
  const doc = new jsPDF({ format: 'a4' });
  const startY = drawLetterhead(doc, 'Pharmacy Invoice', entity);

  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`Customer / Patient: ${sale.patientName}`, 14, startY + 2);
  doc.text(`Invoice No: ${sale.invoiceNo}`, 196, startY + 2, { align: 'right' });
  doc.text(`Date: ${sale.saleDate}`, 196, startY + 8, { align: 'right' });
  doc.text(`Payment: ${sale.paymentMode} · ${sale.paymentStatus}`, 196, startY + 14, { align: 'right' });

  autoTable(doc, {
    startY: startY + 22,
    head: [['Medicine', 'Batch', 'Expiry', 'Qty', 'Price', 'GST %', 'Amount']],
    body: sale.items.map((it) => [
      it.name,
      it.batchNo || '-',
      it.expiryDate || '-',
      `${it.qty}${it.saleUnit ? ` ${it.saleUnit}` : ''}`,
      it.unitPrice.toFixed(2),
      `${it.gstPercent ?? 12}%`,
      it.amount.toFixed(2),
    ]),
    headStyles: { fillColor: [r, g, b], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
  });

  const y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || startY + 80) + 10;
  doc.setFont('helvetica', 'normal');
  const saleDiscLabel =
    sale.discountType === 'percent' && sale.discountValue
      ? `Discount (${sale.discountValue}%)`
      : 'Discount';
  doc.text(`Subtotal: INR ${(sale.subtotal ?? sale.totalAmount).toFixed(2)}`, 196, y, { align: 'right' });
  doc.text(`${saleDiscLabel}: INR ${(sale.discount ?? 0).toFixed(2)}`, 196, y + 6, { align: 'right' });
  doc.text(`GST: INR ${(sale.gstAmount ?? 0).toFixed(2)}`, 196, y + 12, { align: 'right' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`Net Payable: INR ${sale.totalAmount.toFixed(2)}`, 196, y + 20, { align: 'right' });
  if (sale.splitPayments && sale.splitPayments.length > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(
      `Split: ${sale.splitPayments.map((s) => `${s.mode === 'Credit' ? 'Due' : s.mode}: INR ${s.amount.toFixed(2)}`).join(' | ')}`,
      196,
      y + 26,
      { align: 'right' }
    );
  }

  drawFooter(doc, entity, `Billed By: ${sale.billingStaff || 'Pharmacy Desk'}`);

  doc.save(`PharmacyBill_${sale.invoiceNo}.pdf`);
}

export function downloadDistributorStatementPdf(
  dist: Distributor,
  purchases: PharmacyPurchase[],
  override?: EntityBranding
) {
  const entity = override || activeBranding.pharmacy;
  const [r, g, b] = hexToRgb(entity.accentColor);
  const doc = new jsPDF({ format: 'a4' });
  const startY = drawLetterhead(doc, 'Supplier Statement', entity);

  const totalBilled = purchases.reduce((s, p) => s + (p.totalAmount || 0), 0);
  const totalPaid = purchases.reduce((s, p) => s + (p.paidAmount || 0), 0);

  doc.setFontSize(9.5);
  doc.text(`Supplier: ${dist.companyName} (${dist.distributorCode})`, 14, startY + 2);
  doc.text(`GSTIN: ${dist.gstin || '-'}   |   DL No: ${dist.drugLicenseNo || '-'}`, 14, startY + 8);
  doc.text(`Contact: ${dist.contactPerson || '-'} · ${dist.phone}`, 14, startY + 14);
  doc.text(`Total Billed: INR ${totalBilled.toFixed(2)}`, 196, startY + 2, { align: 'right' });
  doc.text(`Paid Till Now: INR ${totalPaid.toFixed(2)}`, 196, startY + 8, { align: 'right' });
  doc.text(`Outstanding Balance: INR ${(dist.currentBalance ?? 0).toFixed(2)}`, 196, startY + 14, { align: 'right' });

  autoTable(doc, {
    startY: startY + 22,
    head: [['PO / Invoice', 'Date', 'Items / Reagents Purchased', 'Status', 'Total (INR)', 'Paid (INR)']],
    body: purchases.map((p) => [
      `${p.poNumber}\n${p.invoiceNo}`,
      p.invoiceDate,
      (p.items || []).map((i) => `${i.name} (x${i.qty})`).join(', ') || '-',
      p.paymentStatus,
      p.totalAmount.toFixed(2),
      (p.paidAmount ?? 0).toFixed(2),
    ]),
    headStyles: { fillColor: [r, g, b], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8 },
  });

  drawFooter(doc, entity);
  doc.save(`SupplierStatement_${dist.distributorCode}.pdf`);
}

export function downloadPharmacyThermalPdf(sale: PharmacySale, override?: EntityBranding) {
  const entity = override || activeBranding.pharmacy;
  const hasLogo = Boolean(entity.showLogo && entity.logoDataUrl);
  const logoOffset = hasLogo ? 12 : 0;
  const height = Math.max(124, 82 + logoOffset + sale.items.length * 8);
  const doc = new jsPDF({ unit: 'mm', format: [80, height] });
  let y = 5;
  if (hasLogo && tryAddLogo(doc, entity.logoDataUrl, 34, y, 11)) {
    y += 14;
  } else {
    y += 3;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(entity.name, 40, y, { align: 'center', maxWidth: 72 });
  y += 4;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.3);
  if (entity.phone) {
    doc.text(entity.phone, 40, y, { align: 'center' });
    y += 3.5;
  }
  if (entity.gstin) {
    doc.text(`GSTIN: ${entity.gstin}`, 40, y, { align: 'center' });
    y += 3.2;
  }
  if (entity.regNo) {
    doc.text(`${entity.licenseLabel || 'DL'}: ${entity.regNo}`, 40, y, { align: 'center', maxWidth: 72 });
    y += 3.2;
  }
  doc.line(4, y, 76, y);
  y += 4;

  doc.setFontSize(7);
  doc.text(`Inv: ${sale.invoiceNo}`, 4, y);
  doc.text(sale.saleDate, 76, y, { align: 'right' });
  y += 4;
  doc.text(`Customer: ${sale.patientName.slice(0, 28)}`, 4, y);
  y += 4;
  doc.text(`Pay: ${sale.paymentMode} (${sale.paymentStatus})`, 4, y);
  y += 2;
  doc.line(4, y, 76, y);
  y += 4;

  doc.setFont('helvetica', 'bold');
  doc.text('Item', 4, y);
  doc.text('Qty', 50, y, { align: 'right' });
  doc.text('Amt', 76, y, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  y += 4;
  sale.items.forEach((it) => {
    const qtyText = it.saleUnit ? `${it.qty} ${it.saleUnit[0]}` : String(it.qty);
    doc.text(it.name.slice(0, 24), 4, y);
    doc.text(qtyText, 50, y, { align: 'right' });
    doc.text(it.amount.toFixed(0), 76, y, { align: 'right' });
    y += 4;
    doc.setFontSize(5.8);
    doc.text(`B:${it.batchNo || '-'} Exp:${it.expiryDate || '-'}${it.saleUnit ? ` · ${it.saleUnit} @${it.unitPrice.toFixed(2)}` : ''}`, 4, y);
    doc.setFontSize(7);
    y += 4;
  });

  doc.line(4, y, 76, y);
  y += 4.5;
  doc.text(`Subtotal: INR ${(sale.subtotal ?? sale.totalAmount).toFixed(2)}`, 76, y, { align: 'right' });
  y += 4;
  if (sale.discount) {
    doc.text(`Discount: -INR ${sale.discount.toFixed(2)}`, 76, y, { align: 'right' });
    y += 4;
  }
  doc.text(`GST: INR ${(sale.gstAmount ?? 0).toFixed(2)}`, 76, y, { align: 'right' });
  y += 5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(`TOTAL: INR ${sale.totalAmount.toFixed(2)}`, 76, y, { align: 'right' });
  if (sale.splitPayments && sale.splitPayments.length > 0) {
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.2);
    doc.text(sale.splitPayments.map((s) => `${s.mode}: ${s.amount}`).join(' | '), 40, y, { align: 'center' });
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.2);
  doc.text(entity.footerText || 'Thank you · Wishing you good health', 40, height - 6, { align: 'center', maxWidth: 72 });
  doc.save(`Thermal_${sale.invoiceNo}.pdf`);
}

export function downloadTokenSlipPdf(
  tokenNo: number,
  appointmentNo: string,
  patientName: string,
  doctorName: string,
  date: string,
  timeSlot: string,
  department = '',
  override?: EntityBranding
) {
  const entity = override || activeBranding.hospital;
  const hasLogo = Boolean(entity.showLogo && entity.logoDataUrl);
  const offset = hasLogo ? 11 : 0;
  const doc = new jsPDF({ unit: 'mm', format: [80, 74 + offset] });
  let y = 5;
  if (hasLogo && tryAddLogo(doc, entity.logoDataUrl, 34, y, 10)) {
    y += 13;
  } else {
    y += 3;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(entity.name, 40, y, { align: 'center', maxWidth: 70 });
  y += 5.5;
  doc.setFontSize(7);
  doc.setFont('helvetica', 'normal');
  doc.text('OPD APPOINTMENT TOKEN', 40, y, { align: 'center' });
  y += 3;
  doc.line(5, y, 75, y);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(26);
  doc.text(`#${tokenNo}`, 40, y + 13, { align: 'center' });

  doc.setFontSize(8);
  doc.text(patientName, 40, y + 21, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.text(`${doctorName}${department ? ' · ' + department : ''}`, 40, y + 27, { align: 'center' });
  doc.text(`${date}  |  ${timeSlot}`, 40, y + 32, { align: 'center' });
  doc.text(`Ref: ${appointmentNo}`, 40, y + 37, { align: 'center' });
  doc.line(5, y + 42, 75, y + 42);
  doc.setFontSize(6);
  doc.text('Please wait near the consultation desk', 40, y + 47, { align: 'center' });
  doc.save(`Token_${appointmentNo}.pdf`);
}

export function downloadSampleLabelPdf(order: LabOrder) {
  const doc = new jsPDF({ unit: 'mm', format: [60, 34] });
  doc.setDrawColor(15, 23, 42);
  doc.rect(2, 2, 56, 30);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(order.patientName.slice(0, 24), 4, 7);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.text(`${order.orderNo} · ${order.priority || 'Routine'}`, 4, 11.5);
  doc.text(`${order.testName} (${order.sampleType || 'Sample'})`.slice(0, 42), 4, 15.5);

  const code = order.sampleBarcode || order.orderNo;
  let x = 4;
  doc.setFillColor(15, 23, 42);
  for (let i = 0; i < Math.min(26, code.length * 2 + 6); i++) {
    const ch = code.charCodeAt(i % code.length);
    const w = (ch % 2) === 0 ? 0.9 : 1.5;
    if (i % 2 === 0 || (ch % 3) === 0) {
      doc.rect(x, 18, w, 8, 'F');
    }
    x += w + 0.65;
    if (x > 54) break;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.text(code, 30, 30, { align: 'center' });
  doc.save(`Label_${code}.pdf`);
}

function buildCombinedLabReportPdf(
  patient: Patient,
  orders: LabOrder[],
  override?: EntityBranding
): jsPDF | null {
  if (orders.length === 0) return null;
  const entity = override || activeBranding.lab;
  const [r, g, b] = hexToRgb(entity.accentColor);
  const doc = new jsPDF({ format: 'a4' });
  const startY = drawLetterhead(doc, 'Combined Laboratory Report', entity);

  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.text(`Patient: ${patient.fullName}`, 14, startY + 2);
  doc.setFont('helvetica', 'normal');
  doc.text(`ID: ${patient.patientCode} · UHID: ${patient.uhid}`, 14, startY + 8);
  doc.text(`Age / Gender: ${patient.age ?? '-'} / ${patient.gender}   |   Blood: ${patient.bloodGroup || '-'}`, 14, startY + 14);
  doc.text(`Total Reports: ${orders.length}`, 196, startY + 2, { align: 'right' });
  doc.text(`Generated: ${new Date().toISOString().slice(0, 10)}`, 196, startY + 8, { align: 'right' });

  let cursorY = startY + 22;
  orders.forEach((order) => {
    if (cursorY > 235) {
      doc.addPage();
      cursorY = Math.max(20, (entity.topMarginMm || 0) + 10);
    }
    doc.setFillColor(241, 245, 249);
    doc.rect(14, cursorY, 182, 8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`${order.testName}  (${order.orderNo} · ${order.orderedDate})`, 17, cursorY + 5.5);
    doc.text(order.reportStatus, 193, cursorY + 5.5, { align: 'right' });

    autoTable(doc, {
      startY: cursorY + 9,
      head: [['Parameter', 'Result', 'Unit', 'Ref Range']],
      body: (order.parameters || []).map((p) => [
        p.name,
        p.value || '-',
        p.unit || '-',
        p.refRange || '-',
      ]),
      headStyles: { fillColor: [r, g, b], textColor: 255, fontSize: 8 },
      bodyStyles: { fontSize: 8 },
    });
    cursorY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || cursorY + 30) + 10;
  });

  drawFooter(doc, entity);
  return doc;
}

export function downloadCombinedLabReportPdf(
  patient: Patient,
  orders: LabOrder[],
  override?: EntityBranding
) {
  const doc = buildCombinedLabReportPdf(patient, orders, override);
  if (!doc) return;
  doc.save(`CombinedLabReports_${patient.patientCode}.pdf`);
}

export function printCombinedLabReportPdf(
  patient: Patient,
  orders: LabOrder[],
  override?: EntityBranding
) {
  if (orders.length === 0) return;
  const entity = override || activeBranding.lab;
  const sections = orders
    .map(
      (order) => `
      <div class="report-block">
        <div class="banner">
          <span>${escapeHtml(order.testName)} (${escapeHtml(order.orderNo)} · ${escapeHtml(order.orderedDate)})</span>
          <span style="white-space:nowrap;">${escapeHtml(order.reportStatus)}</span>
        </div>
        <table>
          <thead>
            <tr>
              <th style="width:40%;">Parameter</th>
              <th style="width:20%;">Result</th>
              <th style="width:15%;">Unit</th>
              <th style="width:25%;">Reference Range</th>
            </tr>
          </thead>
          <tbody>${buildLabParamsRowsHtml(order)}</tbody>
        </table>
      </div>`
    )
    .join('');

  const body = `
    ${buildPrintLetterheadHtml('Combined Laboratory Report', entity)}
    <div class="meta-grid">
      <div>
        <div><strong>Patient:</strong> ${escapeHtml(patient.fullName)}</div>
        <div><strong>ID:</strong> ${escapeHtml(patient.patientCode)} · <strong>UHID:</strong> ${escapeHtml(patient.uhid)}</div>
        <div><strong>Age / Gender:</strong> ${escapeHtml(patient.age ?? '-')} / ${escapeHtml(patient.gender)} · <strong>Blood:</strong> ${escapeHtml(patient.bloodGroup || '-')}</div>
      </div>
      <div class="meta-right">
        <div><strong>Total Reports:</strong> ${orders.length}</div>
        <div><strong>Generated:</strong> ${escapeHtml(new Date().toISOString().slice(0, 10))}</div>
      </div>
    </div>
    ${sections}
    ${buildPrintFooterHtml(entity)}
  `;
  printHtmlSection(body, entity.accentColor, () => downloadCombinedLabReportPdf(patient, orders, override));
}

export interface ConsolidatedBillLine {
  section: 'OP' | 'IP' | 'Lab';
  date: string;
  refNo: string;
  description: string;
  amount: number;
  paid: number;
}

export interface ConsolidatedBillData {
  patientName: string;
  patientCode?: string;
  uhid?: string;
  phone?: string;
  doctorName?: string;
  scopeLabel: string;
  billDate: string;
  lines: ConsolidatedBillLine[];
  subtotal?: number;
  discount?: number;
  discountLabel?: string;
  totalAmount: number;
  totalPaid: number;
  amountReceived?: number;
  paymentMode?: string;
  splitPayments?: SplitPayment[];
  balanceDue: number;
}

function inr(amount: number): string {
  const n = Number(amount) || 0;
  return `INR ${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function buildConsolidatedBillPdf(data: ConsolidatedBillData, override?: EntityBranding): jsPDF {
  const entity = override || activeBranding.hospital;
  const [r, g, b] = hexToRgb(entity.accentColor);
  const doc = new jsPDF({ format: 'a4' });
  const startY = drawLetterhead(doc, 'Consolidated Bill (OP / IP / Lab)', entity);

  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.text(`Patient: ${data.patientName}`, 14, startY + 2);
  doc.setFont('helvetica', 'normal');
  doc.text(`ID: ${data.patientCode || '-'}  |  UHID: ${data.uhid || '-'}`, 14, startY + 8);
  if (data.phone) doc.text(`Phone: ${data.phone}`, 14, startY + 14);
  if (data.doctorName) doc.text(`Doctor: ${data.doctorName}`, 14, startY + (data.phone ? 20 : 14));

  doc.setFont('helvetica', 'bold');
  doc.text(`Bill Date: ${data.billDate}`, 196, startY + 2, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.text(data.scopeLabel, 196, startY + 8, { align: 'right' });

  const tableBody: Array<Array<string | { content: string; colSpan: number; styles: Record<string, unknown> }>> = [];
  const sectionLabels: Record<'OP' | 'IP' | 'Lab', string> = {
    OP: 'Outpatient (OP) Charges',
    IP: 'Inpatient (IP) & Ward Charges',
    Lab: 'Laboratory & Diagnostic Charges',
  };
  (['OP', 'IP', 'Lab'] as const).forEach((sec) => {
    const items = data.lines.filter((l) => l.section === sec);
    if (items.length === 0) return;
    tableBody.push([
      {
        content: sectionLabels[sec],
        colSpan: 5,
        styles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold', fontSize: 8.5 },
      },
    ]);
    items.forEach((it) => {
      tableBody.push([
        it.date || '-',
        it.refNo || '-',
        it.description,
        inr(it.amount),
        inr(it.paid),
      ]);
    });
  });

  autoTable(doc, {
    startY: startY + 26,
    head: [['Date', 'Ref No', 'Description', 'Amount', 'Paid']],
    body: tableBody,
    headStyles: { fillColor: [r, g, b], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [15, 23, 42] },
    columnStyles: {
      3: { halign: 'right' },
      4: { halign: 'right' },
    },
  });

  const finalY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || startY + 60) + 10;
  let sy = finalY;
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'normal');
  if ((data.discount ?? 0) > 0) {
    doc.text('Subtotal:', 152, sy, { align: 'right' });
    doc.text(inr(data.subtotal ?? data.totalAmount + (data.discount ?? 0)), 196, sy, { align: 'right' });
    sy += 6;
    doc.text(data.discountLabel ? `Discount (${data.discountLabel}):` : 'Discount:', 152, sy, { align: 'right' });
    doc.text(`-${inr(data.discount ?? 0)}`, 196, sy, { align: 'right' });
    sy += 6;
  }
  doc.text('Net Payable:', 152, sy, { align: 'right' });
  doc.text(inr(data.totalAmount), 196, sy, { align: 'right' });
  sy += 6;
  doc.text('Already Paid / Deposits:', 152, sy, { align: 'right' });
  doc.text(inr(data.totalPaid), 196, sy, { align: 'right' });
  sy += 6;
  if (data.paymentMode) {
    doc.text(`Received Now (${data.paymentMode}):`, 152, sy, { align: 'right' });
    doc.text(inr(data.amountReceived ?? 0), 196, sy, { align: 'right' });
    sy += 6;
  }
  if (data.splitPayments && data.splitPayments.length > 0) {
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Split: ${data.splitPayments.map((s) => `${s.mode === 'Credit' ? 'Due' : s.mode}: ${inr(s.amount)}`).join(' | ')}`,
      196,
      sy,
      { align: 'right' }
    );
    sy += 6;
    doc.setFontSize(9.5);
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(r, g, b);
  doc.text('Balance Due:', 152, sy + 1, { align: 'right' });
  doc.text(inr(data.balanceDue), 196, sy + 1, { align: 'right' });

  drawFooter(doc, entity, 'Consolidated Summary: OP, IP & Laboratory');
  return doc;
}

export function downloadConsolidatedBillPdf(data: ConsolidatedBillData, override?: EntityBranding) {
  const doc = buildConsolidatedBillPdf(data, override);
  doc.save(`ConsolidatedBill_${data.patientCode || 'Patient'}_${data.billDate}.pdf`);
}

export function printConsolidatedBillPdf(data: ConsolidatedBillData, override?: EntityBranding) {
  const entity = override || activeBranding.hospital;
  const sectionLabels: Record<'OP' | 'IP' | 'Lab', string> = {
    OP: 'Outpatient (OP) Charges',
    IP: 'Inpatient (IP) & Ward Charges',
    Lab: 'Laboratory & Diagnostic Charges',
  };
  const rowsHtml = (['OP', 'IP', 'Lab'] as const)
    .map((sec) => {
      const items = data.lines.filter((l) => l.section === sec);
      if (items.length === 0) return '';
      const subTotal = items.reduce((s, x) => s + x.amount, 0);
      const subPaid = items.reduce((s, x) => s + x.paid, 0);
      const itemRows = items
        .map(
          (it) => `<tr>
            <td class="mono">${escapeHtml(it.date || '-')}</td>
            <td class="mono">${escapeHtml(it.refNo || '-')}</td>
            <td>${escapeHtml(it.description)}</td>
            <td class="mono" style="text-align:right;">${escapeHtml(inr(it.amount))}</td>
            <td class="mono" style="text-align:right;">${escapeHtml(inr(it.paid))}</td>
          </tr>`
        )
        .join('');
      return `
        <tr class="section"><td colspan="3">${escapeHtml(sectionLabels[sec])}</td><td class="mono" style="text-align:right;">${escapeHtml(inr(subTotal))}</td><td class="mono" style="text-align:right;">${escapeHtml(inr(subPaid))}</td></tr>
        ${itemRows}
      `;
    })
    .join('');

  const body = `
    ${buildPrintLetterheadHtml('Consolidated Bill (OP / IP / Lab)', entity)}
    <div class="meta-grid">
      <div>
        <div><strong>Patient:</strong> ${escapeHtml(data.patientName)}</div>
        <div><strong>ID:</strong> ${escapeHtml(data.patientCode || '-')} · <strong>UHID:</strong> ${escapeHtml(data.uhid || '-')}</div>
        ${data.phone ? `<div><strong>Phone:</strong> ${escapeHtml(data.phone)}</div>` : ''}
        ${data.doctorName ? `<div><strong>Doctor:</strong> ${escapeHtml(data.doctorName)}</div>` : ''}
      </div>
      <div class="meta-right">
        <div><strong>Bill Date:</strong> ${escapeHtml(data.billDate)}</div>
        <div>${escapeHtml(data.scopeLabel)}</div>
      </div>
    </div>
    <table>
      <thead>
        <tr>
          <th style="width:14%;">Date</th>
          <th style="width:16%;">Ref No</th>
          <th style="width:42%;">Description</th>
          <th style="width:14%;text-align:right;">Amount</th>
          <th style="width:14%;text-align:right;">Paid</th>
        </tr>
      </thead>
      <tbody>${rowsHtml || '<tr><td colspan="5" style="text-align:center;color:#64748b;">No billable items selected.</td></tr>'}</tbody>
    </table>
    <div style="margin-top:10px;display:flex;justify-content:flex-end;">
      <table style="width:310px;margin-bottom:0;">
        <tbody>
          ${(data.discount ?? 0) > 0 ? `
            <tr><td>Subtotal</td><td class="mono" style="text-align:right;">${escapeHtml(inr(data.subtotal ?? data.totalAmount + (data.discount ?? 0)))}</td></tr>
            <tr><td>${escapeHtml(data.discountLabel ? `Discount (${data.discountLabel})` : 'Discount')}</td><td class="mono" style="text-align:right;">-${escapeHtml(inr(data.discount ?? 0))}</td></tr>
          ` : ''}
          <tr><td><strong>Net Payable</strong></td><td class="mono" style="text-align:right;">${escapeHtml(inr(data.totalAmount))}</td></tr>
          <tr><td>Already Paid / Deposits</td><td class="mono" style="text-align:right;">${escapeHtml(inr(data.totalPaid))}</td></tr>
          ${data.paymentMode ? `<tr><td>Received Now (${escapeHtml(data.paymentMode)})</td><td class="mono" style="text-align:right;">${escapeHtml(inr(data.amountReceived ?? 0))}</td></tr>` : ''}
          ${data.splitPayments && data.splitPayments.length > 0 ? `<tr><td colspan="2" style="font-size:7.6pt;color:#475569;">${escapeHtml(`Split: ${data.splitPayments.map((s) => `${s.mode === 'Credit' ? 'Due' : s.mode}: ${inr(s.amount)}`).join(' · ')}`)}</td></tr>` : ''}
          <tr><td style="font-weight:700;color:${escapeHtml(entity.accentColor || '#0F766E')};">Balance Due</td><td class="mono" style="text-align:right;font-weight:700;color:${escapeHtml(entity.accentColor || '#0F766E')};">${escapeHtml(inr(data.balanceDue))}</td></tr>
        </tbody>
      </table>
    </div>
    ${buildPrintFooterHtml(entity, 'Consolidated Summary: OP, IP & Laboratory')}
  `;
  printHtmlSection(body, entity.accentColor, () => downloadConsolidatedBillPdf(data, override));
}

export function printManualPrescriptionLetterhead(
  appointment: Appointment,
  patient?: Patient,
  doctor?: Doctor,
  override?: EntityBranding
): void {
  const entity = override || activeBranding.hospital;
  const accent = escapeHtml(entity.accentColor || '#0F766E');
  const patientName = patient?.fullName || appointment.patientName;
  const patientCode = patient?.patientCode || appointment.patientCode || '-';
  const uhid = patient?.uhid || '-';
  const ageGender = patient
    ? `${patient.age ?? '-'} / ${patient.gender}`
    : '-';
  const phone = patient?.phone || '-';
  const doctorName = doctor?.name || appointment.doctorName;
  const dept = doctor?.department || appointment.department || '';
  const docSub = [doctor?.qualifications, doctor?.specialization].filter(Boolean).join(' · ');
  const docReg = doctor?.regNumber ? `Reg. No: ${doctor.regNumber}` : '';
  const bottomMm = Math.max(0, Math.min(30, entity.bottomMarginMm || 0));

  const body = `
    <div style="min-height:262mm;display:flex;flex-direction:column;justify-content:space-between;">
      <div style="flex:1;display:flex;flex-direction:column;">
        ${buildPrintLetterheadHtml('Prescription', entity)}

        <div style="border:1px solid #cbd5e1;border-radius:4px;padding:8px 11px;margin-bottom:8px;background:#f8fafc;display:grid;grid-template-columns:1.25fr 1fr;gap:12px;font-size:8.8pt;line-height:1.45;">
          <div>
            <div><strong>Patient:</strong> ${escapeHtml(patientName)}</div>
            <div><strong>ID:</strong> <span class="mono">${escapeHtml(patientCode)}</span> &nbsp;·&nbsp; <strong>UHID:</strong> <span class="mono">${escapeHtml(uhid)}</span></div>
            <div><strong>Age / Gender:</strong> ${escapeHtml(ageGender)} &nbsp;·&nbsp; <strong>Phone:</strong> <span class="mono">${escapeHtml(phone)}</span></div>
            ${patient?.bloodGroup ? `<div><strong>Blood Group:</strong> ${escapeHtml(patient.bloodGroup)}</div>` : ''}
          </div>
          <div style="text-align:right;">
            <div><strong>Doctor:</strong> ${escapeHtml(doctorName)}${dept ? ` (${escapeHtml(dept)})` : ''}</div>
            ${docSub ? `<div style="font-size:8pt;color:#475569;">${escapeHtml(docSub)}</div>` : ''}
            ${docReg ? `<div style="font-size:7.8pt;color:#64748b;">${escapeHtml(docReg)}</div>` : ''}
            <div style="margin-top:2px;"><strong>Date:</strong> <span class="mono">${escapeHtml(appointment.date)}</span> &nbsp;·&nbsp; <strong>Time:</strong> <span class="mono">${escapeHtml(appointment.timeSlot)}</span></div>
            <div><strong>Ref:</strong> <span class="mono">${escapeHtml(appointment.appointmentNo)}</span> &nbsp;·&nbsp; <strong>Visit:</strong> ${escapeHtml(appointment.visitType || 'OPD')}</div>
          </div>
        </div>

        <div style="border:1px solid #cbd5e1;border-radius:4px;padding:6px 10px;margin-bottom:10px;display:grid;grid-template-columns:repeat(6,1fr);gap:8px;font-size:7.8pt;color:#475569;">
          <div><strong>BP:</strong> <span style="display:inline-block;border-bottom:1px dotted #94a3b8;width:44px;">&nbsp;</span></div>
          <div><strong>Pulse:</strong> <span style="display:inline-block;border-bottom:1px dotted #94a3b8;width:36px;">&nbsp;</span></div>
          <div><strong>Temp:</strong> <span style="display:inline-block;border-bottom:1px dotted #94a3b8;width:36px;">&nbsp;</span></div>
          <div><strong>SpO2:</strong> <span style="display:inline-block;border-bottom:1px dotted #94a3b8;width:34px;">&nbsp;</span></div>
          <div><strong>Wt:</strong> <span style="display:inline-block;border-bottom:1px dotted #94a3b8;width:38px;">&nbsp;</span></div>
          <div><strong>GRBS:</strong> <span style="display:inline-block;border-bottom:1px dotted #94a3b8;width:36px;">&nbsp;</span></div>
        </div>

        <div style="display:grid;grid-template-columns:56mm 1fr;gap:0;flex:1;border-top:1px solid #e2e8f0;min-height:140mm;">
          <div style="border-right:1px solid #cbd5e1;padding:10px 10px 10px 2px;font-size:8pt;color:#475569;">
            <div style="font-weight:700;color:#0f172a;text-transform:uppercase;letter-spacing:0.04em;font-size:7.5pt;margin-bottom:38mm;">Chief Complaints / History</div>
            <div style="font-weight:700;color:#0f172a;text-transform:uppercase;letter-spacing:0.04em;font-size:7.5pt;margin-bottom:34mm;">Examination / Diagnosis</div>
            <div style="font-weight:700;color:#0f172a;text-transform:uppercase;letter-spacing:0.04em;font-size:7.5pt;">Investigations Advised</div>
          </div>
          <div style="padding:10px 4px 10px 14px;display:flex;flex-direction:column;">
            <div style="font-family:Georgia, 'Times New Roman', serif;font-size:24pt;font-weight:700;color:${accent};line-height:1;margin-bottom:8px;">R<sub>x</sub></div>
            <div style="flex:1;"></div>
            <div style="border-top:1px dashed #cbd5e1;padding-top:6px;margin-top:8px;font-size:8pt;color:#475569;">
              <strong>Advice / Diet / Follow-up:</strong>
            </div>
          </div>
        </div>
      </div>

      <div style="margin-top:14px;padding-top:8px;padding-bottom:${bottomMm}mm;border-top:1px solid #cbd5e1;display:flex;align-items:flex-end;justify-content:space-between;gap:16px;font-size:8pt;color:#475569;">
        <div>
          <div style="font-weight:600;color:#334155;">Next Follow-up Date: <span style="display:inline-block;border-bottom:1px solid #94a3b8;width:110px;">&nbsp;</span></div>
          ${entity.showFooter && entity.footerText ? `<div style="margin-top:4px;color:#64748b;">${escapeHtml(entity.footerText)}</div>` : ''}
        </div>
        <div style="text-align:center;min-width:170px;">
          <div style="border-bottom:1px solid #94a3b8;height:24px;margin-bottom:4px;"></div>
          <div style="font-weight:600;color:#0f172a;">${escapeHtml(doctorName)}</div>
          <div style="font-size:7.2pt;color:#64748b;">${escapeHtml(docReg || entity.signatureLabel || 'Doctor Signature')}</div>
        </div>
      </div>
    </div>
  `;
  printHtmlSection(body, entity.accentColor, () => {
    const doc = new jsPDF({ format: 'a4' });
    const startY = drawLetterhead(doc, 'Prescription', entity);
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.text(`Patient: ${patientName}`, 14, startY + 2);
    doc.setFont('helvetica', 'normal');
    doc.text(`ID: ${patientCode}  |  UHID: ${uhid}`, 14, startY + 8);
    doc.text(`Age / Gender: ${ageGender}  |  Phone: ${phone}`, 14, startY + 14);
    doc.text(`Doctor: ${doctorName}${dept ? ` (${dept})` : ''}`, 196, startY + 2, { align: 'right' });
    doc.text(`Date: ${appointment.date}  |  Time: ${appointment.timeSlot}`, 196, startY + 8, { align: 'right' });
    doc.text(`Ref: ${appointment.appointmentNo}  |  Visit: ${appointment.visitType || 'OPD'}`, 196, startY + 14, { align: 'right' });
    doc.setDrawColor(203, 213, 225);
    doc.rect(14, startY + 20, 182, 10);
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text('BP: ______   Pulse: _____   Temp: _____   SpO2: _____   Wt: _____   GRBS: _____', 17, startY + 26.5);
    doc.line(70, startY + 34, 70, 260);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text('Chief Complaints / History', 14, startY + 40);
    doc.text('Examination / Diagnosis', 14, startY + 95);
    doc.text('Investigations Advised', 14, startY + 150);
    doc.setFontSize(20);
    const [r, g, b] = hexToRgb(entity.accentColor);
    doc.setTextColor(r, g, b);
    doc.text('Rx', 76, startY + 43);
    drawFooter(doc, entity, `Follow-up Date: _______________   |   ${doctorName}`);
    doc.save(`Letterhead_${appointment.appointmentNo}.pdf`);
  });
}
