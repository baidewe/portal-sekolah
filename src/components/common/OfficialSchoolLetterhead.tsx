import React from 'react';
import { SchoolLetterheadInfo, formatLetterheadLines } from '../../domains/legal/legalDocumentTypes';

interface OfficialSchoolLetterheadProps {
  letterhead: SchoolLetterheadInfo;
  /** Compact spacing for modal previews or tight cards */
  compact?: boolean;
  /** Optional extra classes (e.g., `hidden print:block` for print-only headers) */
  className?: string;
}

/**
 * Unified Official Indonesian School Letterhead (Kop Surat Resmi — Tata Naskah Dinas).
 * Single source of truth across SK/Surat Tugas previews, Exam Print Center, E-Raport,
 * Teacher Journal Print, and Configuration Live Previews.
 */
export default function OfficialSchoolLetterhead({
  letterhead,
  compact = false,
  className = '',
}: OfficialSchoolLetterheadProps) {
  const lines = formatLetterheadLines(letterhead);
  const useCustomImage =
    letterhead.letterheadMode === 'custom_image' && Boolean(letterhead.customLetterheadImageUrl);

  return (
    <div className={`w-full text-black select-none ${className}`}>
      {useCustomImage ? (
        <div className="w-full pb-2">
          <img
            src={letterhead.customLetterheadImageUrl}
            alt={`Kop Surat ${lines.schoolLine}`}
            className="w-full max-h-40 object-contain mx-auto"
          />
        </div>
      ) : (
        <div className={`flex items-center ${compact ? 'gap-3 pb-2.5' : 'gap-4 sm:gap-6 pb-3'}`}>
          {/* Left Logo */}
          {letterhead.logoUrl && (
            <img
              src={letterhead.logoUrl}
              alt="Logo Sekolah"
              className={`${compact ? 'w-14 h-14 sm:w-16 sm:h-16' : 'w-16 h-16 sm:w-22 sm:h-22'} object-contain shrink-0`}
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          )}

          {/* Centered Official 6-Line Block */}
          <div className="flex-1 text-center leading-tight min-w-0">
            {lines.foundationLine && (
              <div
                className={`${
                  compact ? 'text-[11px] sm:text-xs' : 'text-xs sm:text-sm'
                } font-bold uppercase tracking-wide text-black`}
              >
                {lines.foundationLine}
              </div>
            )}

            <h2
              className={`${
                compact ? 'text-base sm:text-lg' : 'text-lg sm:text-2xl'
              } font-extrabold uppercase tracking-wide text-black mt-0.5`}
            >
              {lines.schoolLine}
            </h2>

            {lines.accreditationLine && (
              <div
                className={`${
                  compact ? 'text-[11px] sm:text-xs' : 'text-xs sm:text-sm'
                } font-bold uppercase text-black mt-0.5`}
              >
                {lines.accreditationLine}
              </div>
            )}

            {lines.idsLine && (
              <div
                className={`${
                  compact ? 'text-[11px] sm:text-xs' : 'text-xs sm:text-sm'
                } font-bold text-black mt-0.5 tracking-wide`}
              >
                {lines.idsLine}
              </div>
            )}

            {lines.addressLine && (
              <p
                className={`${
                  compact ? 'text-[10px] sm:text-[11px]' : 'text-[11px] sm:text-xs'
                } italic text-slate-900 mt-0.5`}
              >
                {lines.addressLine}
              </p>
            )}

            {lines.contactLine && (
              <p
                className={`${
                  compact ? 'text-[10px] sm:text-[11px]' : 'text-[11px] sm:text-xs'
                } text-slate-900 mt-0.5`}
              >
                {lines.contactLine}
              </p>
            )}
          </div>

          {/* Optional Right Logo (or balanced spacer when single logo on desktop so text stays visually centered) */}
          {letterhead.secondaryLogoUrl ? (
            <img
              src={letterhead.secondaryLogoUrl}
              alt="Logo Yayasan / Instansi"
              className={`${compact ? 'w-14 h-14 sm:w-16 sm:h-16' : 'w-16 h-16 sm:w-22 sm:h-22'} object-contain shrink-0`}
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          ) : letterhead.logoUrl ? (
            <div className={`hidden sm:block shrink-0 ${compact ? 'w-10' : 'w-14'}`} aria-hidden="true" />
          ) : null}
        </div>
      )}

      {/* Official Double Horizontal Divider (Tata Naskah Dinas: thick + thin line) */}
      <div className="border-t-[3px] border-black" />
      <div className="border-t border-black mt-[2px]" />
    </div>
  );
}
