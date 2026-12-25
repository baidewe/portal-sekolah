/**
 * Deterministic Science & Mathematics Text Sanitizer for AI JSON Outputs.
 *
 * Why this exists:
 * When LLMs return LaTeX inside JSON strings (e.g. `\frac{1}{2}`, `\times`, `\beta`, `\rightarrow`, `\ce{H2O}`),
 * a single unescaped backslash is parsed by `JSON.parse()` as a control character:
 *   - `\f` + `rac`  -> `\x0crac`
 *   - `\t` + `imes` -> `\x09imes`
 *   - `\b` + `eta`  -> `\x08eta`
 *   - `\r` + `ho`   -> `\x0dho`
 *   - `\n` + `eq`   -> `\x0aeq`
 *
 * This module deterministically repairs those JSON-eaten LaTeX sequences, removes accidental
 * over-escaping (`\\frac` -> `\frac` while preserving LaTeX linebreaks `\\`), and audits
 * texts for any remaining broken math/physics/chemistry/biology notation.
 */

const LATEX_DOUBLE_SLASH_COMMANDS =
  'frac|dfrac|tfrac|cfrac|sqrt|cdot|times|div|pm|mp|le|leq|ge|geq|ne|neq|approx|equiv|sim|simeq|cong|propto|infty|sum|prod|int|iint|oint|lim|sin|cos|tan|cot|sec|csc|arcsin|arccos|arctan|log|ln|exp|vec|hat|bar|overline|underline|tilde|dot|ddot|text|textbf|textit|mathrm|mathbf|mathit|mathbb|mathcal|ce|pu|rightarrow|leftarrow|leftrightarrow|Rightarrow|Leftarrow|Leftrightarrow|longleftrightarrow|longrightarrow|to|mapsto|alpha|beta|gamma|Gamma|delta|Delta|epsilon|varepsilon|zeta|eta|theta|Theta|iota|kappa|lambda|Lambda|mu|nu|xi|Xi|pi|Pi|rho|sigma|Sigma|tau|upsilon|phi|Phi|varphi|chi|psi|Psi|omega|Omega|degree|circ|angle|triangle|perp|parallel|subset|subseteq|supset|supseteq|cup|cap|in|notin|forall|exists|nexists|partial|nabla|left|right|big|Big|bigg|Bigg|begin|end|binom|choose|therefore|because|quad|qquad|hline';

const OVER_ESCAPED_LATEX_RE = new RegExp(`\\\\\\\\(?=(?:${LATEX_DOUBLE_SLASH_COMMANDS})\\b)`, 'g');

/**
 * Repairs JSON-eaten LaTeX commands and common formatting glitches in a single string.
 * Safe for Indonesian prose + Math, Physics, Chemistry (`\ce{...}`), and Biology notation.
 */
export function sanitizeScienceText(input: string): string {
  if (typeof input !== 'string' || !input) return '';

  let text = input;

  // 1. Repair form-feed (\f = \x0c) eaten from \frac, \forall, \flat, \fbox
  text = text.replace(/\x0c(?=[a-zA-Z])/g, '\\f');
  // Strip any stray lone form-feed
  text = text.replace(/\x0c/g, ' ');

  // 2. Repair backspace (\b = \x08) eaten from \beta, \begin, \bar, \binom, \big, \mathbf, \mathbb, \because
  text = text.replace(/\x08(?=[a-zA-Z])/g, '\\b');
  text = text.replace(/\x08/g, '');

  // 3. Repair carriage-return (\r = \x0d) not followed by \n (e.g. \rho, \right, \rightarrow, \rm, \rangle)
  text = text.replace(/\r(?!\n)(?=[a-zA-Z])/g, '\\r');
  text = text.replace(/\r\n/g, '\n');
  text = text.replace(/\r/g, '\n');

  // 4. Repair tab (\t = \x09) eaten from LaTeX \t-commands (\times, \theta, \tau, \tan, \text, \to, \tfrac, \tilde, \triangle, \therefore, \top)
  text = text.replace(
    /\t(?=(?:imes|heta|au|an|extbf|extit|ext|frac|ilde|riangle|herefore|op|o)(?![a-zA-Z]))/g,
    '\\t'
  );

  // 5. Repair newline (\n) eaten ONLY inside inline `$...$` math blocks when immediately before \n-commands (\neq, \ne, \nabla, \nu, \not, \notin, \ni, \neg, \nexists, \nleq, \ngeq)
  text = text.replace(/\$([^$\n]*\n[^$]*)\$/g, (_full, inner: string) => {
    const fixedInner = inner.replace(
      /\n(?=(?:eq|e(?:\s|[^a-zA-Z]|$)|abla|u(?:\s|[^a-zA-Z]|$)|ot(?:in)?|i(?:\s|[^a-zA-Z]|$)|eg|exists|leq|geq))/g,
      '\\n'
    );
    return `$${fixedInner}$`;
  });

  // 6. Collapse accidental double-backslash before known LaTeX commands (`\\frac` -> `\frac`, `\\ce{` -> `\ce{`)
  text = text.replace(OVER_ESCAPED_LATEX_RE, '\\');

  // 7. Normalize accidental spaces right inside inline math delimiters (`$ x + y $` -> `$x + y$`)
  //    so scienceMathParser doesn't reject valid math because of leading/trailing whitespace.
  //    Careful to avoid currency ranges like "$100 - $200" by checking that content contains math tokens/letters.
  text = text.replace(/(?<!\\)\$(?!\$)\s+([^$\n]+?)\s+(?<!\\)\$(?!\$)/g, (match, inner: string) => {
    const trimmed = inner.trim();
    if (!trimmed) return match;
    const looksLikeMath = /[\\=^_+\-*/<>]|[a-zA-Z]/.test(trimmed) && !/^\d[\d.,]*$/.test(trimmed);
    return looksLikeMath ? `$${trimmed}$` : match;
  });

  // 8. Repair malformed `\ce H2O` (missing braces) -> `\ce{H2O}` when simple token follows
  text = text.replace(/\\ce\s+([A-Z][A-Za-z0-9()+\-^_]*)/g, '\\ce{$1}');

  return text;
}

/**
 * Recursively sanitizes every string field in a JSON-compatible object/array.
 */
export function deepSanitizeScienceObject<T>(value: T): T {
  if (typeof value === 'string') {
    return sanitizeScienceText(value) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => deepSanitizeScienceObject(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      out[k] = deepSanitizeScienceObject(v);
    }
    return out as T;
  }
  return value;
}

/**
 * Audits a text string for broken LaTeX / formula artifacts (control chars, unbalanced `$`,
 * unmatched `{}` inside math expressions, or malformed `\ce`).
 */
export function detectBrokenFormulaIssues(input: string): string[] {
  const issues: string[] = [];
  const text = String(input || '');
  if (!text) return issues;

  if (/[\x08\x0c]/.test(text)) {
    issues.push('Ditemukan karakter kontrol JSON terpotong (\\b atau \\f) pada teks rumus.');
  }

  // Check unbalanced single `$` (ignoring escaped `\$` and display `$$`)
  const withoutEscapedAndDisplay = text
    .replace(/\\\$/g, '')
    .replace(/\$\$[\s\S]*?\$\$/g, '');
  if (withoutEscapedAndDisplay.includes('$$')) {
    issues.push('Delimiter display math $$ tidak berpasangan.');
  } else {
    const dollarCount = (withoutEscapedAndDisplay.match(/\$/g) || []).length;
    // Ignore obvious single-currency usage like "$50" when dollarCount === 1
    const isLikelySingleCurrency =
      dollarCount === 1 && /\$\d[\d.,]*/.test(withoutEscapedAndDisplay);
    if (dollarCount % 2 !== 0 && !isLikelySingleCurrency) {
      issues.push('Delimiter inline math $ tidak berpasangan.');
    }
  }

  // Check balanced braces inside each `$...$` or `$$...$$` math block
  const mathBlocks = text.match(/\$\$[\s\S]*?\$\$|\$[^$\n]+?\$/g) || [];
  for (const block of mathBlocks) {
    let depth = 0;
    let negative = false;
    for (let i = 0; i < block.length; i++) {
      if (block[i] === '\\') {
        i += 1;
        continue;
      }
      if (block[i] === '{') depth += 1;
      else if (block[i] === '}') {
        depth -= 1;
        if (depth < 0) negative = true;
      }
    }
    if (depth !== 0 || negative) {
      issues.push(`Kurung kurawal {} tidak seimbang pada rumus: ${block.slice(0, 60)}`);
    }
  }

  // Check broken \ce without `{`
  if (/\\ce(?![{a-zA-Z])/.test(text)) {
    issues.push('Notasi reaksi kimia \\ce tidak diikuti kurung kurawal { ... }.');
  }

  return issues;
}

/**
 * Recursively collects all broken formula issues across an entire structured document.
 */
export function auditDocumentFormulas(obj: any): string[] {
  const issues: string[] = [];
  const visit = (val: any) => {
    if (typeof val === 'string') {
      issues.push(...detectBrokenFormulaIssues(val));
    } else if (Array.isArray(val)) {
      val.forEach(visit);
    } else if (val && typeof val === 'object') {
      Object.values(val).forEach(visit);
    }
  };
  visit(obj);
  return Array.from(new Set(issues));
}
