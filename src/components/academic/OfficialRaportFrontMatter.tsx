import React from 'react';
import { SchoolLetterheadInfo } from '../../domains/legal/legalDocumentTypes';
import {
  formatBirthPlaceDate,
  formatIndonesianDateLong,
  getOfficialLevelAndMinistry,
  type RaportCoverTheme,
  type StudentRaportBiodata,
} from '../../domains/academic/raportUtils';

export const RAPORT_COVER_PALETTES: Record<
  RaportCoverTheme,
  {
    id: RaportCoverTheme;
    label: string;
    primary: string;
    accent: string;
    softBg: string;
    mutedText: string;
  }
> = {
  navy: {
    id: 'navy',
    label: 'Royal Navy',
    primary: '#14294B',
    accent: '#B59449',
    softBg: '#F8FAFC',
    mutedText: '#475569',
  },
  emerald: {
    id: 'emerald',
    label: 'Emerald',
    primary: '#0F4C3A',
    accent: '#B59449',
    softBg: '#F6FAF8',
    mutedText: '#3F5C52',
  },
  maroon: {
    id: 'maroon',
    label: 'Burgundy',
    primary: '#6B1D2A',
    accent: '#B59449',
    softBg: '#FBF7F8',
    mutedText: '#6B4E53',
  },
};

export interface OfficialRaportFrontMatterProps {
  letterhead: SchoolLetterheadInfo;
  studentName: string;
  nis?: string;
  nisn?: string;
  studentPhotoUrl?: string;
  biodata?: StudentRaportBiodata;
  principalName?: string;
  principalNip?: string;
  cityDateLabel?: string;
  coverTheme?: RaportCoverTheme;
}

function CornerOrnament({ color, position }: { color: string; position: 'tl' | 'tr' | 'bl' | 'br' }) {
  const rotate =
    position === 'tl'
      ? 'rotate(0)'
      : position === 'tr'
        ? 'rotate(90)'
        : position === 'br'
          ? 'rotate(180)'
          : 'rotate(270)';
  const posClass =
    position === 'tl'
      ? 'top-3 left-3'
      : position === 'tr'
        ? 'top-3 right-3'
        : position === 'bl'
          ? 'bottom-3 left-3'
          : 'bottom-3 right-3';

  return (
    <svg
      width="26"
      height="26"
      viewBox="0 0 26 26"
      fill="none"
      className={`absolute ${posClass} pointer-events-none`}
      style={{ transform: rotate }}
      aria-hidden="true"
    >
      <path d="M1 25V5C1 2.8 2.8 1 5 1H25" stroke={color} strokeWidth="1.4" />
      <path d="M5 20V7.5C5 6.1 6.1 5 7.5 5H20" stroke={color} strokeWidth="0.75" strokeOpacity="0.65" />
      <rect x="3.5" y="3.5" width="3" height="3" transform="rotate(45 5 5)" fill={color} />
    </svg>
  );
}

function IdentityRow({
  no,
  label,
  value,
  sub = false,
}: {
  no?: string;
  label: string;
  value?: string;
  sub?: boolean;
}) {
  return (
    <tr className="align-top">
      <td className="py-1 pr-2 w-7 text-gray-700 font-medium">{no || ''}</td>
      <td className={`py-1 pr-2 w-[38%] text-gray-800 ${sub ? 'pl-4' : 'font-medium'}`}>{label}</td>
      <td className="py-1 px-1.5 w-3 text-gray-600">:</td>
      <td className="py-1 text-gray-900">{String(value || '').trim() || '-'}</td>
    </tr>
  );
}

export default function OfficialRaportFrontMatter({
  letterhead,
  studentName,
  nis,
  nisn,
  studentPhotoUrl,
  biodata = {},
  principalName,
  principalNip,
  cityDateLabel,
  coverTheme = 'navy',
}: OfficialRaportFrontMatterProps) {
  const palette = RAPORT_COVER_PALETTES[coverTheme] || RAPORT_COVER_PALETTES.navy;
  const { levelHeading, ministryLine } = getOfficialLevelAndMinistry(
    letterhead.jenjang,
    letterhead.schoolName
  );
  const idNumber = [nis, nisn].filter(Boolean).join(' / ') || '-';
  const effectivePrincipal = principalName || letterhead.principalName || 'Kepala Sekolah';
  const effectivePrincipalNip = principalNip || letterhead.principalNip || '';
  const effectiveCityDate = cityDateLabel || formatIndonesianDateLong(new Date());
  const serifStyle: React.CSSProperties = {
    fontFamily: "Georgia, 'Times New Roman', Cambria, serif",
  };

  return (
    <div className="space-y-8 print:space-y-0">
      {/* ============================================================
          HALAMAN 1: COVER RAPOR PESERTA DIDIK (CEREMONIAL EDITORIAL)
         ============================================================ */}
      <section
        className="raport-sheet-page relative bg-white p-4 sm:p-6 print:p-0 flex flex-col justify-between min-h-[820px] sm:min-h-[920px]"
        style={{ border: `2.5px solid ${palette.primary}` }}
      >
        {/* Inner Architectural Hairline Frame */}
        <div
          className="relative flex-1 flex flex-col justify-between px-8 py-12 sm:px-14 sm:py-16 overflow-hidden"
          style={{ border: `1px solid ${palette.accent}` }}
        >
          <CornerOrnament color={palette.accent} position="tl" />
          <CornerOrnament color={palette.accent} position="tr" />
          <CornerOrnament color={palette.accent} position="bl" />
          <CornerOrnament color={palette.accent} position="br" />

          {/* Subtle Center Emblem Watermark */}
          {letterhead.logoUrl && (
            <img
              src={letterhead.logoUrl}
              alt=""
              aria-hidden="true"
              className="pointer-events-none select-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-72 h-72 object-contain opacity-[0.04]"
            />
          )}

          {/* Top Institutional Header & School Emblem */}
          <div className="relative z-10 text-center space-y-5">
            {letterhead.foundationName && (
              <div className="space-y-2">
                <p
                  className="text-[11px] sm:text-xs font-semibold tracking-[0.22em] uppercase"
                  style={{ color: palette.mutedText }}
                >
                  {letterhead.foundationName}
                </p>
                <div
                  className="w-24 h-[1px] mx-auto"
                  style={{ backgroundColor: palette.accent }}
                />
              </div>
            )}

            <div className="flex justify-center pt-2">
              {letterhead.logoUrl ? (
                <img
                  src={letterhead.logoUrl}
                  alt={`Logo ${letterhead.schoolName}`}
                  className="h-28 w-28 sm:h-32 sm:w-32 object-contain"
                />
              ) : (
                <div
                  className="h-28 w-28 rounded-full border-2 flex items-center justify-center text-2xl font-bold"
                  style={{ borderColor: palette.primary, color: palette.primary, ...serifStyle }}
                >
                  {letterhead.schoolName.slice(0, 2).toUpperCase()}
                </div>
              )}
            </div>

            <div className="space-y-2 pt-3" style={serifStyle}>
              <h1
                className="text-3xl sm:text-4xl font-bold tracking-[0.28em] uppercase"
                style={{ color: palette.primary }}
              >
                RAPOR
              </h1>
              <p
                className="text-base sm:text-lg font-semibold tracking-[0.18em] uppercase"
                style={{ color: palette.primary }}
              >
                PESERTA DIDIK
              </p>
              <p
                className="text-sm sm:text-base font-medium tracking-[0.1em] uppercase"
                style={{ color: palette.mutedText }}
              >
                {levelHeading}
              </p>
              <div className="pt-2 flex items-center justify-center gap-3">
                <span className="h-[1px] w-14" style={{ backgroundColor: palette.accent }} />
                <span
                  className="w-2 h-2 rotate-45 inline-block"
                  style={{ backgroundColor: palette.accent }}
                />
                <span className="h-[1px] w-14" style={{ backgroundColor: palette.accent }} />
              </div>
              <p
                className="text-lg sm:text-xl font-bold tracking-[0.06em] uppercase pt-2"
                style={{ color: palette.primary }}
              >
                {letterhead.schoolName}
              </p>
            </div>
          </div>

          {/* Center-Bottom Student Name & NIS/NISN Plate */}
          <div className="relative z-10 w-full max-w-md mx-auto my-8 space-y-5 text-center">
            <div className="space-y-1.5">
              <p className="text-[11px] uppercase tracking-[0.2em] text-gray-500 font-semibold">
                Nama Peserta Didik
              </p>
              <div
                className="px-5 py-3.5"
                style={{
                  borderTop: `1.5px solid ${palette.primary}`,
                  borderBottom: `1.5px solid ${palette.primary}`,
                  backgroundColor: palette.softBg,
                }}
              >
                <p
                  className="text-lg sm:text-xl font-bold tracking-wide uppercase"
                  style={{ color: palette.primary, ...serifStyle }}
                >
                  {studentName}
                </p>
              </div>
            </div>

            <div className="space-y-1">
              <p className="text-[11px] uppercase tracking-[0.2em] text-gray-500 font-semibold">
                NIS / NISN
              </p>
              <div
                className="inline-block px-6 py-2 font-mono text-sm sm:text-base font-bold tracking-wider"
                style={{
                  border: `1px solid ${palette.accent}`,
                  color: palette.primary,
                }}
              >
                {idNumber}
              </div>
            </div>
          </div>

          {/* Bottom Official Ministry Footer */}
          <div className="relative z-10 text-center space-y-2.5 pt-4">
            <div
              className="w-40 h-[1px] mx-auto"
              style={{ backgroundColor: palette.accent }}
            />
            <p
              className="text-xs sm:text-sm font-bold tracking-[0.14em] uppercase leading-relaxed"
              style={{ color: palette.primary, ...serifStyle }}
            >
              {ministryLine}
            </p>
          </div>
        </div>
      </section>

      {/* ============================================================
          HALAMAN 2: IDENTITAS SATUAN PENDIDIKAN (SEKOLAH)
         ============================================================ */}
      <section
        className="raport-sheet-page bg-white p-5 sm:p-8 flex flex-col justify-between min-h-[820px] sm:min-h-[920px]"
        style={{ border: `1.5px solid ${palette.primary}` }}
      >
        <div
          className="flex-1 px-5 py-8 sm:px-10 sm:py-10 flex flex-col justify-start space-y-8"
          style={{ border: `1px solid ${palette.accent}` }}
        >
          <div className="text-center space-y-1.5 border-b pb-5" style={{ borderColor: palette.accent }}>
            <h2
              className="text-lg sm:text-xl font-bold tracking-[0.18em] uppercase"
              style={{ color: palette.primary, ...serifStyle }}
            >
              RAPOR PESERTA DIDIK
            </h2>
            <p
              className="text-sm font-semibold tracking-[0.12em] uppercase"
              style={{ color: palette.mutedText, ...serifStyle }}
            >
              {levelHeading}
            </p>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-gray-500 pt-1">
              Identitas Satuan Pendidikan
            </p>
          </div>

          <div className="max-w-xl mx-auto w-full pt-4">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-gray-100">
                <IdentityRow no="1." label="Nama Sekolah" value={letterhead.schoolName} />
                <IdentityRow no="2." label="NPSN" value={letterhead.npsn} />
                {letterhead.nss && <IdentityRow no="3." label="NSS" value={letterhead.nss} />}
                <IdentityRow no={letterhead.nss ? '4.' : '3.'} label="Alamat Sekolah" value={letterhead.address} />
                <IdentityRow no={letterhead.nss ? '5.' : '4.'} label="Kode Pos" value={letterhead.postalCode} />
                <IdentityRow no={letterhead.nss ? '6.' : '5.'} label="Desa / Kelurahan" value={letterhead.village} />
                <IdentityRow no={letterhead.nss ? '7.' : '6.'} label="Kecamatan" value={letterhead.district} />
                <IdentityRow no={letterhead.nss ? '8.' : '7.'} label="Kabupaten / Kota" value={letterhead.city} />
                <IdentityRow no={letterhead.nss ? '9.' : '8.'} label="Provinsi" value={letterhead.province} />
                <IdentityRow no={letterhead.nss ? '10.' : '9.'} label="Website" value={letterhead.website} />
                <IdentityRow no={letterhead.nss ? '11.' : '10.'} label="E-mail" value={letterhead.email} />
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* ============================================================
          HALAMAN 3: IDENTITAS PESERTA DIDIK + PAS FOTO 3x4 + TTD KS
         ============================================================ */}
      <section
        className="raport-sheet-page bg-white p-5 sm:p-8 flex flex-col justify-between min-h-[820px] sm:min-h-[920px]"
        style={{ border: `1.5px solid ${palette.primary}` }}
      >
        <div
          className="flex-1 px-5 py-7 sm:px-9 sm:py-9 flex flex-col justify-between space-y-6"
          style={{ border: `1px solid ${palette.accent}` }}
        >
          <div className="space-y-5">
            <div className="text-center border-b pb-3.5" style={{ borderColor: palette.accent }}>
              <h2
                className="text-base sm:text-lg font-bold tracking-[0.16em] uppercase"
                style={{ color: palette.primary, ...serifStyle }}
              >
                IDENTITAS PESERTA DIDIK
              </h2>
            </div>

            <table className="w-full text-xs sm:text-sm">
              <tbody>
                <IdentityRow no="1." label="Nama Peserta Didik" value={studentName.toUpperCase()} />
                <IdentityRow no="2." label="NIS / NISN" value={idNumber} />
                <IdentityRow
                  no="3."
                  label="Tempat, Tanggal Lahir"
                  value={formatBirthPlaceDate(biodata.birthPlace, biodata.birthDate)}
                />
                <IdentityRow no="4." label="Jenis Kelamin" value={biodata.gender} />
                <IdentityRow no="5." label="Agama" value={biodata.religion} />
                <IdentityRow no="6." label="Pendidikan Sebelumnya" value={biodata.previousEducation} />
                <IdentityRow no="7." label="Alamat Peserta Didik" value={biodata.address} />

                <tr className="align-top">
                  <td className="pt-3 pr-2 w-7 text-gray-700 font-medium">8.</td>
                  <td colSpan={3} className="pt-3 font-semibold text-gray-900">
                    Nama Orang Tua
                  </td>
                </tr>
                <IdentityRow label="a. Ayah" value={biodata.fatherName} sub />
                <IdentityRow label="b. Ibu" value={biodata.motherName} sub />

                <tr className="align-top">
                  <td className="pt-3 pr-2 w-7 text-gray-700 font-medium">9.</td>
                  <td colSpan={3} className="pt-3 font-semibold text-gray-900">
                    Pekerjaan Orang Tua
                  </td>
                </tr>
                <IdentityRow label="a. Ayah" value={biodata.fatherJob} sub />
                <IdentityRow label="b. Ibu" value={biodata.motherJob} sub />

                <tr className="align-top">
                  <td className="pt-3 pr-2 w-7 text-gray-700 font-medium">10.</td>
                  <td colSpan={3} className="pt-3 font-semibold text-gray-900">
                    Alamat Orang Tua
                  </td>
                </tr>
                <IdentityRow label="a. Jalan" value={biodata.parentAddressStreet || biodata.address} sub />
                <IdentityRow label="b. Kelurahan / Desa" value={biodata.parentAddressVillage} sub />
                <IdentityRow label="c. Kecamatan" value={biodata.parentAddressDistrict} sub />
                <IdentityRow label="d. Kabupaten / Kota" value={biodata.parentAddressCity} sub />
                <IdentityRow label="e. Provinsi" value={biodata.parentAddressProvince} sub />

                <tr className="align-top">
                  <td className="pt-3 pr-2 w-7 text-gray-700 font-medium">11.</td>
                  <td colSpan={3} className="pt-3 font-semibold text-gray-900">
                    Wali Peserta Didik
                  </td>
                </tr>
                <IdentityRow label="a. Nama" value={biodata.guardianName} sub />
                <IdentityRow label="b. Pekerjaan" value={biodata.guardianJob} sub />
                <IdentityRow label="c. Alamat" value={biodata.guardianAddress} sub />
              </tbody>
            </table>
          </div>

          {/* Bottom Block: Official 3x4 Pas Foto Frame + Kepala Sekolah Signature */}
          <div className="pt-6 grid grid-cols-12 items-end gap-6 break-inside-avoid">
            <div className="col-span-5 flex justify-center">
              <div
                className="w-24 sm:w-28 aspect-[3/4] flex items-center justify-center overflow-hidden bg-gray-50"
                style={{ border: `1.5px solid ${palette.primary}` }}
              >
                {studentPhotoUrl ? (
                  <img
                    src={studentPhotoUrl}
                    alt={`Pas Foto ${studentName}`}
                    className="w-full h-full object-cover object-[50%_20%]"
                  />
                ) : (
                  <div className="text-center text-[11px] text-gray-400 px-2 leading-snug">
                    Pas Foto
                    <br />
                    3 × 4 cm
                  </div>
                )}
              </div>
            </div>

            <div className="col-span-7 text-xs sm:text-sm space-y-14">
              <div>
                <div>{effectiveCityDate}</div>
                <div>Kepala Sekolah,</div>
              </div>
              <div>
                <div className="font-bold underline">{effectivePrincipal}</div>
                <div className="text-xs text-gray-600">NIP. {effectivePrincipalNip || '-'}</div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
