import katex from 'katex';
import 'katex/contrib/mhchem';

export type ScienceSegment =
  | { type: 'text'; value: string }
  | { type: 'math'; value: string; displayMode: boolean };

/**
 * Finds the matching closing brace `}` starting from the opening `{` index.
 * Returns -1 if unmatched.
 */
function findMatchingBrace(src: string, openIdx: number): number {
  if (src[openIdx] !== '{') return -1;
  let depth = 0;
  for (let i = openIdx; i < src.length; i++) {
    const ch = src[i];
    if (ch === '\\') {
      i += 1; // skip escaped char
      continue;
    }
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/**
 * Parses mixed prose + LaTeX math (`$...$`, `$$...$$`, `\(...\)`, `\[...\]`)
 * and standalone chemistry notation (`\ce{...}`) into safe segments.
 *
 * Avoids false-positives on Indonesian currency / lone dollar signs (e.g. "$100" or "Rp 50.000").
 */
export function parseScienceSegments(input: string): ScienceSegment[] {
  const src = String(input || '');
  if (!src) return [];

  const segments: ScienceSegment[] = [];
  let textBuf = '';
  let i = 0;

  const flushText = () => {
    if (textBuf) {
      segments.push({ type: 'text', value: textBuf });
      textBuf = '';
    }
  };

  while (i < src.length) {
    // Escaped dollar `\$` -> literal `$`
    if (src[i] === '\\' && src[i + 1] === '$') {
      textBuf += '$';
      i += 2;
      continue;
    }

    // 1. Display math `$$...$$`
    if (src[i] === '$' && src[i + 1] === '$') {
      const closeIdx = src.indexOf('$$', i + 2);
      if (closeIdx !== -1) {
        const expr = src.slice(i + 2, closeIdx).trim();
        if (expr) {
          flushText();
          segments.push({ type: 'math', value: expr, displayMode: true });
          i = closeIdx + 2;
          continue;
        }
      }
    }

    // 2. Display math `\[...\]`
    if (src[i] === '\\' && src[i + 1] === '[') {
      const closeIdx = src.indexOf('\\]', i + 2);
      if (closeIdx !== -1) {
        const expr = src.slice(i + 2, closeIdx).trim();
        if (expr) {
          flushText();
          segments.push({ type: 'math', value: expr, displayMode: true });
          i = closeIdx + 2;
          continue;
        }
      }
    }

    // 3. Inline math `\(...\)`
    if (src[i] === '\\' && src[i + 1] === '(') {
      const closeIdx = src.indexOf('\\)', i + 2);
      if (closeIdx !== -1) {
        const expr = src.slice(i + 2, closeIdx).trim();
        if (expr) {
          flushText();
          segments.push({ type: 'math', value: expr, displayMode: false });
          i = closeIdx + 2;
          continue;
        }
      }
    }

    // 4. Standalone chemistry `\ce{...}` outside `$...$`
    if (src.startsWith('\\ce{', i)) {
      const closeBrace = findMatchingBrace(src, i + 3);
      if (closeBrace !== -1) {
        const expr = src.slice(i, closeBrace + 1);
        flushText();
        segments.push({ type: 'math', value: expr, displayMode: false });
        i = closeBrace + 1;
        continue;
      }
    }

    // 5. Inline math `$...$` (must not span blank lines or start/end with bare spaces)
    if (src[i] === '$' && src[i + 1] !== '$') {
      let closeIdx = -1;
      for (let j = i + 1; j < src.length; j++) {
        if (src[j] === '\\') {
          j += 1;
          continue;
        }
        if (src[j] === '\n' && src[j + 1] === '\n') break;
        if (src[j] === '$') {
          closeIdx = j;
          break;
        }
      }
      if (closeIdx !== -1 && closeIdx > i + 1) {
        const rawInner = src.slice(i + 1, closeIdx);
        const startsWithSpace = /^\s/.test(rawInner);
        const endsWithSpace = /\s$/.test(rawInner);
        const looksLikeCurrency = /^\d[\d.,]*(\s|$)/.test(rawInner);
        if (!startsWithSpace && !endsWithSpace && !looksLikeCurrency) {
          flushText();
          segments.push({ type: 'math', value: rawInner.trim(), displayMode: false });
          i = closeIdx + 1;
          continue;
        }
      }
    }

    textBuf += src[i];
    i += 1;
  }

  flushText();
  return segments;
}

export function renderLatexToHtml(
  latex: string,
  displayMode = false
): { html: string; error: string | null } {
  const cleaned = String(latex || '').trim();
  if (!cleaned) return { html: '', error: null };

  // Strip accidental outer $...$ or $$...$$ when rendering a dedicated formula
  let expr = cleaned;
  if (expr.startsWith('$$') && expr.endsWith('$$') && expr.length > 4) {
    expr = expr.slice(2, -2).trim();
  } else if (expr.startsWith('$') && expr.endsWith('$') && expr.length > 2) {
    expr = expr.slice(1, -1).trim();
  }

  try {
    const html = katex.renderToString(expr, {
      displayMode,
      throwOnError: true,
      strict: false,
      trust: false,
      output: 'htmlAndMathml',
    });
    return { html, error: null };
  } catch (err: any) {
    const fallbackHtml = katex.renderToString(expr, {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
      output: 'htmlAndMathml',
    });
    return {
      html: fallbackHtml,
      error: err?.message ? String(err.message) : 'Sintaks persamaan belum lengkap.',
    };
  }
}

export function hasScienceNotation(text: string): boolean {
  if (!text) return false;
  return text.includes('$') || text.includes('\\ce{') || text.includes('\\(') || text.includes('\\[');
}
