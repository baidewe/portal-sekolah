/**
 * Smart MIPA Equation & Microsoft Word Copy-Paste Adapter
 *
 * Lightweight, zero-dependency converter for Math, Physics, Chemistry, and Biology teachers:
 * 1. Converts Microsoft Word OMML (<m:oMath>) XML nodes & clipboard blocks -> KaTeX LaTeX
 * 2. Converts MathML (<math>) from Word Online / LibreOffice / Web -> KaTeX LaTeX
 * 3. Converts Word HTML <sub> / <sup> (e.g., H<sub>2</sub>SO<sub>4</sub>, Fe<sup>3+</sup>, x<sup>2</sup>) -> KaTeX LaTeX
 * 4. Provides compact 1-click MIPA Formula Toolbar presets (Mat / Fis / Kim / Bio)
 * 5. Compresses pasted/uploaded diagrams/graphs client-side to keep payloads small
 */

// ============================================================================
// 1. Symbol Mapping Helpers (Unicode Math/Greek -> LaTeX inside math mode)
// ============================================================================

const MATH_UNICODE_TO_LATEX: Record<string, string> = {
  '×': '\\times ',
  '÷': '\\div ',
  '±': '\\pm ',
  '∓': '\\mp ',
  '≤': '\\le ',
  '≥': '\\ge ',
  '≠': '\\ne ',
  '≈': '\\approx ',
  '≡': '\\equiv ',
  '∝': '\\propto ',
  '∞': '\\infty ',
  '·': '\\cdot ',
  '⋅': '\\cdot ',
  '∙': '\\cdot ',
  '→': '\\rightarrow ',
  '←': '\\leftarrow ',
  '↔': '\\leftrightarrow ',
  '⇌': '\\rightleftharpoons ',
  '⇒': '\\Rightarrow ',
  '⇔': '\\Leftrightarrow ',
  '°': '^\\circ ',
  '′': "'",
  '″': "''",
  '−': '-',
  '–': '-',
  '—': '-',
  'α': '\\alpha ',
  'β': '\\beta ',
  'γ': '\\gamma ',
  'δ': '\\delta ',
  'ε': '\\varepsilon ',
  'ζ': '\\zeta ',
  'η': '\\eta ',
  'θ': '\\theta ',
  'λ': '\\lambda ',
  'μ': '\\mu ',
  'ν': '\\nu ',
  'ξ': '\\xi ',
  'π': '\\pi ',
  'ρ': '\\rho ',
  'σ': '\\sigma ',
  'τ': '\\tau ',
  'φ': '\\varphi ',
  'ϕ': '\\phi ',
  'χ': '\\chi ',
  'ψ': '\\psi ',
  'ω': '\\omega ',
  'Γ': '\\Gamma ',
  'Δ': '\\Delta ',
  'Θ': '\\Theta ',
  'Λ': '\\Lambda ',
  'Π': '\\Pi ',
  'Σ': '\\Sigma ',
  'Φ': '\\Phi ',
  'Ψ': '\\Psi ',
  'Ω': '\\Omega ',
  '∂': '\\partial ',
  '∇': '\\nabla ',
  '∫': '\\int ',
  '∬': '\\iint ',
  '∮': '\\oint ',
  '∑': '\\sum ',
  '∏': '\\prod ',
  '√': '\\sqrt',
  '∈': '\\in ',
  '∉': '\\notin ',
  '⊂': '\\subset ',
  '⊆': '\\subseteq ',
  '∪': '\\cup ',
  '∩': '\\cap ',
  '∅': '\\emptyset ',
  '∀': '\\forall ',
  '∃': '\\exists ',
  '⊥': '\\perp ',
  '∥': '\\parallel ',
  '∠': '\\angle ',
  '△': '\\triangle ',
};

const KNOWN_MATH_FUNCTIONS = new Set([
  'sin',
  'cos',
  'tan',
  'csc',
  'sec',
  'cot',
  'arcsin',
  'arccos',
  'arctan',
  'sinh',
  'cosh',
  'tanh',
  'log',
  'ln',
  'lg',
  'lim',
  'max',
  'min',
  'det',
  'gcd',
  'exp',
  'mod',
]);

function mapMathTextToLatex(raw: string): string {
  if (!raw) return '';
  let out = '';
  for (const ch of raw) {
    if (MATH_UNICODE_TO_LATEX[ch]) {
      out += MATH_UNICODE_TO_LATEX[ch];
    } else {
      out += ch;
    }
  }
  return out.replace(/\s{2,}/g, ' ');
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&minus;/gi, '-')
    .replace(/&times;/gi, '×')
    .replace(/&divide;/gi, '÷')
    .replace(/&plusmn;/gi, '±')
    .replace(/&deg;/gi, '°')
    .replace(/&le;/gi, '≤')
    .replace(/&ge;/gi, '≥')
    .replace(/&ne;/gi, '≠')
    .replace(/&rarr;/gi, '→')
    .replace(/&larr;/gi, '←')
    .replace(/&harr;/gi, '↔')
    .replace(/&alpha;/g, 'α')
    .replace(/&beta;/g, 'β')
    .replace(/&gamma;/g, 'γ')
    .replace(/&delta;/g, 'δ')
    .replace(/&Delta;/g, 'Δ')
    .replace(/&theta;/g, 'θ')
    .replace(/&lambda;/g, 'λ')
    .replace(/&mu;/g, 'μ')
    .replace(/&pi;/g, 'π')
    .replace(/&rho;/g, 'ρ')
    .replace(/&sigma;/g, 'σ')
    .replace(/&omega;/g, 'ω')
    .replace(/&Omega;/g, 'Ω')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      try {
        return String.fromCodePoint(parseInt(hex, 16));
      } catch {
        return '';
      }
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      try {
        return String.fromCodePoint(parseInt(dec, 10));
      } catch {
        return '';
      }
    });
}

// ============================================================================
// 2. Minimal Lightweight XML Node Interface (Works in both Browser DOM & Node)
// ============================================================================

interface MiniXmlNode {
  localName: string;
  attrs: Record<string, string>;
  children: MiniXmlNode[];
  text: string;
}

function domElementToMiniNode(el: Element): MiniXmlNode {
  const localName = (el.localName || el.tagName.replace(/^.*:/, '')).toLowerCase();
  const attrs: Record<string, string> = {};
  if (el.attributes) {
    for (let i = 0; i < el.attributes.length; i++) {
      const a = el.attributes[i];
      const key = (a.localName || a.name.replace(/^.*:/, '')).toLowerCase();
      attrs[key] = a.value;
    }
  }
  const children: MiniXmlNode[] = [];
  let directText = '';
  for (let i = 0; i < el.childNodes.length; i++) {
    const c = el.childNodes[i];
    if (c.nodeType === 1) {
      children.push(domElementToMiniNode(c as Element));
    } else if (c.nodeType === 3) {
      directText += c.nodeValue || '';
    }
  }
  return { localName, attrs, children, text: directText };
}

/**
 * Tiny recursive-descent XML parser for OMML & MathML fragments (works identically
 * in Node unit tests and browser clipboard strings without DOMParser quirks on
 * undeclared Word namespaces like m:oMath).
 */
function parseXmlFragment(xml: string): MiniXmlNode {
  const root: MiniXmlNode = { localName: '__root__', attrs: {}, children: [], text: '' };
  const stack: MiniXmlNode[] = [root];
  const tokenRegex = /<!--[\s\S]*?-->|<\/([a-zA-Z0-9_:-]+)\s*>|<([a-zA-Z0-9_:-]+)([^>]*?)(\/?)>|([^<]+)/g;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(xml)) !== null) {
    const [, closeTag, openTag, rawAttrs, selfClose, textChunk] = match;
    const top = stack[stack.length - 1];

    if (closeTag) {
      const closeLocal = closeTag.replace(/^.*:/, '').toLowerCase();
      for (let i = stack.length - 1; i >= 1; i--) {
        if (stack[i].localName === closeLocal) {
          stack.length = i;
          break;
        }
      }
    } else if (openTag) {
      const openLocal = openTag.replace(/^.*:/, '').toLowerCase();
      const attrs: Record<string, string> = {};
      if (rawAttrs) {
        const attrRegex = /([a-zA-Z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
        let am: RegExpExecArray | null;
        while ((am = attrRegex.exec(rawAttrs)) !== null) {
          const k = am[1].replace(/^.*:/, '').toLowerCase();
          attrs[k] = decodeHtmlEntities(am[2] ?? am[3] ?? am[4] ?? '');
        }
      }
      const node: MiniXmlNode = { localName: openLocal, attrs, children: [], text: '' };
      top.children.push(node);
      if (!selfClose) {
        stack.push(node);
      }
    } else if (textChunk) {
      top.text += decodeHtmlEntities(textChunk);
    }
  }
  return root;
}

function findChild(node: MiniXmlNode, localName: string): MiniXmlNode | undefined {
  return node.children.find((c) => c.localName === localName);
}

function findChildren(node: MiniXmlNode, localName: string): MiniXmlNode[] {
  return node.children.filter((c) => c.localName === localName);
}

function collectText(node: MiniXmlNode): string {
  let out = node.text || '';
  for (const c of node.children) {
    out += collectText(c);
  }
  return out;
}

// ============================================================================
// 3. Microsoft Word OMML (<m:oMath>) -> LaTeX Converter
// ============================================================================

function mapNaryOperator(chr?: string): string {
  switch ((chr || '∫').trim()) {
    case '∑':
      return '\\sum';
    case '∏':
      return '\\prod';
    case '∬':
      return '\\iint';
    case '∮':
      return '\\oint';
    case '⋃':
    case '∪':
      return '\\bigcup';
    case '⋂':
    case '∩':
      return '\\bigcap';
    case '∫':
    default:
      return '\\int';
  }
}

function mapAccentLatex(chr?: string): string {
  switch ((chr || '').trim()) {
    case '⃗':
    case '→':
      return '\\vec';
    case '̂':
    case '^':
      return '\\hat';
    case '̃':
    case '~':
      return '\\tilde';
    case '̇':
    case '˙':
      return '\\dot';
    case '̈':
      return '\\ddot';
    case '̄':
    case '¯':
    case '_':
    default:
      return '\\bar';
  }
}

function mapDelimiter(ch: string, side: 'left' | 'right'): string {
  const c = ch.trim();
  if (!c) return side === 'left' ? '\\left(' : '\\right)';
  if (c === '{') return side === 'left' ? '\\left\\{' : '\\right\\{';
  if (c === '}') return side === 'left' ? '\\left\\}' : '\\right\\}';
  if (c === '|' || c === '∣') return side === 'left' ? '\\left|' : '\\right|';
  if (c === '‖') return side === 'left' ? '\\left\\|' : '\\right\\|';
  if ('()[]'.includes(c)) return side === 'left' ? `\\left${c}` : `\\right${c}`;
  return c;
}

function ommlNodeToLatex(node: MiniXmlNode): string {
  switch (node.localName) {
    case '__root__':
    case 'omathpara':
    case 'omath':
    case 'e':
    case 'num':
    case 'den':
    case 'sup':
    case 'sub':
    case 'deg':
    case 'lim':
    case 'fname':
    case 'box':
    case 'borderbox':
    case 'groupchr':
    case 'phant':
      return node.children.map(ommlNodeToLatex).join('');

    case 'r': {
      // Check if plain/normal text run inside equation (m:rPr -> m:nor)
      const rPr = findChild(node, 'rpr');
      const isNormalText = !!(rPr && findChild(rPr, 'nor'));
      const tNodes = findChildren(node, 't');
      const raw = tNodes.length > 0 ? tNodes.map(collectText).join('') : collectText(node);
      if (!raw) return '';
      if (isNormalText && /^[A-Za-z0-9\s.,/%-]+$/.test(raw)) {
        return `\\text{${raw}}`;
      }
      const trimmed = raw.trim();
      if (KNOWN_MATH_FUNCTIONS.has(trimmed.toLowerCase())) {
        return `\\${trimmed.toLowerCase()} `;
      }
      return mapMathTextToLatex(raw);
    }

    case 't':
      return mapMathTextToLatex(collectText(node));

    case 'f': {
      const num = findChild(node, 'num');
      const den = findChild(node, 'den');
      const numTex = num ? ommlNodeToLatex(num).trim() : '';
      const denTex = den ? ommlNodeToLatex(den).trim() : '';
      if (!numTex && !denTex) return '';
      return `\\frac{${numTex}}{${denTex}}`;
    }

    case 'ssup': {
      const base = findChild(node, 'e');
      const sup = findChild(node, 'sup');
      const bTex = base ? ommlNodeToLatex(base).trim() : '';
      const sTex = sup ? ommlNodeToLatex(sup).trim() : '';
      return `${bTex}^{${sTex}}`;
    }

    case 'ssub': {
      const base = findChild(node, 'e');
      const sub = findChild(node, 'sub');
      const bTex = base ? ommlNodeToLatex(base).trim() : '';
      const sTex = sub ? ommlNodeToLatex(sub).trim() : '';
      return `${bTex}_{${sTex}}`;
    }

    case 'ssubsup': {
      const base = findChild(node, 'e');
      const sub = findChild(node, 'sub');
      const sup = findChild(node, 'sup');
      const bTex = base ? ommlNodeToLatex(base).trim() : '';
      const subTex = sub ? ommlNodeToLatex(sub).trim() : '';
      const supTex = sup ? ommlNodeToLatex(sup).trim() : '';
      return `${bTex}_{${subTex}}^{${supTex}}`;
    }

    case 'spre': {
      // Isotopes & pre-scripts, e.g. 14_6 C
      const base = findChild(node, 'e');
      const sub = findChild(node, 'sub');
      const sup = findChild(node, 'sup');
      const bTex = base ? ommlNodeToLatex(base).trim() : '';
      const subTex = sub ? ommlNodeToLatex(sub).trim() : '';
      const supTex = sup ? ommlNodeToLatex(sup).trim() : '';
      const pre = `{}${supTex ? `^{${supTex}}` : ''}${subTex ? `_{${subTex}}` : ''}`;
      return `${pre}${bTex}`;
    }

    case 'rad': {
      const deg = findChild(node, 'deg');
      const base = findChild(node, 'e');
      const degTex = deg ? ommlNodeToLatex(deg).trim() : '';
      const baseTex = base ? ommlNodeToLatex(base).trim() : '';
      return degTex ? `\\sqrt[${degTex}]{${baseTex}}` : `\\sqrt{${baseTex}}`;
    }

    case 'nary': {
      const naryPr = findChild(node, 'narypr');
      const chrNode = naryPr ? findChild(naryPr, 'chr') : undefined;
      const op = mapNaryOperator(chrNode?.attrs?.val);
      const sub = findChild(node, 'sub');
      const sup = findChild(node, 'sup');
      const body = findChild(node, 'e');
      const subTex = sub ? ommlNodeToLatex(sub).trim() : '';
      const supTex = sup ? ommlNodeToLatex(sup).trim() : '';
      const bodyTex = body ? ommlNodeToLatex(body).trim() : '';
      return `${op}${subTex ? `_{${subTex}}` : ''}${supTex ? `^{${supTex}}` : ''} ${bodyTex}`.trim();
    }

    case 'd': {
      const dPr = findChild(node, 'dpr');
      const begChr = dPr ? findChild(dPr, 'begchr')?.attrs?.val : '(';
      const endChr = dPr ? findChild(dPr, 'endchr')?.attrs?.val : ')';
      const sepChr = dPr ? findChild(dPr, 'sepchr')?.attrs?.val : ', ';
      const items = findChildren(node, 'e').map((e) => ommlNodeToLatex(e).trim());
      const left = begChr === '' ? '\\left.' : mapDelimiter(begChr ?? '(', 'left');
      const right = endChr === '' ? '\\right.' : mapDelimiter(endChr ?? ')', 'right');
      return `${left}${items.join(sepChr ?? ', ')}${right}`;
    }

    case 'm': {
      const rows = findChildren(node, 'mr').map((mr) =>
        findChildren(mr, 'e')
          .map((cell) => ommlNodeToLatex(cell).trim())
          .join(' & ')
      );
      if (rows.length === 0) return '';
      return `\\begin{matrix} ${rows.join(' \\\\ ')} \\end{matrix}`;
    }

    case 'eqarr': {
      const rows = findChildren(node, 'e').map((e) => ommlNodeToLatex(e).trim());
      if (rows.length <= 1) return rows[0] || '';
      return `\\begin{aligned} ${rows.join(' \\\\ ')} \\end{aligned}`;
    }

    case 'func': {
      const fName = findChild(node, 'fname');
      const arg = findChild(node, 'e');
      const fnRaw = fName ? ommlNodeToLatex(fName).trim() : '';
      const argTex = arg ? ommlNodeToLatex(arg).trim() : '';
      const fnClean = KNOWN_MATH_FUNCTIONS.has(fnRaw.toLowerCase()) ? `\\${fnRaw.toLowerCase()}` : fnRaw;
      return `${fnClean} ${argTex}`.trim();
    }

    case 'limlow': {
      const base = findChild(node, 'e');
      const lim = findChild(node, 'lim');
      const bTex = base ? ommlNodeToLatex(base).trim() : '';
      const lTex = lim ? ommlNodeToLatex(lim).trim() : '';
      const bNorm = bTex.toLowerCase() === 'lim' ? '\\lim' : bTex;
      return `${bNorm}_{${lTex}}`;
    }

    case 'limupp': {
      const base = findChild(node, 'e');
      const lim = findChild(node, 'lim');
      const bTex = base ? ommlNodeToLatex(base).trim() : '';
      const lTex = lim ? ommlNodeToLatex(lim).trim() : '';
      return `\\overset{${lTex}}{${bTex}}`;
    }

    case 'acc': {
      const accPr = findChild(node, 'accpr');
      const chr = accPr ? findChild(accPr, 'chr')?.attrs?.val : undefined;
      const base = findChild(node, 'e');
      const bTex = base ? ommlNodeToLatex(base).trim() : '';
      return `${mapAccentLatex(chr)}{${bTex}}`;
    }

    case 'bar': {
      const barPr = findChild(node, 'barpr');
      const pos = barPr ? findChild(barPr, 'pos')?.attrs?.val : 'top';
      const base = findChild(node, 'e');
      const bTex = base ? ommlNodeToLatex(base).trim() : '';
      return pos === 'bot' ? `\\underline{${bTex}}` : `\\overline{${bTex}}`;
    }

    // Properties & non-printable XML nodes
    case 'rpr':
    case 'ppr':
    case 'fpr':
    case 'radpr':
    case 'narypr':
    case 'dpr':
    case 'mpr':
    case 'accpr':
    case 'barpr':
    case 'ctrlpr':
    case 'ssuppr':
    case 'ssubpr':
    case 'ssubsuppr':
    case 'sprepr':
    case 'funcpr':
    case 'limlowpr':
    case 'limupppr':
      return '';

    default:
      return node.children.map(ommlNodeToLatex).join('');
  }
}

function finalizeLatexString(raw: string): string {
  return raw
    .replace(/\s{2,}/g, ' ')
    .replace(/\{\s+/g, '{')
    .replace(/\s+\}/g, '}')
    .trim();
}

export function ommlElementToLatex(el: Element): string {
  const mini = domElementToMiniNode(el);
  return finalizeLatexString(ommlNodeToLatex(mini));
}

export function ommlXmlToLatex(xml: string): string {
  const root = parseXmlFragment(xml);
  return finalizeLatexString(ommlNodeToLatex(root));
}

// ============================================================================
// 4. MathML (<math>) -> LaTeX Converter (Word Online / LibreOffice / Web)
// ============================================================================

function mathMlNodeToLatex(node: MiniXmlNode): string {
  switch (node.localName) {
    case '__root__':
    case 'math':
    case 'mrow':
    case 'mstyle':
    case 'mpadded':
    case 'semantics':
      return node.children.map(mathMlNodeToLatex).join('');

    case 'annotation':
    case 'annotation-xml':
      return '';

    case 'mi':
    case 'mn':
    case 'mo': {
      const txt = collectText(node).trim();
      if (!txt) return '';
      if (node.localName === 'mi' && KNOWN_MATH_FUNCTIONS.has(txt.toLowerCase())) {
        return `\\${txt.toLowerCase()} `;
      }
      return mapMathTextToLatex(txt);
    }

    case 'mtext': {
      const txt = collectText(node);
      return txt.trim() ? `\\text{${txt}}` : '';
    }

    case 'mfrac': {
      const [num, den] = node.children;
      return `\\frac{${num ? mathMlNodeToLatex(num).trim() : ''}}{${den ? mathMlNodeToLatex(den).trim() : ''}}`;
    }

    case 'msup': {
      const [base, sup] = node.children;
      return `${base ? mathMlNodeToLatex(base).trim() : ''}^{${sup ? mathMlNodeToLatex(sup).trim() : ''}}`;
    }

    case 'msub': {
      const [base, sub] = node.children;
      return `${base ? mathMlNodeToLatex(base).trim() : ''}_{${sub ? mathMlNodeToLatex(sub).trim() : ''}}`;
    }

    case 'msubsup': {
      const [base, sub, sup] = node.children;
      return `${base ? mathMlNodeToLatex(base).trim() : ''}_{${sub ? mathMlNodeToLatex(sub).trim() : ''}}^{${sup ? mathMlNodeToLatex(sup).trim() : ''}}`;
    }

    case 'msqrt':
      return `\\sqrt{${node.children.map(mathMlNodeToLatex).join('').trim()}}`;

    case 'mroot': {
      const [base, idx] = node.children;
      return `\\sqrt[${idx ? mathMlNodeToLatex(idx).trim() : ''}]{${base ? mathMlNodeToLatex(base).trim() : ''}}`;
    }

    case 'munder': {
      const [base, under] = node.children;
      return `${base ? mathMlNodeToLatex(base).trim() : ''}_{${under ? mathMlNodeToLatex(under).trim() : ''}}`;
    }

    case 'mover': {
      const [base, over] = node.children;
      const overTxt = over ? collectText(over).trim() : '';
      const baseTex = base ? mathMlNodeToLatex(base).trim() : '';
      if (overTxt === '→' || overTxt === '⃗') return `\\vec{${baseTex}}`;
      if (overTxt === '¯' || overTxt === '‾' || overTxt === '-') return `\\overline{${baseTex}}`;
      return `\\overset{${over ? mathMlNodeToLatex(over).trim() : ''}}{${baseTex}}`;
    }

    case 'munderover': {
      const [base, under, over] = node.children;
      return `${base ? mathMlNodeToLatex(base).trim() : ''}_{${under ? mathMlNodeToLatex(under).trim() : ''}}^{${over ? mathMlNodeToLatex(over).trim() : ''}}`;
    }

    case 'mfenced': {
      const open = node.attrs.open ?? '(';
      const close = node.attrs.close ?? ')';
      const inner = node.children.map(mathMlNodeToLatex).join(', ');
      return `${mapDelimiter(open, 'left')}${inner}${mapDelimiter(close, 'right')}`;
    }

    case 'mtable': {
      const rows = findChildren(node, 'mtr').map((tr) =>
        findChildren(tr, 'mtd')
          .map((td) => mathMlNodeToLatex(td).trim())
          .join(' & ')
      );
      return `\\begin{matrix} ${rows.join(' \\\\ ')} \\end{matrix}`;
    }

    default:
      return node.children.map(mathMlNodeToLatex).join('');
  }
}

export function mathMlXmlToLatex(mathMl: string): string {
  const root = parseXmlFragment(mathMl);
  return finalizeLatexString(mathMlNodeToLatex(root));
}

// ============================================================================
// 5. Microsoft Word / Docs HTML Clipboard -> KaTeX Converter
// ============================================================================

export interface WordClipboardConversionResult {
  text: string;
  convertedEquations: number;
  convertedScripts: number;
  hasRichScience: boolean;
}

/**
 * Converts HTML pasted from Microsoft Word, Google Docs, or LibreOffice into clean
 * KaTeX-ready prose. Preserves Indonesian text while translating:
 * - Word conditional OMML blocks (<!--[if gte msEquation 12]>...<![endif]-->)
 * - Inline <m:oMath> and <math> (MathML)
 * - Chemical/Math <sub> and <sup> tags (H<sub>2</sub>SO<sub>4</sub>, Fe<sup>3+</sup>, x<sup>2</sup>, 10<sup>-5</sup>)
 */
export function convertWordClipboardHtmlToKatex(rawHtml: string): WordClipboardConversionResult {
  if (!rawHtml || !rawHtml.trim()) {
    return { text: '', convertedEquations: 0, convertedScripts: 0, hasRichScience: false };
  }

  let html = rawHtml;
  let convertedEquations = 0;
  let convertedScripts = 0;

  // 1. Strip non-body boilerplate (<head>, <style>, <script>, <xml>)
  html = html
    .replace(/<head\b[^>]*>[\s\S]*?<\/head>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<xml\b[^>]*>[\s\S]*?<\/xml>/gi, '');

  // 2. Remove Word's duplicate non-equation fallback blocks (e.g. <!--[if !msEquation]>...<![endif]-->)
  html = html.replace(/<!--\[if\s+!msEquation\b[^>]*\]>[\s\S]*?<!\[endif\]-->/gi, '');

  // 3. Extract Word conditional OMML blocks: <!--[if gte msEquation 12]><m:oMath>...</m:oMath><![endif]-->
  const eqTokens: string[] = [];
  const stashLatex = (latex: string): string => {
    const clean = finalizeLatexString(latex);
    if (!clean) return '';
    convertedEquations += 1;
    const token = `@@CBTEQ${eqTokens.length}@@`;
    eqTokens.push(`$${clean}$`);
    return ` ${token} `;
  };

  html = html.replace(
    /<!--\[if\s+gte\s+msEquation[^\]]*\]>([\s\S]*?)<!\[endif\]-->/gi,
    (_m, inner) => {
      const latex = ommlXmlToLatex(inner);
      return latex ? stashLatex(latex) : '';
    }
  );

  // 4. Remove remaining HTML comments
  html = html.replace(/<!--[\s\S]*?-->/g, '');

  // 5. Inline <m:oMathPara> or <m:oMath> tags
  html = html.replace(/<m:oMathPara\b[^>]*>[\s\S]*?<\/m:oMathPara>/gi, (m) => {
    const latex = ommlXmlToLatex(m);
    return latex ? stashLatex(latex) : '';
  });
  html = html.replace(/<m:oMath\b[^>]*>[\s\S]*?<\/m:oMath>/gi, (m) => {
    const latex = ommlXmlToLatex(m);
    return latex ? stashLatex(latex) : '';
  });

  // 6. Inline MathML <math>...</math> tags
  html = html.replace(/<math\b[^>]*>[\s\S]*?<\/math>/gi, (m) => {
    const latex = mathMlXmlToLatex(m);
    return latex ? stashLatex(latex) : '';
  });

  // 7. Normalize Word CSS superscript/subscript spans (<span style="vertical-align:super"> -> <sup>)
  html = html.replace(
    /<span\b[^>]*style=["'][^"']*vertical-align\s*:\s*super[^"']*["'][^>]*>([\s\S]*?)<\/span>/gi,
    '<sup>$1</sup>'
  );
  html = html.replace(
    /<span\b[^>]*style=["'][^"']*vertical-align\s*:\s*sub[^"']*["'][^>]*>([\s\S]*?)<\/span>/gi,
    '<sub>$1</sub>'
  );

  // 8. Normalize raw HTML source newlines to spaces (standard HTML whitespace), then turn block/br tags into real newlines
  html = html
    .replace(/\r?\n/g, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<\/td>\s*<td\b[^>]*>/gi, '\t');

  // Unwrap all tags EXCEPT <sub> and <sup>
  html = html.replace(/<(?!\/?(?:sub|sup)\b)[^>]+>/gi, '');
  html = decodeHtmlEntities(html);

  // 9. Convert rich scientific/chemical chains containing <sub> and/or <sup> into clean KaTeX!
  // Matches tokens like:
  //   H<sub>2</sub>SO<sub>4</sub>, Ca(OH)<sub>2</sub>, Fe<sup>3+</sup>, SO<sub>4</sub><sup>2-</sup>,
  //   10<sup>-5</sup>, x<sup>2</sup>, m/s<sup>2</sup>, 30<sup>o</sup>C
  const scriptChainRegex =
    /([A-Za-z0-9()[\]/.,×·+-]*?(?:<(?:sub|sup)>[^<]{1,24}<\/(?:sub|sup)>[A-Za-z0-9()[\]/.,+-]*)+)/gi;

  html = html.replace(scriptChainRegex, (segment) => {
    const rawTrimmed = segment.trim();
    if (!rawTrimmed) return segment;

    // Peel trailing sentence punctuation (.,;:?!) outside the KaTeX span
    const trailingPunctMatch = rawTrimmed.match(/([.,;:?!]+)$/);
    const trailingPunct = trailingPunctMatch ? trailingPunctMatch[1] : '';
    const cleanSeg = trailingPunct
      ? rawTrimmed.slice(0, rawTrimmed.length - trailingPunct.length)
      : rawTrimmed;
    if (!cleanSeg) return segment;

    // Special case: temperature degrees like 30<sup>o</sup>C or 100<sup>0</sup>C
    const degreeMatch = cleanSeg.match(/^(\d+(?:[.,]\d+)?)<sup>\s*[oO0°]\s*<\/sup>([CFK]?)$/);
    if (degreeMatch) {
      convertedScripts += 1;
      const [, num, unit] = degreeMatch;
      const latex = unit ? `${num}^\\circ\\text{${unit}}` : `${num}^\\circ`;
      const token = `@@CBTSCR${eqTokens.length}@@`;
      eqTokens.push(`$${latex}$`);
      return `${token}${trailingPunct}`;
    }

    // Build LaTeX expression from pieces
    const parts: string[] = [];
    const pieceRegex = /<(sub|sup)>([^<]+)<\/(?:sub|sup)>|([^<]+)/gi;
    let pm: RegExpExecArray | null;
    const isLikelyChemOrUnit =
      /<sub>/.test(cleanSeg) ||
      /[A-Z][a-z]?<sup>\s*\d*[+-]\s*<\/sup>/.test(cleanSeg) ||
      /\/[a-zA-Z]+<sup>/.test(cleanSeg);

    while ((pm = pieceRegex.exec(cleanSeg)) !== null) {
      const [, tag, tagContent, plainPart] = pm;
      if (tag) {
        const inner = mapMathTextToLatex(tagContent.trim());
        parts.push(tag.toLowerCase() === 'sup' ? `^{${inner}}` : `_{${inner}}`);
      } else if (plainPart) {
        if (isLikelyChemOrUnit && /[A-Za-z]/.test(plainPart)) {
          // Wrap chemical/unit letters in \text{...} so KaTeX renders upright (IUPAC / SI style)
          parts.push(
            plainPart.replace(/([A-Za-z]+(?:\/[A-Za-z]+)*)/g, '\\text{$1}')
          );
        } else {
          parts.push(mapMathTextToLatex(plainPart));
        }
      }
    }

    const joined = finalizeLatexString(parts.join(''));
    if (!joined) return segment;
    convertedScripts += 1;
    const token = `@@CBTSCR${eqTokens.length}@@`;
    eqTokens.push(`$${joined}$`);
    return `${token}${trailingPunct}`;
  });

  // 10. Restore stashed LaTeX tokens
  let finalText = html;
  eqTokens.forEach((latexExpr, idx) => {
    finalText = finalText
      .replace(`@@CBTEQ${idx}@@`, latexExpr)
      .replace(`@@CBTSCR${idx}@@`, latexExpr);
  });

  // Clean whitespace while preserving intentional newlines
  finalText = finalText
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

  return {
    text: finalText,
    convertedEquations,
    convertedScripts,
    hasRichScience: convertedEquations > 0 || convertedScripts > 0,
  };
}

// ============================================================================
// 6. MIPA 1-Click Formula Toolbar Presets (Matematika, Fisika, Kimia, Biologi)
// ============================================================================

export interface MipaFormulaPreset {
  id: string;
  label: string;
  title: string;
  snippet: string;
}

export interface MipaFormulaGroup {
  id: 'mat' | 'fis' | 'kim' | 'bio';
  label: string;
  items: MipaFormulaPreset[];
}

export const MIPA_FORMULA_TOOLBAR_GROUPS: MipaFormulaGroup[] = [
  {
    id: 'mat',
    label: 'Matematika',
    items: [
      { id: 'frac', label: 'a/b', title: 'Pecahan', snippet: '$\\frac{a}{b}$' },
      { id: 'pow', label: 'x²', title: 'Pangkat', snippet: '$x^{2}$' },
      { id: 'sqrt', label: '√x', title: 'Akar Kuadrat', snippet: '$\\sqrt{x}$' },
      { id: 'nroot', label: 'ⁿ√x', title: 'Akar Pangkat n', snippet: '$\\sqrt[3]{x}$' },
      { id: 'int', label: '∫', title: 'Integral Tentu', snippet: '$\\int_{a}^{b} f(x)\\,dx$' },
      { id: 'sum', label: 'Σ', title: 'Notasi Sigma', snippet: '$\\sum_{i=1}^{n} x_i$' },
      { id: 'lim', label: 'lim', title: 'Limit', snippet: '$\\lim_{x \\to 0} \\frac{\\sin x}{x}$' },
      { id: 'matrix', label: '[M]', title: 'Matriks 2×2', snippet: '$\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}$' },
      { id: 'trig', label: 'sin θ', title: 'Trigonometri', snippet: '$\\sin \\theta$' },
      { id: 'log', label: 'ᵃlog b', title: 'Logaritma', snippet: '$^{2}\\log 8$' },
      { id: 'ineq', label: '≤ ≥ ≠', title: 'Pertidaksamaan', snippet: '$\\le$' },
      { id: 'pm', label: '±', title: 'Plus Minus', snippet: '$\\pm$' },
    ],
  },
  {
    id: 'fis',
    label: 'Fisika',
    items: [
      { id: 'vec', label: 'F⃗', title: 'Vektor', snippet: '$\\vec{F}$' },
      { id: 'delta', label: 'Δ', title: 'Delta / Perubahan', snippet: '$\\Delta x$' },
      { id: 'ms2', label: 'm/s²', title: 'Satuan Percepatan', snippet: '$\\text{m/s}^2$' },
      { id: 'sci', label: '×10ⁿ', title: 'Notasi Ilmiah', snippet: '$3 \\times 10^{8}$' },
      { id: 'ohm', label: 'Ω', title: 'Ohm (Hambatan)', snippet: '$\\Omega$' },
      { id: 'mu', label: 'μ', title: 'Mikro / Koefisien Gesek', snippet: '$\\mu$' },
      { id: 'lambda', label: 'λ', title: 'Panjang Gelombang', snippet: '$\\lambda$' },
      { id: 'rho', label: 'ρ', title: 'Massa Jenis', snippet: '$\\rho$' },
      { id: 'theta', label: 'θ', title: 'Sudut Theta', snippet: '$\\theta$' },
      { id: 'deg', label: '°C', title: 'Derajat Celcius', snippet: '$25^\\circ\\text{C}$' },
    ],
  },
  {
    id: 'kim',
    label: 'Kimia',
    items: [
      { id: 'h2o', label: 'H₂O', title: 'Rumus Molekul (Indeks)', snippet: '$\\text{H}_2\\text{SO}_4$' },
      { id: 'ion', label: 'Fe³⁺', title: 'Muatan Ion (IUPAC)', snippet: '$\\text{Fe}^{3+}$' },
      { id: 'anion', label: 'SO₄²⁻', title: 'Ion Poliatomik', snippet: '$\\text{SO}_4^{2-}$' },
      { id: 'arrow', label: '→', title: 'Panah Reaksi', snippet: '$\\rightarrow$' },
      { id: 'eq', label: '⇌', title: 'Kesetimbangan Kimia', snippet: '$\\rightleftharpoons$' },
      { id: 'dh', label: 'ΔH', title: 'Perubahan Entalpi', snippet: '$\\Delta H = -285\\text{ kJ/mol}$' },
      { id: 'conc', label: '[H⁺]', title: 'Konsentrasi Molar', snippet: '$[\\text{H}^+] = 10^{-3}\\text{ M}$' },
      { id: 'iso', label: '¹⁴₆C', title: 'Notasi Isotop', snippet: '${}^{14}_{6}\\text{C}$' },
    ],
  },
  {
    id: 'bio',
    label: 'Biologi',
    items: [
      { id: 'cross', label: 'P₁ × P₂', title: 'Persilangan Genetika', snippet: '$\\text{AaBb} \\times \\text{AaBb}$' },
      { id: 'co2', label: 'CO₂ / O₂', title: 'Gas Fotosintesis/Respirasi', snippet: '$6\\text{CO}_2 + 6\\text{H}_2\\text{O} \\rightarrow \\text{C}_6\\text{H}_{12}\\text{O}_6 + 6\\text{O}_2$' },
      { id: 'um', label: 'μm', title: 'Mikrometer (Sel)', snippet: '$10\\,\\mu\\text{m}$' },
      { id: 'temp', label: '37°C', title: 'Suhu Enzim', snippet: '$37^\\circ\\text{C}$' },
      { id: 'f1', label: 'F₁ / F₂', title: 'Filial Genetika', snippet: '$F_1$' },
      { id: 'ratio', label: '9:3:3:1', title: 'Rasio Fenotipe', snippet: '$9 : 3 : 3 : 1$' },
    ],
  },
];

// ============================================================================
// 7. Client-Side Diagram / Image Compression (for Ctrl+V Screenshot / Upload)
// ============================================================================

/**
 * Compresses an uploaded or clipboard-pasted image (PNG/JPEG/WebP) to a lightweight
 * data URL (max 960px, quality 0.82 -> typically 25-80 KB) so database rows stay fast.
 */
export async function compressImageToDataUrl(
  file: File,
  maxDimension = 960,
  quality = 0.82
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('File bukan gambar yang valid.'));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        // White background for transparent PNG diagrams so dark-mode / print stays readable
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        try {
          const webp = canvas.toDataURL('image/webp', quality);
          if (webp.startsWith('data:image/webp')) {
            resolve(webp);
            return;
          }
        } catch {
          // fallback to jpeg
        }
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
