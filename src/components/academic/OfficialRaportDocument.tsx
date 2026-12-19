import React from 'react';
import OfficialSchoolLetterhead from '../common/OfficialSchoolLetterhead';
import { SchoolLetterheadInfo } from '../../domains/legal/legalDocumentTypes';
import {
  formatIndonesianDateLong,
  type RaportExtracurricularItem,
  type StudentSubjectRaportRow,
} from '../../domains/academic/raportUtils';

export interface OfficialRaportDocumentProps {
  letterhead: SchoolLetterheadInfo;
  studentName: string;
  nisn?: string;
  nis?: string;
  className: string;
  phase: string;
  semester: string;
  academicYear: string;
  subjects: StudentSubjectRaportRow[];
  extracurriculars: RaportExtracurricularItem[];
  absences: { sakit: number; izin: number; alpa: number };
  homeroomNote: string;
  promotionStatus?: string;
  homeroomTeacherName?: string;
  homeroomTeacherNip?: string;
  principalName?: string;
  principalNip?: string;
  cityDateLabel?: string;
  isDraft?: boolean;
}

function SubjectTable({
  rows,
}: {
  rows: StudentSubjectRaportRow[];
}) {
  return (
    <table className="w-full text-xs sm:text-sm border-collapse border border-slate-300">
      <thead>
        <tr className="bg-[#1e3a5f] text-white">
          <th className="border border-slate-300 px-2.5 py-2 text-center w-10 font-semibold">No</th>
          <th className="border border-slate-300 px-3 py-2 text-left w-[26%] font-semibold">Mata Pelajaran</th>
          <th className="border border-slate-300 px-2.5 py-2 text-center w-20 font-semibold">Nilai Akhir</th>
          <th className="border border-slate-300 px-3 py-2 text-left font-semibold">Capaian Kompetensi</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row, idx) => (
          <tr key={`${row.subject}-${idx}`} className="align-top break-inside-avoid">
            <td className="border border-slate-300 px-2.5 py-2 text-center text-gray-700">{idx + 1}</td>
            <td className="border border-slate-300 px-3 py-2 font-medium text-gray-900">{row.subject}</td>
            <td className="border border-slate-300 px-2.5 py-2 text-center font-bold text-gray-900">{row.finalScore}</td>
            <td className="border border-slate-300 px-3 py-2 text-gray-800 leading-relaxed whitespace-pre-wrap">
              {row.description}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function OfficialRaportDocument({
  letterhead,
  studentName,
  nisn,
  nis,
  className,
  phase,
  semester,
  academicYear,
  subjects,
  extracurriculars,
  absences,
  homeroomNote,
  promotionStatus,
  homeroomTeacherName,
  homeroomTeacherNip,
  principalName,
  principalNip,
  cityDateLabel,
  isDraft,
}: OfficialRaportDocumentProps) {
  const umumSubjects = subjects.filter((s) => s.group !== 'PILIHAN');
  const pilihanSubjects = subjects.filter((s) => s.group === 'PILIHAN');
  const splitFaseF = phase.toUpperCase() === 'F' && pilihanSubjects.length > 0;

  const sectionLetterEkskul = splitFaseF ? 'C' : 'B';
  const sectionLetterAbsen = splitFaseF ? 'D' : 'C';

  const idNumberDisplay = [nisn, nis].filter(Boolean).join(' / ') || '-';
  const effectivePrincipal = principalName || letterhead.principalName || 'Kepala Sekolah';
  const effectivePrincipalNip = principalNip || letterhead.principalNip || '';
  const effectiveCityDate = cityDateLabel || formatIndonesianDateLong(new Date());

  return (
    <div className="bg-white text-gray-900 space-y-5 print:space-y-4">
      <OfficialSchoolLetterhead letterhead={letterhead} compact />

      <div className="text-center border-b-2 border-[#1e3a5f] pb-3">
        <h2 className="text-base sm:text-lg font-extrabold tracking-wide text-[#1e3a5f] uppercase">
          LAPORAN HASIL BELAJAR (RAPOR){isDraft ? ' — DRAFT' : ''}
        </h2>
        <p className="text-xs text-gray-500 uppercase tracking-wide mt-0.5">
          Kurikulum Merdeka — Fase {phase}
          {splitFaseF ? ' (Kelompok Mata Pelajaran Umum & Pilihan)' : ` (Kelas ${className})`}
        </p>
      </div>

      {/* Identitas Peserta Didik (2 kolom standar Kurikulum Merdeka) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1.5 text-xs sm:text-sm">
        <div className="space-y-1">
          <div className="grid grid-cols-[120px_10px_1fr]">
            <span className="text-gray-600">Nama Peserta Didik</span>
            <span>:</span>
            <strong className="uppercase">{studentName}</strong>
          </div>
          <div className="grid grid-cols-[120px_10px_1fr]">
            <span className="text-gray-600">NISN / NIS</span>
            <span>:</span>
            <span className="font-mono">{idNumberDisplay}</span>
          </div>
          <div className="grid grid-cols-[120px_10px_1fr]">
            <span className="text-gray-600">Nama Sekolah</span>
            <span>:</span>
            <span>{letterhead.schoolName}</span>
          </div>
          <div className="grid grid-cols-[120px_10px_1fr]">
            <span className="text-gray-600">Alamat Sekolah</span>
            <span>:</span>
            <span>{letterhead.address || '-'}</span>
          </div>
        </div>

        <div className="space-y-1">
          <div className="grid grid-cols-[120px_10px_1fr]">
            <span className="text-gray-600">Kelas</span>
            <span>:</span>
            <strong>{className}</strong>
          </div>
          <div className="grid grid-cols-[120px_10px_1fr]">
            <span className="text-gray-600">Fase</span>
            <span>:</span>
            <strong>{phase}</strong>
          </div>
          <div className="grid grid-cols-[120px_10px_1fr]">
            <span className="text-gray-600">Semester</span>
            <span>:</span>
            <span>{semester}</span>
          </div>
          <div className="grid grid-cols-[120px_10px_1fr]">
            <span className="text-gray-600">Tahun Pelajaran</span>
            <span>:</span>
            <span>{academicYear}</span>
          </div>
        </div>
      </div>

      {/* Nilai & Capaian Kompetensi */}
      {subjects.length === 0 ? (
        <div className="py-8 text-center text-sm text-gray-500 bg-gray-50 rounded-xl border border-gray-200">
          Belum ada nilai mata pelajaran yang difinalisasi untuk peserta didik ini.
        </div>
      ) : splitFaseF ? (
        <div className="space-y-4">
          <div className="space-y-2">
            <h3 className="text-sm font-bold text-[#1e3a5f]">A. Kelompok Mata Pelajaran Umum</h3>
            <SubjectTable rows={umumSubjects} />
          </div>
          <div className="space-y-2">
            <h3 className="text-sm font-bold text-[#1e3a5f]">
              B. Kelompok Mata Pelajaran Pilihan (Sesuai Minat, Bakat, dan Rencana Studi Lanjut)
            </h3>
            <SubjectTable rows={pilihanSubjects} />
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <h3 className="text-sm font-bold text-[#1e3a5f]">A. Nilai dan Capaian Kompetensi</h3>
          <SubjectTable rows={subjects} />
        </div>
      )}

      {/* Ekstrakurikuler */}
      <div className="space-y-2 break-inside-avoid">
        <h3 className="text-sm font-bold text-[#1e3a5f]">{sectionLetterEkskul}. Ekstrakurikuler</h3>
        <table className="w-full text-xs sm:text-sm border-collapse border border-slate-300">
          <thead>
            <tr className="bg-[#1e3a5f] text-white">
              <th className="border border-slate-300 px-2.5 py-2 text-center w-10 font-semibold">No</th>
              <th className="border border-slate-300 px-3 py-2 text-left w-[28%] font-semibold">Kegiatan Ekstrakurikuler</th>
              <th className="border border-slate-300 px-2.5 py-2 text-center w-28 font-semibold">Predikat</th>
              <th className="border border-slate-300 px-3 py-2 text-left font-semibold">Keterangan</th>
            </tr>
          </thead>
          <tbody>
            {extracurriculars.length === 0 ? (
              <tr>
                <td colSpan={4} className="border border-slate-300 px-3 py-2.5 text-center text-gray-400 italic">
                  Belum ada kegiatan ekstrakurikuler tercatat.
                </td>
              </tr>
            ) : (
              extracurriculars.map((ek, idx) => (
                <tr key={ek.id || idx} className="align-top">
                  <td className="border border-slate-300 px-2.5 py-2 text-center text-gray-700">{idx + 1}</td>
                  <td className="border border-slate-300 px-3 py-2 font-medium text-gray-900">{ek.name}</td>
                  <td className="border border-slate-300 px-2.5 py-2 text-center font-semibold text-gray-800">{ek.predicate}</td>
                  <td className="border border-slate-300 px-3 py-2 text-gray-700 leading-relaxed">{ek.description || '-'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Ketidakhadiran & Catatan Wali Kelas */}
      <div className="space-y-2 break-inside-avoid">
        <h3 className="text-sm font-bold text-[#1e3a5f]">{sectionLetterAbsen}. Ketidakhadiran dan Catatan Wali Kelas</h3>
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-stretch">
          <div className="sm:col-span-5">
            <table className="w-full text-xs sm:text-sm border-collapse border border-slate-300">
              <thead>
                <tr className="bg-[#1e3a5f] text-white">
                  <th className="border border-slate-300 px-3 py-2 text-left font-semibold">Ketidakhadiran</th>
                  <th className="border border-slate-300 px-3 py-2 text-center w-24 font-semibold">Jumlah</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border border-slate-300 px-3 py-2">Sakit</td>
                  <td className="border border-slate-300 px-3 py-2 text-center font-medium">{absences.sakit} hari</td>
                </tr>
                <tr>
                  <td className="border border-slate-300 px-3 py-2">Izin</td>
                  <td className="border border-slate-300 px-3 py-2 text-center font-medium">{absences.izin} hari</td>
                </tr>
                <tr>
                  <td className="border border-slate-300 px-3 py-2">Tanpa Keterangan</td>
                  <td className="border border-slate-300 px-3 py-2 text-center font-medium">{absences.alpa} hari</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="sm:col-span-7 flex flex-col border border-slate-300">
            <div className="bg-[#1e3a5f] text-white px-3 py-2 text-xs sm:text-sm font-semibold text-center">
              Catatan Wali Kelas
            </div>
            <div className="p-3 text-xs sm:text-sm text-gray-800 leading-relaxed whitespace-pre-wrap flex-1">
              {homeroomNote.trim() || 'Ananda menunjukkan perkembangan belajar yang baik pada semester ini.'}
            </div>
          </div>
        </div>
      </div>

      {/* Keterangan Kenaikan Kelas / Kelulusan (Khusus Semester Genap atau bila diisi) */}
      {promotionStatus && promotionStatus.trim() && (
        <div className="text-xs sm:text-sm text-gray-800 leading-relaxed border-t border-slate-200 pt-3 break-inside-avoid">
          <strong>Keterangan Kenaikan Kelas / Kelulusan:</strong> Berdasarkan pencapaian seluruh kompetensi pada semester ganjil dan genap, peserta didik ditetapkan:{' '}
          <strong className="uppercase text-gray-950">{promotionStatus}</strong>.
        </div>
      )}

      {/* Blok Tanda Tangan Resmi */}
      <div className="pt-6 space-y-6 text-xs sm:text-sm break-inside-avoid">
        <div className="grid grid-cols-2 gap-8">
          <div className="text-center space-y-16">
            <div>
              <div>Mengetahui,</div>
              <div>Orang Tua / Wali Peserta Didik,</div>
            </div>
            <div className="border-b border-dotted border-gray-500 w-48 mx-auto" />
          </div>

          <div className="text-center space-y-14">
            <div>
              <div>{effectiveCityDate}</div>
              <div>Wali Kelas,</div>
            </div>
            <div>
              <div className="font-bold underline">{homeroomTeacherName || 'Wali Kelas'}</div>
              {homeroomTeacherNip && <div className="text-xs text-gray-600">NIP. {homeroomTeacherNip}</div>}
            </div>
          </div>
        </div>

        <div className="text-center space-y-14">
          <div>
            <div>Mengetahui,</div>
            <div>Kepala Sekolah,</div>
          </div>
          <div>
            <div className="font-bold underline">{effectivePrincipal}</div>
            {effectivePrincipalNip && <div className="text-xs text-gray-600">NIP. {effectivePrincipalNip}</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
