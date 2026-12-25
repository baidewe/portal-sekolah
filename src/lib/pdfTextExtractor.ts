import * as pdfjsLib from 'pdfjs-dist';
import { configurePdfWorker } from '../components/lms-book/pdfEngine';

/**
 * Extracts text line-by-line from a PDF File strictly in the browser (client-side)
 * using pdfjs-dist, ensuring 0% CPU/RAM parsing overhead on cPanel hosting.
 */
export async function extractFullTextFromPdfFile(
  file: File,
  onProgress?: (currentPage: number, totalPages: number) => void
): Promise<{ text: string; numPages: number }> {
  configurePdfWorker();
  const buf = await file.arrayBuffer();
  const task = pdfjsLib.getDocument({ data: buf });
  const pdfDoc = await task.promise;
  const totalPages = pdfDoc.numPages;
  const pageTexts: string[] = [];

  try {
    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      const page = await pdfDoc.getPage(pageNum);
      const content = await page.getTextContent();

      // Reconstruct line breaks using Y-coordinate deltas so headings & numbered elements stay on separate lines
      const lines: string[] = [];
      let currentLine = '';
      let lastY: number | null = null;

      for (const rawItem of content.items as any[]) {
        if (typeof rawItem?.str !== 'string') continue;
        const text = rawItem.str;
        const y = Array.isArray(rawItem.transform) ? Number(rawItem.transform[5]) : null;
        const hasNewline = Boolean(rawItem.hasEOL) || (lastY !== null && y !== null && Math.abs(y - lastY) > 4);

        if (hasNewline && currentLine.trim()) {
          lines.push(currentLine.replace(/\s+/g, ' ').trim());
          currentLine = text;
        } else {
          currentLine = currentLine ? `${currentLine} ${text}` : text;
        }
        if (y !== null) lastY = y;
      }

      if (currentLine.trim()) {
        lines.push(currentLine.replace(/\s+/g, ' ').trim());
      }

      pageTexts.push(lines.join('\n'));
      onProgress?.(pageNum, totalPages);
    }
  } finally {
    await task.destroy();
  }

  return {
    text: pageTexts.join('\n\n'),
    numPages: totalPages,
  };
}
