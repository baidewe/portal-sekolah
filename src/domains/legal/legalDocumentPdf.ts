import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  TeacherLegalDocument,
  SchoolLetterheadInfo,
  LEGAL_DOC_KIND_META,
  buildVerifyDocumentUrl,
} from './legalDocumentTypes';
import { drawOfficialPdfLetterhead, fetchImageAsDataUrl } from './schoolLetterheadPdf';
import {
  buildSkPrincipalTitles,
  formatSkAboutTitle,
  parseSkContentBlocks,
  parseSkLegalBasis,
  type SkBlock,
} from './skBodyLayout';
import {
  EXTRA_TASK_CATEGORY_META,
  computeSkWorkloadTotals,
  resolveExtraTaskCategory,
} from './skWorkloadUtils';

function formatIndonesianLongDate(isoOrMs: string | number | undefined): string {
  if (!isoOrMs) return '-';
  const d = typeof isoOrMs === 'number' ? new Date(isoOrMs) : new Date(`${isoOrMs}T00:00:00`);
  if (Number.isNaN(d.getTime())) return String(isoOrMs);
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
}

/**
 * Generates an official corporate A4 PDF for APP_GENERATED legal documents
 * (SK Pembagian Tugas Mengajar, Surat Tugas, SK Wali Kelas) with Official School Letterhead,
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
  const centerX = pageWidth / 2;

  // 1. Unified Official School Letterhead (Kop Surat Resmi)
  let y = await drawOfficialPdfLetterhead(pdf, letterhead, { marginX, startY: 12 });

  // Watermark if REVOKED
  if (docItem.status === 'REVOKED') {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(24);
    pdf.setTextColor(220, 38, 38);
    pdf.text('DOKUMEN DICABUT / TIDAK BERLAKU', centerX, y + 3, { align: 'center' });
    y += 10;
  }

  const pageHeight = pdf.internal.pageSize.getHeight();
  const maxBodyY = pageHeight - 24;
  const contentWidth = pageWidth - marginX * 2;
  const lineH = 4.6;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > maxBodyY) {
      pdf.addPage();
      y = 20;
    }
  };

  const renderSkBlocksPdf = (blocks: SkBlock[]) => {
    for (let i = 0; i < blocks.length; i++) {
      const blk = blocks[i];
      if (blk.type === 'centered_heading') {
        ensureSpace(9);
        y += 2;
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(10);
        pdf.setTextColor(15, 23, 42);
        pdf.text(blk.text, centerX, y, { align: 'center' });
        y += 5.5;
        continue;
      }

      if (blk.type === 'section_heading') {
        ensureSpace(8);
        if (i > 0) y += 2;
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(9.5);
        pdf.setTextColor(15, 23, 42);
        pdf.text(`${blk.label} :`, marginX, y);
        y += 5;
        continue;
      }

      if (blk.type === 'list_item') {
        const markerX = marginX + 5;
        const textX = marginX + 12.5;
        const textWidth = pageWidth - marginX - textX;
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(9.5);
        const wrapped: string[] = pdf.splitTextToSize(blk.text, textWidth);
        ensureSpace(wrapped.length * lineH + 1.5);

        pdf.setFont('helvetica', blk.boldMarker ? 'bold' : 'normal');
        pdf.setTextColor(15, 23, 42);
        pdf.text(blk.marker, markerX, y);

        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(30, 41, 59);
        for (const line of wrapped) {
          ensureSpace(lineH);
          pdf.text(line, textX, y);
          y += lineH;
        }
        y += 0.8;
        continue;
      }

      if (blk.type === 'diktum_row') {
        const labelX = marginX;
        const colonX = marginX + 26;
        const textX = marginX + 30;
        const textWidth = pageWidth - marginX - textX;
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(9.5);
        const wrapped: string[] = pdf.splitTextToSize(blk.text, textWidth);
        ensureSpace(wrapped.length * lineH + 1.5);

        pdf.setFont('helvetica', 'bold');
        pdf.setTextColor(15, 23, 42);
        pdf.text(blk.label, labelX, y);
        pdf.text(':', colonX, y);

        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(30, 41, 59);
        for (const line of wrapped) {
          ensureSpace(lineH);
          pdf.text(line, textX, y);
          y += lineH;
        }
        y += 1.2;
        continue;
      }

      // Plain paragraph
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9.5);
      pdf.setTextColor(30, 41, 59);
      const wrapped: string[] = pdf.splitTextToSize(blk.text, contentWidth);
      for (const line of wrapped) {
        ensureSpace(lineH);
        pdf.text(line, marginX, y);
        y += lineH;
      }
      y += 1;
    }
  };

  // 2. Official Indonesian SK / Surat Tugas Heading Block
  const isSuratTugas = docItem.kind === 'SURAT_TUGAS';
  const { upperTitle, preambleLine } = buildSkPrincipalTitles(
    letterhead.schoolName,
    letterhead.province
  );
  const aboutTitle = formatSkAboutTitle(docItem.title, docItem.kind);

  if (isSuratTugas) {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(12);
    pdf.setTextColor(15, 23, 42);
    pdf.text('SURAT TUGAS', centerX, y, { align: 'center' });
    const titleW = pdf.getTextWidth('SURAT TUGAS');
    pdf.setDrawColor(15, 23, 42);
    pdf.setLineWidth(0.35);
    pdf.line(centerX - titleW / 2, y + 1, centerX + titleW / 2, y + 1);
    y += 5.5;

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9.5);
    pdf.text(`Nomor : ${docItem.docNumber || '-'}`, centerX, y, { align: 'center' });
    y += 6;

    if (aboutTitle) {
      const wrappedAbout = pdf.splitTextToSize(aboutTitle, contentWidth - 10);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(10);
      pdf.text(wrappedAbout, centerX, y, { align: 'center' });
      y += wrappedAbout.length * 4.8 + 4;
    }
  } else {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11.5);
    pdf.setTextColor(15, 23, 42);
    pdf.text('SURAT KEPUTUSAN', centerX, y, { align: 'center' });
    y += 5;

    const wrappedSchoolHead = pdf.splitTextToSize(upperTitle, contentWidth - 6);
    pdf.setFontSize(11);
    pdf.text(wrappedSchoolHead, centerX, y, { align: 'center' });
    y += wrappedSchoolHead.length * 4.8;

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9.5);
    pdf.text(`NOMOR : ${docItem.docNumber || '-'}`, centerX, y, { align: 'center' });
    y += 7;

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.text('Tentang', centerX, y, { align: 'center' });
    y += 5.5;

    const wrappedAbout = pdf.splitTextToSize(aboutTitle, contentWidth - 12);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.text(wrappedAbout, centerX, y, { align: 'center' });
    y += wrappedAbout.length * 4.8 + 5;

    // Preamble line: "Kepala SMA ... :"
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9.5);
    pdf.setTextColor(15, 23, 42);
    pdf.text(preambleLine, marginX, y);
    y += 6;
  }

  // 3. Konsiderans / Dasar Hukum (with hanging indent & no duplicate "Dasar / Pertimbangan:" header)
  const parsedBasis = docItem.legalBasis ? parseSkLegalBasis(docItem.legalBasis) : null;
  const parsedContent = docItem.contentText ? parseSkContentBlocks(docItem.contentText) : [];
  const alreadyHasMemutuskan =
    Boolean(parsedBasis?.blocks.some((b) => b.type === 'centered_heading')) ||
    parsedContent.some((b) => b.type === 'centered_heading');

  if (parsedBasis && parsedBasis.blocks.length > 0) {
    if (!parsedBasis.hasExplicitSections) {
      ensureSpace(7);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9.5);
      pdf.setTextColor(15, 23, 42);
      pdf.text(isSuratTugas ? 'DASAR :' : 'MENIMBANG / DASAR :', marginX, y);
      y += 5;
    }
    renderSkBlocksPdf(parsedBasis.blocks);
    y += 2;
  }

  // 4. MEMUTUSKAN / MENETAPKAN & Recipient Identity Block (vertically aligned colons)
  if (!isSuratTugas && !alreadyHasMemutuskan) {
    ensureSpace(14);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.setTextColor(15, 23, 42);
    pdf.text('M E M U T U S K A N', centerX, y, { align: 'center' });
    y += 5.5;
    pdf.setFontSize(9.5);
    pdf.text('MENETAPKAN :', marginX, y);
    y += 5.5;
  }

  ensureSpace(12);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text(
    isSuratTugas
      ? 'Kepala Sekolah dengan ini menugaskan kepada:'
      : 'Keputusan Kepala Sekolah tentang penugasan kepada:',
    marginX,
    y
  );
  y += 5.5;

  const identityRows: [string, string][] = [
    ['Nama Lengkap', docItem.recipientName],
    ...(docItem.recipientNip ? [['NIP / NUPTK', docItem.recipientNip] as [string, string]] : []),
    ...(docItem.recipientEmail ? [['Email Akun', docItem.recipientEmail] as [string, string]] : []),
    ['Jenis Dokumen', LEGAL_DOC_KIND_META[docItem.kind]?.label || docItem.kind],
    ...(docItem.academicYear
      ? [
          [
            'Periode Akademik',
            `Tahun Pelajaran ${docItem.academicYear}${docItem.semester ? ` — Semester ${docItem.semester}` : ''}`,
          ] as [string, string],
        ]
      : []),
    ...(docItem.taskPeriod ? [['Waktu Pelaksanaan', docItem.taskPeriod] as [string, string]] : []),
    ...(docItem.taskLocation ? [['Tempat / Lokasi', docItem.taskLocation] as [string, string]] : []),
  ];

  const idLabelX = marginX + 5;
  const idColonX = marginX + 41;
  const idValX = marginX + 44.5;
  const idValWidth = pageWidth - marginX - idValX;

  for (const [k, v] of identityRows) {
    pdf.setFont('helvetica', k === 'Nama Lengkap' ? 'bold' : 'normal');
    pdf.setFontSize(9.5);
    const wrappedVal: string[] = pdf.splitTextToSize(String(v || '-'), idValWidth);
    ensureSpace(wrappedVal.length * lineH + 1);

    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(51, 65, 85);
    pdf.text(k, idLabelX, y);
    pdf.text(':', idColonX, y);

    pdf.setFont('helvetica', k === 'Nama Lengkap' ? 'bold' : 'normal');
    pdf.setTextColor(15, 23, 42);
    for (const line of wrappedVal) {
      pdf.text(line, idValX, y);
      y += lineH;
    }
    y += 0.4;
  }
  y += 2.5;

  // 5. Body / Diktum Text (with hanging indent & diktum alignment)
  if (parsedContent.length > 0) {
    renderSkBlocksPdf(parsedContent);
    y += 3;
  }

  // 6. Teaching Assignments & Extra Task JTM Equivalency Table (Permendikdasmen No. 11/2025)
  const teachRows = Array.isArray(docItem.teachingAssignments) ? docItem.teachingAssignments : [];
  const extraRows = Array.isArray(docItem.extraTaskEquivalencies) ? docItem.extraTaskEquivalencies : [];
  if (teachRows.length > 0 || extraRows.length > 0) {
    const summary = computeSkWorkloadTotals(teachRows, extraRows);
    const grandTotalJtm = docItem.totalJp ?? summary.recognizedTotalJtm;
    const hasBoth = teachRows.length > 0 && extraRows.length > 0;

    const tableBody: any[] = [];
    const subHeaderRowIndices = new Set<number>();

    if (hasBoth) {
      subHeaderRowIndices.add(tableBody.length);
      tableBody.push([
        { content: `A. Beban Mengajar Tatap Muka (${summary.rombelCount} Rombel)`, colSpan: 4 },
      ]);
    }
    teachRows.forEach((row, idx) => {
      tableBody.push([String(idx + 1), row.subject, row.className, `${row.hours} JTM`]);
    });

    if (hasBoth) {
      subHeaderRowIndices.add(tableBody.length);
      tableBody.push([
        { content: 'B. Tugas Tambahan & Ekuivalensi JTM (Permendikdasmen No. 11/2025)', colSpan: 4 },
      ]);
    }
    extraRows.forEach((row, idx) => {
      const cat = resolveExtraTaskCategory(row);
      const catLabel = EXTRA_TASK_CATEGORY_META[cat].shortLabel;
      tableBody.push([
        String(hasBoth ? idx + 1 : teachRows.length + idx + 1),
        `${row.taskName} [${catLabel}]`,
        row.detail ||
          (cat === 'guru_wali'
            ? 'Beban kerja 37 jam 30 menit'
            : 'Tugas Tambahan'),
        `${row.hours} JTM${cat === 'guru_wali' ? '*' : ''}`,
      ]);
    });

    const totalRowIndex = tableBody.length;
    tableBody.push([
      '',
      extraRows.length > 0 ? 'TOTAL JTM DIAKUI' : 'TOTAL BEBAN MENGAJAR',
      hasBoth
        ? `Tatap Muka ${summary.teachingJtm} JTM + Tugas Tambahan Diakui ${summary.recognizedExtraJtm} JTM${summary.isLainCapped ? ' (plafon tugas lain maks 6 JTM)' : ''}`
        : docItem.homeroomClass && extraRows.length === 0
          ? `Tugas Tambahan: Wali Kelas ${docItem.homeroomClass}`
          : extraRows.length > 0
            ? `Ekuivalensi Tugas Tambahan Diakui${summary.isLainCapped ? ' (plafon maks 6 JTM)' : ''}`
            : '',
      `${grandTotalJtm} JTM`,
    ]);

    let guruWaliNoteRowIndex = -1;
    if (summary.guruWaliJtm > 0) {
      guruWaliNoteRowIndex = tableBody.length;
      tableBody.push([
        {
          content: `*Catatan Guru Wali (+${summary.guruWaliJtm} JTM): dihitung dalam total beban kerja mingguan 37 jam 30 menit (Permendikdasmen No. 11/2025) dan tidak menggantikan jam tatap muka utama.`,
          colSpan: 4,
        },
      ]);
    }

    autoTable(pdf, {
      startY: y,
      margin: { left: marginX, right: marginX },
      head: [
        [
          'No',
          extraRows.length > 0 ? 'Mata Pelajaran / Tugas Tambahan' : 'Mata Pelajaran',
          extraRows.length > 0 ? 'Kelas / Keterangan Tugas' : 'Kelas / Rombel',
          'Beban (JTM/Minggu)',
        ],
      ],
      body: tableBody,
      styles: { fontSize: 9, cellPadding: 2.5 },
      headStyles: { fillColor: [30, 58, 138], textColor: 255, fontStyle: 'bold' },
      columnStyles: {
        0: { cellWidth: 11, halign: 'center' },
        3: { cellWidth: 32, halign: 'right' },
      },
      didParseCell: (data) => {
        if (data.section === 'body' && subHeaderRowIndices.has(data.row.index)) {
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.fillColor = [248, 250, 252];
          data.cell.styles.textColor = [51, 65, 85];
        }
        if (data.section === 'body' && data.row.index === totalRowIndex) {
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.fillColor = [241, 245, 249];
        }
        if (data.section === 'body' && data.row.index === guruWaliNoteRowIndex) {
          data.cell.styles.fontSize = 7.5;
          data.cell.styles.fontStyle = 'italic';
          data.cell.styles.fillColor = [240, 253, 250];
          data.cell.styles.textColor = [17, 94, 89];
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
