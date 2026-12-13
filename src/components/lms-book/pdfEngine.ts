import * as pdfjsLib from 'pdfjs-dist';

let workerConfigured = false;
const docCache = new Map<string, Promise<pdfjsLib.PDFDocumentProxy>>();

export function configurePdfWorker(): void {
  if (workerConfigured) return;
  try {
    const workerUrl = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).href;
    pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
  } catch {
    pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsLib.version || '5.0.0'}/build/pdf.worker.min.mjs`;
  }
  workerConfigured = true;
}

export async function loadPdfDocument(url: string): Promise<pdfjsLib.PDFDocumentProxy> {
  configurePdfWorker();
  const key = url.trim();
  let promise = docCache.get(key);
  if (!promise) {
    const task = pdfjsLib.getDocument({ url: key, withCredentials: true });
    promise = task.promise.catch((err) => {
      docCache.delete(key);
      throw err;
    });
    docCache.set(key, promise);
  }
  return promise;
}

export async function getPdfPageCountFromFile(file: File): Promise<number> {
  configurePdfWorker();
  const buf = await file.arrayBuffer();
  const task = pdfjsLib.getDocument({ data: buf });
  const doc = await task.promise;
  const count = doc.numPages;
  await task.destroy();
  return count;
}

export async function renderPdfPageToCanvas(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  targetCssWidth = 760
): Promise<{ width: number; height: number }> {
  const safeNum = Math.max(1, Math.min(pdfDoc.numPages, pageNumber));
  const page = await pdfDoc.getPage(safeNum);
  const baseViewport = page.getViewport({ scale: 1 });
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const scale = (targetCssWidth / baseViewport.width) * dpr;
  const viewport = page.getViewport({ scale });

  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);

  const ctx = canvas.getContext('2d');
  if (!ctx) return { width: baseViewport.width, height: baseViewport.height };

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport, canvas } as any).promise;
  return { width: Math.round(baseViewport.width), height: Math.round(baseViewport.height) };
}

export async function extractPdfPageText(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pageNumber: number
): Promise<string> {
  try {
    const safeNum = Math.max(1, Math.min(pdfDoc.numPages, pageNumber));
    const page = await pdfDoc.getPage(safeNum);
    const content = await page.getTextContent();
    return content.items
      .map((it: any) => (typeof it?.str === 'string' ? it.str : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
  } catch {
    return '';
  }
}
