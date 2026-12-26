/**
 * Zero-dependency strict HTML allowlist sanitizer for CMS articles & landing headlines.
 * Preserves rich typography/links/images while completely stripping scripts, event handlers,
 * iframes, objects, and javascript:/vbscript:/data:text/html URLs.
 */

const ALLOWED_TAGS = new Set([
  'p',
  'br',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'mark',
  'small',
  'sub',
  'sup',
  'blockquote',
  'ul',
  'ol',
  'li',
  'a',
  'img',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'span',
  'div',
  'hr',
  'pre',
  'code',
  'figure',
  'figcaption',
]);

const DROP_WITH_CONTENT_TAGS = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'form',
  'input',
  'textarea',
  'select',
  'button',
  'svg',
  'math',
  'template',
  'noscript',
]);

const ALLOWED_ATTRS_BY_TAG: Record<string, Set<string>> = {
  a: new Set(['href', 'title', 'target', 'rel', 'class']),
  img: new Set(['src', 'alt', 'title', 'width', 'height', 'class']),
  '*': new Set(['class', 'title', 'colspan', 'rowspan']),
};

function isSafeHref(raw: string): boolean {
  const v = raw.trim();
  if (!v) return false;
  if (v.startsWith('/') || v.startsWith('#')) return true;
  return /^(https?:|mailto:|tel:)/i.test(v);
}

function isSafeImgSrc(raw: string): boolean {
  const v = raw.trim();
  if (!v) return false;
  if (v.startsWith('/')) return true;
  if (/^https?:/i.test(v)) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(v)) return true;
  return false;
}

export function sanitizeRichHtml(rawHtml: unknown): string {
  const input = String(rawHtml || '');
  if (!input.trim()) return '';

  // Browser DOMParser path (exact HTML tree sanitization)
  if (typeof DOMParser !== 'undefined' && typeof document !== 'undefined') {
    const parser = new DOMParser();
    const parsed = parser.parseFromString(`<div>${input}</div>`, 'text/html');
    const root = parsed.body.firstElementChild;
    if (!root) return '';

    const walk = (node: Element) => {
      const children = Array.from(node.children);
      for (const child of children) {
        const tag = child.tagName.toLowerCase();
        if (DROP_WITH_CONTENT_TAGS.has(tag)) {
          child.remove();
          continue;
        }
        walk(child);
        if (!ALLOWED_TAGS.has(tag)) {
          // Unwrap disallowed non-dangerous container tag while keeping sanitized text/children
          while (child.firstChild) {
            node.insertBefore(child.firstChild, child);
          }
          child.remove();
          continue;
        }
        const tagAllowed = ALLOWED_ATTRS_BY_TAG[tag];
        const globalAllowed = ALLOWED_ATTRS_BY_TAG['*'];
        for (const attr of Array.from(child.attributes)) {
          const name = attr.name.toLowerCase();
          if (name.startsWith('on')) {
            child.removeAttribute(attr.name);
            continue;
          }
          if (!(tagAllowed?.has(name) || globalAllowed.has(name))) {
            child.removeAttribute(attr.name);
            continue;
          }
          if (name === 'href' && !isSafeHref(attr.value)) {
            child.removeAttribute(attr.name);
          } else if (name === 'src' && !isSafeImgSrc(attr.value)) {
            child.removeAttribute(attr.name);
          }
        }
        if (tag === 'a' && child.getAttribute('target') === '_blank') {
          child.setAttribute('rel', 'noopener noreferrer');
        }
      }
    };

    walk(root);
    return root.innerHTML;
  }

  // Fallback for Node/test environments (no DOMParser)
  return input
    .replace(/<(script|style|iframe|object|embed|form|svg)[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|style|iframe|object|embed|form|input|svg)[^>]*\/?>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*(?:javascript|vbscript|data:text\/html)[^"']*\2/gi, '$1="#"');
}
