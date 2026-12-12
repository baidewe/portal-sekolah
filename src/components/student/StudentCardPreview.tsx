import React, { useEffect, useState } from 'react';
import { RotateCw, Download } from 'lucide-react';
import {
  StudentCardData,
  StudentCardTemplateConfig,
  renderStudentCardFrontCanvas,
  renderStudentCardBackCanvas,
  downloadStudentCardPng,
} from '../../lib/studentCardRenderer';

interface StudentCardPreviewProps {
  student: StudentCardData;
  config: StudentCardTemplateConfig;
  allowDownload?: boolean;
  compact?: boolean;
}

export default function StudentCardPreview({
  student,
  config,
  allowDownload = true,
  compact = false,
}: StudentCardPreviewProps) {
  const [side, setSide] = useState<'front' | 'back'>('front');
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [rendering, setRendering] = useState(true);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let active = true;
    const renderCard = async () => {
      setRendering(true);
      try {
        const canvas =
          side === 'front'
            ? await renderStudentCardFrontCanvas(student, config)
            : await renderStudentCardBackCanvas(student, config);
        if (active) {
          setPreviewUrl(canvas.toDataURL('image/png'));
        }
      } catch (err) {
        console.error('Error rendering student card preview:', err);
      } finally {
        if (active) setRendering(false);
      }
    };
    renderCard();
    return () => {
      active = false;
    };
  }, [student, config, side]);

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await downloadStudentCardPng(student, config, side);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-3">
      <div
        className={`relative w-full overflow-hidden rounded-xl border border-gray-200 shadow-md bg-gray-100 ${
          compact ? 'max-w-md mx-auto' : ''
        }`}
        style={{ aspectRatio: '85.6 / 53.98' }}
      >
        {previewUrl ? (
          <img
            src={previewUrl}
            alt={`Kartu Pelajar ${student.name} (${side})`}
            className="w-full h-full object-contain block"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-xs text-gray-500">
            Menyiapkan kartu pelajar...
          </div>
        )}
        {rendering && (
          <div className="absolute inset-0 bg-white/50 flex items-center justify-center">
            <div className="animate-spin h-6 w-6 border-2 border-blue-600 rounded-full border-t-transparent" />
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSide((prev) => (prev === 'front' ? 'back' : 'front'))}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700"
          >
            <RotateCw className="w-3.5 h-3.5" />
            {side === 'front' ? 'Lihat Sisi Belakang' : 'Lihat Sisi Depan'}
          </button>
          <span className="text-[11px] text-gray-500 font-medium">
            Standar CR80 (85,6 × 53,98 mm • 300 DPI)
          </span>
        </div>

        {allowDownload && (
          <button
            type="button"
            onClick={handleDownload}
            disabled={downloading}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            {downloading ? 'Menyiapkan...' : `Unduh PNG (${side === 'front' ? 'Depan' : 'Belakang'})`}
          </button>
        )}
      </div>
    </div>
  );
}
