import React, { useEffect, useRef } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { BookPageData, InteractiveObject } from './types';
import { renderPdfPageToCanvas } from './pdfEngine';
import { ObjectRenderer } from './ObjectRenderer';

interface BookPageSurfaceProps {
  page: BookPageData;
  pdfDoc: PDFDocumentProxy | null;
  mode: 'reader' | 'editor';
  widthPx?: number;
  selectedObjectId?: string | null;
  onSelectObject?: (id: string | null) => void;
  onUpdateObject?: (id: string, patch: Partial<InteractiveObject>) => void;
  onOpenPopup?: (title: string, content: string) => void;
  onJumpPage?: (pageNum: number) => void;
}

export const BookPageSurface: React.FC<BookPageSurfaceProps> = ({
  page,
  pdfDoc,
  mode,
  widthPx = 680,
  selectedObjectId,
  onSelectObject,
  onUpdateObject,
  onOpenPopup,
  onJumpPage,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const aspectRatio = page.height && page.width ? page.height / page.width : 1.414;
  const heightPx = Math.round(widthPx * aspectRatio);

  useEffect(() => {
    let cancelled = false;
    if (!pdfDoc || !canvasRef.current) return;
    renderPdfPageToCanvas(pdfDoc, page.pageNumber, canvasRef.current, widthPx).catch((err) => {
      if (!cancelled) console.warn('[BookPageSurface] PDF render warning:', err);
    });
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, page.pageNumber, widthPx]);

  // Drag & resize handler for editor mode (normalized % coordinates)
  const startPointerDrag = (
    e: React.PointerEvent,
    obj: InteractiveObject,
    action: 'move' | 'resize'
  ) => {
    if (mode !== 'editor' || obj.locked || !containerRef.current || !onUpdateObject) return;
    e.stopPropagation();
    e.preventDefault();
    onSelectObject?.(obj.id);

    const rect = containerRef.current.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const initX = obj.x;
    const initY = obj.y;
    const initW = obj.width;
    const initH = obj.height;

    const handleMove = (ev: PointerEvent) => {
      const dxPct = ((ev.clientX - startX) / Math.max(1, rect.width)) * 100;
      const dyPct = ((ev.clientY - startY) / Math.max(1, rect.height)) * 100;
      if (action === 'move') {
        const nextX = Math.max(0, Math.min(100 - initW, Number((initX + dxPct).toFixed(2))));
        const nextY = Math.max(0, Math.min(100 - initH, Number((initY + dyPct).toFixed(2))));
        onUpdateObject(obj.id, { x: nextX, y: nextY });
      } else {
        const nextW = Math.max(8, Math.min(100 - initX, Number((initW + dxPct).toFixed(2))));
        const nextH = Math.max(5, Math.min(100 - initY, Number((initH + dyPct).toFixed(2))));
        onUpdateObject(obj.id, { width: nextW, height: nextH });
      }
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const sortedObjects = [...(page.objects || [])].sort((a, b) => (a.zIndex || 0) - (b.zIndex || 0));

  return (
    <div
      ref={containerRef}
      onClick={() => {
        if (mode === 'editor') onSelectObject?.(null);
      }}
      className="relative bg-white shadow-xl border border-slate-200 rounded-md overflow-hidden select-none shrink-0"
      style={{ width: `${widthPx}px`, height: `${heightPx}px` }}
    >
      {/* Layer 0: PDF Canvas or Blank Clean Paper */}
      {pdfDoc ? (
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full block pointer-events-none"
        />
      ) : (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            backgroundImage:
              'radial-gradient(rgba(148, 163, 184, 0.25) 1px, transparent 1px)',
            backgroundSize: '20px 20px',
          }}
        >
          <div className="absolute top-3 right-4 text-[11px] font-medium text-slate-400">
            Halaman {page.pageNumber}
          </div>
        </div>
      )}

      {/* Layer 1: Interactive Objects */}
      <div className="absolute inset-0">
        {sortedObjects.map((obj) => {
          const isSelected = mode === 'editor' && selectedObjectId === obj.id;
          return (
            <div
              key={obj.id}
              onPointerDown={(e) => {
                if (mode === 'editor') startPointerDrag(e, obj, 'move');
              }}
              onClick={(e) => {
                if (mode === 'editor') {
                  e.stopPropagation();
                  onSelectObject?.(obj.id);
                }
              }}
              className={`absolute transition-shadow ${
                mode === 'editor'
                  ? isSelected
                    ? 'ring-2 ring-indigo-600 shadow-lg cursor-move'
                    : 'hover:ring-2 hover:ring-indigo-300 cursor-move'
                  : ''
              } ${!obj.visible && mode === 'editor' ? 'opacity-40' : ''}`}
              style={{
                left: `${obj.x}%`,
                top: `${obj.y}%`,
                width: `${obj.width}%`,
                height: `${obj.height}%`,
                zIndex: obj.zIndex || 10,
                transform: obj.rotation ? `rotate(${obj.rotation}deg)` : undefined,
              }}
            >
              <ObjectRenderer
                obj={obj}
                mode={mode}
                onOpenPopup={onOpenPopup}
                onJumpPage={onJumpPage}
              />

              {/* Resize Handle (bottom-right) in Editor Mode */}
              {isSelected && !obj.locked && (
                <div
                  onPointerDown={(e) => startPointerDrag(e, obj, 'resize')}
                  className="absolute -right-1.5 -bottom-1.5 w-3.5 h-3.5 rounded-full bg-indigo-600 border-2 border-white shadow cursor-nwse-resize z-50"
                  title="Tarik untuk mengubah ukuran"
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
