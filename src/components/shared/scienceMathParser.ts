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

const TEXT_COMMAND_PREFIXES = ['\\text{', '\\textrm{', '\\textbf{', '\\textit{', '\\mathrm{'];

/**
 * Sanitizes a raw LaTeX expression before passing it to KaTeX so common AI patterns
 * (e.g. `\text{_____}` fill-in-the-blank, unescaped `_`/`%`/`&`/`#` inside `\text{...}`,
 * or bare `_____` blanks inside math mode) render cleanly without red KaTeX parse errors.
 */
export function sanitizeLatexExpression(latex: string): string {
  let expr = String(latex || '').trim();
  if (!expr) return '';

  // Strip accidental outer $...$ or $$...$$
  if (expr.startsWith('$$') && expr.endsWith('$$') && expr.length > 4) {
    expr = expr.slice(2, -2).trim();
  } else if (expr.startsWith('$') && expr.endsWith('$') && expr.length > 2) {
    expr = expr.slice(1, -1).trim();
  }

  // 1. Walk through `\text{...}` (and variants) with brace matching:
  //    - If the body is purely blank underscores/dots like `\text{_____}`, convert to `\underline{\hspace{1.4cm}}`.
  //    - Otherwise escape raw `_`, `%`, `&`, `#` inside `\text{...}` so KaTeX never throws ParseError.
  let out = '';
  let i = 0;
  while (i < expr.length) {
    let matchedPrefix = '';
    for (const p of TEXT_COMMAND_PREFIXES) {
      if (expr.startsWith(p, i)) {
        matchedPrefix = p;
        break;
      }
    }

    if (matchedPrefix) {
      const openBraceIdx = i + matchedPrefix.length - 1;
      const closeBraceIdx = findMatchingBrace(expr, openBraceIdx);
      if (closeBraceIdx !== -1) {
        const inner = expr.slice(openBraceIdx + 1, closeBraceIdx);
        const trimmedInner = inner.trim();
        if (/^_{2,}$/.test(trimmedInner) || /^\.{3,}$/.test(trimmedInner)) {
          out += '\\underline{\\hspace{1.4cm}}';
        } else {
          // Replace runs of 2+ underscores inside text with escaped underscores, and escape lone _, %, &, #
          const safeInner = inner.replace(/(?<!\\)([_%&#])/g, '\\$1');
          out += matchedPrefix + safeInner + '}';
        }
        i = closeBraceIdx + 1;
        continue;
      }
    }

    out += expr[i];
    i += 1;
  }

  // 2. Replace bare fill-in-the-blank underscores `_____` (2+ underscores) outside `\text{...}`
  //    with `\underline{\hspace{1.4cm}}` so KaTeX does not throw "Double subscript".
  out = out.replace(/(?<!\\)_{2,}/g, '\\underline{\\hspace{1.4cm}}');

  return out;
}

/**
 * Parses mixed prose + LaTeX math (`$...$`, `$$...$$`, `\(...\)`, `\[...\]`)
 * and standalone chemistry notation (`\ce{...}`) into safe segments.
 *
 * Correctly handles pure numeric inline math like `$3$`, `$20$`, `$1$`, `$0{,}6$`
 * while still avoiding false-positives on Indonesian/USD currency (e.g. "Harga $100 dan $200" or "$100-$150").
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
        // Only treat as USD currency range if `$100-$150` (trailing dash/comma immediately before `$digit`)
        const nextCharIsDigit = /^\d/.test(src.slice(closeIdx + 1));
        const looksLikeCurrencyRange =
          nextCharIsDigit && /^\d[\d.,]*\s*[-–—,/]$/.test(rawInner);
        if (!startsWithSpace && !endsWithSpace && !looksLikeCurrencyRange) {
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
  const expr = sanitizeLatexExpression(latex);
  if (!expr) return { html: '', error: null };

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
