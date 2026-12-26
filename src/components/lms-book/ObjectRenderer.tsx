import React, { useEffect, useRef, useState } from 'react';
import { Volume2, ExternalLink, Sparkles, RotateCcw, Image as ImageIcon, Film } from 'lucide-react';
import { InteractiveObject } from './types';
import { getSimulationFactory, SimulationInstance } from './simulations';
import { resolveSimulationEmbedUrl, resolveVideoEmbed } from './embedUtils';
import { ScienceFormulaBlock, ScienceRichText } from '../shared/ScienceRichText';

interface ObjectRendererProps {
  obj: InteractiveObject;
  mode: 'reader' | 'editor';
  onOpenPopup?: (title: string, content: string) => void;
  onJumpPage?: (page: number) => void;
}

const CanvasSimulationWidget: React.FC<{ obj: InteractiveObject; interactive: boolean }> = ({
  obj,
  interactive,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simRef = useRef<SimulationInstance | null>(null);
  const [amp, setAmp] = useState<number>(Number(obj.config?.amplitude ?? 60));
  const [grav, setGrav] = useState<number>(Number(obj.config?.gravity ?? 0.45));

  useEffect(() => {
    const factory = getSimulationFactory(obj.component);
    if (!factory || !canvasRef.current) return;
    const sim = factory();
    simRef.current = sim;
    sim.mount(canvasRef.current, {
      width: 800,
      height: 460,
      config: { ...(obj.config || {}), amplitude: amp, gravity: grav },
    });
    return () => {
      sim.unmount();
      simRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [obj.component]);

  useEffect(() => {
    simRef.current?.updateProps({
      width: 800,
      height: 460,
      config: { ...(obj.config || {}), amplitude: amp, gravity: grav },
    });
  }, [amp, grav, obj.config]);

  return (
    <div className="w-full h-full flex flex-col bg-white rounded-xl border border-indigo-200 shadow-sm overflow-hidden">
      <div className="px-2.5 py-1.5 bg-indigo-50 border-b border-indigo-100 flex items-center justify-between gap-2 shrink-0">
        <span className="text-[11px] font-bold text-indigo-800 flex items-center gap-1 truncate">
          <Sparkles className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
          {obj.data?.title || (obj.component === 'physics.wave' ? 'Simulasi Gelombang' : 'Simulasi Fisika Newton')}
        </span>
        {interactive && (
          <div className="flex items-center gap-2 shrink-0">
            {obj.component === 'physics.wave' && (
              <label className="flex items-center gap-1 text-[10px] text-indigo-700 font-medium">
                A:
                <input
                  type="range"
                  min={15}
                  max={130}
                  value={amp}
                  onChange={(e) => setAmp(Number(e.target.value))}
                  className="w-14 accent-indigo-600"
                />
              </label>
            )}
            {obj.component === 'physics.newton' && (
              <label className="flex items-center gap-1 text-[10px] text-indigo-700 font-medium">
                g:
                <input
                  type="range"
                  min={0.1}
                  max={1.2}
                  step={0.05}
                  value={grav}
                  onChange={(e) => setGrav(Number(e.target.value))}
                  className="w-14 accent-indigo-600"
                />
              </label>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                simRef.current?.reset?.();
              }}
              className="p-1 rounded bg-white hover:bg-indigo-100 text-indigo-700 border border-indigo-200"
              title="Reset Simulasi"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>
      <div className="flex-1 relative min-h-0">
        <canvas
          ref={canvasRef}
          className={`w-full h-full block ${interactive ? 'cursor-grab active:cursor-grabbing' : 'pointer-events-none'}`}
        />
      </div>
    </div>
  );
};

export const ObjectRenderer: React.FC<ObjectRendererProps> = ({
  obj,
  mode,
  onOpenPopup,
  onJumpPage,
}) => {
  if (!obj.visible && mode === 'reader') return null;

  const isReader = mode === 'reader';

  if (obj.type === 'text') {
    const isTransparent = Boolean(obj.data?.bgTransparent);
    const borderStyle = obj.data?.borderStyle || (isTransparent ? 'none' : 'subtle');
    const borderClass =
      borderStyle === 'none'
        ? 'border border-transparent'
        : borderStyle === 'solid'
          ? 'border border-slate-300 shadow-xs'
          : borderStyle === 'accent-left'
            ? 'border border-amber-200/80 border-l-4 border-l-amber-500 shadow-xs'
            : 'border border-black/10 shadow-xs';

    const fontWeightClass =
      obj.data?.fontWeight === 'bold'
        ? 'font-bold'
        : obj.data?.fontWeight === 'semibold'
          ? 'font-semibold'
          : obj.data?.fontWeight === 'normal'
            ? 'font-normal'
            : 'font-medium';

    const fontFamilyClass =
      obj.data?.fontFamily === 'serif'
        ? 'font-serif'
        : obj.data?.fontFamily === 'mono'
          ? 'font-mono'
          : 'font-sans';

    const lineHeightClass =
      obj.data?.lineHeight === 'tight'
        ? 'leading-tight'
        : obj.data?.lineHeight === 'relaxed'
          ? 'leading-relaxed'
          : 'leading-snug';

    const textAlign = obj.data?.textAlign || (obj.data?.fontFamily === 'arabic' ? 'right' : 'left');
    const dir = obj.data?.textDir || (obj.data?.fontFamily === 'arabic' ? 'rtl' : 'ltr');

    return (
      <div
        dir={dir}
        className={`w-full h-full rounded-lg overflow-auto ${isTransparent && borderStyle === 'none' ? 'p-1.5' : 'p-2.5'} ${borderClass} ${fontFamilyClass} ${lineHeightClass}`}
        style={{
          backgroundColor: isTransparent ? 'transparent' : obj.data?.bgColor || '#eef2ff',
          color: obj.data?.textColor || '#1e1b4b',
          fontSize: `${obj.data?.fontSize || 13}px`,
          textAlign,
        }}
      >
        <ScienceRichText text={obj.data?.text || 'Teks catatan...'} className={fontWeightClass} />
      </div>
    );
  }

  if (obj.type === 'formula') {
    const theme = obj.data?.formulaTheme || 'academic';
    const themeClasses: Record<string, string> = {
      academic: 'bg-white/95 border border-indigo-200 text-slate-900 shadow-xs',
      amber: 'bg-amber-50/95 border border-amber-300 text-amber-950 shadow-xs',
      transparent: 'bg-transparent border border-transparent text-slate-900',
      dark: 'bg-slate-900 border border-slate-700 text-white shadow-sm',
    };
    const captionClass =
      theme === 'dark' ? 'text-slate-300' : theme === 'amber' ? 'text-amber-800' : 'text-slate-500';

    return (
      <div
        className={`w-full h-full rounded-xl px-3 py-2 flex flex-col items-center justify-center overflow-auto ${
          themeClasses[theme] || themeClasses.academic
        }`}
      >
        <ScienceFormulaBlock
          latex={obj.data?.latex || ''}
          displayMode
          fontSize={Number(obj.data?.fontSize || 17)}
        />
        {obj.data?.caption && (
          <p className={`mt-1 text-[11px] font-medium text-center leading-tight ${captionClass}`}>
            {obj.data.caption}
          </p>
        )}
      </div>
    );
  }

  if (obj.type === 'button') {
    const handleClick = (e: React.MouseEvent) => {
      if (!isReader) return;
      e.stopPropagation();
      const act = obj.data?.actionType || 'popup';
      if (act === 'popup') {
        onOpenPopup?.(
          obj.data?.popupTitle || obj.data?.label || 'Informasi',
          obj.data?.popupContent || 'Belum ada keterangan tambahan.'
        );
      } else if (act === 'link' && obj.data?.targetUrl) {
        const url = String(obj.data.targetUrl).trim();
        if (/^https?:\/\//i.test(url)) {
          window.open(url, '_blank', 'noopener,noreferrer');
        }
      } else if (act === 'jump_page' && obj.data?.targetPage) {
        onJumpPage?.(Number(obj.data.targetPage));
      }
    };

    return (
      <button
        type="button"
        onClick={handleClick}
        className={`w-full h-full rounded-xl px-3 py-1.5 text-white font-semibold text-xs sm:text-sm shadow-sm flex items-center justify-center gap-1.5 transition ${
          isReader ? 'hover:opacity-95 active:scale-[0.98] cursor-pointer' : 'pointer-events-none'
        }`}
        style={{ backgroundColor: obj.data?.color || '#4f46e5' }}
      >
        <span className="truncate">{obj.data?.label || 'Tombol Interaktif'}</span>
        {obj.data?.actionType === 'link' && <ExternalLink className="w-3.5 h-3.5 shrink-0" />}
      </button>
    );
  }

  if (obj.type === 'image') {
    return obj.data?.url ? (
      <img
        src={obj.data.url}
        alt={obj.data.alt || 'Gambar'}
        className="w-full h-full object-contain rounded-lg border border-gray-200 bg-white/80"
        draggable={false}
      />
    ) : (
      <div className="w-full h-full rounded-lg border-2 border-dashed border-gray-300 bg-gray-50 flex flex-col items-center justify-center text-gray-400 text-xs gap-1">
        <ImageIcon className="w-5 h-5" />
        <span>Pilih Gambar</span>
      </div>
    );
  }

  if (obj.type === 'video') {
    const resolved = resolveVideoEmbed(obj.data?.url);
    if (!resolved) {
      return (
        <div className="w-full h-full rounded-lg border-2 border-dashed border-rose-300 bg-rose-50/50 flex flex-col items-center justify-center text-rose-700 text-xs gap-1 p-3 text-center">
          <Film className="w-5 h-5" />
          <span className="font-semibold">Tempel Link YouTube / Google Drive / Vimeo</span>
          <span className="text-[10px] text-rose-500">Hemat kuota &amp; storage server (Rp 0)</span>
        </div>
      );
    }

    if (resolved.kind === 'iframe') {
      return (
        <div className="w-full h-full flex flex-col rounded-xl overflow-hidden border border-slate-200 bg-black shadow-sm">
          <div className="px-2.5 py-1 bg-slate-900 text-white text-[10px] font-semibold flex items-center justify-between gap-2 shrink-0">
            <span className="truncate flex items-center gap-1">
              <Film className="w-3 h-3 text-rose-400 shrink-0" />
              {obj.data?.title || 'Video Pembelajaran'}
            </span>
            <span className="px-1.5 py-0.5 rounded bg-white/10 text-[9px] shrink-0">
              {resolved.providerLabel}
            </span>
          </div>
          <iframe
            src={resolved.embedUrl}
            title={obj.data?.title || 'Video Pembelajaran'}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className={`w-full flex-1 border-0 ${isReader ? '' : 'pointer-events-none'}`}
          />
        </div>
      );
    }

    return (
      <video
        src={resolved.embedUrl}
        controls={isReader}
        className={`w-full h-full rounded-lg bg-black object-contain ${isReader ? '' : 'pointer-events-none'}`}
      />
    );
  }

  if (obj.type === 'audio') {
    return (
      <div className="w-full h-full rounded-xl bg-amber-50 border border-amber-200 px-3 py-1.5 flex items-center gap-2 shadow-xs">
        <Volume2 className="w-4 h-4 text-amber-700 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold text-amber-900 truncate">
            {obj.data?.title || 'Audio Penjelasan'}
          </p>
          {obj.data?.url ? (
            <audio
              src={obj.data.url}
              controls={isReader}
              className={`w-full h-7 mt-0.5 ${isReader ? '' : 'pointer-events-none opacity-60'}`}
            />
          ) : (
            <p className="text-[10px] text-amber-700">Belum ada file audio</p>
          )}
        </div>
      </div>
    );
  }

  if (obj.type === 'canvas') {
    return <CanvasSimulationWidget obj={obj} interactive={isReader} />;
  }

  if (obj.type === 'simulation_iframe') {
    const resolvedSim =
      resolveSimulationEmbedUrl(obj.data?.src) ||
      resolveSimulationEmbedUrl('/simulations/precision-measurement.html')!;
    return (
      <div className="w-full h-full flex flex-col rounded-xl border border-emerald-200 bg-white shadow-sm overflow-hidden">
        <div className="px-2.5 py-1 bg-emerald-50 border-b border-emerald-100 text-[11px] font-bold text-emerald-800 flex items-center justify-between gap-2 shrink-0">
          <span className="flex items-center gap-1.5 truncate">
            <Sparkles className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span className="truncate">{obj.data?.title || 'Lab Virtual Interaktif'}</span>
          </span>
          <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[9px] font-semibold shrink-0">
            {resolvedSim.providerLabel}
          </span>
        </div>
        <iframe
          src={resolvedSim.embedUrl}
          title={obj.data?.title || 'Simulasi Interaktif'}
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
          referrerPolicy="strict-origin-when-cross-origin"
          className={`w-full flex-1 border-0 ${isReader ? '' : 'pointer-events-none'}`}
        />
      </div>
    );
  }

  return null;
};
