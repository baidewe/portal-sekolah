/**
 * Pure Official Indonesian Surat Keputusan (SK) Tata Naskah Layout Parser
 *
 * Parses `legalBasis` and `contentText` of SK / Surat Tugas into structured blocks
 * so BOTH the on-screen preview (`LegalDocumentPreviewModal`) and the A4 PDF export
 * (`legalDocumentPdf`) render crisp Indonesian Tata Naskah Dinas formatting:
 *   - Bold uppercase konsiderans headings (`MENIMBANG :`, `MENGINGAT :`, `MEMPERHATIKAN :`)
 *   - Proper hanging indents for numbered (`1.`, `2.`) and lettered (`a.`, `b.`) items
 *     so wrapped lines align cleanly under the text, never under the bullet/number
 *   - Centered `MEMUTUSKAN` / `MENETAPKAN :` and vertically aligned Diktum (`PERTAMA :`, `KEDUA :`)
 *   - Smart suppression of redundant "Dasar / Pertimbangan:" header when `legalBasis`
 *     already contains official `Menimbang:` / `Mengingat:` sections
 *
 * Zero DOM / jsPDF / Firebase imports — runs identically in browser, server, and tests.
 */

export type SkBlock =
  | { type: 'section_heading'; label: string } // e.g. "MENIMBANG", "MENGINGAT", "MEMPERHATIKAN", "DASAR"
  | { type: 'centered_heading'; text: string } // e.g. "MEMUTUSKAN"
  | { type: 'list_item'; marker: string; text: string; boldMarker?: boolean } // e.g. "1." / "a." with hanging indent
  | { type: 'diktum_row'; label: string; text: string } // e.g. "PERTAMA" : "..."
  | { type: 'paragraph'; text: string };

const SECTION_HEADING_REGEX =
  /^(menimbang|mengingat|memperhatikan|dasar|menetapkan)\s*:?\s*(.*)$/i;

const CENTERED_HEADING_REGEX = /^(memutuskan)\s*:?\s*$/i;

const DIKTUM_REGEX =
  /^(kesatu|pertama|kedua|ketiga|keempat|kelima|keenam|ketujuh|kedelapan|kesembilan|kesepuluh)\s*:\s*(.+)$/i;

const LIST_ITEM_REGEX = /^(\d+[.)]|[a-zA-Z][.)]|[-•])\s+(.+)$/;

function normalizeTextLines(raw: string): string[] {
  return String(raw || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n');
}

/**
 * Formats SK heading title cleanly:
 * strips redundant leading "SK " / "Surat Keputusan " when already printed under "SURAT KEPUTUSAN"
 * and returns clean uppercase title text for the "Tentang" block.
 */
export function formatSkAboutTitle(rawTitle: string, kind: string): string {
  const clean = String(rawTitle || '').trim();
  if (!clean) return '';
  if (kind === 'SURAT_TUGAS') return clean.toUpperCase();
  const stripped = clean
    .replace(/^(surat\s+keputusan|sk)\s+(kepala\s+sekolah\s+)?(tentang\s+)?/i, '')
    .trim();
  return (stripped || clean).toUpperCase();
}

/**
 * Parses `legalBasis` text into official Tata Naskah SK blocks with hanging indents.
 * Handles both multi-line lists and continuation lines (wrapped lines belonging to the previous item).
 */
export function parseSkLegalBasis(rawLegalBasis: string): {
  hasExplicitSections: boolean;
  blocks: SkBlock[];
} {
  const lines = normalizeTextLines(rawLegalBasis);
  const blocks: SkBlock[] = [];
  let hasExplicitSections = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    // 1. Centered heading (MEMUTUSKAN)
    const centerMatch = trimmed.match(CENTERED_HEADING_REGEX);
    if (centerMatch) {
      hasExplicitSections = true;
      blocks.push({ type: 'centered_heading', text: centerMatch[1].toUpperCase() });
      continue;
    }

    // 2. Section heading (MENIMBANG, MENGINGAT, MEMPERHATIKAN, DASAR, MENETAPKAN)
    const secMatch = trimmed.match(SECTION_HEADING_REGEX);
    if (secMatch) {
      hasExplicitSections = true;
      const headingLabel = secMatch[1].toUpperCase();
      const inlineRest = (secMatch[2] || '').trim();
      blocks.push({ type: 'section_heading', label: headingLabel });
      if (inlineRest) {
        const inlineList = inlineRest.match(LIST_ITEM_REGEX);
        if (inlineList) {
          blocks.push({
            type: 'list_item',
            marker: inlineList[1],
            text: inlineList[2].trim(),
            boldMarker: headingLabel === 'MENIMBANG',
          });
        } else {
          blocks.push({ type: 'paragraph', text: inlineRest });
        }
      }
      continue;
    }

    // 3. Diktum row (PERTAMA : ..., KEDUA : ...)
    const diktumMatch = trimmed.match(DIKTUM_REGEX);
    if (diktumMatch) {
      blocks.push({
        type: 'diktum_row',
        label: diktumMatch[1].toUpperCase(),
        text: diktumMatch[2].trim(),
      });
      continue;
    }

    // 4. Numbered / Lettered list item ("1. ...", "a. ...", "b) ...", "- ...")
    const listMatch = trimmed.match(LIST_ITEM_REGEX);
    if (listMatch) {
      // Determine current section so MENIMBANG markers can optionally stay crisp
      const prevSection = [...blocks]
        .reverse()
        .find((b) => b.type === 'section_heading') as { type: 'section_heading'; label: string } | undefined;
      blocks.push({
        type: 'list_item',
        marker: listMatch[1],
        text: listMatch[2].trim(),
        boldMarker: prevSection?.label === 'MENIMBANG',
      });
      continue;
    }

    // 5. Continuation line or plain paragraph
    // If previous block is a list_item or diktum_row and this line starts lowercase (wrapped line), append it cleanly
    const lastBlock = blocks[blocks.length - 1];
    if (
      lastBlock &&
      (lastBlock.type === 'list_item' || lastBlock.type === 'diktum_row') &&
      /^[a-z]/.test(trimmed)
    ) {
      lastBlock.text = `${lastBlock.text} ${trimmed}`;
      continue;
    }

    blocks.push({ type: 'paragraph', text: trimmed });
  }

  return { hasExplicitSections, blocks };
}

/**
 * Parses `contentText` (decision / diktum / body text) into structured SK blocks.
 */
export function parseSkContentBlocks(rawContent: string): SkBlock[] {
  return parseSkLegalBasis(rawContent).blocks;
}

/**
 * Builds the official SK institutional header line (e.g. "KEPALA SMA ISLAM DIPONEGORO WAGIR")
 * and konsiderans lead-in ("Kepala SMA Islam Diponegoro Wagir :").
 */
export function buildSkPrincipalTitles(schoolName?: string, province?: string): {
  upperTitle: string;
  preambleLine: string;
} {
  const cleanSchool = String(schoolName || 'SEKOLAH').trim();
  const upperSchool = cleanSchool.toUpperCase();
  const upperTitle = upperSchool.startsWith('KEPALA ')
    ? upperSchool
    : `KEPALA ${upperSchool}`;

  const cleanProvince = String(province || '').trim();
  const baseLead = /^kepala\s+/i.test(cleanSchool) ? cleanSchool : `Kepala ${cleanSchool}`;
  const preambleLine = cleanProvince
    ? `${baseLead}, Provinsi ${cleanProvince} :`
    : `${baseLead} :`;

  return { upperTitle, preambleLine };
}
