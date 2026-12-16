import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  TeacherLegalDocument,
  SchoolLetterheadInfo,
  LEGAL_DOC_KIND_META,
  buildVerifyDocumentUrl,
} from './legalDocumentTypes';

function formatIndonesianLongDate(isoOrMs: string | number | undefined): string {
  if (!isoOrMs) return '-';
  const d = typeof isoOrMs === 'number' ? new Date(isoOrMs) : new Date(`${isoOrMs}T00:00:00`);
  if (Number.isNaN(d.getTime())) return String(isoOrMs);
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
}

async function fetchImageAsDataUrl(url?: string): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith('data:image/')) return url;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/**
 * Generates an official corporate A4 PDF for APP_GENERATED legal documents
 * (SK Pembagian Tugas Mengajar, Surat Tugas, SK Wali Kelas) with School Letterhead,
 * Digital Signature Specimen, and scannable Verification QR Code + SHA-256 footer.
 */
export async function downloadLegalDocumentPdf(
  docItem: TeacherLegalDocument,
  letterhead: SchoolLetterheadInfo,
  qrDataUrl?: string | null
): Promise<void> {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const marginX = 20;
  let y = 16;

  // 1. Official School Letterhead (Kop Surat)
  const logoData = await fetchImageAsDataUrl(letterhead.logoUrl);
  if (logoData) {
    try {
      pdf.addImage(logoData, 'PNG', marginX, y - 2, 18, 18);
    } catch {
      // ignore invalid logo format
    }
  }

  const centerX = pageWidth / 2;
  if (letterhead.foundationName) {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.setTextColor(71, 85, 105);
    pdf.text(letterhead.foundationName.toUpperCase(), centerX, y + 2, { align: 'center' });
    y += 5;
  }

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(14);
  pdf.setTextColor(15, 23, 42);
  pdf.text((letterhead.schoolName || 'SEKOLAH').toUpperCase(), centerX, y + 4, { align: 'center' });
  y += 8.5;

  const subLineParts: string[] = [];
  if (letterhead.address) subLineParts.push(letterhead.address);
  if (letterhead.npsn) subLineParts.push(`NPSN: ${letterhead.npsn}`);
  if (letterhead.phone) subLineParts.push(`Telp: ${letterhead.phone}`);
  if (subLineParts.length > 0) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(71, 85, 105);
    const wrappedAddr = pdf.splitTextToSize(subLineParts.join(' • '), pageWidth - marginX * 2 - 24);
    pdf.text(wrappedAddr, centerX, y + 1, { align: 'center' });
    y += wrappedAddr.length * 4 + 2;
  } else {
    y += 4;
  }

  // Double corporate kop divider
  pdf.setDrawColor(15, 23, 42);
  pdf.setLineWidth(0.8);
  pdf.line(marginX, y, pageWidth - marginX, y);
  pdf.setLineWidth(0.25);
  pdf.line(marginX, y + 1.2, pageWidth - marginX, y + 1.2);
  y += 10;

  // Watermark if REVOKED
  if (docItem.status === 'REVOKED') {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(24);
    pdf.setTextColor(220, 38, 38);
    pdf.text('DOKUMEN DICABUT / TIDAK BERLAKU', centerX, y + 3, { align: 'center' });
    y += 10;
  }

  // 2. Document Title & Number
  const kindTitle =
    docItem.kind === 'SURAT_TUGAS'
      ? 'SURAT TUGAS'
      : 'SURAT KEPUTUSAN KEPALA SEKOLAH';
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(12);
  pdf.setTextColor(15, 23, 42);
  pdf.text(kindTitle, centerX, y, { align: 'center' });
  y += 5;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10);
  pdf.setTextColor(51, 65, 85);
  pdf.text(`Nomor: ${docItem.docNumber || '-'}`, centerX, y, { align: 'center' });
  y += 6;

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10.5);
  pdf.setTextColor(15, 23, 42);
  const wrappedTitle = pdf.splitTextToSize(`TENTANG: ${docItem.title.toUpperCase()}`, pageWidth - marginX * 2);
  pdf.text(wrappedTitle, centerX, y, { align: 'center' });
  y += wrappedTitle.length * 5 + 5;

  // 3. Legal Basis (Dasar Hukum / Menimbang)
  if (docItem.legalBasis) {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9.5);
    pdf.text('Dasar / Pertimbangan:', marginX, y);
    y += 4.5;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9.5);
    const basisLines = pdf.splitTextToSize(docItem.legalBasis, pageWidth - marginX * 2);
    pdf.text(basisLines, marginX, y);
    y += basisLines.length * 4.5 + 4;
  }

  // 4. Recipient Identity Block
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text('Kepala Sekolah dengan ini menetapkan / menugaskan kepada:', marginX, y);
  y += 6;

  const identityRows: [string, string][] = [
    ['Nama Lengkap', `: ${docItem.recipientName}`],
    ...(docItem.recipientNip ? [['NIP / NUPTK', `: ${docItem.recipientNip}`] as [string, string]] : []),
    ...(docItem.recipientEmail ? [['Email Akun', `: ${docItem.recipientEmail}`] as [string, string]] : []),
    ['Jenis Dokumen', `: ${LEGAL_DOC_KIND_META[docItem.kind]?.label || docItem.kind}`],
    ...(docItem.academicYear
      ? [['Periode Akademik', `: Tahun Ajaran ${docItem.academicYear}${docItem.semester ? ` — Semester ${docItem.semester}` : ''}`] as [string, string]]
      : []),
    ...(docItem.taskPeriod ? [['Waktu Pelaksanaan', `: ${docItem.taskPeriod}`] as [string, string]] : []),
    ...(docItem.taskLocation ? [['Tempat / Lokasi', `: ${docItem.taskLocation}`] as [string, string]] : []),
  ];

  for (const [k, v] of identityRows) {
    pdf.setFont('helvetica', 'bold');
    pdf.text(k, marginX + 4, y);
    pdf.setFont('helvetica', 'normal');
    pdf.text(v, marginX + 44, y);
    y += 5;
  }
  y += 3;

  // 5. Body Text
  if (docItem.contentText) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9.5);
    const bodyLines = pdf.splitTextToSize(docItem.contentText, pageWidth - marginX * 2);
    pdf.text(bodyLines, marginX, y);
    y += bodyLines.length * 4.5 + 5;
  }

  // 6. Teaching Assignments Table (if SK Pembagian Tugas Mengajar)
  if (Array.isArray(docItem.teachingAssignments) && docItem.teachingAssignments.length > 0) {
    autoTable(pdf, {
      startY: y,
      margin: { left: marginX, right: marginX },
      head: [['No', 'Mata Pelajaran', 'Kelas / Rombel', 'Beban (JP/Minggu)']],
      body: [
        ...docItem.teachingAssignments.map((row, idx) => [
          String(idx + 1),
          row.subject,
          row.className,
          `${row.hours} JP`,
        ]),
        [
          '',
          'TOTAL BEBAN MENGAJAR',
          docItem.homeroomClass ? `Tugas Tambahan: Wali Kelas ${docItem.homeroomClass}` : '',
          `${docItem.totalJp ?? docItem.teachingAssignments.reduce((s, r) => s + r.hours, 0)} JP`,
        ],
      ],
      styles: { fontSize: 9, cellPadding: 2.5 },
      headStyles: { fillColor: [30, 58, 138], textColor: 255, fontStyle: 'bold' },
      didParseCell: (data) => {
        if (data.row.index === docItem.teachingAssignments!.length) {
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.fillColor = [241, 245, 249];
        }
      },
    });
    y = (pdf as any).lastAutoTable.finalY + 8;
  }

  // Ensure enough space for signature block
  if (y > 220) {
    pdf.addPage();
    y = 25;
  }

  // 7. Digital Signature & QR Verification Block
  const sigX = pageWidth - marginX - 68;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text(`Ditetapkan pada tanggal: ${formatIndonesianLongDate(docItem.issuedDate)}`, sigX, y);
  pdf.setFont('helvetica', 'bold');
  pdf.text(docItem.signerTitle || 'Kepala Sekolah,', sigX, y + 5);

  // Left side: Scannable QR Verification box
  if (qrDataUrl && docItem.status === 'SIGNED') {
    try {
      pdf.setDrawColor(203, 213, 225);
      pdf.setLineWidth(0.3);
      pdf.roundedRect(marginX, y, 76, 30, 2, 2);
      pdf.addImage(qrDataUrl, 'PNG', marginX + 2.5, y + 2.5, 25, 25);

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.5);
      pdf.setTextColor(15, 118, 110);
      pdf.text('TERVERIFIKASI DIGITAL (E-SIGN)', marginX + 30, y + 7);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7);
      pdf.setTextColor(71, 85, 105);
      pdf.text(`Ditandatangani oleh:`, marginX + 30, y + 12);
      pdf.setFont('helvetica', 'bold');
      pdf.text((docItem.signerName || 'Kepala Sekolah').slice(0, 26), marginX + 30, y + 16);
      pdf.setFont('helvetica', 'normal');
      pdf.text(`Waktu: ${formatIndonesianLongDate(docItem.signedAt)}`, marginX + 30, y + 20.5);
      pdf.setFont('courier', 'normal');
      pdf.setFontSize(6.5);
      pdf.text(`SHA256: ${(docItem.signatureHash || '').slice(0, 22)}...`, marginX + 30, y + 25.5);
    } catch {
      // ignore QR embed fallback
    }
  }

  // Right side: Digital signature specimen image (if configured)
  const sigImgData =
    docItem.status === 'SIGNED'
      ? await fetchImageAsDataUrl(docItem.signatureImageUrl || letterhead.principalSignatureUrl)
      : null;
  if (sigImgData) {
    try {
      pdf.addImage(sigImgData, 'PNG', sigX + 2, y + 7, 36, 16);
    } catch {
      // ignore
    }
  }

  const nameY = y + 27;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.setTextColor(15, 23, 42);
  pdf.text(docItem.signerName || letterhead.principalName || 'Kepala Sekolah', sigX, nameY);
  if (docItem.signerNip || letterhead.principalNip) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.text(`NIP. ${docItem.signerNip || letterhead.principalNip}`, sigX, nameY + 4.5);
  }

  // 8. Footer Verification URL
  const verifyUrl = buildVerifyDocumentUrl(docItem.id, docItem.signatureHash);
  pdf.setFont('helvetica', 'italic');
  pdf.setFontSize(7.5);
  pdf.setTextColor(100, 116, 139);
  pdf.text(
    `Dokumen ini ditandatangani secara elektronik melalui Portal Sekolah. Validasi keaslian: ${verifyUrl}`,
    marginX,
    286
  );

  const safeFile = `${docItem.docNumber || docItem.title}_${docItem.recipientName}`
    .replace(/[^a-zA-Z0-9._\-]+/g, '_')
    .slice(0, 80);
  pdf.save(`${safeFile}.pdf`);
}
