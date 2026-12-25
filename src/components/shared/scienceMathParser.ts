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

const UNICODE_IN_MATH_MAP: Array<[RegExp, string]> = [
  [/×/g, '\\times '],
  [/÷/g, '\\div '],
  [/±/g, '\\pm '],
  [/≈/g, '\\approx '],
  [/≠/g, '\\neq '],
  [/≤/g, '\\leq '],
  [/≥/g, '\\geq '],
  [/°/g, '^\\circ'],
  [/²/g, '^2'],
  [/³/g, '^3'],
  [/½/g, '\\frac{1}{2}'],
  [/⇌/g, '\\rightleftharpoons '],
  [/→/g, '\\rightarrow '],
  [/←/g, '\\leftarrow '],
  [/↔/g, '\\leftrightarrow '],
  [/Δ/g, '\\Delta '],
  [/θ/g, '\\theta '],
  [/π/g, '\\pi '],
  [/Ω/g, '\\Omega '],
  [/μ/g, '\\mu '],
  [/λ/g, '\\lambda '],
  [/ρ/g, '\\rho '],
  [/η/g, '\\eta '],
  [/ε/g, '\\varepsilon '],
  [/α/g, '\\alpha '],
  [/β/g, '\\beta '],
  [/γ/g, '\\gamma '],
  [/∞/g, '\\infty '],
];

function normalizeMathFragmentOutsideText(fragment: string): string {
  let out = fragment;
  // 1. Replace forbidden Unicode math symbols inside LaTeX math mode (collapsing extra spaces)
  for (const [re, replacement] of UNICODE_IN_MATH_MAP) {
    out = out.replace(re, replacement);
  }
  out = out.replace(/(\\[a-zA-Z]+)\s{2,}/g, '$1 ');
  // 2. Fix IUPAC ion charge order (`Fe^{+3}` -> `Fe^{3+}`, `SO_4^{-2}` -> `SO_4^{2-}`)
  out = out.replace(/\^\{\+([2-9])\}/g, '^{$1+}');
  out = out.replace(/\^\{-([2-9])\}/g, '^{$1-}');
  // 3. Enforce Indonesian decimal comma braces in math mode (`0,5` -> `0{,}5`)
  //    Avoid touching already-braced `0{,}5`
  out = out.replace(/(\d),(\d)/g, '$1{,}$2');
  // 4. Replace bare fill-in-the-blank underscores `_____` (2+ underscores)
  out = out.replace(/(?<!\\)_{2,}/g, '\\underline{\\hspace{1.4cm}}');
  return out;
}

/**
 * Sanitizes a raw LaTeX expression before passing it to KaTeX so common AI patterns
 * (e.g. `\text{_____}` fill-in-the-blank, unescaped `_`/`%`/`&`/`#` inside `\text{...}`,
 * Unicode symbols in math mode, bare Indonesian decimals `0,5`, IUPAC ion order `Fe^{+3}`,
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

  // Walk through `\text{...}` (and variants) with brace matching so we apply
  // math-mode normalizations ONLY outside `\text{...}`, while handling `\mathrm{...}` ion/unit content safely.
  let out = '';
  let plainMathBuf = '';
  let i = 0;

  const flushMathBuf = () => {
    if (plainMathBuf) {
      out += normalizeMathFragmentOutsideText(plainMathBuf);
      plainMathBuf = '';
    }
  };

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
        flushMathBuf();
        const inner = expr.slice(openBraceIdx + 1, closeBraceIdx);
        const trimmedInner = inner.trim();
        if (/^_{2,}$/.test(trimmedInner) || /^\.{3,}$/.test(trimmedInner)) {
          out += '\\underline{\\hspace{1.4cm}}';
        } else if (matchedPrefix === '\\mathrm{') {
          // Inside \mathrm{...} (e.g. \mathrm{SO_4^{-2}} or \mathrm{H_2O(l)}), fix IUPAC charge order & blanks
          let safeRm = inner
            .replace(/\^\{\+([2-9])\}/g, '^{$1+}')
            .replace(/\^\{-([2-9])\}/g, '^{$1-}')
            .replace(/(?<!\\)_{2,}/g, '\\underline{\\hspace{1.4cm}}');
          out += matchedPrefix + safeRm + '}';
        } else {
          // Inside \text{...}, escape raw _, %, &, #
          const safeInner = inner.replace(/(?<!\\)([_%&#])/g, '\\$1');
          out += matchedPrefix + safeInner + '}';
        }
        i = closeBraceIdx + 1;
        continue;
      }
    }

    plainMathBuf += expr[i];
    i += 1;
  }

  flushMathBuf();
  return out;
}

const BARE_GREEK_OR_SYMBOL_RE =
  /\\(?:alpha|beta|gamma|Gamma|delta|Delta|epsilon|varepsilon|zeta|eta|theta|Theta|iota|kappa|lambda|Lambda|mu|nu|xi|Xi|pi|Pi|rho|sigma|Sigma|tau|upsilon|phi|Phi|varphi|chi|psi|Psi|omega|Omega|infty|pm|mp|times|div|cdot|approx|neq|ne|leq|le|geq|ge|equiv|propto|rightarrow|leftarrow|leftrightarrow|Rightarrow|Leftarrow|Leftrightarrow|angle|triangle|perp|parallel|circ|degree)\b/;

/**
 * Splits a plain-text segment (outside `$...$`) to recover stray LaTeX that an LLM
 * forgot to wrap in `$...$`:
 *  - Unwraps stray `\text{sisi depan}` -> plain prose `sisi depan`
 *  - Converts stray decimal braces `0{,}6` -> `0,6`
 *  - Promotes bare `\dfrac{...}{...}`, `\frac{...}{...}`, `\sqrt{...}`, and bare Greek/math commands
 *    (like `\theta`, `\alpha`, `\approx`) into real `math` segments so raw backslashes NEVER leak!
 */
function recoverBareLatexInTextSegment(plainText: string): ScienceSegment[] {
  if (!plainText) return [];
  if (!plainText.includes('\\') && !plainText.includes('{,}')) {
    return [{ type: 'text', value: plainText }];
  }

  // 1. Unwrap stray `\text{...}` / `\textrm{...}` / `\textbf{...}` / `\textit{...}` in prose
  let src = '';
  let idx = 0;
  while (idx < plainText.length) {
    let matchedPrefix = '';
    for (const p of TEXT_COMMAND_PREFIXES) {
      if (plainText.startsWith(p, idx)) {
        matchedPrefix = p;
        break;
      }
    }
    if (matchedPrefix) {
      const openBrace = idx + matchedPrefix.length - 1;
      const closeBrace = findMatchingBrace(plainText, openBrace);
      if (closeBrace !== -1) {
        const inner = plainText.slice(openBrace + 1, closeBrace);
        src += inner;
        idx = closeBrace + 1;
        continue;
      }
    }
    src += plainText[idx];
    idx += 1;
  }

  // 2. Clean stray Indonesian decimal brace notation outside math (`0{,}6` -> `0,6`)
  src = src.replace(/(\d)\{,\}(\d)/g, '$1,$2');

  // 3. Scan for bare LaTeX fractions `\dfrac{a}{b}`, `\frac{a}{b}`, `\sqrt{a}`, or bare Greek/math symbols
  const result: ScienceSegment[] = [];
  let buf = '';
  let i = 0;

  const flush = () => {
    if (buf) {
      result.push({ type: 'text', value: buf });
      buf = '';
    }
  };

  while (i < src.length) {
    // Bare `\dfrac{...}{...}` or `\frac{...}{...}` or `\tfrac{...}{...}`
    if (
      src.startsWith('\\dfrac{', i) ||
      src.startsWith('\\frac{', i) ||
      src.startsWith('\\tfrac{', i)
    ) {
      const firstOpen = src.indexOf('{', i);
      const firstClose = findMatchingBrace(src, firstOpen);
      if (firstClose !== -1 && src[firstClose + 1] === '{') {
        const secondClose = findMatchingBrace(src, firstClose + 1);
        if (secondClose !== -1) {
          flush();
          result.push({ type: 'math', value: src.slice(i, secondClose + 1), displayMode: false });
          i = secondClose + 1;
          continue;
        }
      }
    }

    // Bare `\sqrt{...}` or `\sqrt[n]{...}`
    if (src.startsWith('\\sqrt', i) && (src[i + 5] === '{' || src[i + 5] === '[')) {
      let openBrace = i + 5;
      if (src[openBrace] === '[') {
        const closeBracket = src.indexOf(']', openBrace + 1);
        if (closeBracket !== -1 && src[closeBracket + 1] === '{') {
          openBrace = closeBracket + 1;
        }
      }
      if (src[openBrace] === '{') {
        const closeBrace = findMatchingBrace(src, openBrace);
        if (closeBrace !== -1) {
          flush();
          result.push({ type: 'math', value: src.slice(i, closeBrace + 1), displayMode: false });
          i = closeBrace + 1;
          continue;
        }
      }
    }

    // Bare Greek / symbol command (e.g. `\theta`, `\alpha`, `\pi`, `\approx`, `\times`)
    if (src[i] === '\\') {
      const rest = src.slice(i);
      const symMatch = rest.match(BARE_GREEK_OR_SYMBOL_RE);
      if (symMatch && symMatch.index === 0) {
        flush();
        result.push({ type: 'math', value: symMatch[0], displayMode: false });
        i += symMatch[0].length;
        continue;
      }
    }

    buf += src[i];
    i += 1;
  }

  flush();
  return result;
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
      segments.push(...recoverBareLatexInTextSegment(textBuf));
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
