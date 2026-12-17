import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { SchoolLetterheadInfo } from '../legal/legalDocumentTypes';
import { drawOfficialPdfLetterhead, fetchImageAsDataUrl } from '../legal/schoolLetterheadPdf';
import {
  ProtaPromesDocument,
  ProtaChapterItem,
  ProtaSemesterKey,
  SemesterCalcSummary,
  buildPromesAllocation,
} from './protaPromesTypes';

function formatIdDate(ms?: number): string {
  if (!ms) return '-';
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
}

async function drawThreePartySignatureBlock(
  pdf: jsPDF,
  docData: ProtaPromesDocument,
  letterhead: SchoolLetterheadInfo,
  startY: number,
  marginX: number
) {
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  let y = startY;

  if (y + 42 > pageHeight - 10) {
    pdf.addPage();
    y = 20;
  }

  const colW = (pageWidth - marginX * 2) / 3;
  const col1X = marginX + colW * 0.5;
  const col2X = marginX + colW * 1.5;
  const col3X = marginX + colW * 2.5;

  const isApproved = docData.status === 'APPROVED';
  const isCurrVerified =
    docData.status === 'APPROVED' ||
    docData.status === 'CURRICULUM_VERIFIED' ||
    docData.status === 'VERIFIED';

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(15, 23, 42);

  // Col 1: Kepala Sekolah (Mengesahkan)
  pdf.text('Mengetahui / Mengesahkan,', col1X, y, { align: 'center' });
  pdf.setFont('helvetica', 'bold');
  pdf.text('Kepala Sekolah', col1X, y + 4.2, { align: 'center' });

  // Col 2: Waka Kurikulum (Diverifikasi)
  pdf.setFont('helvetica', 'normal');
  pdf.text('Diperiksa & Diverifikasi,', col2X, y, { align: 'center' });
  pdf.setFont('helvetica', 'bold');
  pdf.text('Waka Kurikulum', col2X, y + 4.2, { align: 'center' });

  // Col 3: Guru Mapel
  pdf.setFont('helvetica', 'normal');
  pdf.text(`Disusun, ${formatIdDate(docData.updatedAt || Date.now())}`, col3X, y, { align: 'center' });
  pdf.setFont('helvetica', 'bold');
  pdf.text('Guru Mata Pelajaran', col3X, y + 4.2, { align: 'center' });

  // Digital verification stamps / signature image
  if (isApproved) {
    const sigUrl = docData.principalSignatureUrl || letterhead.principalSignatureUrl;
    const sigImg = sigUrl ? await fetchImageAsDataUrl(sigUrl) : null;
    if (sigImg) {
      try {
        pdf.addImage(sigImg, 'PNG', col1X - 15, y + 6, 30, 14);
      } catch {
        // ignore invalid image
      }
    }
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.8);
    pdf.setTextColor(15, 118, 110);
    pdf.text('TERSAHKAN DIGITAL (E-SIGN)', col1X, y + 21.5, { align: 'center' });
    pdf.setFont('courier', 'normal');
    pdf.setFontSize(6);
    pdf.text(
      `SHA256: ${(docData.principalSignatureHash || '').slice(0, 18)}...`,
      col1X,
      y + 24.5,
      { align: 'center' }
    );
  }

  if (isCurrVerified) {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.8);
    pdf.setTextColor(29, 78, 216);
    pdf.text('TERVERIFIKASI KURIKULUM', col2X, y + 17.5, { align: 'center' });
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6.5);
    pdf.setTextColor(71, 85, 105);
    pdf.text(
      formatIdDate(docData.curriculumVerifiedAt || docData.verifiedAt),
      col2X,
      y + 21,
      { align: 'center' }
    );
  }

  // Signer Names
  const nameY = y + 29.5;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text(
    docData.principalApprovedBy || letterhead.principalName || '( ______________________ )',
    col1X,
    nameY,
    { align: 'center' }
  );
  pdf.text(
    docData.curriculumVerifiedBy || docData.verifiedBy || '( ______________________ )',
    col2X,
    nameY,
    { align: 'center' }
  );
  pdf.text(docData.teacherName || '( ______________________ )', col3X, nameY, { align: 'center' });

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(71, 85, 105);
  if (docData.principalNip || letterhead.principalNip) {
    pdf.text(`NIP. ${docData.principalNip || letterhead.principalNip}`, col1X, nameY + 4, { align: 'center' });
  }
}

/**
 * Downloads Official Portrait A4 PDF for PROTA (Program Tahunan — 1 Tahun Ajaran: Ganjil + Genap)
 * using the unified Official School Letterhead & 3-party verification block.
 */
export async function downloadProtaAnnualPdf(params: {
  docData: ProtaPromesDocument;
  chapters: ProtaChapterItem[];
  letterhead: SchoolLetterheadInfo;
  ganjilCalc?: SemesterCalcSummary | null;
  genapCalc?: SemesterCalcSummary | null;
}): Promise<void> {
  const { docData, chapters, letterhead, ganjilCalc, genapCalc } = params;
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const marginX = 16;

  let y = await drawOfficialPdfLetterhead(pdf, letterhead, { marginX, startY: 10 });

  if (docData.status !== 'APPROVED') {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.5);
    pdf.setTextColor(180, 83, 9);
    pdf.text(
      `STATUS DOKUMEN: ${docData.status === 'CURRICULUM_VERIFIED' || docData.status === 'VERIFIED' ? 'TERVERIFIKASI KURIKULUM (MENUNGGU PENGESAHAN KS)' : docData.status === 'SUBMITTED' ? 'DIAJUKAN KE KURIKULUM' : 'DRAFT'}`,
      pageWidth / 2,
      y - 2,
      { align: 'center' }
    );
    y += 3;
  }

  // Title
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(12);
  pdf.setTextColor(15, 23, 42);
  pdf.text('PROGRAM TAHUNAN (PROTA)', pageWidth / 2, y + 1, { align: 'center' });
  y += 5;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  pdf.text(`TAHUN PELAJARAN ${docData.academicYearName || '-'}`, pageWidth / 2, y, { align: 'center' });
  y += 6;

  // Metadata 2-column block
  const ganjilAlloc = buildPromesAllocation({
    semester: 'ganjil',
    chapters,
    meetingSlots: ganjilCalc?.meetingSlots || [],
    blockedSlots: ganjilCalc?.blockedSlots || [],
    fallbackJpPerMeeting: docData.jpPerWeek || 2,
    fallbackAvailableMeetings: docData.ganjilAvailableMeetings || 18,
    fallbackAvailableJP: docData.ganjilAvailableJP,
  });
  const genapAlloc = buildPromesAllocation({
    semester: 'genap',
    chapters,
    meetingSlots: genapCalc?.meetingSlots || [],
    blockedSlots: genapCalc?.blockedSlots || [],
    fallbackJpPerMeeting: docData.jpPerWeek || 2,
    fallbackAvailableMeetings: docData.genapAvailableMeetings || 16,
    fallbackAvailableJP: docData.genapAvailableJP,
  });

  pdf.setFontSize(8.5);
  const leftMeta = [
    `Satuan Pendidikan : ${letterhead.schoolName || '-'}`,
    `Mata Pelajaran    : ${docData.subject}`,
    `Kelas / Fase      : ${docData.className}${docData.phase ? ` (Fase ${docData.phase})` : ''}`,
  ];
  const rightMeta = [
    `Guru Pengampu : ${docData.teacherName || '-'}`,
    `Pola Jadwal   : ${docData.schedulePatternLabel || `${docData.jpPerWeek || 2} JP/minggu`}`,
    `Total 1 Tahun : ${ganjilAlloc.totalPlannedMeetings + genapAlloc.totalPlannedMeetings} Pertemuan (${ganjilAlloc.totalPlannedJP + genapAlloc.totalPlannedJP} JP)`,
  ];

  leftMeta.forEach((line, i) => {
    pdf.text(line, marginX, y + i * 4.5);
  });
  rightMeta.forEach((line, i) => {
    pdf.text(line, pageWidth / 2 + 4, y + i * 4.5);
  });
  y += 16;

  // Build table body combining Ganjil & Genap
  const bodyRows: any[][] = [];
  let rowNo = 1;

  bodyRows.push([
    {
      content: `SEMESTER GANJIL — Target Kalender: ${ganjilAlloc.availableMeetings} Pertemuan (${ganjilAlloc.availableJP} JP)`,
      colSpan: 5,
      styles: { fillColor: [224, 231, 255], textColor: [30, 58, 138], fontStyle: 'bold' },
    },
  ]);
  for (const r of ganjilAlloc.rows) {
    bodyRows.push([
      String(rowNo++),
      `${r.chapterTitle}${r.cpElement ? `\n(${r.cpElement})` : ''}`,
      `${r.tpCode}: ${r.tpDescription}`,
      `${r.meetings} Pert.\n(P.${r.startMeeting}${r.endMeeting > r.startMeeting ? `–${r.endMeeting}` : ''})`,
      `${r.jp} JP`,
    ]);
  }
  bodyRows.push([
    { content: 'Subtotal Semester Ganjil', colSpan: 3, styles: { fontStyle: 'bold', fillColor: [248, 250, 252], halign: 'right' } },
    { content: `${ganjilAlloc.totalPlannedMeetings} Pert.`, styles: { fontStyle: 'bold', fillColor: [248, 250, 252], halign: 'center' } },
    { content: `${ganjilAlloc.totalPlannedJP} JP`, styles: { fontStyle: 'bold', fillColor: [248, 250, 252], halign: 'center' } },
  ]);

  bodyRows.push([
    {
      content: `SEMESTER GENAP — Target Kalender: ${genapAlloc.availableMeetings} Pertemuan (${genapAlloc.availableJP} JP)`,
      colSpan: 5,
      styles: { fillColor: [209, 250, 229], textColor: [6, 95, 70], fontStyle: 'bold' },
    },
  ]);
  for (const r of genapAlloc.rows) {
    bodyRows.push([
      String(rowNo++),
      `${r.chapterTitle}${r.cpElement ? `\n(${r.cpElement})` : ''}`,
      `${r.tpCode}: ${r.tpDescription}`,
      `${r.meetings} Pert.\n(P.${r.startMeeting}${r.endMeeting > r.startMeeting ? `–${r.endMeeting}` : ''})`,
      `${r.jp} JP`,
    ]);
  }
  bodyRows.push([
    { content: 'Subtotal Semester Genap', colSpan: 3, styles: { fontStyle: 'bold', fillColor: [248, 250, 252], halign: 'right' } },
    { content: `${genapAlloc.totalPlannedMeetings} Pert.`, styles: { fontStyle: 'bold', fillColor: [248, 250, 252], halign: 'center' } },
    { content: `${genapAlloc.totalPlannedJP} JP`, styles: { fontStyle: 'bold', fillColor: [248, 250, 252], halign: 'center' } },
  ]);

  bodyRows.push([
    { content: 'TOTAL PROGRAM TAHUNAN (1 TAHUN AJARAN)', colSpan: 3, styles: { fontStyle: 'bold', fillColor: [30, 58, 138], textColor: 255, halign: 'right' } },
    { content: `${ganjilAlloc.totalPlannedMeetings + genapAlloc.totalPlannedMeetings} Pert.`, styles: { fontStyle: 'bold', fillColor: [30, 58, 138], textColor: 255, halign: 'center' } },
    { content: `${ganjilAlloc.totalPlannedJP + genapAlloc.totalPlannedJP} JP`, styles: { fontStyle: 'bold', fillColor: [30, 58, 138], textColor: 255, halign: 'center' } },
  ]);

  autoTable(pdf, {
    startY: y,
    margin: { left: marginX, right: marginX },
    head: [['No', 'Bab / Materi Pokok', 'Tujuan Pembelajaran (TP)', 'Pertemuan', 'JP']],
    body: bodyRows,
    theme: 'grid',
    styles: { fontSize: 7.8, cellPadding: 2, valign: 'top', textColor: [15, 23, 42] },
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontStyle: 'bold', halign: 'center' },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' },
      1: { cellWidth: 44 },
      2: { cellWidth: 'auto' },
      3: { cellWidth: 20, halign: 'center' },
      4: { cellWidth: 15, halign: 'center' },
    },
  });

  const finalY = (pdf as any).lastAutoTable.finalY + 8;
  await drawThreePartySignatureBlock(pdf, docData, letterhead, finalY, marginX);

  const safeSubj = `${docData.subject}_${docData.className}`.replace(/[^a-zA-Z0-9_-]+/g, '_');
  pdf.save(`PROTA_${safeSubj}_${(docData.academicYearName || 'TA').replace(/\//g, '-')}.pdf`);
}

/**
 * Downloads Official Landscape A4 PDF for PROMES (Program Semester with Month × Week 1..5 Matrix)
 * using the unified Official School Letterhead & 3-party verification block.
 */
export async function downloadPromesMatrixPdf(params: {
  docData: ProtaPromesDocument;
  semester: ProtaSemesterKey;
  chapters: ProtaChapterItem[];
  letterhead: SchoolLetterheadInfo;
  semesterCalc?: SemesterCalcSummary | null;
}): Promise<void> {
  const { docData, semester, chapters, letterhead, semesterCalc } = params;
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const marginX = 12;

  let y = await drawOfficialPdfLetterhead(pdf, letterhead, { marginX, startY: 8 });

  const semLabel = semester === 'ganjil' ? 'GANJIL' : 'GENAP';
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text(`PROGRAM SEMESTER (PROMES) — SEMESTER ${semLabel}`, pageWidth / 2, y, { align: 'center' });
  y += 4.5;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.text(
    `Mapel: ${docData.subject}  •  Kelas: ${docData.className}${docData.phase ? ` (Fase ${docData.phase})` : ''}  •  TA ${docData.academicYearName || '-'}  •  Guru: ${docData.teacherName || '-'}`,
    pageWidth / 2,
    y,
    { align: 'center' }
  );
  y += 5;

  const alloc = buildPromesAllocation({
    semester,
    chapters,
    meetingSlots: semesterCalc?.meetingSlots || [],
    blockedSlots: semesterCalc?.blockedSlots || [],
    fallbackJpPerMeeting: docData.jpPerWeek || 2,
    fallbackAvailableMeetings: semester === 'ganjil' ? docData.ganjilAvailableMeetings : docData.genapAvailableMeetings,
    fallbackAvailableJP: semester === 'ganjil' ? docData.ganjilAvailableJP : docData.genapAvailableJP,
  });

  // Two-tier header: Row 1 (No, Bab/TP, Pert, JP, 6 Months colSpan=5), Row 2 (Weeks 1..5 per month)
  const headRow1: any[] = [
    { content: 'No', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
    { content: 'Bab & Tujuan Pembelajaran (TP)', rowSpan: 2, styles: { halign: 'left', valign: 'middle' } },
    { content: 'Pert.', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
    { content: 'JP', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
    ...alloc.months.map((m) => ({
      content: m.fullLabel.toUpperCase(),
      colSpan: 5,
      styles: { halign: 'center', valign: 'middle' },
    })),
  ];

  const headRow2: any[] = [];
  for (let i = 0; i < alloc.months.length; i++) {
    for (let w = 1; w <= 5; w++) {
      headRow2.push({ content: String(w), styles: { halign: 'center', fontSize: 6.5 } });
    }
  }

  const weekKeys: string[] = [];
  for (const m of alloc.months) {
    for (let w = 1; w <= 5; w++) {
      weekKeys.push(`${m.month}-${w}`);
    }
  }

  const body: any[][] = alloc.rows.map((r, idx) => {
    const cells: any[] = [
      String(idx + 1),
      `${r.chapterTitle}\n${r.tpCode}: ${r.tpDescription}\n[P.${r.startMeeting}${r.endMeeting > r.startMeeting ? `–${r.endMeeting}` : ''} • ${r.dateRangeLabel}]`,
      String(r.meetings),
      String(r.jp),
    ];
    for (const wk of weekKeys) {
      const cnt = r.monthWeekCounts[wk] || 0;
      const isBlocked = Boolean(alloc.blockedCells[wk]?.length);
      if (cnt > 0) {
        cells.push({
          content: cnt > 1 ? String(cnt) : '✓',
          styles: { fillColor: [37, 99, 235], textColor: 255, fontStyle: 'bold', halign: 'center', valign: 'middle' },
        });
      } else if (isBlocked) {
        cells.push({
          content: 'L',
          styles: { fillColor: [254, 243, 199], textColor: [180, 83, 9], fontStyle: 'bold', halign: 'center', valign: 'middle', fontSize: 6 },
        });
      } else {
        cells.push('');
      }
    }
    return cells;
  });

  // Total Row
  const totalRow: any[] = [
    { content: 'TOTAL SEMESTER ' + semLabel, colSpan: 2, styles: { fontStyle: 'bold', halign: 'right', fillColor: [241, 245, 249] } },
    { content: `${alloc.totalPlannedMeetings}`, styles: { fontStyle: 'bold', halign: 'center', fillColor: [241, 245, 249] } },
    { content: `${alloc.totalPlannedJP}`, styles: { fontStyle: 'bold', halign: 'center', fillColor: [241, 245, 249] } },
    {
      content: `Kuota Kalender: ${alloc.availableMeetings} Pertemuan (${alloc.availableJP} JP)  •  Keterangan: [✓/Angka] = Pertemuan KBM Efektif, [L] = Libur / Ujian Kalender`,
      colSpan: 30,
      styles: { fontSize: 6.8, fillColor: [241, 245, 249], textColor: [51, 65, 85] },
    },
  ];
  body.push(totalRow);

  const colStyles: Record<number, any> = {
    0: { cellWidth: 7, halign: 'center' },
    1: { cellWidth: 96 },
    2: { cellWidth: 10, halign: 'center' },
    3: { cellWidth: 10, halign: 'center' },
  };
  for (let i = 4; i < 34; i++) {
    colStyles[i] = { cellWidth: 5, halign: 'center', cellPadding: 0.8 };
  }

  autoTable(pdf, {
    startY: y,
    margin: { left: marginX, right: marginX },
    head: [headRow1, headRow2],
    body,
    theme: 'grid',
    styles: { fontSize: 7, cellPadding: 1.5, textColor: [15, 23, 42], valign: 'top' },
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontStyle: 'bold' },
    columnStyles: colStyles,
  });

  const finalY = (pdf as any).lastAutoTable.finalY + 7;
  await drawThreePartySignatureBlock(pdf, docData, letterhead, finalY, marginX);

  const safeSubj = `${docData.subject}_${docData.className}`.replace(/[^a-zA-Z0-9_-]+/g, '_');
  pdf.save(`PROMES_${semLabel}_${safeSubj}_${(docData.academicYearName || 'TA').replace(/\//g, '-')}.pdf`);
}
