import React, { useMemo } from 'react';
import 'katex/dist/katex.min.css';
import { parseScienceSegments, renderLatexToHtml } from './scienceMathParser';

interface ScienceRichTextProps {
  text: string;
  className?: string;
}

/**
 * Renders mixed plain text + inline/block KaTeX math (`$...$`, `$$...$$`) + Chemistry (`\ce{...}`).
 * Safe against XSS: plain text uses React text nodes; math uses KaTeX with `trust: false`.
 */
export const ScienceRichText: React.FC<ScienceRichTextProps> = ({ text, className = '' }) => {
  const segments = useMemo(() => parseScienceSegments(text), [text]);

  if (!text) return null;

  return (
    <div className={`whitespace-pre-wrap break-words ${className}`}>
      {segments.map((seg, idx) => {
        if (seg.type === 'text') {
          return <React.Fragment key={idx}>{seg.value}</React.Fragment>;
        }
        const { html } = renderLatexToHtml(seg.value, seg.displayMode);
        if (seg.displayMode) {
          return (
            <div
              key={idx}
              className="my-1.5 overflow-x-auto overflow-y-hidden text-center"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        }
        return (
          <span
            key={idx}
            className="inline-block align-middle mx-0.5 max-w-full overflow-x-auto"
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
