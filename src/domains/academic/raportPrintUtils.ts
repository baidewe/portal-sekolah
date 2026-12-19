/**
 * Isolated A4 & F4 (Folio) Print Utility for Official E-Raport Documents
 *
 * Prints ONLY the rendered OfficialRaport element inside a hidden iframe
 * with exact stylesheets and A4 (210x297mm) or F4/Folio (215x330mm) print rules
 * so parent dashboards, tabs, and modals never leak into printed/PDF pages.
 */

export type RaportPaperSize = 'A4' | 'F4';

export const RAPORT_PAPER_SPECS: Record<
  RaportPaperSize,
  {
    id: RaportPaperSize;
    label: string;
    shortLabel: string;
    cssPageSize: string;
    pageHeightMm: number;
    pageWidthMm: number;
    usableHeightMm: number;
  }
> = {
  A4: {
    id: 'A4',
    label: 'A4 (210 × 297 mm)',
    shortLabel: 'A4',
    cssPageSize: '210mm 297mm',
    pageWidthMm: 210,
    pageHeightMm: 297,
    usableHeightMm: 271, // 297 - (13*2)
  },
  F4: {
    id: 'F4',
    label: 'F4 / Folio (215 × 330 mm)',
    shortLabel: 'F4 (Folio)',
    cssPageSize: '215mm 330mm',
    pageWidthMm: 215,
    pageHeightMm: 330,
    usableHeightMm: 304, // 330 - (13*2)
  },
};

export function printIsolatedRaportElement(
  element: HTMLElement | null,
  documentTitle = 'Laporan Hasil Belajar (Rapor)',
  paperSize: RaportPaperSize = 'A4'
): void {
  if (!element || typeof window === 'undefined' || typeof document === 'undefined') {
    window.print();
    return;
  }

  const paper = RAPORT_PAPER_SPECS[paperSize] || RAPORT_PAPER_SPECS.A4;

  // Remove any stale print iframe from earlier prints
  const existing = document.getElementById('eduos-raport-print-frame');
  if (existing) existing.remove();

  const iframe = document.createElement('iframe');
  iframe.id = 'eduos-raport-print-frame';
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  document.body.appendChild(iframe);

  const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!iframeDoc || !iframe.contentWindow) {
    iframe.remove();
    window.print();
    return;
  }

  // Collect all active stylesheets (<link rel="stylesheet"> & inline <style>) so Tailwind classes render identically
  const headNodes = Array.from(
    document.querySelectorAll('link[rel="stylesheet"], style')
  )
    .map((node) => node.outerHTML)
    .join('\n');

  const safeTitle = documentTitle.replace(/[<>&"]/g, '');

  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>${safeTitle}</title>
  ${headNodes}
  <style>
    @page {
      size: ${paper.cssPageSize};
      margin: 13mm 14mm;
    }
    html, body {
      background: #ffffff !important;
      margin: 0 !important;
      padding: 0 !important;
      color: #111827 !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    * {
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .raport-print-root {
      width: 100%;
      max-width: 100%;
      background: #ffffff;
    }
    .raport-sheet-page {
      min-height: ${paper.usableHeightMm - 4}mm !important;
      box-sizing: border-box !important;
      page-break-after: always;
      break-after: page;
    }
    .raport-sheet-page:last-child {
      page-break-after: auto;
      break-after: auto;
    }
    .raport-page-break-before {
      page-break-before: always;
      break-before: page;
    }
    table {
      page-break-inside: auto;
    }
    tr, .break-inside-avoid {
      page-break-inside: avoid;
      break-inside: avoid;
    }
    thead {
      display: table-header-group;
    }
  </style>
</head>
<body>
  <div class="raport-print-root">${element.outerHTML}</div>
</body>
</html>`;

  iframeDoc.open();
  iframeDoc.write(html);
  iframeDoc.close();

  const triggerPrint = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => {
        iframe.remove();
      }, 1500);
    }
  };

  const images = Array.from(iframeDoc.images || []);
  const pendingImages = images.filter((img) => !img.complete);
  if (pendingImages.length === 0) {
    setTimeout(triggerPrint, 250);
  } else {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      setTimeout(triggerPrint, 200);
    };
    let remaining = pendingImages.length;
    pendingImages.forEach((img) => {
      img.onload = img.onerror = () => {
        remaining -= 1;
        if (remaining <= 0) done();
      };
    });
    setTimeout(done, 1500);
  }
}
