import jsPDF from 'jspdf';
import type { SchoolLetterheadInfo } from '../legal/legalDocumentTypes';
import { fetchImageAsDataUrl } from '../legal/schoolLetterheadPdf';
import type { LjkSheetConfig, LjkStudentIdentity, TeacherBadgeColor } from './ljkUtils';

function hexToRgb(hex: string): [number, number, number] {
  const clean = String(hex || '#1E293B').replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) return [30, 41, 59];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function detectImageFmt(dataUrl: string): 'PNG' | 'JPEG' | 'WEBP' {
  if (dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg')) return 'JPEG';
  if (dataUrl.startsWith('data:image/webp')) return 'WEBP';
  return 'PNG';
}

/**
 * Loads a student's photo URL and cover-crops it cleanly to 3:4 portrait JPEG data URL
 * so jsPDF always renders crisp, unstretched pasfoto regardless of original aspect ratio or WebP/PNG format.
 */
async function loadCoverCroppedPasfoto(url?: string): Promise<string | null> {
  if (!url) return null;
  const rawDataUrl = await fetchImageAsDataUrl(url);
  const srcToLoad = rawDataUrl || url;

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return rawDataUrl;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const targetW = 240;
        const targetH = 320; // exact 3:4 portrait pasfoto
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);

        const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
        const boxRatio = targetW / targetH;
        let sx = 0;
        let sy = 0;
        let sw = img.naturalWidth;
        let sh = img.naturalHeight;

        if (imgRatio > boxRatio) {
          sw = img.naturalHeight * boxRatio;
          sx = (img.naturalWidth - sw) / 2;
        } else {
          sh = img.naturalWidth / boxRatio;
          // Bias slightly upward (20%) so student's head/face stays centered in 3x4 frame
          sy = Math.max(0, (img.naturalHeight - sh) * 0.2);
        }

        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
        resolve(canvas.toDataURL('image/jpeg', 0.9));
      } catch {
        resolve(rawDataUrl);
      }
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = srcToLoad;
  });
}

function drawTeacherCodeBadgeCircle(
  pdf: jsPDF,
  cx: number,
  cy: number,
  radius: number,
  combinedCode: string,
  badgeColor: TeacherBadgeColor
) {
  const [br, bg, bb] = hexToRgb(badgeColor.bgHex);
  const [er, eg, eb] = hexToRgb(badgeColor.borderHex);
  const [tr, tg, tb] = hexToRgb(badgeColor.textHex);

  // Compact, crisp colored circle with outer contrast ring (clear in color AND B&W photocopy)
  pdf.setFillColor(br, bg, bb);
  pdf.setDrawColor(er, eg, eb);
  pdf.setLineWidth(0.6);
  pdf.circle(cx, cy, radius, 'FD');

  pdf.setDrawColor(tr, tg, tb);
  pdf.setLineWidth(0.18);
  pdf.circle(cx, cy, radius - 0.85, 'S');

  pdf.setTextColor(tr, tg, tb);
  pdf.setFont('helvetica', 'bold');
  const fontSize = combinedCode.length <= 2 ? 9.5 : combinedCode.length === 3 ? 8.2 : 7.0;
  pdf.setFontSize(fontSize);
  pdf.text(combinedCode, cx, cy + fontSize * 0.13, { align: 'center' });

  pdf.setTextColor(15, 23, 42);
}

function drawContinuationPageHeader(
  pdf: jsPDF,
  cfg: LjkSheetConfig,
  student: LjkStudentIdentity | null,
  pageW: number,
  marginX: number
): number {
  const topY = 10;
  // Compact matching colored teacher circle badge at top-right so Page 2 never gets mixed up
  drawTeacherCodeBadgeCircle(pdf, pageW - marginX - 5.5, topY + 5.5, 5.2, cfg.combinedCode, cfg.badgeColor);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text(`${cfg.examTitle || 'LEMBAR JAWABAN'} — LANJUTAN URAIAN / ESAI`, marginX, topY + 4.2);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.2);
  pdf.setTextColor(51, 65, 85);
  const studentTag = student
    ? `Nama: ${student.name}   |   Kelas: ${student.className || '-'}   |   NISN: ${student.nisn || student.nis || '-'}`
    : 'Nama: ____________________________________   |   Kelas: ____________';
  pdf.text(`${cfg.subject || '-'}  •  ${studentTag}`, marginX, topY + 9);

  pdf.setDrawColor(15, 23, 42);
  pdf.setLineWidth(0.5);
  pdf.line(marginX, topY + 12.2, pageW - marginX, topY + 12.2);
  return topY + 16;
}

function renderSingleLjkSheet(
  pdf: jsPDF,
  cfg: LjkSheetConfig,
  letterhead: SchoolLetterheadInfo,
  student: LjkStudentIdentity | null,
  logoData: string | null,
  studentPhotoData: string | null
) {
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const marginX = 13;
  const usableW = pageW - marginX * 2;
  const bottomLimit = pageH - 12;

  // === TOP HEADER BAR ===
  const topY = 9.5;
  const badgeRadius = 5.8; // Compact & sleek 11.6mm diameter circle badge!
  const badgeCx = pageW - marginX - badgeRadius;
  const badgeCy = topY + 8.0;

  // School Logo (left)
  const logoSize = 14.5;
  if (logoData) {
    try {
      pdf.addImage(logoData, detectImageFmt(logoData), marginX, topY + 0.6, logoSize, logoSize);
    } catch {
      // ignore invalid logo
    }
  }

  // Center school & exam title
  const titleLeft = logoData ? marginX + logoSize + 3 : marginX;
  const titleRight = badgeCx - badgeRadius - 4;
  const titleCenterX = (titleLeft + titleRight) / 2;
  const titleMaxW = Math.max(70, titleRight - titleLeft);

  pdf.setTextColor(15, 23, 42);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text((letterhead.schoolName || 'SEKOLAH').toUpperCase(), titleCenterX, topY + 4.8, {
    align: 'center',
    maxWidth: titleMaxW,
  });

  pdf.setFontSize(9.8);
  pdf.text((cfg.examTitle || 'LEMBAR JAWABAN UJIAN').toUpperCase(), titleCenterX, topY + 9.8, {
    align: 'center',
    maxWidth: titleMaxW,
  });

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.2);
  pdf.setTextColor(51, 65, 85);
  const dateLabel = cfg.examDate
    ? new Date(`${cfg.examDate}T00:00:00`).toLocaleDateString('id-ID', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : 'Tanggal: ____________________';
  pdf.text(`${cfg.subject || '-'}  •  ${dateLabel}`, titleCenterX, topY + 14.4, {
    align: 'center',
    maxWidth: titleMaxW,
  });

  // Compact Top-Right Colored Teacher+Subject Circle Badge
  drawTeacherCodeBadgeCircle(pdf, badgeCx, badgeCy, badgeRadius, cfg.combinedCode, cfg.badgeColor);

  // Double horizontal header rule
  let y = topY + 17.5;
  pdf.setDrawColor(15, 23, 42);
  pdf.setLineWidth(0.7);
  pdf.line(marginX, y, pageW - marginX, y);
  pdf.setLineWidth(0.2);
  pdf.line(marginX, y + 1.1, pageW - marginX, y + 1.1);
  y += 3.8;

  // === STUDENT IDENTITY & PASFOTO 3x4 BOX ===
  const showPhotoBox = Boolean(cfg.includePhoto);
  const photoW = 16.5;
  const photoH = 22.0; // exact 3:4 pasfoto ratio
  const boxH = showPhotoBox ? 26.5 : 23.5;

  pdf.setDrawColor(100, 116, 139);
  pdf.setLineWidth(0.35);
  pdf.setFillColor(248, 250, 252);
  pdf.roundedRect(marginX, y, usableW, boxH, 1.5, 1.5, 'FD');

  // Place Pasfoto neatly on the LEFT side of the Identity Box (like official exam cards!)
  const photoBoxX = marginX + 2.5;
  const photoBoxY = y + (boxH - photoH) / 2;

  if (showPhotoBox) {
    pdf.setFillColor(255, 255, 255);
    pdf.setDrawColor(148, 163, 184);
    pdf.setLineWidth(0.35);
    pdf.rect(photoBoxX, photoBoxY, photoW, photoH, 'FD');
    if (studentPhotoData) {
      try {
        pdf.addImage(
          studentPhotoData,
          detectImageFmt(studentPhotoData),
          photoBoxX + 0.35,
          photoBoxY + 0.35,
          photoW - 0.7,
          photoH - 0.7
        );
      } catch {
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(6.2);
        pdf.setTextColor(148, 163, 184);
        pdf.text('PASFOTO', photoBoxX + photoW / 2, photoBoxY + photoH / 2 + 1, { align: 'center' });
      }
    } else {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.2);
      pdf.setTextColor(148, 163, 184);
      pdf.text('PASFOTO', photoBoxX + photoW / 2, photoBoxY + photoH / 2 - 0.8, { align: 'center' });
      pdf.text('3 x 4', photoBoxX + photoW / 2, photoBoxY + photoH / 2 + 2.5, { align: 'center' });
    }
  }

  // Two-column identity metadata with generous colon spacing (no text collision!)
  const col1X = showPhotoBox ? photoBoxX + photoW + 4 : marginX + 3.5;
  const idRightLimit = pageW - marginX - 3;
  const idUsableW = idRightLimit - col1X;
  const col2X = col1X + idUsableW * 0.56;

  pdf.setTextColor(15, 23, 42);
  pdf.setFontSize(8.3);
  const rowStep = showPhotoBox ? 5.6 : 5.2;
  let ry = y + 5.2;

  const leftColonOffset = 23.5;
  const rightColonOffset = 22.0;

  const drawIdField = (
    x: number,
    yPos: number,
    label: string,
    val: string | null,
    colonOffset: number,
    maxW: number,
    boldVal = false
  ) => {
    pdf.setFont('helvetica', 'normal');
    pdf.text(label, x, yPos);
    pdf.text(':', x + colonOffset, yPos);
    if (val) {
      pdf.setFont('helvetica', boldVal ? 'bold' : 'normal');
      const clipped = pdf.splitTextToSize(val, Math.max(20, maxW))[0] || val;
      pdf.text(clipped, x + colonOffset + 2.5, yPos);
    } else {
      pdf.setDrawColor(148, 163, 184);
      pdf.setLineWidth(0.2);
      pdf.line(x + colonOffset + 2.5, yPos + 0.6, x + colonOffset + Math.max(24, maxW), yPos + 0.6);
    }
  };

  const leftValW = col2X - col1X - leftColonOffset - 5;
  const rightValW = idRightLimit - col2X - rightColonOffset - 3;

  drawIdField(col1X, ry, 'Nama Siswa', student?.name || null, leftColonOffset, leftValW, true);
  drawIdField(col2X, ry, 'Kelas', student?.className || null, rightColonOffset, rightValW, true);
  ry += rowStep;

  drawIdField(
    col1X,
    ry,
    'NISN / No. Pes',
    student ? student.examNumber || student.nisn || student.nis || '-' : null,
    leftColonOffset,
    leftValW
  );
  drawIdField(col2X, ry, 'Mata Pelajaran', cfg.subject || '-', rightColonOffset, rightValW);
  ry += rowStep;

  drawIdField(col1X, ry, 'Guru Pengampu', cfg.teacherName || '-', leftColonOffset, leftValW);
  drawIdField(col2X, ry, 'Kode LJK', `${cfg.combinedCode} (${cfg.badgeColor.name})`, rightColonOffset, rightValW, true);
  ry += rowStep;

  // Signature + Score Box row
  pdf.setFont('helvetica', 'normal');
  pdf.text('Tanda Tangan', col1X, ry);
  pdf.text(':', col1X + leftColonOffset, ry);
  pdf.setDrawColor(148, 163, 184);
  pdf.setLineWidth(0.2);
  pdf.line(col1X + leftColonOffset + 2.5, ry + 0.6, col1X + leftColonOffset + Math.min(36, leftValW), ry + 0.6);

  pdf.setFont('helvetica', 'bold');
  pdf.text('Nilai', col2X, ry);
  pdf.text(':', col2X + rightColonOffset, ry);
  pdf.setDrawColor(15, 23, 42);
  pdf.setLineWidth(0.35);
  pdf.setFillColor(255, 255, 255);
  pdf.rect(col2X + rightColonOffset + 2.5, ry - 3.6, 18, 5.0, 'FD');

  y += boxH + 4.2;

  let sectionNumber = 1;
  const romanNumerals = ['I', 'II', 'III', 'IV', 'V', 'VI'];

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > bottomLimit) {
      pdf.addPage([pageW, pageH], 'portrait');
      y = drawContinuationPageHeader(pdf, cfg, student, pageW, marginX);
    }
  };

  const drawSectionHeading = (title: string, instruction?: string) => {
    ensureSpace(12);
    const roman = romanNumerals[sectionNumber - 1] || String(sectionNumber);
    sectionNumber++;
    pdf.setFillColor(241, 245, 249);
    pdf.setDrawColor(203, 213, 225);
    pdf.setLineWidth(0.25);
    pdf.rect(marginX, y, usableW, 5.8, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.5);
    pdf.setTextColor(15, 23, 42);
    pdf.text(`${roman}. ${title}`, marginX + 2.2, y + 4);
    if (instruction) {
      pdf.setFont('helvetica', 'italic');
      pdf.setFontSize(7.2);
      pdf.setTextColor(71, 85, 105);
      pdf.text(instruction, pageW - marginX - 2, y + 4, { align: 'right' });
    }
    pdf.setTextColor(15, 23, 42);
    y += 8.0;
  };

  // === SECTION: PILIHAN GANDA ===
  const pgCount = Math.max(0, Math.min(60, Math.floor(Number(cfg.pgCount) || 0)));
  if (pgCount > 0) {
    const letters = cfg.pgOptions === 'A-D' ? ['A', 'B', 'C', 'D'] : ['A', 'B', 'C', 'D', 'E'];
    drawSectionHeading(
      `PILIHAN GANDA (${pgCount} Soal)`,
      'Silang (X) atau hitamkan bulatan jawaban yang benar'
    );

    const cols = pgCount <= 10 ? 2 : pgCount <= 30 ? 3 : 4;
    const rowsPerCol = Math.ceil(pgCount / cols);
    const colW = usableW / cols;
    const rowH = 5.8;
    const blockH = rowsPerCol * rowH + 2;
    ensureSpace(blockH);

    const startY = y;
    const bubbleR = 2.05;
    const bubbleGap = letters.length === 5 ? 6.1 : 7.0;

    for (let i = 0; i < pgCount; i++) {
      const colIdx = Math.floor(i / rowsPerCol);
      const rowIdx = i % rowsPerCol;
      const cellX = marginX + colIdx * colW;
      const cellY = startY + rowIdx * rowH;

      if (rowIdx % 2 === 1) {
        pdf.setFillColor(248, 250, 252);
        pdf.rect(cellX + 0.5, cellY - 3.2, colW - 2.5, rowH - 0.5, 'F');
      }

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8);
      pdf.setTextColor(15, 23, 42);
      pdf.text(`${String(i + 1).padStart(2, '0')}.`, cellX + 1.5, cellY + 0.6);

      const firstBubbleX = cellX + 10.2;
      letters.forEach((ltr, lIdx) => {
        const bx = firstBubbleX + lIdx * bubbleGap;
        const by = cellY - 0.35;
        pdf.setDrawColor(51, 65, 85);
        pdf.setLineWidth(0.32);
        pdf.circle(bx, by, bubbleR, 'S');
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(6.8);
        pdf.text(ltr, bx, by + 0.85, { align: 'center' });
      });
    }

    y = startY + rowsPerCol * rowH + 3.5;
  }

  // === SECTION: BENAR / SALAH ===
  const bsCount = Math.max(0, Math.min(30, Math.floor(Number(cfg.bsCount) || 0)));
  if (bsCount > 0) {
    drawSectionHeading(
      `BENAR / SALAH (${bsCount} Soal)`,
      'Lingkari atau silang B (Benar) / S (Salah)'
    );
    const cols = bsCount <= 6 ? 2 : 3;
    const rowsPerCol = Math.ceil(bsCount / cols);
    const colW = usableW / cols;
    const rowH = 6.2;
    ensureSpace(rowsPerCol * rowH + 2);

    const startY = y;
    for (let i = 0; i < bsCount; i++) {
      const colIdx = Math.floor(i / rowsPerCol);
      const rowIdx = i % rowsPerCol;
      const cellX = marginX + colIdx * colW;
      const cellY = startY + rowIdx * rowH;

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8);
      pdf.text(`${String(i + 1).padStart(2, '0')}.`, cellX + 2, cellY + 0.6);

      ['B', 'S'].forEach((ltr, lIdx) => {
        const bx = cellX + 13 + lIdx * 11;
        const by = cellY - 0.4;
        pdf.setDrawColor(51, 65, 85);
        pdf.setLineWidth(0.35);
        pdf.circle(bx, by, 2.3, 'S');
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(7.2);
        pdf.text(ltr, bx, by + 0.9, { align: 'center' });
      });
    }
    y = startY + rowsPerCol * rowH + 3.5;
  }

  // === SECTION: PILIHAN GANDA KOMPLEKS ===
  const pgkCount = Math.max(0, Math.min(30, Math.floor(Number(cfg.pgKompleksCount) || 0)));
  if (pgkCount > 0) {
    const letters = cfg.pgOptions === 'A-D' ? ['A', 'B', 'C', 'D'] : ['A', 'B', 'C', 'D', 'E'];
    drawSectionHeading(
      `PILIHAN GANDA KOMPLEKS (${pgkCount} Soal)`,
      'Beri tanda centang (✓) pada lebih dari satu kotak jawaban benar'
    );
    const cols = pgkCount <= 10 ? 2 : 3;
    const rowsPerCol = Math.ceil(pgkCount / cols);
    const colW = usableW / cols;
    const rowH = 6.2;
    ensureSpace(rowsPerCol * rowH + 2);

    const startY = y;
    const boxSize = 4.0;
    const gap = letters.length === 5 ? 8.2 : 9.5;
    for (let i = 0; i < pgkCount; i++) {
      const colIdx = Math.floor(i / rowsPerCol);
      const rowIdx = i % rowsPerCol;
      const cellX = marginX + colIdx * colW;
      const cellY = startY + rowIdx * rowH;

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8);
      pdf.text(`${String(i + 1).padStart(2, '0')}.`, cellX + 1.5, cellY + 0.6);

      letters.forEach((ltr, lIdx) => {
        const bx = cellX + 9.5 + lIdx * gap;
        const by = cellY - 2.6;
        pdf.setDrawColor(51, 65, 85);
        pdf.setLineWidth(0.32);
        pdf.rect(bx, by, boxSize, boxSize, 'S');
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(6.8);
        pdf.text(ltr, bx + boxSize / 2, by + 2.8, { align: 'center' });
      });
    }
    y = startY + rowsPerCol * rowH + 3.5;
  }

  // === SECTION: MENJODOHKAN ===
  const matchCount = Math.max(0, Math.min(20, Math.floor(Number(cfg.menjodohkanCount) || 0)));
  if (matchCount > 0) {
    drawSectionHeading(
      `MENJODOHKAN (${matchCount} Soal)`,
      'Tuliskan huruf/kode pasangan jawaban di dalam kotak'
    );
    const cols = matchCount <= 6 ? 2 : 4;
    const rowsPerCol = Math.ceil(matchCount / cols);
    const colW = usableW / cols;
    const rowH = 7.2;
    ensureSpace(rowsPerCol * rowH + 2);

    const startY = y;
    for (let i = 0; i < matchCount; i++) {
      const colIdx = Math.floor(i / rowsPerCol);
      const rowIdx = i % rowsPerCol;
      const cellX = marginX + colIdx * colW;
      const cellY = startY + rowIdx * rowH;

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.2);
      pdf.text(`${String(i + 1).padStart(2, '0')}.`, cellX + 2, cellY + 1);
      pdf.setDrawColor(71, 85, 105);
      pdf.setLineWidth(0.32);
      pdf.rect(cellX + 10, cellY - 3.2, colW - 15, 5.4, 'S');
    }
    y = startY + rowsPerCol * rowH + 3.5;
  }

  // === SECTION: ISIAN SINGKAT ===
  const isianCount = Math.max(0, Math.min(20, Math.floor(Number(cfg.isianCount) || 0)));
  if (isianCount > 0) {
    drawSectionHeading(`ISIAN SINGKAT (${isianCount} Soal)`, 'Tulis jawaban singkat dan jelas');
    const cols = isianCount <= 5 ? 1 : 2;
    const rowsPerCol = Math.ceil(isianCount / cols);
    const colW = usableW / cols;
    const rowH = 7.5;
    ensureSpace(rowsPerCol * rowH + 2);

    const startY = y;
    for (let i = 0; i < isianCount; i++) {
      const colIdx = Math.floor(i / rowsPerCol);
      const rowIdx = i % rowsPerCol;
      const cellX = marginX + colIdx * colW;
      const cellY = startY + rowIdx * rowH;

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.2);
      pdf.text(`${String(i + 1).padStart(2, '0')}.`, cellX + 1.5, cellY + 0.5);
      pdf.setDrawColor(148, 163, 184);
      pdf.setLineWidth(0.25);
      pdf.line(cellX + 9, cellY + 1.2, cellX + colW - 4, cellY + 1.2);
    }
    y = startY + rowsPerCol * rowH + 3.5;
  }

  // === SECTION: URAIAN / ESAI ===
  const essayCount = Math.max(0, Math.min(15, Math.floor(Number(cfg.essayCount) || 0)));
  if (essayCount > 0) {
    const essayStyle = cfg.essayLayoutStyle || 'two_col_blank';

    if (essayStyle === 'two_col_blank' || essayStyle === 'full_blank') {
      // Modern Open Canvas for MIPA (Math/Physics/Chemistry/Biology formulas, sketches, derivations!)
      // If remaining vertical space on Page 1 is too narrow (< 45mm), start cleanly on Page 2
      if (bottomLimit - y < 45) {
        pdf.addPage([pageW, pageH], 'portrait');
        y = drawContinuationPageHeader(pdf, cfg, student, pageW, marginX);
      }

      drawSectionHeading(
        `URAIAN / ESAI (${essayCount} Soal)`,
        'Tuliskan nomor soal dan langkah penyelesaian dengan rapi di ruang kosong berikut'
      );

      const drawBlankEssayCanvas = (startCanvasY: number, endCanvasY: number) => {
        const canvasH = Math.max(30, endCanvasY - startCanvasY);
        // Subtle clean outer frame
        pdf.setDrawColor(203, 213, 225);
        pdf.setLineWidth(0.28);
        pdf.rect(marginX, startCanvasY, usableW, canvasH, 'S');

        if (essayStyle === 'two_col_blank') {
          // Crisp solid vertical center divider (matching user's Image 2 MIPA layout!)
          const centerX = marginX + usableW / 2;
          pdf.setDrawColor(51, 65, 85);
          pdf.setLineWidth(0.45);
          pdf.line(centerX, startCanvasY, centerX, startCanvasY + canvasH);
        }
      };

      drawBlankEssayCanvas(y - 1.2, bottomLimit);
      y = bottomLimit;

      // Optional extra full blank page on back for long Math/Physics/Chemistry derivations
      if (cfg.essayExtraFullPage) {
        pdf.addPage([pageW, pageH], 'portrait');
        const nextY = drawContinuationPageHeader(pdf, cfg, student, pageW, marginX);
        drawBlankEssayCanvas(nextY, bottomLimit);
      }
    } else {
      // Classic lined mode (for Bahasa / IPS / text-heavy essays)
      const linesPerQ = Math.max(2, Math.min(10, Math.floor(Number(cfg.essayLinesPerQuestion) || 4)));
      drawSectionHeading(`URAIAN / ESAI (${essayCount} Soal)`, 'Jawablah secara lengkap dan rapi');
      const lineGap = 6.2;

      for (let q = 0; q < essayCount; q++) {
        const needed = linesPerQ * lineGap + 3.5;
        ensureSpace(needed);

        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(8.5);
        pdf.setTextColor(15, 23, 42);
        pdf.text(`${q + 1}.`, marginX + 1.5, y + 0.5);

        pdf.setDrawColor(148, 163, 184);
        pdf.setLineWidth(0.22);
        for (let ln = 0; ln < linesPerQ; ln++) {
          const lineY = y + ln * lineGap + 1.3;
          const lineStartX = ln === 0 ? marginX + 8 : marginX + 2;
          pdf.line(lineStartX, lineY, pageW - marginX, lineY);
        }
        y += linesPerQ * lineGap + 3.2;
      }
    }
  }
}

async function fetchPhotosBatched(
  students: LjkStudentIdentity[],
  includePhoto: boolean
): Promise<Map<string, string | null>> {
  const map = new Map<string, string | null>();
  if (!includePhoto || students.length === 0) return map;

  const batchSize = 6;
  for (let i = 0; i < students.length; i += batchSize) {
    const slice = students.slice(i, i + batchSize);
    const results = await Promise.all(
      slice.map(async (s) => ({
        uid: s.uid,
        dataUrl: s.photoUrl ? await loadCoverCroppedPasfoto(s.photoUrl) : null,
      }))
    );
    results.forEach((r) => map.set(r.uid, r.dataUrl));
  }
  return map;
}

/**
 * Generates and downloads an official LJK PDF (A4 or F4):
 * - Compact top-right colored circle with Curriculum Teacher+Subject Code (color strictly by teacher!)
 * - Supports Blank Master mode (1 sheet) OR Personalized mode (1+ page per student with auto identity + 3x4 cover-cropped photo!)
 * - Supports 3 Essay styles: 2-Column Blank MIPA (vertical center divider), Full Blank, and Classic Lined!
 */
export async function downloadLjkPdf(params: {
  config: LjkSheetConfig;
  letterhead: SchoolLetterheadInfo;
  students?: LjkStudentIdentity[];
  forceBlankMaster?: boolean;
}): Promise<void> {
  const { config, letterhead, students = [], forceBlankMaster = false } = params;
  const dims: [number, number] = config.paperSize === 'f4' ? [215, 330] : [210, 297];
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: dims });

  const logoData = letterhead.logoUrl ? await fetchImageAsDataUrl(letterhead.logoUrl) : null;

  const isPersonalized = !forceBlankMaster && config.identityMode === 'personalized' && students.length > 0;
  const sheetQueue: Array<LjkStudentIdentity | null> = [];

  if (isPersonalized) {
    students.forEach((s) => sheetQueue.push(s));
    const spares = Math.max(0, Math.min(20, Math.floor(Number(config.extraBlankCopies) || 0)));
    for (let i = 0; i < spares; i++) {
      sheetQueue.push(null);
    }
  } else {
    sheetQueue.push(null);
  }

  const photoMap = isPersonalized
    ? await fetchPhotosBatched(students, config.includePhoto)
    : new Map<string, string | null>();

  sheetQueue.forEach((student, idx) => {
    if (idx > 0) {
      pdf.addPage(dims, 'portrait');
    }
    const photoData = student ? photoMap.get(student.uid) || null : null;
    renderSingleLjkSheet(pdf, config, letterhead, student, logoData, photoData);
  });

  const safeSubject = (config.subject || 'LJK').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 28);
  const modeTag = isPersonalized ? `${students.length}_Siswa` : 'Master_Kosong';
  pdf.save(`LJK_${config.combinedCode}_${safeSubject}_${modeTag}.pdf`);
}
