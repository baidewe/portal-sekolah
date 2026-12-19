import React, { useEffect, useRef, useState } from 'react';
import { FileText, Printer, X, CheckCircle2 } from 'lucide-react';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { loadSchoolLetterhead } from '../../domains/legal/legalDocumentService';
import { SchoolLetterheadInfo } from '../../domains/legal/legalDocumentTypes';
import type {
  RaportPrintScope,
  StudentRaportRecord,
} from '../../domains/academic/raportUtils';
import {
  printIsolatedRaportElement,
  type RaportPaperSize,
} from '../../domains/academic/raportPrintUtils';
import OfficialRaportDocument from './OfficialRaportDocument';
import OfficialRaportFrontMatter from './OfficialRaportFrontMatter';

interface PublishedRaportViewerCardProps {
  studentId?: string | null;
  tenantId?: string | null;
  schoolName?: string;
}

export default function PublishedRaportViewerCard({
  studentId,
  tenantId,
  schoolName,
}: PublishedRaportViewerCardProps) {
  const [records, setRecords] = useState<StudentRaportRecord[]>([]);
  const [selectedRecord, setSelectedRecord] = useState<StudentRaportRecord | null>(null);
  const [paperSize, setPaperSize] = useState<RaportPaperSize>('A4');
  const [printScope, setPrintScope] = useState<RaportPrintScope>('full_bundle');
  const raportPrintRef = useRef<HTMLDivElement | null>(null);
  const [letterhead, setLetterhead] = useState<SchoolLetterheadInfo>({
    schoolName: schoolName || 'SEKOLAH',
    logoUrl: '/logo.png',
  });

  useEffect(() => {
    if (!studentId) {
      setRecords([]);
      return;
    }
    let active = true;
    const load = async () => {
      try {
        const snap = await getDocs(
          query(collection(db, 'student_raport_records'), where('studentId', '==', studentId))
        );
        if (!active) return;
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as any) }) as StudentRaportRecord)
          .filter(
            (r) =>
              r.status === 'PUBLISHED' &&
              (!tenantId || !r.tenantId || r.tenantId === tenantId)
          )
          .sort((a, b) => Number(b.publishedAt || b.updatedAt || 0) - Number(a.publishedAt || a.updatedAt || 0));
        setRecords(list);
      } catch (err) {
        console.error('Error loading published student raports:', err);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [studentId, tenantId]);

  useEffect(() => {
    if (!selectedRecord) return;
    loadSchoolLetterhead(tenantId || 'default', schoolName).then(setLetterhead);
  }, [selectedRecord, tenantId, schoolName]);

  if (records.length === 0) return null;

  return (
    <>
      <div className="bg-white rounded-xl shadow-sm border border-indigo-100 p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-bold text-gray-900 text-sm sm:text-base flex items-center gap-2">
            <FileText className="w-5 h-5 text-indigo-600" />
            <span>E-Raport Semester Terbit</span>
          </h3>
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 className="w-3.5 h-3.5" /> {records.length} Rapor
          </span>
        </div>

        <div className="space-y-2">
          {records.map((rec) => (
            <div
              key={rec.id}
              className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-indigo-50/50 border border-indigo-100"
            >
              <div>
                <div className="font-bold text-sm text-gray-900">
                  Rapor Semester {rec.semester} — TA {rec.academicYear}
                </div>
                <div className="text-xs text-gray-600 mt-0.5">
                  Kelas {rec.className} (Fase {rec.phase})
                  {rec.publishedSnapshot?.overallAvg != null
                    ? ` • Rata-rata ${rec.publishedSnapshot.overallAvg}`
                    : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRecord(rec)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors"
              >
                <FileText className="w-3.5 h-3.5" /> Buka &amp; Cetak
              </button>
            </div>
          ))}
        </div>
      </div>

      {selectedRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4 print:static print:bg-white print:p-0">
          <div className="bg-white rounded-2xl w-full max-w-4xl overflow-hidden shadow-2xl max-h-[92vh] flex flex-col print:max-w-none print:max-h-none print:shadow-none print:rounded-none">
            <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between gap-3 print:hidden">
              <div className="font-bold text-sm">
                E-Raport — {selectedRecord.studentName} ({selectedRecord.academicYear} • {selectedRecord.semester})
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={printScope}
                  onChange={(e) => setPrintScope(e.target.value as RaportPrintScope)}
                  className="bg-slate-800 border border-slate-700 text-white rounded-lg px-2.5 py-1 text-xs font-medium outline-none"
                >
                  <option value="full_bundle">Bundel Lengkap</option>
                  <option value="grades_only">Rapor Nilai</option>
                  <option value="front_matter">Cover &amp; Identitas</option>
                </select>
                <div className="inline-flex rounded-lg bg-slate-800 border border-slate-700 p-0.5 text-xs">
                  {(['A4', 'F4'] as RaportPaperSize[]).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setPaperSize(sz)}
                      className={`px-2 py-0.5 rounded font-bold ${
                        paperSize === sz ? 'bg-indigo-600 text-white' : 'text-slate-300'
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    printIsolatedRaportElement(
                      raportPrintRef.current,
                      `Rapor_${selectedRecord.studentName}_${selectedRecord.className}_${selectedRecord.academicYear}_${paperSize}`,
                      paperSize
                    )
                  }
                  className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold px-3.5 py-1.5 rounded-lg"
                >
                  <Printer className="w-4 h-4" /> Cetak {paperSize}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedRecord(null)}
                  className="text-slate-400 hover:text-white p-1"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto print:overflow-visible print:p-0">
              <div ref={raportPrintRef}>
                {printScope !== 'grades_only' && (
                  <OfficialRaportFrontMatter
                    letterhead={letterhead}
                    studentName={selectedRecord.studentName}
                    nis={selectedRecord.publishedSnapshot?.nis}
                    nisn={selectedRecord.nisn}
                    studentPhotoUrl={selectedRecord.publishedSnapshot?.studentPhotoUrl}
                    biodata={selectedRecord.publishedSnapshot?.studentBiodata}
                    principalName={selectedRecord.publishedSnapshot?.principalName}
                    principalNip={selectedRecord.publishedSnapshot?.principalNip}
                    cityDateLabel={selectedRecord.publishedSnapshot?.cityDateLabel}
                    coverTheme={selectedRecord.publishedSnapshot?.coverTheme || 'navy'}
                  />
                )}
                {printScope !== 'front_matter' && (
                  <div className={printScope === 'full_bundle' ? 'raport-page-break-before pt-8 print:pt-0' : ''}>
                    <OfficialRaportDocument
                      letterhead={letterhead}
                      studentName={selectedRecord.studentName}
                      nisn={selectedRecord.nisn}
                      nis={selectedRecord.publishedSnapshot?.nis}
                      className={selectedRecord.className}
                      phase={selectedRecord.phase}
                      semester={selectedRecord.semester}
                      academicYear={selectedRecord.academicYear}
                      subjects={selectedRecord.publishedSnapshot?.subjects || []}
                      extracurriculars={selectedRecord.extracurriculars || []}
                      absences={selectedRecord.publishedSnapshot?.absences || { sakit: 0, izin: 0, alpa: 0 }}
                      homeroomNote={selectedRecord.homeroomNote || ''}
                      promotionStatus={selectedRecord.promotionStatus}
                      homeroomTeacherName={selectedRecord.publishedSnapshot?.homeroomTeacherName}
                      homeroomTeacherNip={selectedRecord.publishedSnapshot?.homeroomTeacherNip}
                      principalName={selectedRecord.publishedSnapshot?.principalName}
                      principalNip={selectedRecord.publishedSnapshot?.principalNip}
                      cityDateLabel={selectedRecord.publishedSnapshot?.cityDateLabel}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
