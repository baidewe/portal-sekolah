import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QRCodeSVG } from 'qrcode.react';
import jsPDF from 'jspdf';

// Standard ISO/IEC 7810 ID-1 (CR80 — PVC Student ID / KTP / ATM)
export const CARD_WIDTH_MM = 85.6;
export const CARD_HEIGHT_MM = 53.98;
export const CARD_WIDTH_PX = 1011; // 300 DPI
export const CARD_HEIGHT_PX = 638; // 300 DPI

export interface StudentCardData {
  uid: string;
  name: string;
  nis?: string;
  nisn?: string;
  className?: string;
  address?: string;
  photoUrl?: string;
}

export interface StudentCardTemplateConfig {
  tenantId: string;
  mode: 'default' | 'custom_image';
  frontTemplateUrl?: string;
  backTemplateUrl?: string;
  showHeaderOverlay: boolean;
  primaryColor: string;
  accentColor: string;
  textColor: string;
  mutedTextColor: string;
  headerTitle: string;
  schoolName: string;
  schoolSubtitle: string;
  schoolLogoUrl?: string;
  principalName: string;
  validUntil: string;
  backRules: string[];
  showQr: boolean;
  showAddress: boolean;
  showClass: boolean;
  showValidUntil: boolean;
  // Layout coordinates in % of CR80 width/height
  photoBox: { x: number; y: number; w: number; h: number };
  textBlock: { x: number; y: number; w: number };
  qrBox: { x: number; y: number; size: number };
  updatedAt?: number;
  updatedBy?: string;
}

export const DEFAULT_CARD_RULES = [
  'Kartu ini berlaku sebagai identitas resmi peserta didik selama aktif menempuh pendidikan di sekolah.',
  'Wajib dibawa saat mengikuti kegiatan belajar mengajar, ujian, perpustakaan, dan kegiatan resmi sekolah.',
  'Kode QR pada kartu digunakan untuk presensi kehadiran dan layanan digital sekolah.',
  'Jika menemukan kartu ini, mohon mengembalikannya ke Tata Usaha sekolah.',
];

export function createDefaultStudentCardConfig(params: {
  tenantId: string;
  schoolName?: string;
  schoolSubtitle?: string;
  schoolLogoUrl?: string;
  principalName?: string;
}): StudentCardTemplateConfig {
  return {
    tenantId: params.tenantId,
    mode: 'default',
    frontTemplateUrl: '',
    backTemplateUrl: '',
    showHeaderOverlay: true,
    primaryColor: '#1e3a8a',
    accentColor: '#f59e0b',
    textColor: '#0f172a',
    mutedTextColor: '#475569',
    headerTitle: 'KARTU TANDA PELAJAR',
    schoolName: params.schoolName || 'PORTAL SEKOLAH',
    schoolSubtitle: params.schoolSubtitle || 'Identitas Resmi Peserta Didik',
    schoolLogoUrl: params.schoolLogoUrl || '',
    principalName: params.principalName || 'Kepala Sekolah',
    validUntil: 'Selama Menjadi Siswa',
    backRules: DEFAULT_CARD_RULES,
    showQr: true,
    showAddress: true,
    showClass: true,
    showValidUntil: true,
    photoBox: { x: 5.5, y: 31, w: 20.5, h: 44 },
    textBlock: { x: 29, y: 31, w: 47 },
    qrBox: { x: 78.5, y: 33, size: 17 },
  };
}

function loadImageSafe(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function renderQrImage(value: string, sizePx: number): Promise<HTMLImageElement | null> {
  try {
    const svgString = renderToStaticMarkup(
      React.createElement(QRCodeSVG, {
        value: value || 'STUDENT-ID',
        size: sizePx,
        level: 'M',
        bgColor: '#ffffff',
        fgColor: '#0f172a',
        includeMargin: false,
      })
    );
    const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgString)}`;
    return await loadImageSafe(dataUrl);
  } catch {
    return null;
  }
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number
) {
  const imgRatio = img.width / img.height;
  const boxRatio = dw / dh;
  let sx = 0;
  let sy = 0;
  let sw = img.width;
  let sh = img.height;

  if (imgRatio > boxRatio) {
    sw = img.height * boxRatio;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / boxRatio;
    sy = (img.height - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return ['-'];

  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const test = `${current} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        // Pack remainder into last line with ellipsis if needed
        const rest = words.slice(i).join(' ');
        let clipped = rest;
        while (ctx.measureText(clipped).width > maxWidth && clipped.length > 3) {
          clipped = `${clipped.slice(0, -4).trim()}...`;
        }
        lines.push(clipped);
        return lines;
      }
    }
  }
  lines.push(current);
  return lines.slice(0, maxLines);
}

export async function renderStudentCardFrontCanvas(
  student: StudentCardData,
  config: StudentCardTemplateConfig
): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH_PX;
  canvas.height = CARD_HEIGHT_PX;
  const ctx = canvas.getContext('2d')!;

  const W = CARD_WIDTH_PX;
  const H = CARD_HEIGHT_PX;

  // 1. Base background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  const hasCustomFront = config.mode === 'custom_image' && Boolean(config.frontTemplateUrl);
  if (hasCustomFront && config.frontTemplateUrl) {
    const bgImg = await loadImageSafe(config.frontTemplateUrl);
    if (bgImg) {
      drawCoverImage(ctx, bgImg, 0, 0, W, H);
    }
  } else {
    // Elegant default CR80 card background
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, W, H);

    // Subtle decorative watermark circles
    ctx.save();
    ctx.globalAlpha = 0.06;
    ctx.fillStyle = config.primaryColor;
    ctx.beginPath();
    ctx.arc(W * 0.9, H * 0.88, 220, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(W * 0.12, H * 0.95, 140, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Bottom official accent bar
    ctx.fillStyle = config.primaryColor;
    ctx.fillRect(0, H - 24, W, 24);
    ctx.fillStyle = config.accentColor;
    ctx.fillRect(0, H - 30, W * 0.38, 6);
  }

  // 2. School Header Banner (always on default mode, optional on custom uploaded template)
  if (!hasCustomFront || config.showHeaderOverlay) {
    const headerH = 152;
    const grad = ctx.createLinearGradient(0, 0, W, headerH);
    grad.addColorStop(0, config.primaryColor);
    grad.addColorStop(1, '#0f172a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, headerH);

    // Accent strip under header
    ctx.fillStyle = config.accentColor;
    ctx.fillRect(0, headerH, W, 8);

    // School Logo
    const logoSize = 98;
    const logoX = 48;
    const logoY = 26;
    ctx.save();
    drawRoundedRectPath(ctx, logoX, logoY, logoSize, logoSize, 16);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.fill();
    ctx.clip();
    const logoImg = config.schoolLogoUrl ? await loadImageSafe(config.schoolLogoUrl) : null;
    if (logoImg) {
      drawCoverImage(ctx, logoImg, logoX + 6, logoY + 6, logoSize - 12, logoSize - 12);
    } else {
      ctx.fillStyle = config.primaryColor;
      ctx.font = 'bold 44px system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((config.schoolName || 'S').charAt(0).toUpperCase(), logoX + logoSize / 2, logoY + logoSize / 2 + 2);
    }
    ctx.restore();

    // Header Texts
    const titleX = logoX + logoSize + 28;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = config.accentColor;
    ctx.font = 'bold 20px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText((config.headerTitle || 'KARTU TANDA PELAJAR').toUpperCase(), titleX, 24);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 31px system-ui, -apple-system, Segoe UI, sans-serif';
    const schoolLines = wrapTextLines(ctx, (config.schoolName || 'SEKOLAH').toUpperCase(), W - titleX - 36, 1);
    ctx.fillText(schoolLines[0], titleX, 54);

    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '500 18px system-ui, -apple-system, Segoe UI, sans-serif';
    const subLines = wrapTextLines(ctx, config.schoolSubtitle || '', W - titleX - 36, 1);
    ctx.fillText(subLines[0], titleX, 98);
  }

  // 3. Student 3x4 Photo Frame
  const px = (config.photoBox.x / 100) * W;
  const py = (config.photoBox.y / 100) * H;
  const pw = (config.photoBox.w / 100) * W;
  const ph = (config.photoBox.h / 100) * H;

  ctx.save();
  drawRoundedRectPath(ctx, px, py, pw, ph, 14);
  ctx.fillStyle = '#e2e8f0';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = config.primaryColor;
  ctx.stroke();
  ctx.clip();

  const photoImg = student.photoUrl ? await loadImageSafe(student.photoUrl) : null;
  if (photoImg) {
    drawCoverImage(ctx, photoImg, px, py, pw, ph);
  } else {
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(px, py, pw, ph);
    ctx.fillStyle = '#475569';
    ctx.font = 'bold 72px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const initials = (student.name || 'S')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase() || '')
      .join('');
    ctx.fillText(initials || 'S', px + pw / 2, py + ph / 2);
  }
  ctx.restore();

  // 4. Student Identity Text Block
  const tx = (config.textBlock.x / 100) * W;
  let ty = (config.textBlock.y / 100) * H;
  const tw = (config.textBlock.w / 100) * W;

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  // Full Name (auto wrap up to 2 lines)
  ctx.fillStyle = config.textColor;
  ctx.font = 'bold 31px system-ui, -apple-system, Segoe UI, sans-serif';
  const nameLines = wrapTextLines(ctx, (student.name || 'NAMA SISWA').toUpperCase(), tw, 2);
  for (const line of nameLines) {
    ctx.fillText(line, tx, ty);
    ty += 37;
  }

  // Accent divider
  ctx.fillStyle = config.accentColor;
  ctx.fillRect(tx, ty + 2, Math.min(110, tw * 0.4), 5);
  ty += 18;

  const drawFieldRow = (label: string, val: string, maxLines = 1) => {
    ctx.fillStyle = config.mutedTextColor;
    ctx.font = 'bold 17px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText(label, tx, ty);
    ctx.fillStyle = config.textColor;
    ctx.font = '600 20px system-ui, -apple-system, Segoe UI, sans-serif';
    const valX = tx + 118;
    const valW = Math.max(100, tw - 118);
    const lines = wrapTextLines(ctx, val || '-', valW, maxLines);
    lines.forEach((ln, idx) => {
      ctx.fillText(idx === 0 ? `: ${ln}` : `  ${ln}`, valX, ty - 2 + idx * 24);
    });
    ty += lines.length * 24 + 10;
  };

  const nisCombined = [student.nis, student.nisn].filter(Boolean).join(' / ') || '-';
  drawFieldRow('NIS / NISN', nisCombined, 1);

  if (config.showClass) {
    drawFieldRow('Kelas', student.className || '-', 1);
  }
  if (config.showAddress) {
    drawFieldRow('Alamat', student.address || '-', 2);
  }
  if (config.showValidUntil) {
    drawFieldRow('Berlaku', config.validUntil || 'Selama Menjadi Siswa', 1);
  }

  // 5. QR Code Box (connected to TU Attendance Scanner)
  if (config.showQr) {
    const qSize = (config.qrBox.size / 100) * W;
    const qx = (config.qrBox.x / 100) * W;
    const qy = (config.qrBox.y / 100) * H;

    ctx.save();
    drawRoundedRectPath(ctx, qx - 10, qy - 10, qSize + 20, qSize + 44, 14);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#cbd5e1';
    ctx.stroke();

    const qrVal = student.uid || student.nisn || student.nis || 'STUDENT';
    const qrImg = await renderQrImage(qrVal, Math.round(qSize));
    if (qrImg) {
      ctx.drawImage(qrImg, qx, qy, qSize, qSize);
    }

    ctx.fillStyle = config.mutedTextColor;
    ctx.font = 'bold 14px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('SCAN PRESENSI', qx + qSize / 2, qy + qSize + 8);
    ctx.restore();
  }

  return canvas;
}

export async function renderStudentCardBackCanvas(
  student: StudentCardData,
  config: StudentCardTemplateConfig
): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH_PX;
  canvas.height = CARD_HEIGHT_PX;
  const ctx = canvas.getContext('2d')!;

  const W = CARD_WIDTH_PX;
  const H = CARD_HEIGHT_PX;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  if (config.backTemplateUrl) {
    const bgImg = await loadImageSafe(config.backTemplateUrl);
    if (bgImg) {
      drawCoverImage(ctx, bgImg, 0, 0, W, H);
      return canvas;
    }
  }

  // Clean official default back side
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = config.primaryColor;
  ctx.fillRect(0, 0, W, 86);
  ctx.fillStyle = config.accentColor;
  ctx.fillRect(0, 86, W, 6);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('KETENTUAN PENGGUNAAN KARTU PELAJAR', W / 2, 45);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const rules = Array.isArray(config.backRules) && config.backRules.length > 0 ? config.backRules : DEFAULT_CARD_RULES;
  let ry = 122;
  ctx.fillStyle = config.textColor;
  ctx.font = '500 20px system-ui, -apple-system, Segoe UI, sans-serif';
  rules.slice(0, 5).forEach((rule, idx) => {
    const lines = wrapTextLines(ctx, `${idx + 1}. ${rule}`, W - 110, 2);
    lines.forEach((ln) => {
      ctx.fillText(ln, 55, ry);
      ry += 28;
    });
    ry += 10;
  });

  // Footer signature & student identifier
  const sigY = H - 155;
  ctx.fillStyle = config.mutedTextColor;
  ctx.font = '500 18px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`Pemegang: ${student.name || '-'}`, 55, sigY + 46);
  ctx.fillText(`NIS / NISN: ${[student.nis, student.nisn].filter(Boolean).join(' / ') || '-'}`, 55, sigY + 74);

  ctx.textAlign = 'center';
  const sigCenterX = W - 210;
  ctx.fillStyle = config.mutedTextColor;
  ctx.font = '500 18px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText('Kepala Sekolah,', sigCenterX, sigY);

  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(sigCenterX - 110, sigY + 82);
  ctx.lineTo(sigCenterX + 110, sigY + 82);
  ctx.stroke();

  ctx.fillStyle = config.textColor;
  ctx.font = 'bold 20px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText(config.principalName || 'Kepala Sekolah', sigCenterX, sigY + 90);

  ctx.fillStyle = config.primaryColor;
  ctx.fillRect(0, H - 18, W, 18);

  return canvas;
}

export function renderTemplateGuideCanvas(config: StudentCardTemplateConfig): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH_PX;
  canvas.height = CARD_HEIGHT_PX;
  const ctx = canvas.getContext('2d')!;
  const W = CARD_WIDTH_PX;
  const H = CARD_HEIGHT_PX;

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, W, H);

  // Outer bleed / safe border
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 4;
  ctx.setLineDash([12, 8]);
  ctx.strokeRect(24, 24, W - 48, H - 48);

  // Header zone
  ctx.fillStyle = 'rgba(30, 58, 138, 0.14)';
  ctx.fillRect(0, 0, W, 152);
  ctx.fillStyle = '#1e3a8a';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('AREA KOP & LOGO SEKOLAH (1011 x 152 px)', W / 2, 82);

  const drawGuideBox = (x: number, y: number, w: number, h: number, label: string, color: string) => {
    ctx.save();
    ctx.fillStyle = `${color}22`;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 6]);
    ctx.strokeRect(x, y, w, h);
    ctx.fillStyle = color;
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w / 2, y + h / 2);
    ctx.restore();
  };

  drawGuideBox(
    (config.photoBox.x / 100) * W,
    (config.photoBox.y / 100) * H,
    (config.photoBox.w / 100) * W,
    (config.photoBox.h / 100) * H,
    'FOTO 3x4',
    '#2563eb'
  );
  drawGuideBox(
    (config.textBlock.x / 100) * W,
    (config.textBlock.y / 100) * H,
    (config.textBlock.w / 100) * W,
    H * 0.48,
    'NAMA / NIS / KELAS / ALAMAT',
    '#059669'
  );
  const qSize = (config.qrBox.size / 100) * W;
  drawGuideBox(
    (config.qrBox.x / 100) * W,
    (config.qrBox.y / 100) * H,
    qSize,
    qSize,
    'QR CODE',
    '#7c3aed'
  );

  ctx.fillStyle = '#334155';
  ctx.font = '600 18px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    'PANDUAN TEMPLATE KARTU PELAJAR CR80 (85,6 x 53,98 mm @ 300 DPI = 1011 x 638 px) — Kosongkan area kotak untuk teks otomatis',
    W / 2,
    H - 42
  );

  return canvas;
}

export async function downloadStudentCardPng(
  student: StudentCardData,
  config: StudentCardTemplateConfig,
  side: 'front' | 'back' = 'front'
): Promise<void> {
  const canvas =
    side === 'front'
      ? await renderStudentCardFrontCanvas(student, config)
      : await renderStudentCardBackCanvas(student, config);
  const dataUrl = canvas.toDataURL('image/png', 1.0);
  const safeName = (student.name || 'siswa').replace(/[^a-zA-Z0-9_\-]+/g, '_');
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = `Kartu_Pelajar_${safeName}_${side === 'front' ? 'Depan' : 'Belakang'}_300DPI.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function drawCropMarks(pdf: jsPDF, x: number, y: number, w: number, h: number) {
  const len = 3;
  const gap = 1;
  pdf.setDrawColor(140, 140, 140);
  pdf.setLineWidth(0.2);

  // Top-left
  pdf.line(x - gap - len, y, x - gap, y);
  pdf.line(x, y - gap - len, x, y - gap);
  // Top-right
  pdf.line(x + w + gap, y, x + w + gap + len, y);
  pdf.line(x + w, y - gap - len, x + w, y - gap);
  // Bottom-left
  pdf.line(x - gap - len, y + h, x - gap, y + h);
  pdf.line(x, y + h + gap, x, y + h + gap + len);
  // Bottom-right
  pdf.line(x + w + gap, y + h, x + w + gap + len, y + h);
  pdf.line(x + w, y + h + gap, x + w, y + h + gap + len);
}

/**
 * Standard Indonesian print-house PVC sheet PDF:
 * A4 (210 x 297 mm) or F4 (215 x 330 mm), 2 columns x 5 rows = 10 CR80 cards per sheet, with crop marks.
 * When includeBack is true, appends mirrored back page (left/right swapped) for exact duplex alignment!
 */
export async function exportCardsSheetPdf(
  students: StudentCardData[],
  config: StudentCardTemplateConfig,
  options: {
    paper?: 'a4' | 'f4';
    includeBack?: boolean;
    showCropMarks?: boolean;
    onProgress?: (current: number, total: number) => void;
  } = {}
): Promise<void> {
  if (students.length === 0) return;

  const paper = options.paper || 'a4';
  const includeBack = Boolean(options.includeBack);
  const showCropMarks = options.showCropMarks !== false;

  const pageW = paper === 'f4' ? 215 : 210;
  const pageH = paper === 'f4' ? 330 : 297;

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [pageW, pageH],
    compress: true,
  });

  const cols = 2;
  const rows = 5;
  const perPage = cols * rows;
  const gapX = 8;
  const gapY = 4;

  const totalGridW = cols * CARD_WIDTH_MM + (cols - 1) * gapX;
  const totalGridH = rows * CARD_HEIGHT_MM + (rows - 1) * gapY;
  const marginX = (pageW - totalGridW) / 2;
  const marginY = (pageH - totalGridH) / 2;

  let pageStarted = false;
  let processed = 0;

  for (let start = 0; start < students.length; start += perPage) {
    const chunk = students.slice(start, start + perPage);

    if (pageStarted) pdf.addPage([pageW, pageH], 'portrait');
    pageStarted = true;

    // Front sheet
    for (let i = 0; i < chunk.length; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = marginX + col * (CARD_WIDTH_MM + gapX);
      const y = marginY + row * (CARD_HEIGHT_MM + gapY);

      const canvas = await renderStudentCardFrontCanvas(chunk[i], config);
      const imgData = canvas.toDataURL('image/jpeg', 0.95);
      pdf.addImage(imgData, 'JPEG', x, y, CARD_WIDTH_MM, CARD_HEIGHT_MM);
      if (showCropMarks) drawCropMarks(pdf, x, y, CARD_WIDTH_MM, CARD_HEIGHT_MM);

      processed++;
      options.onProgress?.(processed, students.length);
    }

    // Optional mirrored back sheet for duplex printing
    if (includeBack) {
      pdf.addPage([pageW, pageH], 'portrait');
      for (let i = 0; i < chunk.length; i++) {
        const col = cols - 1 - (i % cols); // mirror column for duplex alignment
        const row = Math.floor(i / cols);
        const x = marginX + col * (CARD_WIDTH_MM + gapX);
        const y = marginY + row * (CARD_HEIGHT_MM + gapY);

        const backCanvas = await renderStudentCardBackCanvas(chunk[i], config);
        const backImg = backCanvas.toDataURL('image/jpeg', 0.95);
        pdf.addImage(backImg, 'JPEG', x, y, CARD_WIDTH_MM, CARD_HEIGHT_MM);
        if (showCropMarks) drawCropMarks(pdf, x, y, CARD_WIDTH_MM, CARD_HEIGHT_MM);
      }
    }
  }

  const stamp = new Date().toISOString().slice(0, 10);
  pdf.save(`Kartu_Pelajar_Cetak_${paper.toUpperCase()}_${students.length}Siswa_${stamp}.pdf`);
}

/**
 * Direct CR80 Single-Card PDF (85.6 x 53.98 mm exact page size) for PVC card printers (Evolis, Fargo, Zebra).
 */
export async function exportCardsSingleCr80Pdf(
  students: StudentCardData[],
  config: StudentCardTemplateConfig,
  options: {
    includeBack?: boolean;
    onProgress?: (current: number, total: number) => void;
  } = {}
): Promise<void> {
  if (students.length === 0) return;

  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [CARD_WIDTH_MM, CARD_HEIGHT_MM],
    compress: true,
  });

  for (let i = 0; i < students.length; i++) {
    if (i > 0) pdf.addPage([CARD_WIDTH_MM, CARD_HEIGHT_MM], 'landscape');
    const frontCanvas = await renderStudentCardFrontCanvas(students[i], config);
    pdf.addImage(frontCanvas.toDataURL('image/jpeg', 0.96), 'JPEG', 0, 0, CARD_WIDTH_MM, CARD_HEIGHT_MM);

    if (options.includeBack) {
      pdf.addPage([CARD_WIDTH_MM, CARD_HEIGHT_MM], 'landscape');
      const backCanvas = await renderStudentCardBackCanvas(students[i], config);
      pdf.addImage(backCanvas.toDataURL('image/jpeg', 0.96), 'JPEG', 0, 0, CARD_WIDTH_MM, CARD_HEIGHT_MM);
    }

    options.onProgress?.(i + 1, students.length);
  }

  const stamp = new Date().toISOString().slice(0, 10);
  pdf.save(`Kartu_Pelajar_CR80_PVC_${students.length}Siswa_${stamp}.pdf`);
}
