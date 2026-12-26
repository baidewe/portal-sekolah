import { InteractiveObject, generateObjectId } from './types';

export type InlineTextFormatAction = 'bold' | 'italic' | 'bullet' | 'numbered';

export interface TextStylePreset {
  id: 'transparent' | 'heading' | 'note' | 'callout' | 'definition';
  label: string;
  data: NonNullable<InteractiveObject['data']>;
}

export const TEXT_STYLE_PRESETS: TextStylePreset[] = [
  {
    id: 'transparent',
    label: 'Polos Transparan',
    data: {
      bgTransparent: true,
      borderStyle: 'none',
      textColor: '#0f172a',
      fontSize: 14,
      fontWeight: 'normal',
      fontFamily: 'sans',
      lineHeight: 'normal',
    },
  },
  {
    id: 'heading',
    label: 'Judul / Subjudul',
    data: {
      bgTransparent: true,
      borderStyle: 'none',
      textColor: '#0f172a',
      fontSize: 22,
      fontWeight: 'bold',
      fontFamily: 'sans',
      lineHeight: 'tight',
    },
  },
  {
    id: 'note',
    label: 'Catatan Biru',
    data: {
      bgTransparent: false,
      bgColor: '#eef2ff',
      borderStyle: 'subtle',
      textColor: '#1e1b4b',
      fontSize: 13,
      fontWeight: 'medium',
      fontFamily: 'sans',
      lineHeight: 'normal',
    },
  },
  {
    id: 'callout',
    label: 'Tips / Sorotan',
    data: {
      bgTransparent: false,
      bgColor: '#fffbeb',
      borderStyle: 'accent-left',
      textColor: '#78350f',
      fontSize: 13,
      fontWeight: 'medium',
      fontFamily: 'sans',
      lineHeight: 'normal',
    },
  },
  {
    id: 'definition',
    label: 'Kotak Definisi',
    data: {
      bgTransparent: false,
      bgColor: '#ffffff',
      borderStyle: 'solid',
      textColor: '#0f172a',
      fontSize: 13,
      fontWeight: 'normal',
      fontFamily: 'serif',
      lineHeight: 'relaxed',
    },
  },
];

/**
 * Applies lightweight Markdown-compatible inline formatting (supported directly by
 * ScienceRichText + KaTeX without any heavy rich-text dependency or HTML injection).
 */
export function applyInlineTextFormat(
  text: string,
  selectionStart: number,
  selectionEnd: number,
  action: InlineTextFormatAction
): { nextText: string; nextSelectionStart: number; nextSelectionEnd: number } {
  const src = String(text ?? '');
  const start = Math.max(0, Math.min(src.length, selectionStart));
  const end = Math.max(start, Math.min(src.length, selectionEnd));
  const before = src.slice(0, start);
  const selected = src.slice(start, end);
  const after = src.slice(end);

  if (action === 'bold' || action === 'italic') {
    const marker = action === 'bold' ? '**' : '*';
    const placeholder = action === 'bold' ? 'teks tebal' : 'teks miring';
    const inner = selected || placeholder;
    const inserted = `${marker}${inner}${marker}`;
    const nextText = before + inserted + after;
    const innerStart = start + marker.length;
    return {
      nextText,
      nextSelectionStart: innerStart,
      nextSelectionEnd: innerStart + inner.length,
    };
  }

  // Line-based list formatting ('bullet' | 'numbered')
  const lineStart = before.lastIndexOf('\n') + 1;
  const lineEndOffset = after.indexOf('\n');
  const lineEnd = lineEndOffset === -1 ? src.length : end + lineEndOffset;
  const block = src.slice(lineStart, lineEnd);
  const lines = block.split('\n');

  const formattedLines = lines.map((line, idx) => {
    const cleaned = line.replace(/^(?:•\s+|-\s+|\d+\.\s+)/, '');
    const prefix = action === 'bullet' ? '• ' : `${idx + 1}. `;
    return `${prefix}${cleaned || (lines.length === 1 ? 'Poin materi...' : '')}`;
  });

  const replacement = formattedLines.join('\n');
  const nextText = src.slice(0, lineStart) + replacement + src.slice(lineEnd);
  return {
    nextText,
    nextSelectionStart: lineStart,
    nextSelectionEnd: lineStart + replacement.length,
  };
}

/**
 * Deep-clones an interactive object slightly offset on the page canvas with a fresh ID.
 */
export function duplicateInteractiveObject(
  obj: InteractiveObject,
  maxZIndex: number
): InteractiveObject {
  const nextX = Math.max(0, Math.min(100 - obj.width, Number((obj.x + 3).toFixed(2))));
  const nextY = Math.max(0, Math.min(100 - obj.height, Number((obj.y + 3).toFixed(2))));
  return {
    ...obj,
    id: generateObjectId(),
    x: nextX,
    y: nextY,
    zIndex: Math.max(11, maxZIndex + 1),
    locked: false,
    data: obj.data ? { ...obj.data } : {},
    config: obj.config ? { ...obj.config } : undefined,
  };
}

/**
 * Adjusts zIndex cleanly among page objects so overlapping objects stack predictably.
 */
export function shiftObjectLayer(
  objects: InteractiveObject[],
  id: string,
  direction: 'forward' | 'backward'
): InteractiveObject[] {
  const sorted = [...objects].sort((a, b) => (a.zIndex || 0) - (b.zIndex || 0));
  const idx = sorted.findIndex((o) => o.id === id);
  if (idx === -1) return objects;

  const swapIdx = direction === 'forward' ? idx + 1 : idx - 1;
  if (swapIdx < 0 || swapIdx >= sorted.length) return objects;

  [sorted[idx], sorted[swapIdx]] = [sorted[swapIdx], sorted[idx]];

  const newZById = new Map<string, number>();
  sorted.forEach((o, i) => {
    newZById.set(o.id, 10 + i);
  });

  return objects.map((o) => ({
    ...o,
    zIndex: newZById.get(o.id) ?? o.zIndex,
  }));
}
