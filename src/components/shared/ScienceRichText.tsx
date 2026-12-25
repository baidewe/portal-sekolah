import React, { useMemo } from 'react';
import 'katex/dist/katex.min.css';
import { parseScienceSegments, renderLatexToHtml } from './scienceMathParser';

interface ScienceRichTextProps {
  text: string;
  className?: string;
}

/**
 * Safely renders lightweight inline prose typography (outside math mode):
 * - `` `5'-AUG-CGA-UAA-3'` `` -> monospace code chip (DNA/RNA sequences, code tokens)
 * - `**bold**` -> <strong>
 * - `*Homo sapiens*` / `*Oryza sativa*` -> <em> (Biology binomial nomenclature & alleles)
 * Zero dangerouslySetInnerHTML used for prose (100% XSS-safe React nodes).
 */
function renderInlineProse(text: string, keyPrefix: string): React.ReactNode[] {
  const tokenRe = /(`[^`\n]+`|\*\*[^*\n]+?\*\*|\*(?!\s)[^*\n]+?(?<!\s)\*)/g;
  const nodes: React.ReactNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let counter = 0;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(text.slice(lastIdx, match.index));
    }
    const raw = match[0];
    if (raw.startsWith('`') && raw.endsWith('`')) {
      nodes.push(
        <code
          key={`${keyPrefix}-c-${counter++}`}
          className="font-mono text-[0.92em] px-1 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-900"
        >
          {raw.slice(1, -1)}
        </code>
      );
    } else if (raw.startsWith('**') && raw.endsWith('**')) {
      nodes.push(
        <strong key={`${keyPrefix}-b-${counter++}`}>{raw.slice(2, -2)}</strong>
      );
    } else if (raw.startsWith('*') && raw.endsWith('*')) {
      nodes.push(
        <em key={`${keyPrefix}-i-${counter++}`} className="italic">
          {raw.slice(1, -1)}
        </em>
      );
    }
    lastIdx = match.index + raw.length;
  }

  if (lastIdx < text.length) {
    nodes.push(text.slice(lastIdx));
  }

  return nodes.length > 0 ? nodes : [text];
}

function renderInlineSegments(text: string, keyPrefix: string): React.ReactNode {
  const segments = parseScienceSegments(text);
  return segments.map((seg, idx) => {
    if (seg.type === 'text') {
      return (
        <React.Fragment key={`${keyPrefix}-t-${idx}`}>
          {renderInlineProse(seg.value, `${keyPrefix}-${idx}`)}
        </React.Fragment>
      );
    }
    const { html } = renderLatexToHtml(seg.value, seg.displayMode);
    if (seg.displayMode) {
      return (
        <div
          key={`${keyPrefix}-dm-${idx}`}
          className="my-2 overflow-x-auto overflow-y-hidden text-center py-0.5"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      );
    }
    return (
      <span
        key={`${keyPrefix}-im-${idx}`}
        className="inline align-baseline mx-0.5"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  });
}

/**
 * Renders mixed plain text + inline/block KaTeX math (`$...$`, `$$...$$`) + Chemistry (`\mathrm{...}` / `\ce{...}`)
 * + Biology binomial italics (`*Genus spesies*`), DNA/RNA monospace (`` `5'-AUG-3'` ``),
 * and structured `[VISUAL_SPEC]` diagram placeholder cards.
 * Safe against XSS: plain text uses React text nodes; math uses KaTeX with `trust: false`.
 */
export const ScienceRichText: React.FC<ScienceRichTextProps> = ({ text, className = '' }) => {
  const visualSplit = useMemo(() => {
    const src = String(text || '');
    if (!src.includes('[VISUAL_SPEC]')) return null;
    // Split lines/blocks containing `[VISUAL_SPEC]` into dedicated printable diagram guide boxes
    const parts: Array<{ kind: 'normal' | 'visual'; content: string }> = [];
    const lines = src.split('\n');
    let normalBuf: string[] = [];

    const flushNormal = () => {
      if (normalBuf.length > 0) {
        parts.push({ kind: 'normal', content: normalBuf.join('\n') });
        normalBuf = [];
      }
    };

    for (const line of lines) {
      const idx = line.indexOf('[VISUAL_SPEC]');
      if (idx !== -1) {
        const before = line.slice(0, idx).trim();
        const specBody = line.slice(idx + '[VISUAL_SPEC]'.length).trim();
        if (before) normalBuf.push(before);
        flushNormal();
        parts.push({ kind: 'visual', content: specBody || 'Ruang sketsa diagram / grafik sesuai instruksi.' });
      } else {
        normalBuf.push(line);
      }
    }
    flushNormal();
    return parts;
  }, [text]);

  const segments = useMemo(() => (visualSplit ? [] : parseScienceSegments(text)), [text, visualSplit]);

  if (!text) return null;

  if (visualSplit) {
    return (
      <div className={`whitespace-pre-wrap break-words space-y-1.5 ${className}`}>
        {visualSplit.map((part, pIdx) =>
          part.kind === 'visual' ? (
            <div
              key={`vs-${pIdx}`}
              className="my-1.5 p-2.5 rounded-lg border-2 border-dashed border-sky-300 bg-sky-50/50 text-xs avoid-break"
            >
              <div className="font-bold text-sky-900 uppercase text-[10px] tracking-wide mb-1">
                Panduan Sketsa / Diagram Visual
              </div>
              <div className="text-slate-800 leading-relaxed">
                {renderInlineSegments(part.content, `vs-${pIdx}`)}
              </div>
            </div>
          ) : (
            <div key={`nm-${pIdx}`}>{renderInlineSegments(part.content, `nm-${pIdx}`)}</div>
          )
        )}
      </div>
    );
  }

  return (
    <div className={`whitespace-pre-wrap break-words ${className}`}>
      {segments.map((seg, idx) => {
        if (seg.type === 'text') {
          return (
            <React.Fragment key={idx}>
              {renderInlineProse(seg.value, `s-${idx}`)}
            </React.Fragment>
          );
        }
        const { html } = renderLatexToHtml(seg.value, seg.displayMode);
        if (seg.displayMode) {
          return (
            <div
              key={idx}
              className="my-2 overflow-x-auto overflow-y-hidden text-center py-0.5"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        }
        return (
          <span
            key={idx}
            className="inline align-baseline mx-0.5"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      })}
    </div>
  );
};

interface ScienceFormulaBlockProps {
  latex: string;
  displayMode?: boolean;
  fontSize?: number;
  className?: string;
}

/**
 * Renders a standalone equation block (e.g., for the dedicated `formula` book object).
 */
export const ScienceFormulaBlock: React.FC<ScienceFormulaBlockProps> = ({
  latex,
  displayMode = true,
  fontSize = 18,
  className = '',
}) => {
  const rendered = useMemo(() => renderLatexToHtml(latex, displayMode), [latex, displayMode]);

  if (!latex?.trim()) {
    return <span className="text-xs italic opacity-60">Belum ada rumus</span>;
  }

  return (
    <div
      className={`max-w-full overflow-x-auto overflow-y-hidden leading-normal ${className}`}
      style={{ fontSize: `${fontSize}px` }}
      dangerouslySetInnerHTML={{ __html: rendered.html }}
    />
  );
};

export default ScienceRichText;
