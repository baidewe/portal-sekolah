import React, { useEffect, useRef, useState } from 'react';
import { X, ZoomIn, ZoomOut, RotateCw, RotateCcw, Check, UserCheck, Eye, EyeOff } from 'lucide-react';

interface PassportPhotoCropperModalProps {
  file: File | null;
  title?: string;
  subtitle?: string;
  onCancel: () => void;
  onConfirm: (croppedFile: File) => void;
}

// Standard 3:4 Indonesian Pas Foto output (450x600 px — crisp for ID cards & attendance, lightweight ~45KB)
const OUTPUT_WIDTH = 450;
const OUTPUT_HEIGHT = 600;
const STAGE_WIDTH = 240;
const STAGE_HEIGHT = 320;

export default function PassportPhotoCropperModal({
  file,
  title = 'Sesuaikan Pas Foto 3×4',
  subtitle = 'Geser dan atur perbesaran agar wajah & bahu berada tepat di dalam bingkai pas foto resmi.',
  onCancel,
  onConfirm,
}: PassportPhotoCropperModalProps) {
  const [imageEl, setImageEl] = useState<HTMLImageElement | null>(null);
  const [error, setError] = useState<string>('');
  const [zoom, setZoom] = useState<number>(1);
  const [rotation, setRotation] = useState<number>(0); // 0, 90, 180, 270
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [showGuide, setShowGuide] = useState<boolean>(true);
  const [exporting, setExporting] = useState<boolean>(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  // Load File into HTMLImageElement
  useEffect(() => {
    if (!file) {
      setImageEl(null);
      return;
    }
    setError('');
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setImageEl(img);
    };
    img.onerror = () => {
      setError('Berkas gambar tidak dapat dibaca. Gunakan format JPG, PNG, atau WebP yang valid.');
      setImageEl(null);
    };
    img.src = objectUrl;

    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [file]);

  // Escape key closes modal
  useEffect(() => {
    if (!file) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !exporting) onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [file, exporting, onCancel]);

  // Compute effective natural dimensions after 90/270 rotation
  const getRotatedDims = (img: HTMLImageElement, rotDeg: number) => {
    const swapped = Math.abs(rotDeg) % 180 === 90;
    return {
      w: swapped ? img.naturalHeight : img.naturalWidth,
      h: swapped ? img.naturalWidth : img.naturalHeight,
    };
  };

  // Clamp pan offset so the 3:4 frame never reveals empty margins
  const clampOffset = (
    rawX: number,
    rawY: number,
    img: HTMLImageElement,
    currentZoom: number,
    rotDeg: number
  ) => {
    const { w, h } = getRotatedDims(img, rotDeg);
    const baseScale = Math.max(STAGE_WIDTH / w, STAGE_HEIGHT / h);
    const drawW = w * baseScale * currentZoom;
    const drawH = h * baseScale * currentZoom;
    const maxOffsetX = Math.max(0, (drawW - STAGE_WIDTH) / 2);
    const maxOffsetY = Math.max(0, (drawH - STAGE_HEIGHT) / 2);
    return {
      x: Math.max(-maxOffsetX, Math.min(maxOffsetX, rawX)),
      y: Math.max(-maxOffsetY, Math.min(maxOffsetY, rawY)),
    };
  };

  // Draw image onto preview or export canvas using identical math
  const renderToCanvas = (
    canvas: HTMLCanvasElement,
    img: HTMLImageElement,
    targetW: number,
    targetH: number,
    currentZoom: number,
    rotDeg: number,
    pan: { x: number; y: number }
  ) => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = targetW;
    canvas.height = targetH;

    // Clean light studio background fallback (in case transparent PNG is uploaded)
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(0, 0, targetW, targetH);

    const { w, h } = getRotatedDims(img, rotDeg);
    const baseScale = Math.max(targetW / w, targetH / h);
    const totalScale = baseScale * currentZoom;

    const ratioX = targetW / STAGE_WIDTH;
    const ratioY = targetH / STAGE_HEIGHT;

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.translate(targetW / 2 + pan.x * ratioX, targetH / 2 + pan.y * ratioY);
    ctx.rotate((rotDeg * Math.PI) / 180);
    ctx.scale(totalScale, totalScale);
    ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    ctx.restore();
  };

  // Re-render live preview canvas whenever parameters change
  useEffect(() => {
    if (!canvasRef.current || !imageEl) return;
    const clamped = clampOffset(offset.x, offset.y, imageEl, zoom, rotation);
    renderToCanvas(canvasRef.current, imageEl, STAGE_WIDTH * 2, STAGE_HEIGHT * 2, zoom, rotation, clamped);
  }, [imageEl, zoom, rotation, offset]);

  if (!file) return null;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!imageEl) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active || !imageEl) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    const clamped = clampOffset(dragRef.current.origX + dx, dragRef.current.origY + dy, imageEl, zoom, rotation);
    setOffset(clamped);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current.active) {
      dragRef.current.active = false;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
  };

  const handleZoomChange = (nextZoom: number) => {
    const safeZoom = Math.max(1, Math.min(3, Number(nextZoom.toFixed(2))));
    setZoom(safeZoom);
    if (imageEl) {
      setOffset((prev) => clampOffset(prev.x, prev.y, imageEl, safeZoom, rotation));
    }
  };

  const handleRotate = () => {
    const nextRot = (rotation + 90) % 360;
    setRotation(nextRot);
    if (imageEl) {
      setOffset((prev) => clampOffset(prev.x, prev.y, imageEl, zoom, nextRot));
    }
  };

  const handleReset = () => {
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
  };

  const handleConfirmCrop = async () => {
    if (!imageEl) return;
    setExporting(true);
    try {
      const exportCanvas = document.createElement('canvas');
      const clamped = clampOffset(offset.x, offset.y, imageEl, zoom, rotation);
      renderToCanvas(exportCanvas, imageEl, OUTPUT_WIDTH, OUTPUT_HEIGHT, zoom, rotation, clamped);

      const blob = await new Promise<Blob | null>((resolve) =>
        exportCanvas.toBlob((b) => resolve(b), 'image/jpeg', 0.88)
      );
      if (!blob) {
        throw new Error('Gagal memproses hasil potongan pas foto.');
      }

      const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9._\-]/g, '_') || 'pasfoto';
      const croppedFile = new File([blob], `${baseName}_3x4.jpg`, {
        type: 'image/jpeg',
        lastModified: Date.now(),
      });
      onConfirm(croppedFile);
    } catch (err: any) {
      setError(err?.message || 'Gagal memotong foto.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3">
          <div>
            <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-blue-600" />
              {title}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{subtitle}</p>
          </div>
          <button
            type="button"
            disabled={exporting}
            onClick={onCancel}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
            title="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Interactive 3:4 Portrait Stage */}
        <div className="p-5 bg-slate-50 flex flex-col items-center gap-4">
          {error ? (
            <div className="w-full p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs text-center">
              {error}
            </div>
          ) : (
            <>
              <div className="relative flex flex-col items-center">
                <div
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  style={{ width: STAGE_WIDTH, height: STAGE_HEIGHT }}
                  className="relative rounded-xl overflow-hidden shadow-md ring-2 ring-blue-600/80 bg-slate-200 cursor-grab active:cursor-grabbing select-none touch-none"
                >
                  <canvas
                    ref={canvasRef}
                    className="w-full h-full block pointer-events-none"
                  />

                  {/* Official 3x4 Pas-Foto Head & Shoulder Guide Overlay */}
                  {showGuide && (
                    <svg
                      viewBox="0 0 240 320"
                      className="absolute inset-0 w-full h-full pointer-events-none"
                      aria-hidden="true"
                    >
                      {/* Rule-of-thirds subtle hairlines */}
                      <line x1="120" y1="0" x2="120" y2="320" stroke="rgba(255,255,255,0.28)" strokeWidth="1" strokeDasharray="3 4" />
                      <line x1="0" y1="128" x2="240" y2="128" stroke="rgba(255,255,255,0.28)" strokeWidth="1" strokeDasharray="3 4" />
                      {/* Head oval + shoulders silhouette */}
                      <ellipse
                        cx="120"
                        cy="122"
                        rx="54"
                        ry="70"
                        fill="none"
                        stroke="rgba(255,255,255,0.8)"
                        strokeWidth="1.75"
                        strokeDasharray="6 4"
                      />
                      <path
                        d="M 32 320 C 38 250, 74 222, 120 222 C 166 222, 202 250, 208 320"
                        fill="none"
                        stroke="rgba(255,255,255,0.75)"
                        strokeWidth="1.75"
                        strokeDasharray="6 4"
                      />
                    </svg>
                  )}

                  {/* Corner dimension badge */}
                  <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-slate-900/75 text-white text-[10px] font-mono font-semibold pointer-events-none">
                    Pas Foto 3×4 • 450×600px
                  </span>
                </div>

                <p className="text-[11px] text-slate-500 mt-2">
                  Seret foto di dalam bingkai untuk memposisikan wajah.
                </p>
              </div>

              {/* Zoom & Rotate Controls */}
              <div className="w-full bg-white border border-slate-200 rounded-xl p-3 space-y-3">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleZoomChange(zoom - 0.15)}
                    className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                    title="Perkecil"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <input
                    type="range"
                    min={1}
                    max={3}
                    step={0.05}
                    value={zoom}
                    onChange={(e) => handleZoomChange(Number(e.target.value))}
                    className="flex-1 accent-blue-600 cursor-pointer"
                    aria-label="Zoom pas foto"
                  />
                  <button
                    type="button"
                    onClick={() => handleZoomChange(zoom + 0.15)}
                    className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                    title="Perbesar"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-xs font-mono font-semibold text-slate-600 w-10 text-right">
                    {Math.round(zoom * 100)}%
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleRotate}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-medium transition-colors"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      Putar 90°
                    </button>
                    <button
                      type="button"
                      onClick={handleReset}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-medium transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reset
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowGuide((g) => !g)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-slate-600 hover:bg-slate-100 text-xs font-medium transition-colors"
                  >
                    {showGuide ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    {showGuide ? 'Sembunyikan Garis' : 'Tampilkan Garis'}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-slate-100 bg-white flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={exporting}
            onClick={onCancel}
            className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={!imageEl || exporting}
            onClick={handleConfirmCrop}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold shadow-xs transition-colors"
          >
            <Check className="w-3.5 h-3.5" />
            {exporting ? 'Memproses...' : 'Gunakan Pas Foto 3×4'}
          </button>
        </div>
      </div>
    </div>
  );
}
