import jsPDF from 'jspdf';
import { SchoolLetterheadInfo, formatLetterheadLines } from './legalDocumentTypes';
import { parseOfficialLetterBody } from './letterBodyLayout';

export async function fetchImageAsDataUrl(url?: string): Promise<string | null> {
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

async function getImageNaturalSize(dataUrl: string): Promise<{ width: number; height: number } | null> {
  if (typeof Image === 'undefined') return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth || 1, height: img.naturalHeight || 1 });
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

function detectJsPdfImageFormat(dataUrl: string): 'PNG' | 'JPEG' | 'WEBP' {
  if (dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg')) return 'JPEG';
  if (dataUrl.startsWith('data:image/webp')) return 'WEBP';
  return 'PNG';
}

/**
 * Draws the official Indonesian School Letterhead (Kop Surat Resmi) at the top of any jsPDF page.
 * Supports two tenant-configurable modes:
 * 1. `custom_image`: renders the uploaded full-width header image + double divider.
 * 2. `structured`: renders Logo(s) + Yayasan + Nama Sekolah + Status Akreditasi + NSS/NPSN + Alamat/Telp + Email + Double Divider.
 *
 * Returns the vertical Y coordinate (in mm) where the document body should start.
 */
export async function drawOfficialPdfLetterhead(
  pdf: jsPDF,
  letterhead: SchoolLetterheadInfo,
  options?: { marginX?: number; startY?: number }
): Promise<number> {
  const pageWidth = pdf.internal.pageSize.getWidth();
  const marginX = options?.marginX ?? 18;
  const startY = options?.startY ?? 12;
  const usableWidth = pageWidth - marginX * 2;

  // Mode A: Full Custom Letterhead Banner Image
  if (letterhead.letterheadMode === 'custom_image' && letterhead.customLetterheadImageUrl) {
    const bannerData = await fetchImageAsDataUrl(letterhead.customLetterheadImageUrl);
    if (bannerData) {
      try {
        const dims = await getImageNaturalSize(bannerData);
        const ratio = dims ? dims.height / dims.width : 0.19;
        const imgH = Math.min(42, Math.max(20, usableWidth * ratio));
        pdf.addImage(bannerData, detectJsPdfImageFormat(bannerData), marginX, startY, usableWidth, imgH);
        const dividerY = startY + imgH + 2;
        pdf.setDrawColor(15, 23, 42);
        pdf.setLineWidth(0.85);
        pdf.line(marginX, dividerY, pageWidth - marginX, dividerY);
        pdf.setLineWidth(0.25);
        pdf.line(marginX, dividerY + 1.2, pageWidth - marginX, dividerY + 1.2);
        return dividerY + 8;
      } catch {
        // Fallback to structured mode if custom image cannot be embedded
      }
    }
  }

  // Mode B: Structured Indonesian Tata Naskah Dinas Kop Surat (6 official lines)
  const lines = formatLetterheadLines(letterhead);
  const logoSize = 22;
  const hasSecondaryLogo = Boolean(letterhead.secondaryLogoUrl);

  const [leftLogoData, rightLogoData] = await Promise.all([
    fetchImageAsDataUrl(letterhead.logoUrl),
    hasSecondaryLogo ? fetchImageAsDataUrl(letterhead.secondaryLogoUrl) : Promise.resolve(null),
  ]);

  // Text center X: slightly shifted right if single left logo, true center if 2 logos or no logo
  const textAreaLeft = leftLogoData ? marginX + logoSize + 3 : marginX;
  const textAreaRight = rightLogoData ? pageWidth - marginX - logoSize - 3 : pageWidth - marginX;
  const textCenterX = (textAreaLeft + textAreaRight) / 2;
  const maxTextWidth = Math.max(80, textAreaRight - textAreaLeft);

  let y = startY + 3.5;

  if (lines.foundationLine) {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11);
    pdf.setTextColor(15, 23, 42);
    pdf.text(lines.foundationLine, textCenterX, y, { align: 'center', maxWidth: maxTextWidth });
    y += 5;
  }

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(14.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text(lines.schoolLine, textCenterX, y + 0.5, { align: 'center', maxWidth: maxTextWidth });
  y += 5.5;

  if (lines.accreditationLine) {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10.5);
    pdf.setTextColor(15, 23, 42);
    pdf.text(lines.accreditationLine, textCenterX, y, { align: 'center', maxWidth: maxTextWidth });
    y += 4.6;
  }

  if (lines.idsLine) {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10.2);
    pdf.setTextColor(15, 23, 42);
    pdf.text(lines.idsLine, textCenterX, y, { align: 'center', maxWidth: maxTextWidth });
    y += 4.5;
  }

  if (lines.addressLine) {
    pdf.setFont('helvetica', 'italic');
    pdf.setFontSize(9);
    pdf.setTextColor(30, 41, 59);
    const wrappedAddr = pdf.splitTextToSize(lines.addressLine, maxTextWidth);
    pdf.text(wrappedAddr, textCenterX, y, { align: 'center' });
    y += wrappedAddr.length * 3.9;
  }

  if (lines.contactLine) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    pdf.setTextColor(30, 41, 59);
    pdf.text(lines.contactLine, textCenterX, y, { align: 'center', maxWidth: maxTextWidth });
    y += 3.8;
  }

  const blockHeight = Math.max(y - startY, logoSize + 2);
  const logoY = startY + Math.max(0, (blockHeight - logoSize) / 2) - 1;

  if (leftLogoData) {
    try {
      pdf.addImage(leftLogoData, detectJsPdfImageFormat(leftLogoData), marginX, logoY, logoSize, logoSize);
    } catch {
      // ignore invalid logo format
    }
  }
  if (rightLogoData) {
    try {
      pdf.addImage(
        rightLogoData,
        detectJsPdfImageFormat(rightLogoData),
        pageWidth - marginX - logoSize,
        logoY,
        logoSize,
        logoSize
      );
    } catch {
      // ignore invalid secondary logo format
    }
  }

  const dividerY = Math.max(y + 1.5, startY + logoSize + 2.5);
  pdf.setDrawColor(15, 23, 42);
  pdf.setLineWidth(0.85);
  pdf.line(marginX, dividerY, pageWidth - marginX, dividerY);
  pdf.setLineWidth(0.25);
  pdf.line(marginX, dividerY + 1.2, pageWidth - marginX, dividerY + 1.2);

  return dividerY + 8.5;
}

async function renderLetterPagesOnPdf(
  pdf: jsPDF,
  letter: {
    nomor?: string;
    title: string;
    tujuan?: string;
    content?: string;
    issuedDate?: string;
    createdAt?: any;
    date?: any;
  },
  letterhead: SchoolLetterheadInfo,
  cachedAssets?: {
    customBannerData?: string | null;
    leftLogoData?: string | null;
    rightLogoData?: string | null;
    principalSigData?: string | null;
  }
): Promise<void> {
  const pageWidth = pdf.internal.pageSize.getWidth();
  const marginX = 20;

  let y: number;
  if (cachedAssets) {
    // Fast-path cached letterhead rendering for multi-recipient batch PDFs (100+ students in < 2s)
    const startY = 12;
    const usableWidth = pageWidth - marginX * 2;
    if (letterhead.letterheadMode === 'custom_image' && cachedAssets.customBannerData) {
      const dims = await getImageNaturalSize(cachedAssets.customBannerData);
      const ratio = dims ? dims.height / dims.width : 0.19;
      const imgH = Math.min(42, Math.max(20, usableWidth * ratio));
      pdf.addImage(
        cachedAssets.customBannerData,
        detectJsPdfImageFormat(cachedAssets.customBannerData),
        marginX,
        startY,
        usableWidth,
        imgH
      );
      const dividerY = startY + imgH + 2;
      pdf.setDrawColor(15, 23, 42);
      pdf.setLineWidth(0.85);
      pdf.line(marginX, dividerY, pageWidth - marginX, dividerY);
      pdf.setLineWidth(0.25);
      pdf.line(marginX, dividerY + 1.2, pageWidth - marginX, dividerY + 1.2);
      y = dividerY + 8;
    } else {
      const lines = formatLetterheadLines(letterhead);
      const logoSize = 22;
      const textAreaLeft = cachedAssets.leftLogoData ? marginX + logoSize + 3 : marginX;
      const textAreaRight = cachedAssets.rightLogoData ? pageWidth - marginX - logoSize - 3 : pageWidth - marginX;
      const textCenterX = (textAreaLeft + textAreaRight) / 2;
      const maxTextWidth = Math.max(80, textAreaRight - textAreaLeft);

      let ly = startY + 3.5;
      if (lines.foundationLine) {
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(11);
        pdf.setTextColor(15, 23, 42);
        pdf.text(lines.foundationLine, textCenterX, ly, { align: 'center', maxWidth: maxTextWidth });
        ly += 5;
      }
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(14.5);
      pdf.setTextColor(15, 23, 42);
      pdf.text(lines.schoolLine, textCenterX, ly + 0.5, { align: 'center', maxWidth: maxTextWidth });
      ly += 5.5;
      if (lines.accreditationLine) {
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(10.5);
        pdf.setTextColor(15, 23, 42);
        pdf.text(lines.accreditationLine, textCenterX, ly, { align: 'center', maxWidth: maxTextWidth });
        ly += 4.6;
      }
      if (lines.idsLine) {
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(10.2);
        pdf.setTextColor(15, 23, 42);
        pdf.text(lines.idsLine, textCenterX, ly, { align: 'center', maxWidth: maxTextWidth });
        ly += 4.5;
      }
      if (lines.addressLine) {
        pdf.setFont('helvetica', 'italic');
        pdf.setFontSize(9);
        pdf.setTextColor(30, 41, 59);
        const wrappedAddr = pdf.splitTextToSize(lines.addressLine, maxTextWidth);
        pdf.text(wrappedAddr, textCenterX, ly, { align: 'center' });
        ly += wrappedAddr.length * 3.9;
      }
      if (lines.contactLine) {
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(9);
        pdf.setTextColor(30, 41, 59);
        pdf.text(lines.contactLine, textCenterX, ly, { align: 'center', maxWidth: maxTextWidth });
        ly += 3.8;
      }
      const blockHeight = Math.max(ly - startY, logoSize + 2);
      const logoY = startY + Math.max(0, (blockHeight - logoSize) / 2) - 1;
      if (cachedAssets.leftLogoData) {
        try {
          pdf.addImage(cachedAssets.leftLogoData, detectJsPdfImageFormat(cachedAssets.leftLogoData), marginX, logoY, logoSize, logoSize);
        } catch {
          // ignore
        }
      }
      if (cachedAssets.rightLogoData) {
        try {
          pdf.addImage(
            cachedAssets.rightLogoData,
            detectJsPdfImageFormat(cachedAssets.rightLogoData),
            pageWidth - marginX - logoSize,
            logoY,
            logoSize,
            logoSize
          );
        } catch {
          // ignore
        }
      }
      const dividerY = Math.max(ly + 1.5, startY + logoSize + 2.5);
      pdf.setDrawColor(15, 23, 42);
      pdf.setLineWidth(0.85);
      pdf.line(marginX, dividerY, pageWidth - marginX, dividerY);
      pdf.setLineWidth(0.25);
      pdf.line(marginX, dividerY + 1.2, pageWidth - marginX, dividerY + 1.2);
      y = dividerY + 8.5;
    }
  } else {
    y = await drawOfficialPdfLetterhead(pdf, letterhead, { marginX, startY: 12 });
  }

  const dateObj = letter.issuedDate
    ? new Date(`${letter.issuedDate}T00:00:00`)
    : letter.createdAt?.seconds
      ? new Date(letter.createdAt.seconds * 1000)
      : letter.date
        ? new Date(letter.date)
        : new Date();
  const formattedDate = Number.isNaN(dateObj.getTime())
    ? '-'
    : dateObj.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });

  // Letter metadata header
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10);
  pdf.setTextColor(15, 23, 42);
  pdf.text(formattedDate, pageWidth - marginX, y, { align: 'right' });

  pdf.text('Nomor', marginX, y);
  pdf.text(`: ${letter.nomor || '-'}`, marginX + 22, y);
  y += 5.5;
  pdf.text('Perihal', marginX, y);
  pdf.setFont('helvetica', 'bold');
  const wrappedTitle = pdf.splitTextToSize(`: ${letter.title || 'Surat Resmi'}`, pageWidth - marginX * 2 - 22);
  pdf.text(wrappedTitle, marginX + 22, y);
  y += Math.max(9, wrappedTitle.length * 5 + 4);

  if (letter.tujuan) {
    pdf.setFont('helvetica', 'normal');
    pdf.text('Kepada Yth.', marginX, y);
    y += 5;
    pdf.setFont('helvetica', 'bold');
    const wrappedTujuan = pdf.splitTextToSize(letter.tujuan, pageWidth - marginX * 2);
    pdf.text(wrappedTujuan, marginX, y);
    y += wrappedTujuan.length * 5;
    pdf.setFont('helvetica', 'normal');
    pdf.text('Di Tempat', marginX, y);
    y += 9;
  }

  // Content body (with automatic Indonesian Tata Naskah Dinas vertical colon alignment)
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10.5);
  pdf.setTextColor(15, 23, 42);
  const bodyUsableWidth = pageWidth - marginX * 2;
  const bodyBlocks = parseOfficialLetterBody(letter.content || '');

  for (let bIdx = 0; bIdx < bodyBlocks.length; bIdx++) {
    const block = bodyBlocks[bIdx];

    if (block.type === 'blank') {
      y += 3.2;
      continue;
    }

    if (block.type === 'kv_block') {
      // Standard Indonesian official letter tab-stop alignment (all ":" vertically aligned)
      const labelX = marginX + 8;
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(10.5);

      let maxLabelWidth = 0;
      for (const row of block.rows) {
        const w = pdf.getTextWidth(row.label);
        if (w > maxLabelWidth) maxLabelWidth = w;
      }

      const colonX = labelX + Math.min(58, Math.max(36, maxLabelWidth + 10));
      const valueX = colonX + 4.5;
      const valueMaxW = Math.max(60, pageWidth - marginX - valueX);

      // Subtle breathing room before block if previous block wasn't blank
      if (bIdx > 0 && bodyBlocks[bIdx - 1].type !== 'blank') {
        y += 1.8;
      }

      for (const row of block.rows) {
        pdf.setFont('helvetica', row.boldValue ? 'bold' : 'normal');
        const valueLines: string[] = row.value
          ? pdf.splitTextToSize(row.value, valueMaxW)
          : [''];

        const neededHeight = Math.max(1, valueLines.length) * 5.8;
        if (y + neededHeight > 268) {
          pdf.addPage();
          y = 22;
        }

        pdf.setFont('helvetica', 'normal');
        pdf.text(row.label, labelX, y);
        pdf.text(':', colonX, y);

        pdf.setFont('helvetica', row.boldValue ? 'bold' : 'normal');
        valueLines.forEach((vLine, vIdx) => {
          pdf.text(vLine, valueX, y + vIdx * 5.6);
        });
        y += Math.max(1, valueLines.length) * 5.8;
      }

      pdf.setFont('helvetica', 'normal');
      // Subtle breathing room after block if next block isn't blank
      if (bIdx < bodyBlocks.length - 1 && bodyBlocks[bIdx + 1].type !== 'blank') {
        y += 1.8;
      }
      continue;
    }

    // Normal narrative paragraph
    pdf.setFont('helvetica', block.bold ? 'bold' : 'normal');
    pdf.setFontSize(10.5);
    const paraLines: string[] = pdf.splitTextToSize(block.text, bodyUsableWidth);
    for (const line of paraLines) {
      if (y > 265) {
        pdf.addPage();
        y = 22;
      }
      pdf.text(line, marginX, y);
      y += 5.4;
    }
    pdf.setFont('helvetica', 'normal');
  }

  // Signature block
  if (y > 230) {
    pdf.addPage();
    y = 25;
  }
  y += 12;
  const sigX = pageWidth - marginX - 64;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10);
  pdf.text('Kepala Sekolah,', sigX, y);
  y += 22;

  const sigImg = cachedAssets
    ? cachedAssets.principalSigData
    : letterhead.principalSignatureUrl
      ? await fetchImageAsDataUrl(letterhead.principalSignatureUrl)
      : null;

  if (sigImg) {
    try {
      pdf.addImage(sigImg, detectJsPdfImageFormat(sigImg), sigX, y - 20, 38, 17);
    } catch {
      // ignore
    }
  }

  pdf.setFont('helvetica', 'bold');
  pdf.text(letterhead.principalName || '( ________________________ )', sigX, y);
  if (letterhead.principalNip) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    pdf.text(`NIP. ${letterhead.principalNip}`, sigX, y + 4.5);
  }
}

/**
 * Generates an official A4 PDF for a single TU outgoing letter using the school letterhead.
 */
export async function downloadOfficialLetterPdf(
  letter: {
    nomor?: string;
    title: string;
    tujuan?: string;
    content?: string;
    issuedDate?: string;
    createdAt?: any;
    date?: any;
  },
  letterhead: SchoolLetterheadInfo
): Promise<void> {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  await renderLetterPagesOnPdf(pdf, letter, letterhead);
  const safeName = (letter.title || 'surat-resmi')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .slice(0, 40);
  pdf.save(`Surat_${safeName}.pdf`);
}

/**
 * Generates ONE multi-page A4 PDF for a batch of recipients (1 official A4 letter per recipient,
 * ideal for Undangan Raport seluruh siswa, Surat Keterangan PIP massal, atau Undangan Rapat Guru).
 * Pre-fetches school logo & principal signature ONCE for ultra-fast batch generation.
 */
export async function downloadBatchOfficialLettersPdf(
  letters: Array<{
    nomor?: string;
    title: string;
    tujuan?: string;
    content?: string;
    issuedDate?: string;
    createdAt?: any;
    date?: any;
  }>,
  letterhead: SchoolLetterheadInfo,
  batchTitle?: string
): Promise<void> {
  if (!letters || letters.length === 0) return;
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const [customBannerData, leftLogoData, rightLogoData, principalSigData] = await Promise.all([
    letterhead.letterheadMode === 'custom_image' && letterhead.customLetterheadImageUrl
      ? fetchImageAsDataUrl(letterhead.customLetterheadImageUrl)
      : Promise.resolve(null),
    fetchImageAsDataUrl(letterhead.logoUrl),
    letterhead.secondaryLogoUrl ? fetchImageAsDataUrl(letterhead.secondaryLogoUrl) : Promise.resolve(null),
    letterhead.principalSignatureUrl ? fetchImageAsDataUrl(letterhead.principalSignatureUrl) : Promise.resolve(null),
  ]);

  const cachedAssets = { customBannerData, leftLogoData, rightLogoData, principalSigData };

  for (let i = 0; i < letters.length; i++) {
    if (i > 0) pdf.addPage('a4', 'portrait');
    await renderLetterPagesOnPdf(pdf, letters[i], letterhead, cachedAssets);
  }

  const safeTitle = (batchTitle || letters[0]?.title || 'Surat_Massal')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .slice(0, 42);
  pdf.save(`Surat_Massal_${safeTitle}_${letters.length}_Penerima.pdf`);
}

/**
 * Generates an official A4 PDF Career & SK Assignment Portfolio (Rekam Jejak & CV PTK)
 * combining PTK profile biodata + pasfoto + chronological SK/Surat Tugas history.
 */
export async function downloadStaffPortfolioPdf(params: {
  staff: {
    name: string;
    email?: string;
    roleLabel: string;
    nip?: string;
    nuptk?: string;
    employmentStatusLabel?: string;
    education?: string;
    specialization?: string;
    waNumber?: string;
    birthPlace?: string;
    birthDate?: string;
    address?: string;
    photoUrl?: string;
  };
  summary: {
    officialAssignmentsCount: number;
    teachingSkCount: number;
    dutyLettersCount: number;
    verifiedCertificatesCount: number;
    totalTrainingHours: number;
    yearSpanLabel: string;
  };
  records: Array<{
    issuedDate?: string;
    academicYear?: string;
    docNumber?: string;
    kindLabel: string;
    title: string;
    issuerLabel?: string;
    statusLabel: string;
    detailNote?: string;
  }>;
  letterhead: SchoolLetterheadInfo;
}): Promise<void> {
  const { staff, summary, records, letterhead } = params;
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const marginX = 18;
  const usableWidth = pageWidth - marginX * 2;

  let y = await drawOfficialPdfLetterhead(pdf, letterhead, { marginX, startY: 12 });

  // Document Title
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(12);
  pdf.setTextColor(15, 23, 42);
  pdf.text('REKAM JEJAK IDENTITAS & PENUGASAN PTK', pageWidth / 2, y, { align: 'center' });
  y += 5;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(71, 85, 105);
  pdf.text(
    `Dicetak otomatis dari Sistem EduOS • Tanggal ${new Date().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })}`,
    pageWidth / 2,
    y,
    { align: 'center' }
  );
  y += 7;

  // Identity Card + Pasfoto
  const photoData = staff.photoUrl ? await fetchImageAsDataUrl(staff.photoUrl) : null;
  const photoW = 24;
  const photoH = 32;
  const infoStartX = photoData ? marginX + photoW + 6 : marginX;
  const infoColonX = infoStartX + 36;
  const infoValX = infoColonX + 3.5;
  const infoValMaxW = pageWidth - marginX - infoValX;

  const infoStartY = y;
  if (photoData) {
    try {
      pdf.setDrawColor(203, 213, 225);
      pdf.setLineWidth(0.3);
      pdf.rect(marginX, infoStartY - 1, photoW, photoH);
      pdf.addImage(photoData, detectJsPdfImageFormat(photoData), marginX, infoStartY - 1, photoW, photoH);
    } catch {
      // ignore invalid image
    }
  }

  const bioRows: Array<[string, string]> = [
    ['Nama Lengkap', staff.name || '-'],
    ['Peran / Jabatan', staff.roleLabel || '-'],
    ['NIP / NIY', staff.nip || '-'],
    ['NUPTK', staff.nuptk || '-'],
    ['Status Kepegawaian', staff.employmentStatusLabel || '-'],
    ['Pendidikan / Bidang', [staff.education, staff.specialization].filter(Boolean).join(' • ') || '-'],
    ['Kontak / Email', [staff.waNumber, staff.email].filter(Boolean).join(' • ') || '-'],
    ['Alamat', staff.address || '-'],
  ];

  pdf.setFontSize(9.5);
  pdf.setTextColor(15, 23, 42);
  let bioY = infoStartY + 2;
  for (const [label, val] of bioRows) {
    pdf.setFont('helvetica', 'normal');
    pdf.text(label, infoStartX, bioY);
    pdf.text(':', infoColonX, bioY);
    pdf.setFont('helvetica', label === 'Nama Lengkap' ? 'bold' : 'normal');
    const wrapped = pdf.splitTextToSize(val, infoValMaxW);
    pdf.text(wrapped, infoValX, bioY);
    bioY += Math.max(1, wrapped.length) * 4.6;
  }

  y = Math.max(bioY + 4, infoStartY + photoH + 5);

  // Career Summary Strip
  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(226, 232, 240);
  pdf.roundedRect(marginX, y, usableWidth, 12, 2, 2, 'FD');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.setTextColor(30, 41, 59);
  pdf.text(
    `Total Penugasan Resmi: ${summary.officialAssignmentsCount}   |   SK Mengajar/Wali: ${summary.teachingSkCount}   |   Surat Tugas: ${summary.dutyLettersCount}   |   Sertifikat: ${summary.verifiedCertificatesCount} (${summary.totalTrainingHours} JP)   |   Rentang: ${summary.yearSpanLabel}`,
    pageWidth / 2,
    y + 7.2,
    { align: 'center' }
  );
  y += 18;

  // Section Header
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text('RIWAYAT PENUGASAN, SK RESMI & SERTIFIKASI (KRONOLOGIS)', marginX, y);
  y += 5;

  // Table Header
  const colNoW = 8;
  const colDateW = 24;
  const colDocW = 46;
  const colTitleW = usableWidth - colNoW - colDateW - colDocW - 22;
  const colStatusW = 22;

  const drawTableHeader = (currY: number) => {
    pdf.setFillColor(30, 41, 59);
    pdf.rect(marginX, currY, usableWidth, 7, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(255, 255, 255);
    let cx = marginX + 1.5;
    pdf.text('No', cx, currY + 4.8);
    cx += colNoW;
    pdf.text('Tgl / TA', cx, currY + 4.8);
    cx += colDateW;
    pdf.text('Nomor & Jenis SK', cx, currY + 4.8);
    cx += colDocW;
    pdf.text('Uraian Penugasan / Rincian', cx, currY + 4.8);
    cx += colTitleW;
    pdf.text('Status', cx, currY + 4.8);
    return currY + 7;
  };

  y = drawTableHeader(y);

  if (records.length === 0) {
    pdf.setFont('helvetica', 'italic');
    pdf.setFontSize(9);
    pdf.setTextColor(100, 116, 139);
    pdf.text('Belum ada riwayat SK atau penugasan resmi yang tercatat.', marginX + 2, y + 6);
    y += 12;
  } else {
    records.forEach((rec, idx) => {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8);
      const dateLines = pdf.splitTextToSize(`${rec.issuedDate || '-'}\n${rec.academicYear || ''}`, colDateW - 2);
      const docLines = pdf.splitTextToSize(`${rec.docNumber || '-'}\n(${rec.kindLabel})`, colDocW - 2);
      const titleText = rec.detailNote ? `${rec.title}\n${rec.detailNote}` : rec.title;
      const titleLines = pdf.splitTextToSize(titleText, colTitleW - 2);
      const statusLines = pdf.splitTextToSize(rec.statusLabel, colStatusW - 2);

      const maxLines = Math.max(dateLines.length, docLines.length, titleLines.length, statusLines.length, 1);
      const rowH = Math.max(7.5, maxLines * 3.8 + 3);

      if (y + rowH > 268) {
        pdf.addPage();
        y = 18;
        y = drawTableHeader(y);
      }

      if (idx % 2 === 1) {
        pdf.setFillColor(248, 250, 252);
        pdf.rect(marginX, y, usableWidth, rowH, 'F');
      }
      pdf.setDrawColor(226, 232, 240);
      pdf.setLineWidth(0.2);
      pdf.line(marginX, y + rowH, marginX + usableWidth, y + rowH);

      pdf.setTextColor(15, 23, 42);
      let cx = marginX + 1.5;
      pdf.text(String(idx + 1), cx, y + 4.5);
      cx += colNoW;
      pdf.text(dateLines, cx, y + 4.5);
      cx += colDateW;
      pdf.text(docLines, cx, y + 4.5);
      cx += colDocW;
      pdf.text(titleLines, cx, y + 4.5);
      cx += colTitleW;
      pdf.text(statusLines, cx, y + 4.5);

      y += rowH;
    });
  }

  // Principal Verification Signature Footer
  if (y > 235) {
    pdf.addPage();
    y = 25;
  }
  y += 12;
  const sigX = pageWidth - marginX - 64;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text('Mengetahui,', sigX, y);
  y += 4.5;
  pdf.text('Kepala Sekolah,', sigX, y);
  y += 20;

  if (letterhead.principalSignatureUrl) {
    const sigImg = await fetchImageAsDataUrl(letterhead.principalSignatureUrl);
    if (sigImg) {
      try {
        pdf.addImage(sigImg, detectJsPdfImageFormat(sigImg), sigX, y - 18, 36, 16);
      } catch {
        // ignore
      }
    }
  }

  pdf.setFont('helvetica', 'bold');
  pdf.text(letterhead.principalName || '( ________________________ )', sigX, y);
  if (letterhead.principalNip) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.text(`NIP. ${letterhead.principalNip}`, sigX, y + 4.5);
  }

  const safeName = (staff.name || 'PTK').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 36);
  pdf.save(`Rekam_Jejak_PTK_${safeName}.pdf`);
}
