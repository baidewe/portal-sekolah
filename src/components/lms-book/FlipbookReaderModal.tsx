import React, { useEffect, useState, useCallback } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  X,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  BookOpen,
  Columns2,
  Square,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import { BookDetail, BookPageData } from './types';
import { loadPdfDocument } from './pdfEngine';
import { BookPageSurface } from './BookPageSurface';
import { ScienceRichText } from '../shared/ScienceRichText';

interface FlipbookReaderModalProps {
  bookId: string;
  tenantId: string;
  viewAs?: 'student' | 'teacher';
  onClose: () => void;
  onProgressUpdated?: () => void;
}

export const FlipbookReaderModal: React.FC<FlipbookReaderModalProps> = ({
  bookId,
  tenantId,
  viewAs = 'student',
  onClose,
  onProgressUpdated,
}) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [book, setBook] = useState<BookDetail | null>(null);
  const [pages, setPages] = useState<BookPageData[]>([]);
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);

  const [currentPage, setCurrentPage] = useState(1);
  const [viewMode, setViewMode] = useState<'single' | 'double'>(() =>
    typeof window !== 'undefined' && window.innerWidth >= 1150 ? 'double' : 'single'
  );
  const [zoom, setZoom] = useState(1);
  const [popup, setPopup] = useState<{ title: string; content: string } | null>(null);
  const [progressPct, setProgressPct] = useState<number>(0);
  const [watermarkText, setWatermarkText] = useState<string>('');

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/lms/books/${encodeURIComponent(bookId)}?tenantId=${encodeURIComponent(tenantId)}${
            viewAs === 'student' ? '&viewAs=student' : ''
          }`,
          { credentials: 'include' }
        );
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success) {
          throw new Error(json?.error || 'Gagal memuat buku interaktif.');
        }
        if (!active) return;
        setBook(json.book);
        setPages(Array.isArray(json.pages) ? json.pages : []);
        if (typeof json.watermarkText === 'string') setWatermarkText(json.watermarkText);

        if (json.book?.pdfUrl) {
          try {
            const doc = await loadPdfDocument(json.book.pdfUrl);
            if (active) setPdfDoc(doc);
          } catch (pdfErr) {
            console.warn('[FlipbookReader] PDF load failed:', pdfErr);
          }
        }
      } catch (err: any) {
        if (active) setError(err.message || 'Gagal membuka buku.');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [bookId, tenantId, viewAs]);

  const totalPages = Math.max(1, pages.length || book?.pageCount || 1);

  // Track student reading progress automatically whenever page changes
  useEffect(() => {
    if (!book || viewAs !== 'student') return;
    const furthestPage = viewMode === 'double' ? Math.min(totalPages, currentPage + 1) : currentPage;
    const timer = setTimeout(() => {
      fetch(`/api/lms/books/${encodeURIComponent(bookId)}/progress`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ tenantId, currentPage: furthestPage, totalPages }),
      })
        .then((r) => r.json())
        .then((j) => {
          if (j?.success && typeof j.progressPercent === 'number') {
            setProgressPct((prev) => Math.max(prev, j.progressPercent));
            onProgressUpdated?.();
          }
        })
        .catch(() => {});
    }, 600);
    return () => clearTimeout(timer);
  }, [book, bookId, tenantId, currentPage, totalPages, viewMode, viewAs, onProgressUpdated]);

  const goPrev = useCallback(() => {
    setCurrentPage((p) => Math.max(1, p - (viewMode === 'double' ? 2 : 1)));
  }, [viewMode]);

  const goNext = useCallback(() => {
    setCurrentPage((p) => {
      const step = viewMode === 'double' ? 2 : 1;
      return Math.min(totalPages, p + step);
    });
  }, [viewMode, totalPages]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (popup) setPopup(null);
        else onClose();
      } else if (e.key === 'ArrowRight') {
        goNext();
      } else if (e.key === 'ArrowLeft') {
        goPrev();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goNext, goPrev, onClose, popup]);

  const leftPage = pages.find((p) => p.pageNumber === currentPage) || pages[0];
  const rightPage =
    viewMode === 'double' && currentPage + 1 <= totalPages
      ? pages.find((p) => p.pageNumber === currentPage + 1) || null
      : null;

  const baseWidth = viewMode === 'double' ? 500 : 660;
  const pageWidthPx = Math.round(baseWidth * zoom);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/95 flex flex-col text-white">
      {/* Top Toolbar */}
      <div className="h-14 px-4 bg-slate-950/80 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center shrink-0">
            <BookOpen className="w-4 h-4 text-white" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-white truncate">
              {book?.title || 'Memuat Buku Interaktif...'}
            </h2>
            {book && (
              <p className="text-[11px] text-slate-400 truncate">
                {book.subject} • Kelas {book.className} • {book.teacherName}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {viewAs === 'student' && progressPct > 0 && (
            <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-semibold border border-emerald-500/30">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Progres {progressPct}%
            </span>
          )}

          {/* Single / Double Spread toggle */}
          <div className="hidden md:flex items-center bg-slate-800 rounded-lg p-0.5 border border-white/10">
            <button
              type="button"
              onClick={() => setViewMode('single')}
              className={`px-2 py-1 rounded text-xs flex items-center gap-1 ${
                viewMode === 'single' ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:text-white'
              }`}
              title="1 Halaman"
            >
              <Square className="w-3.5 h-3.5" /> 1 Hal
            </button>
            <button
              type="button"
              onClick={() => setViewMode('double')}
              className={`px-2 py-1 rounded text-xs flex items-center gap-1 ${
                viewMode === 'double' ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:text-white'
              }`}
              title="2 Halaman (Spread)"
            >
              <Columns2 className="w-3.5 h-3.5" /> 2 Hal
            </button>
          </div>

          {/* Zoom */}
          <div className="flex items-center gap-1 bg-slate-800 rounded-lg px-1.5 py-1 border border-white/10">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.65, Number((z - 0.15).toFixed(2))))}
              className="p-1 hover:bg-slate-700 rounded"
              title="Perkecil"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-xs font-mono w-10 text-center">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.15).toFixed(2))))}
              className="p-1 hover:bg-slate-700 rounded"
              title="Perbesar"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg bg-slate-800 hover:bg-red-600 text-slate-200 hover:text-white transition"
            title="Tutup Reader (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Reading Stage */}
      <div className="flex-1 overflow-auto flex items-center justify-center p-4 sm:p-8 relative">
        {loading ? (
          <div className="flex flex-col items-center gap-3 text-slate-300">
            <Loader2 className="w-8 h-8 animate-spin text-indigo-400" />
            <p className="text-sm">Menyiapkan halaman buku interaktif...</p>
          </div>
        ) : error ? (
          <div className="bg-red-950/60 border border-red-500/40 text-red-200 px-6 py-4 rounded-xl max-w-md text-center">
            <p className="font-semibold mb-1">Tidak dapat membuka buku</p>
            <p className="text-xs opacity-90">{error}</p>
          </div>
        ) : (
          <div className="flex items-start justify-center gap-2 sm:gap-3 relative">
            {leftPage && (
              <div className="relative">
                <BookPageSurface
                  page={leftPage}
                  pdfDoc={pdfDoc}
                  mode="reader"
                  widthPx={pageWidthPx}
                  onOpenPopup={(title, content) => setPopup({ title, content })}
                  onJumpPage={(pg) => setCurrentPage(Math.max(1, Math.min(totalPages, pg)))}
                />
                {watermarkText && viewAs === 'student' && (
                  <div className="pointer-events-none select-none absolute inset-0 overflow-hidden flex items-center justify-center z-40">
                    <div className="-rotate-30 text-slate-900/[0.08] font-bold text-sm sm:text-base tracking-wider whitespace-nowrap">
                      {watermarkText}
                    </div>
                  </div>
                )}
              </div>
            )}
            {rightPage && (
              <div className="relative">
                <BookPageSurface
                  page={rightPage}
                  pdfDoc={pdfDoc}
                  mode="reader"
                  widthPx={pageWidthPx}
                  onOpenPopup={(title, content) => setPopup({ title, content })}
                  onJumpPage={(pg) => setCurrentPage(Math.max(1, Math.min(totalPages, pg)))}
                />
                {watermarkText && viewAs === 'student' && (
                  <div className="pointer-events-none select-none absolute inset-0 overflow-hidden flex items-center justify-center z-40">
                    <div className="-rotate-30 text-slate-900/[0.08] font-bold text-sm sm:text-base tracking-wider whitespace-nowrap">
                      {watermarkText}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Flip Controls */}
      <div className="h-14 px-4 bg-slate-950/80 border-t border-white/10 flex items-center justify-center gap-4 shrink-0">
        <button
          type="button"
          onClick={goPrev}
          disabled={currentPage <= 1}
          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-semibold flex items-center gap-1"
        >
          <ChevronLeft className="w-4 h-4" /> Sebelumnya
        </button>

        <div className="flex items-center gap-3">
          <input
            type="range"
            min={1}
            max={totalPages}
            value={currentPage}
            onChange={(e) => setCurrentPage(Number(e.target.value))}
            className="w-28 sm:w-48 accent-indigo-500"
          />
          <span className="text-xs font-mono text-slate-300 whitespace-nowrap">
            Hal {currentPage}
            {rightPage ? `–${rightPage.pageNumber}` : ''} / {totalPages}
          </span>
        </div>

        <button
          type="button"
          onClick={goNext}
          disabled={viewMode === 'double' ? currentPage + 1 >= totalPages : currentPage >= totalPages}
          className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-xs font-semibold flex items-center gap-1"
        >
          Berikutnya <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Interactive Button Popup Modal */}
      {popup && (
        <div
          className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4"
          onClick={() => setPopup(null)}
        >
          <div
            className="bg-white text-slate-900 rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-indigo-600 text-white flex items-center justify-between">
              <h3 className="font-bold text-sm">{popup.title}</h3>
              <button
                type="button"
                onClick={() => setPopup(null)}
                className="p-1 rounded-lg hover:bg-white/20"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 text-sm text-slate-700 leading-relaxed max-h-[60vh] overflow-y-auto">
              <ScienceRichText text={popup.content} />
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setPopup(null)}
                className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
              >
                Mengerti
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default FlipbookReaderModal;
