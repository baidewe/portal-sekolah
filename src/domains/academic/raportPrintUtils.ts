/**
 * Isolated A4 Print Utility for Official E-Raport Document
 *
 * Prints ONLY the rendered OfficialRaportDocument element inside a hidden iframe
 * with exact stylesheets and A4 print rules so parent dashboards, tabs, and modals
 * never leak into the printed/PDF pages.
 */

export function printIsolatedRaportElement(
  element: HTMLElement | null,
  documentTitle = 'Laporan Hasil Belajar (Rapor)'
): void {
  if (!element || typeof window === 'undefined' || typeof document === 'undefined') {
    window.print();
    return;
  }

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
      size: A4 portrait;
      margin: 12mm 14mm;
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
      // Clean up iframe after print dialog closes
      setTimeout(() => {
        iframe.remove();
      }, 1500);
    }
  };

  // Wait briefly for external stylesheets & school logo image inside iframe to finish loading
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
