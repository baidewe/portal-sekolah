import React, { useState, useEffect, useMemo, useRef } from 'react';
import { FileText, AlertTriangle, Printer, FileDown, Trash2, X, Sparkles, ShieldCheck, Plus, CheckCircle2, Send, Edit3, Eye } from 'lucide-react';
import { collection, query, where, getDocs, addDoc, deleteDoc, doc, setDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useTenant } from '../../foundation/tenant/TenantContext';
import { usePeriod } from '../../contexts/PeriodContext';
import { exportToCSV } from '../../lib/exportUtils';
import OfficialRaportDocument from '../../components/academic/OfficialRaportDocument';
import OfficialRaportFrontMatter, { RAPORT_COVER_PALETTES } from '../../components/academic/OfficialRaportFrontMatter';
import StudentBiodataFormCard from '../../components/academic/StudentBiodataFormCard';
import { loadSchoolLetterhead } from '../../domains/legal/legalDocumentService';
import { SchoolLetterheadInfo } from '../../domains/legal/legalDocumentTypes';
import {
  normalizeAttendanceCode,
  resolveDailyStudentStatus,
  aggregateStudentMonthlyAttendance,
  extractLogDateIso,
} from '../../domains/academic/dailyAttendanceUtils';
import {
  computeSemesterAbsenceSummary,
  computeStudentBiodataCompleteness,
  computeStudentSubjectRaport,
  extractStudentBiodataFromUser,
  formatIndonesianDateLong,
  inferPhaseFromClassName,
  type RaportCoverTheme,
  type RaportExtracurricularItem,
  type RaportPrintScope,
  type StudentRaportRecord,
  type StudentSubjectRaportRow,
} from '../../domains/academic/raportUtils';
import {
  printIsolatedRaportElement,
  type RaportPaperSize,
} from '../../domains/academic/raportPrintUtils';
import {
  listStudentExtracurriculars,
  mapEnrollmentsToRaportExtracurriculars,
  type StudentExtracurricularEnrollment,
} from '../../domains/student/studentEngagementService';

export default function WaliKelasPanel({ profile, className, frozen }: { profile: any; className: string; frozen: boolean }) {
  const [activeSubTab, setActiveSubTab] = useState('jurnal');
  const [preselectedStudentId, setPreselectedStudentId] = useState<string>('');

  const handleCreateCaseFromHeatmap = (studentId: string) => {
    setPreselectedStudentId(studentId);
    setActiveSubTab('kasus');
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center bg-indigo-50 p-4 rounded-xl border border-indigo-100">
        <div>
          <h3 className="text-lg font-bold text-indigo-900">Panel Wali Kelas: {className}</h3>
          <p className="text-indigo-700 text-sm">Kelola administrasi, rekap kehadiran mingguan, catatan kasus, dan e-raport kelas perwalian Anda.</p>
        </div>
      </div>

      <div className="border-b border-gray-200">
        <nav className="flex space-x-6 overflow-x-auto">
          {[
            { id: 'jurnal', label: 'Jurnal Kelas (Heatmap)' },
            { id: 'siswa', label: 'Daftar Siswa' },
            { id: 'kasus', label: 'Catatan Kasus' },
            { id: 'raport', label: 'E-Raport' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setActiveSubTab(t.id)}
              className={`pb-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                activeSubTab === t.id ? 'border-indigo-500 text-indigo-600' : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </div>

      <div className="pt-4">
        {activeSubTab === 'jurnal' && (
          <JurnalKelasTab className={className} onCreateCase={handleCreateCaseFromHeatmap} />
        )}
        {activeSubTab === 'siswa' && <DaftarSiswaTab className={className} profile={profile} frozen={frozen} />}
        {activeSubTab === 'kasus' && (
          <CatatanKasusTab
            className={className}
            profile={profile}
            frozen={frozen}
            preselectedStudentId={preselectedStudentId}
            onClearPreselect={() => setPreselectedStudentId('')}
          />
        )}
        {activeSubTab === 'raport' && <ERaportTab className={className} profile={profile} frozen={frozen} />}
      </div>
    </div>
  );
}

function JurnalKelasTab({ className, onCreateCase }: { className: string; onCreateCase: (studentId: string) => void }) {
  const { activeTenant } = useTenant();
  const [viewMode, setViewMode] = useState<'weekly' | 'monthly'>('weekly');
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const [weekDates, setWeekDates] = useState<Date[]>([]);
  const [allClassAttendances, setAllClassAttendances] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [students, setStudents] = useState<any[]>([]);
  const [selectedCell, setSelectedCell] = useState<{ studentId: string; studentName: string; dateStr: string; records: any[] } | null>(null);

  useEffect(() => {
    const today = new Date();
    const dayOfWeek = today.getDay(); // 0=Sun..6=Sat
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() + diffToMonday);

    const dates: Date[] = [];
    for (let i = 0; i < 6; i++) {
      dates.push(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i));
    }
    setWeekDates(dates);

    const fetchData = async () => {
      setLoading(true);
      try {
        const q = query(collection(db, 'attendance_logs'), where('className', '==', className));
        const snapshot = await getDocs(q);
        const allData = snapshot.docs
          .map((d) => ({ id: d.id, ...(d.data() as any) }))
          .filter((a) => !activeTenant?.id || !a.tenantId || a.tenantId === activeTenant.id);
        setAllClassAttendances(allData);

        const stMap = new Map<string, { uid: string; name: string; nis: string; className: string }>();
        const { getStudentsByClassResult } = await import('../../domains/teacher/services');
        const res = await getStudentsByClassResult(className);
        if (res.isSuccess) {
          res.getValue()?.forEach((s: any) => {
            const uid = s.uid || s.id;
            stMap.set(uid, {
              uid,
              name: s.name || 'Siswa',
              nis: String(s.nis || s.nisn || ''),
              className,
            });
          });
        }
        allData.forEach((att: any) => {
          att.students?.forEach((s: any) => {
            const uid = s.uid || s.id;
            if (uid && !stMap.has(uid)) {
              stMap.set(uid, {
                uid,
                name: s.name || 'Siswa',
                nis: String(s.nis || s.nisn || ''),
                className,
              });
            }
          });
        });

        setStudents(Array.from(stMap.values()).sort((a, b) => a.name.localeCompare(b.name)));
      } catch (err) {
        console.error('Error fetching attendances:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [className, activeTenant?.id]);

  const formatIso = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  const attendances = useMemo(() => {
    if (weekDates.length < 6) return [];
    const startStr = formatIso(weekDates[0]);
    const endStr = formatIso(weekDates[5]);
    return allClassAttendances.filter((a) => {
      const dt = extractLogDateIso(a);
      return dt >= startStr && dt <= endStr;
    });
  }, [allClassAttendances, weekDates]);

  const monthlyRows = useMemo(
    () =>
      aggregateStudentMonthlyAttendance({
        students,
        attendanceLogs: allClassAttendances,
        monthYm: selectedMonth,
        tenantId: activeTenant?.id,
        className,
      }),
    [students, allClassAttendances, selectedMonth, activeTenant?.id, className]
  );

  const handleExportMonthlyCsv = () => {
    if (monthlyRows.length === 0) return;
    exportToCSV(
      monthlyRows.map((r, idx) => ({
        no: idx + 1,
        nis: r.nis || '-',
        name: r.name,
        className: r.className || className,
        month: selectedMonth,
        activeDays: r.activeDays,
        hadirDays: r.hadirDays,
        bolosParsialDays: r.bolosParsialDays,
        sakitDays: r.sakitDays,
        izinDays: r.izinDays,
        alpaDays: r.alpaDays,
        attendanceRate: r.attendanceRate !== null ? `${r.attendanceRate}%` : '-',
      })),
      `rekap-absensi-harian-${className}-${selectedMonth}.csv`,
      [
        { key: 'no', label: 'No' },
        { key: 'nis', label: 'NIS/NISN' },
        { key: 'name', label: 'Nama Siswa' },
        { key: 'className', label: 'Kelas' },
        { key: 'month', label: 'Bulan' },
        { key: 'activeDays', label: 'Hari Tercatat' },
        { key: 'hadirDays', label: 'Hadir (H)' },
        { key: 'bolosParsialDays', label: 'Bolos Parsial (P)' },
        { key: 'sakitDays', label: 'Sakit (S)' },
        { key: 'izinDays', label: 'Izin (I)' },
        { key: 'alpaDays', label: 'Alpa Full (A)' },
        { key: 'attendanceRate', label: 'Persentase Hadir' },
      ]
    );
  };

  if (loading) {
    return (
      <div className="text-center py-10">
        <div className="animate-spin w-8 h-8 border-4 border-indigo-500 border-t-transparent rounded-full mx-auto"></div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div className="inline-flex rounded-lg bg-gray-100 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setViewMode('weekly')}
            className={`px-3 py-1.5 rounded-md transition-colors ${
              viewMode === 'weekly' ? 'bg-white text-indigo-700 shadow-sm' : 'text-gray-600 hover:text-gray-800'
            }`}
          >
            Heatmap Mingguan
          </button>
          <button
            type="button"
            onClick={() => setViewMode('monthly')}
            className={`px-3 py-1.5 rounded-md transition-colors ${
              viewMode === 'monthly' ? 'bg-white text-indigo-700 shadow-sm' : 'text-gray-600 hover:text-gray-800'
            }`}
          >
            Rekap Harian Bulanan
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs font-medium text-gray-700 bg-white outline-none focus:border-indigo-500"
            aria-label="Pilih bulan rekap"
          />
          <button
            type="button"
            onClick={handleExportMonthlyCsv}
            disabled={monthlyRows.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
          >
            <FileDown className="w-3.5 h-3.5" />
            Export Rekap Bulanan (CSV)
          </button>
        </div>
      </div>

      {viewMode === 'weekly' ? (
        <>
          <div className="flex flex-wrap justify-between items-center gap-2">
            <h4 className="font-semibold text-gray-800 text-sm">Rekap Mingguan (Weekly Heatmap)</h4>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div className="flex items-center"><span className="w-3 h-3 bg-emerald-100 border border-emerald-300 mr-1 rounded-sm"></span> Hadir</div>
              <div className="flex items-center"><span className="w-3 h-3 bg-blue-100 border border-blue-300 mr-1 rounded-sm"></span> Sakit/Izin</div>
              <div className="flex items-center"><span className="w-3 h-3 bg-orange-100 border border-orange-300 mr-1 rounded-sm"></span> Bolos Parsial (P)</div>
              <div className="flex items-center"><span className="w-3 h-3 bg-red-100 border border-red-300 mr-1 rounded-sm"></span> Alpa Full (A)</div>
            </div>
          </div>

          <div className="overflow-x-auto bg-white rounded-xl shadow-sm border border-gray-200">
            <table className="w-full text-sm text-left">
              <thead className="bg-gray-50 text-gray-600 border-b border-gray-200">
                <tr>
                  <th className="py-3 px-4 font-semibold w-64">Nama Siswa</th>
                  {weekDates.map((d, i) => (
                    <th key={i} className="py-3 px-2 font-semibold text-center w-24">
                      {['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'][i]}
                      <br />
                      <span className="text-xs font-normal text-gray-400">
                        {d.getDate()}/{d.getMonth() + 1}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {students.map((student) => (
                  <tr key={student.uid} className="hover:bg-gray-50 transition-colors">
                    <td className="py-3 px-4 font-medium text-gray-800">{student.name}</td>
                    {weekDates.map((d, i) => {
                      const dateStr = formatIso(d);
                      const dayRecords = attendances
                        .filter((a) => extractLogDateIso(a) === dateStr && Array.isArray(a.students))
                        .map((a) => {
                          const sRec = a.students.find((s: any) => (s.uid || s.id) === student.uid);
                          if (!sRec) return null;
                          return {
                            subject: a.subject,
                            pertemuan: a.pertemuan,
                            teacher: a.teacherName,
                            status: normalizeAttendanceCode(sRec.status) || 'H',
                          };
                        })
                        .filter(Boolean) as any[];

                      const summary = resolveDailyStudentStatus(dayRecords);

                      return (
                        <td key={i} className="py-2 px-2 text-center">
                          <button
                            onClick={() => setSelectedCell({ studentId: student.uid, studentName: student.name, dateStr, records: dayRecords })}
                            className={`w-8 h-8 rounded-md flex items-center justify-center font-bold mx-auto transition-transform hover:scale-110 ${summary.color}`}
                            title={summary.status}
                          >
                            {summary.label}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            {students.length === 0 && (
              <div className="text-center py-10 text-gray-500">Tidak ada data siswa di kelas {className}.</div>
            )}
          </div>
        </>
      ) : (
        <div className="overflow-x-auto bg-white rounded-xl shadow-sm border border-gray-200">
          <table className="w-full text-sm text-left">
            <thead className="bg-gray-50 text-gray-600 border-b border-gray-200">
              <tr>
                <th className="py-3 px-4 font-semibold">Nama Siswa</th>
                <th className="py-3 px-3 font-semibold text-center">Hari Tercatat</th>
                <th className="py-3 px-3 font-semibold text-center text-emerald-700">Hadir (H)</th>
                <th className="py-3 px-3 font-semibold text-center text-orange-700">Bolos Parsial (P)</th>
                <th className="py-3 px-3 font-semibold text-center text-blue-700">Sakit (S)</th>
                <th className="py-3 px-3 font-semibold text-center text-sky-700">Izin (I)</th>
                <th className="py-3 px-3 font-semibold text-center text-rose-700">Alpa (A)</th>
                <th className="py-3 px-4 font-semibold text-center">% Hadir</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {monthlyRows.map((row) => (
                <tr key={row.uid} className="hover:bg-gray-50 transition-colors">
                  <td className="py-3 px-4 font-medium text-gray-900">
                    <div>{row.name}</div>
                    {row.nis && <div className="text-xs text-gray-400">{row.nis}</div>}
                  </td>
                  <td className="py-3 px-3 text-center font-medium text-gray-700">{row.activeDays}</td>
                  <td className="py-3 px-3 text-center font-semibold text-emerald-700">{row.hadirDays}</td>
                  <td className="py-3 px-3 text-center font-semibold text-orange-600">
                    {row.bolosParsialDays > 0 ? row.bolosParsialDays : <span className="text-gray-300">0</span>}
                  </td>
                  <td className="py-3 px-3 text-center text-blue-700">{row.sakitDays}</td>
                  <td className="py-3 px-3 text-center text-sky-700">{row.izinDays}</td>
                  <td className="py-3 px-3 text-center font-semibold text-rose-600">
                    {row.alpaDays > 0 ? row.alpaDays : <span className="text-gray-300">0</span>}
                  </td>
                  <td className="py-3 px-4 text-center">
                    {row.attendanceRate !== null ? (
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-bold ${
                          row.attendanceRate >= 90
                            ? 'bg-emerald-50 text-emerald-700'
                            : row.attendanceRate >= 75
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {row.attendanceRate}%
                      </span>
                    ) : (
                      <span className="text-xs text-gray-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {monthlyRows.length === 0 && (
            <div className="text-center py-10 text-gray-500">Tidak ada data siswa di kelas {className}.</div>
          )}
        </div>
      )}

      {/* Drill-down Modal */}
      {selectedCell && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl">
            <div className="bg-gray-50 px-6 py-4 border-b flex justify-between items-center">
              <div>
                <h3 className="font-bold text-gray-900">{selectedCell.studentName}</h3>
                <p className="text-sm text-gray-500">Detail Absensi — {selectedCell.dateStr}</p>
              </div>
              <button onClick={() => setSelectedCell(null)} className="text-gray-400 hover:text-gray-600 p-1">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6">
              {selectedCell.records.length === 0 ? (
                <div className="text-center text-gray-500 py-6">
                  Belum ada data absensi masuk pada tanggal ini (Menunggu Guru Mapel / Guru Piket).
                </div>
              ) : (
                <div className="space-y-3">
                  {selectedCell.records.map((r, idx) => (
                    <div key={idx} className="flex justify-between items-center p-3 bg-gray-50 rounded-lg border border-gray-100">
                      <div>
                        <p className="font-medium text-gray-800">
                          {r.subject} <span className="text-xs text-gray-500">(Pertemuan ke-{r.pertemuan})</span>
                        </p>
                        <p className="text-xs text-gray-500">Guru: {r.teacher}</p>
                      </div>
                      <div
                        className={`px-3 py-1 rounded-full text-xs font-semibold ${
                          r.status === 'H' || r.status === 'T'
                            ? 'bg-emerald-100 text-emerald-700'
                            : r.status === 'A'
                              ? 'bg-red-100 text-red-700'
                              : 'bg-blue-100 text-blue-700'
                        }`}
                      >
                        {r.status === 'H' ? 'HADIR' : r.status === 'T' ? 'TERLAMBAT' : r.status === 'S' ? 'SAKIT' : r.status === 'I' ? 'IZIN' : 'ALPA'}
                      </div>
                    </div>
                  ))}

                  {selectedCell.records.some((r) => r.status === 'A') && (
                    <button
                      onClick={() => {
                        const sid = selectedCell.studentId;
                        setSelectedCell(null);
                        onCreateCase(sid);
                      }}
                      className="w-full mt-4 bg-orange-100 text-orange-800 border border-orange-300 font-semibold py-2.5 rounded-lg flex items-center justify-center hover:bg-orange-200 transition-colors text-sm"
                    >
                      <AlertTriangle className="w-4 h-4 mr-2" /> Buat Catatan Kasus untuk Siswa Ini
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function DaftarSiswaTab({ className, profile, frozen }: { className: string; profile?: any; frozen?: boolean }) {
  const [students, setStudents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [verifyingStudent, setVerifyingStudent] = useState<any | null>(null);

  useEffect(() => {
    const fetchStudents = async () => {
      setLoading(true);
      try {
        const { getStudentsByClassResult } = await import('../../domains/teacher/services');
        const res = await getStudentsByClassResult(className);
        if (res.isSuccess) setStudents(res.getValue() || []);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    fetchStudents();
  }, [className]);

  if (loading) {
    return (
      <div className="text-center py-10">
        <div className="animate-spin w-8 h-8 border-4 border-indigo-500 border-t-transparent rounded-full mx-auto"></div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
      <div className="p-4 border-b border-gray-200 bg-gray-50 flex flex-wrap justify-between items-center gap-2">
        <h4 className="font-semibold text-gray-800">Daftar Siswa &amp; Verifikasi Biodata Rapor — Kelas {className}</h4>
        <span className="bg-indigo-100 text-indigo-800 text-xs font-medium px-2.5 py-0.5 rounded-full">
          {students.length} Siswa
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-gray-50 text-gray-600 border-b border-gray-200">
            <tr>
              <th className="py-3 px-4 font-semibold">NIS/NISN</th>
              <th className="py-3 px-4 font-semibold">Nama Lengkap</th>
              <th className="py-3 px-4 font-semibold">Email</th>
              <th className="py-3 px-4 font-semibold text-center">Biodata Rapor</th>
              <th className="py-3 px-4 font-semibold text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {students.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-gray-500">Belum ada data siswa.</td>
              </tr>
            ) : (
              students.map((s, i) => {
                const bio = computeStudentBiodataCompleteness(s);
                return (
                  <tr key={s.uid || s.id || i} className="hover:bg-gray-50">
                    <td className="py-3 px-4 font-medium text-gray-600 font-mono text-xs">{s.nisn || s.nis || '-'}</td>
                    <td className="py-3 px-4 font-medium text-gray-900">{s.name}</td>
                    <td className="py-3 px-4 text-gray-600">{s.email || '-'}</td>
                    <td className="py-3 px-4 text-center">
                      {bio.status === 'VERIFIED' ? (
                        <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold px-2.5 py-0.5 rounded-full">
                          <CheckCircle2 className="w-3 h-3" /> Terverifikasi ({bio.percent}%)
                        </span>
                      ) : bio.status === 'PENDING_VERIFICATION' ? (
                        <span className="inline-flex bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold px-2.5 py-0.5 rounded-full">
                          Perlu Verifikasi ({bio.percent}%)
                        </span>
                      ) : (
                        <span className="inline-flex bg-gray-100 text-gray-600 text-xs font-medium px-2.5 py-0.5 rounded-full">
                          Belum Lengkap ({bio.percent}%)
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setVerifyingStudent(s)}
                        className="text-indigo-600 hover:text-indigo-900 font-semibold text-xs inline-flex items-center gap-1"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" /> Periksa Biodata
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {verifyingStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white rounded-2xl w-full max-w-3xl max-h-[90vh] overflow-hidden shadow-2xl flex flex-col">
            <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm">Verifikasi Biodata Rapor — {verifyingStudent.name}</h3>
                <p className="text-xs text-slate-300">NIS/NISN: {verifyingStudent.nis || '-'} / {verifyingStudent.nisn || '-'}</p>
              </div>
              <button
                type="button"
                onClick={() => setVerifyingStudent(null)}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto">
              <StudentBiodataFormCard
                student={verifyingStudent}
                mode="verifier"
                verifierName={profile?.name || 'Wali Kelas'}
                frozen={frozen}
                onSaved={(updatedFields) => {
                  const uid = verifyingStudent.uid || verifyingStudent.id;
                  setStudents((prev) =>
                    prev.map((st) => ((st.uid || st.id) === uid ? { ...st, ...updatedFields } : st))
                  );
                  setVerifyingStudent((prev: any) => (prev ? { ...prev, ...updatedFields } : null));
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function CatatanKasusTab({
  className,
  profile,
  frozen,
  preselectedStudentId,
  onClearPreselect,
}: {
  className: string;
  profile: any;
  frozen: boolean;
  preselectedStudentId?: string;
  onClearPreselect?: () => void;
}) {
  const { activeTenant } = useTenant();
  const [cases, setCases] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(Boolean(preselectedStudentId));
  const [formData, setFormData] = useState({
    studentId: preselectedStudentId || '',
    studentName: '',
    category: 'Teguran Kehadiran',
    notes: '',
  });

  useEffect(() => {
    if (preselectedStudentId) {
      setShowForm(true);
      setFormData((prev) => ({ ...prev, studentId: preselectedStudentId, category: 'Teguran Kehadiran' }));
    }
  }, [preselectedStudentId]);

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const q = query(collection(db, 'student_cases'), where('className', '==', className));
        const snapshot = await getDocs(q);
        setCases(
          snapshot.docs
            .map((d) => ({ id: d.id, ...(d.data() as any) }))
            .filter((c) => !activeTenant?.id || !c.tenantId || c.tenantId === activeTenant.id)
            .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
        );

        const { getStudentsByClassResult } = await import('../../domains/teacher/services');
        const res = await getStudentsByClassResult(className);
        if (res.isSuccess) setStudents(res.getValue() || []);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [className, activeTenant?.id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (frozen) return alert('Periode akademik sedang dikunci.');
    if (!formData.studentId) return alert('Pilih siswa terlebih dahulu.');
    try {
      const student = students.find((s) => (s.uid || s.id) === formData.studentId);
      const newCase = {
        ...formData,
        tenantId: activeTenant?.id || null,
        teacherId: profile?.uid || '',
        teacherName: profile?.name || profile?.email || 'Wali Kelas',
        studentName: student?.name || 'Unknown',
        className,
        createdAt: Date.now(),
      };
      const docRef = await addDoc(collection(db, 'student_cases'), newCase);
      setCases([{ id: docRef.id, ...newCase }, ...cases]);
      setShowForm(false);
      setFormData({ studentId: '', studentName: '', category: 'Pelanggaran Ringan', notes: '' });
      onClearPreselect?.();
    } catch (err) {
      console.error(err);
      alert('Gagal menyimpan catatan kasus.');
    }
  };

  const handleDelete = async (id: string) => {
    if (frozen) return;
    if (!confirm('Hapus catatan kasus ini?')) return;
    try {
      await deleteDoc(doc(db, 'student_cases', id));
      setCases((prev) => prev.filter((c) => c.id !== id));
    } catch (err) {
      console.error(err);
      alert('Gagal menghapus catatan.');
    }
  };

  if (loading) {
    return (
      <div className="text-center py-10">
        <div className="animate-spin w-8 h-8 border-4 border-indigo-500 border-t-transparent rounded-full mx-auto"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h4 className="font-semibold text-gray-800">Catatan Kasus / Bimbingan Siswa</h4>
        <button
          onClick={() => setShowForm(!showForm)}
          disabled={frozen}
          className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
        >
          {showForm ? 'Batal' : '+ Tambah Catatan'}
        </button>
      </div>

      {showForm && (
        <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-200">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Siswa</label>
                <select
                  required
                  value={formData.studentId}
                  onChange={(e) => setFormData({ ...formData, studentId: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-white"
                >
                  <option value="">-- Pilih Siswa --</option>
                  {students.map((s) => (
                    <option key={s.uid || s.id} value={s.uid || s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Kategori</label>
                <select
                  required
                  value={formData.category}
                  onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-white"
                >
                  <option value="Pelanggaran Ringan">Pelanggaran Ringan</option>
                  <option value="Pelanggaran Berat">Pelanggaran Berat</option>
                  <option value="Bimbingan Karir">Bimbingan Karir / Prestasi</option>
                  <option value="Teguran Kehadiran">Teguran Kehadiran / Bolos</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Catatan Detail</label>
              <textarea
                required
                value={formData.notes}
                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                rows={3}
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
                placeholder="Tulis kronologi atau detail catatan..."
              />
            </div>
            <div className="flex justify-end">
              <button type="submit" className="bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-2 rounded-lg text-sm font-medium">
                Simpan Catatan
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 divide-y divide-gray-100">
        {cases.length === 0 ? (
          <div className="text-center py-10 text-gray-500">Belum ada catatan kasus untuk kelas ini.</div>
        ) : (
          cases.map((c, i) => (
            <div key={c.id || i} className="p-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="font-bold text-gray-900">{c.studentName}</span>
                  <span
                    className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                      String(c.category || '').includes('Berat')
                        ? 'bg-red-100 text-red-700'
                        : String(c.category || '').includes('Bolos') || String(c.category || '').includes('Kehadiran')
                          ? 'bg-orange-100 text-orange-700'
                          : String(c.category || '').includes('Prestasi')
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-yellow-100 text-yellow-800'
                    }`}
                  >
                    {c.category}
                  </span>
                </div>
                <p className="text-gray-600 text-sm mt-1">{c.notes}</p>
              </div>
              <div className="flex items-center gap-3 self-end sm:self-center">
                <div className="text-xs text-gray-400 whitespace-nowrap">
                  {c.createdAt ? new Date(c.createdAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : '-'}
                </div>
                {!frozen && c.id && (
                  <button onClick={() => handleDelete(c.id)} className="text-gray-400 hover:text-red-600">
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function ERaportTab({ className, profile, frozen }: { className: string; profile?: any; frozen?: boolean }) {
  const { activeTenant } = useTenant();
  const { activeAcademicYear, activeSemester } = usePeriod();
  const [students, setStudents] = useState<any[]>([]);
  const [assessments, setAssessments] = useState<any[]>([]);
  const [grades, setGrades] = useState<any[]>([]);
  const [protaDocs, setProtaDocs] = useState<any[]>([]);
  const [subjectOverrides, setSubjectOverrides] = useState<any[]>([]);
  const [classAttendances, setClassAttendances] = useState<any[]>([]);
  const [savedRecords, setSavedRecords] = useState<Record<string, StudentRaportRecord>>({});
  const [loading, setLoading] = useState(true);

  const [previewStudent, setPreviewStudent] = useState<any | null>(null);
  const [modalView, setModalView] = useState<'preview' | 'edit'>('preview');
  const [paperSize, setPaperSize] = useState<RaportPaperSize>('A4');
  const [printScope, setPrintScope] = useState<RaportPrintScope>('full_bundle');
  const [coverTheme, setCoverTheme] = useState<RaportCoverTheme>('navy');
  const raportPrintRef = useRef<HTMLDivElement | null>(null);
  const [homeroomNote, setHomeroomNote] = useState('');
  const [extracurriculars, setExtracurriculars] = useState<RaportExtracurricularItem[]>([]);
  const [classEkskulEnrollments, setClassEkskulEnrollments] = useState<StudentExtracurricularEnrollment[]>([]);
  const [newEkskulName, setNewEkskulName] = useState('');
  const [newEkskulPredicate, setNewEkskulPredicate] = useState<'Sangat Baik' | 'Baik' | 'Cukup'>('Baik');
  const [newEkskulDesc, setNewEkskulDesc] = useState('');
  const [promotionStatus, setPromotionStatus] = useState('');
  const [absenceOverride, setAbsenceOverride] = useState<{ sakit: string; izin: string; alpa: string }>({
    sakit: '',
    izin: '',
    alpa: '',
  });
  const [cityDateLabel, setCityDateLabel] = useState(() => formatIndonesianDateLong(new Date()));
  const [savingRecord, setSavingRecord] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState('');

  const [generatingNote, setGeneratingNote] = useState(false);
  const [aiNoteError, setAiNoteError] = useState('');
  const [aiEvidenceSummary, setAiEvidenceSummary] = useState<{
    attendancePercent?: number | null;
    totalSessions?: number;
    subjectCount?: number;
    overallAvg?: number | null;
    notesCount?: number;
  } | null>(null);

  const academicYearLabel =
    activeAcademicYear?.name ||
    (() => {
      const now = new Date();
      const y = now.getFullYear();
      return now.getMonth() >= 6 ? `${y}/${y + 1}` : `${y - 1}/${y}`;
    })();
  const semesterLabel =
    activeSemester?.name ||
    (new Date().getMonth() >= 6 ? '1 (Ganjil)' : '2 (Genap)');
  const periodSlug = `${academicYearLabel}_${semesterLabel}`.replace(/[^a-zA-Z0-9]+/g, '_');
  const phase = inferPhaseFromClassName(className);

  const [letterhead, setLetterhead] = useState<SchoolLetterheadInfo>({
    schoolName: activeTenant?.name || 'SEKOLAH',
    logoUrl: '/logo.png',
  });

  useEffect(() => {
    loadSchoolLetterhead(activeTenant?.id || 'default', activeTenant?.name).then((lh) => {
      setLetterhead(lh);
      const cityGuess = lh.address ? lh.address.split(',').slice(-1)[0]?.trim() : '';
      if (cityGuess && cityGuess.length <= 28) {
        setCityDateLabel(`${cityGuess}, ${formatIndonesianDateLong(new Date())}`);
      }
    });
  }, [activeTenant?.id, activeTenant?.name]);

  useEffect(() => {
    const fetchRaportData = async () => {
      setLoading(true);
      try {
        const { getStudentsByClassResult } = await import('../../domains/teacher/services');
        const [stRes, assSnap, gradesSnap, protaSnap, overrideSnap, attSnap, recSnap, ekskulList] = await Promise.all([
          getStudentsByClassResult(className),
          getDocs(query(collection(db, 'academic_assessments'), where('className', '==', className))),
          getDocs(collection(db, 'academic_grades')),
          getDocs(query(collection(db, 'prota_promes'), where('className', '==', className))).catch(() => null),
          getDocs(query(collection(db, 'raport_subject_overrides'), where('className', '==', className))).catch(() => null),
          getDocs(query(collection(db, 'attendance_logs'), where('className', '==', className))).catch(() => null),
          getDocs(query(collection(db, 'student_raport_records'), where('className', '==', className))).catch(() => null),
          listStudentExtracurriculars(activeTenant?.id).catch(() => []),
        ]);
        setClassEkskulEnrollments(ekskulList || []);

        const tenantId = activeTenant?.id;
        const matchTenant = (x: any) => !tenantId || !x?.tenantId || x.tenantId === tenantId;

        const assList = assSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as any) }))
          .filter(matchTenant);
        const assIds = new Set(assList.map((a) => a.id));

        const grList = gradesSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as any) }))
          .filter((g) => (assIds.has(g.assessmentId) || g.className === className) && matchTenant(g));

        setAssessments(assList);
        setGrades(grList);
        setProtaDocs(
          protaSnap ? protaSnap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })).filter(matchTenant) : []
        );
        setSubjectOverrides(
          overrideSnap ? overrideSnap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })).filter(matchTenant) : []
        );
        setClassAttendances(
          attSnap ? attSnap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })).filter(matchTenant) : []
        );

        const recMap: Record<string, StudentRaportRecord> = {};
        if (recSnap) {
          recSnap.docs.forEach((d) => {
            const data = { id: d.id, ...(d.data() as any) } as StudentRaportRecord;
            if (matchTenant(data) && data.studentId) {
              // Prefer record matching current periodSlug if multiple exist
              if (!recMap[data.studentId] || String(d.id).includes(periodSlug)) {
                recMap[data.studentId] = data;
              }
            }
          });
        }
        setSavedRecords(recMap);
        if (stRes.isSuccess) setStudents(stRes.getValue() || []);
      } catch (err) {
        console.error('Error fetching e-raport data:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchRaportData();
  }, [className, activeTenant?.id, periodSlug]);

  const allSubjects = useMemo(
    () => Array.from(new Set(assessments.map((a) => a.subject).filter(Boolean))).sort(),
    [assessments]
  );

  const getStudentCompiledRaport = (studentId: string) => {
    const subjectsSet = new Set<string>(allSubjects);
    grades
      .filter((g) => g.studentId === studentId && g.subject)
      .forEach((g) => subjectsSet.add(g.subject));

    const rows: StudentSubjectRaportRow[] = [];
    for (const subj of Array.from(subjectsSet).sort((a, b) => a.localeCompare(b))) {
      const matchedProta = protaDocs.find(
        (p) => String(p.subject || '').trim().toLowerCase() === subj.trim().toLowerCase()
      );
      const matchedOverride = subjectOverrides.find(
        (o) =>
          o.studentId === studentId &&
          String(o.subject || '').trim().toLowerCase() === subj.trim().toLowerCase()
      );
      const row = computeStudentSubjectRaport({
        studentId,
        subject: subj,
        assessments,
        grades,
        protaDoc: matchedProta,
        semesterName: semesterLabel,
        teacherDescriptionOverride: matchedOverride?.description,
      });
      if (row) rows.push(row);
    }

    const overallAvg =
      rows.length > 0 ? Math.round(rows.reduce((s, r) => s + r.finalScore, 0) / rows.length) : null;

    const autoAbsences = computeSemesterAbsenceSummary({
      studentUid: studentId,
      attendanceLogs: classAttendances,
      tenantId: activeTenant?.id,
    });

    return { rows, overallAvg, autoAbsences };
  };

  const openStudentRaportModal = (student: any) => {
    const uid = student.uid || student.id;
    const compiled = getStudentCompiledRaport(uid);
    const existing = savedRecords[uid];

    setHomeroomNote(existing?.homeroomNote || '');
    const savedEkskul = Array.isArray(existing?.extracurriculars) ? existing.extracurriculars : [];
    if (savedEkskul.length > 0) {
      setExtracurriculars(savedEkskul);
    } else {
      const autoEkskul = mapEnrollmentsToRaportExtracurriculars(
        classEkskulEnrollments.filter((e) => e.studentId === uid || e.userId === uid)
      );
      setExtracurriculars(autoEkskul);
    }
    setPromotionStatus(existing?.promotionStatus || '');
    setAbsenceOverride({
      sakit: existing?.absenceOverride?.sakit != null ? String(existing.absenceOverride.sakit) : '',
      izin: existing?.absenceOverride?.izin != null ? String(existing.absenceOverride.izin) : '',
      alpa: existing?.absenceOverride?.alpa != null ? String(existing.absenceOverride.alpa) : '',
    });
    setAiNoteError('');
    setAiEvidenceSummary(null);
    setSaveFeedback('');
    setModalView('preview');
    setPreviewStudent({
      ...student,
      uid,
      subjects: compiled.rows,
      overallAvg: compiled.overallAvg,
      autoAbsences: compiled.autoAbsences,
    });
  };

  const effectiveAbsences = useMemo(() => {
    const auto = previewStudent?.autoAbsences || { sakit: 0, izin: 0, alpa: 0 };
    return {
      sakit: absenceOverride.sakit !== '' ? Math.max(0, Number(absenceOverride.sakit) || 0) : auto.sakit,
      izin: absenceOverride.izin !== '' ? Math.max(0, Number(absenceOverride.izin) || 0) : auto.izin,
      alpa: absenceOverride.alpa !== '' ? Math.max(0, Number(absenceOverride.alpa) || 0) : auto.alpa,
    };
  }, [previewStudent, absenceOverride]);

  const handleGenerateHomeroomNote = async () => {
    if (!previewStudent) return;
    setGeneratingNote(true);
    setAiNoteError('');
    setAiEvidenceSummary(null);
    try {
      const res = await fetch('/api/ai/teacher/draft-student-note', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          tenantId: activeTenant?.id,
          mode: 'raport',
          studentId: previewStudent.uid,
          studentName: previewStudent.name,
          className,
          overallAvg: previewStudent.overallAvg,
          subjectBreakdown: (previewStudent.subjects || []).map((r: StudentSubjectRaportRow) => ({
            subject: r.subject,
            avg: r.finalScore,
            count: r.assessmentCount,
          })),
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setAiNoteError(json?.error || 'Gagal menyusun catatan wali kelas dengan AI.');
        return;
      }
      setHomeroomNote(json.text || '');
      if (json.evidenceSummary) setAiEvidenceSummary(json.evidenceSummary);
    } catch {
      setAiNoteError('Gagal terhubung ke server AI.');
    } finally {
      setGeneratingNote(false);
    }
  };

  const handleAddEkskul = () => {
    const name = newEkskulName.trim();
    if (!name) return;
    setExtracurriculars((prev) => [
      ...prev,
      {
        id: `ek_${Date.now()}`,
        name,
        predicate: newEkskulPredicate,
        description: newEkskulDesc.trim(),
      },
    ]);
    setNewEkskulName('');
    setNewEkskulDesc('');
  };

  const handleSaveStudentRaport = async (targetStatus: 'DRAFT' | 'PUBLISHED') => {
    if (!previewStudent || frozen) return;
    setSavingRecord(true);
    setSaveFeedback('');
    try {
      const tenantKey = activeTenant?.id || 'default';
      const docId = `${tenantKey}_${periodSlug}_${previewStudent.uid}`;
      const record: StudentRaportRecord = {
        id: docId,
        tenantId: activeTenant?.id || 'default',
        studentId: previewStudent.uid,
        studentName: previewStudent.name,
        nisn: previewStudent.nisn || previewStudent.nis || '',
        className,
        academicYear: academicYearLabel,
        semester: semesterLabel,
        phase,
        status: targetStatus,
        extracurriculars,
        homeroomNote: homeroomNote.trim(),
        promotionStatus: promotionStatus.trim() || undefined,
        absenceOverride:
          absenceOverride.sakit !== '' || absenceOverride.izin !== '' || absenceOverride.alpa !== ''
            ? {
                ...(absenceOverride.sakit !== '' ? { sakit: Number(absenceOverride.sakit) || 0 } : {}),
                ...(absenceOverride.izin !== '' ? { izin: Number(absenceOverride.izin) || 0 } : {}),
                ...(absenceOverride.alpa !== '' ? { alpa: Number(absenceOverride.alpa) || 0 } : {}),
              }
            : null,
        publishedSnapshot: {
          subjects: previewStudent.subjects || [],
          overallAvg: previewStudent.overallAvg ?? null,
          absences: effectiveAbsences,
          principalName: letterhead.principalName || 'Kepala Sekolah',
          principalNip: letterhead.principalNip || '',
          homeroomTeacherName: profile?.name || 'Wali Kelas',
          homeroomTeacherNip: profile?.nip || '',
          cityDateLabel,
          studentBiodata: extractStudentBiodataFromUser(previewStudent),
          studentPhotoUrl: previewStudent.photoUrl || '',
          nis: previewStudent.nis || '',
          coverTheme,
        },
        publishedAt: targetStatus === 'PUBLISHED' ? Date.now() : savedRecords[previewStudent.uid]?.publishedAt || null,
        updatedAt: Date.now(),
        updatedBy: profile?.name || profile?.email || 'Wali Kelas',
      };

      await setDoc(doc(db, 'student_raport_records', docId), record, { merge: true });
      setSavedRecords((prev) => ({ ...prev, [previewStudent.uid]: record }));
      setSaveFeedback(
        targetStatus === 'PUBLISHED'
          ? 'E-Raport berhasil diterbitkan — kini dapat dilihat oleh Siswa & Orang Tua.'
          : 'Draft E-Raport (Ekskul, Catatan & Absensi) berhasil disimpan.'
      );
    } catch (err) {
      console.error('Error saving student raport:', err);
      alert('Gagal menyimpan E-Raport siswa.');
    } finally {
      setSavingRecord(false);
    }
  };

  const handleExportClassCsv = () => {
    if (students.length === 0) return;
    exportToCSV(
      students.map((s, idx) => {
        const uid = s.uid || s.id;
        const { rows, overallAvg, autoAbsences } = getStudentCompiledRaport(uid);
        const rec = savedRecords[uid];
        return {
          No: idx + 1,
          NISN: s.nisn || '-',
          'Nama Siswa': s.name,
          Kelas: className,
          Fase: phase,
          'Mapel Terisi': `${rows.length}/${allSubjects.length}`,
          'Rata-Rata Nilai': overallAvg ?? 'Belum Ada Nilai',
          Sakit: rec?.absenceOverride?.sakit ?? autoAbsences.sakit,
          Izin: rec?.absenceOverride?.izin ?? autoAbsences.izin,
          Alpa: rec?.absenceOverride?.alpa ?? autoAbsences.alpa,
          'Status Rapor': rec?.status === 'PUBLISHED' ? 'Terbit' : rec?.status === 'DRAFT' ? 'Draft' : 'Belum Disimpan',
        };
      }),
      `Rekap_ERaport_Kelas_${className}_${periodSlug}.csv`
    );
  };

  if (loading) {
    return (
      <div className="text-center py-10">
        <div className="animate-spin w-8 h-8 border-4 border-indigo-500 border-t-transparent rounded-full mx-auto"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 rounded-xl shadow-sm border border-gray-200 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h4 className="font-bold text-gray-900">
            E-Raport Kurikulum Merdeka — Kelas {className} (Fase {phase})
          </h4>
          <p className="text-xs text-gray-500 mt-0.5">
            {academicYearLabel} • Semester {semesterLabel} • {allSubjects.length} mapel tercatat • Capaian kompetensi disusun otomatis dari TP Tertinggi &amp; Terendah.
          </p>
        </div>
        <button
          onClick={handleExportClassCsv}
          disabled={students.length === 0}
          className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap flex items-center"
        >
          <FileDown className="w-4 h-4 mr-1.5" /> Ekspor Rekap Kelas (CSV)
        </button>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="bg-gray-50 text-gray-600 border-b border-gray-200">
            <tr>
              <th className="py-3 px-4 font-semibold">Nama Siswa</th>
              <th className="py-3 px-4 font-semibold text-center">Kelengkapan Mapel</th>
              <th className="py-3 px-4 font-semibold text-center">Rata-Rata</th>
              <th className="py-3 px-4 font-semibold text-center">Status Rapor</th>
              <th className="py-3 px-4 font-semibold text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {students.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-gray-500">Belum ada data siswa.</td>
              </tr>
            ) : (
              students.map((s, i) => {
                const uid = s.uid || s.id;
                const { rows, overallAvg } = getStudentCompiledRaport(uid);
                const isComplete = allSubjects.length > 0 && rows.length >= allSubjects.length;
                const rec = savedRecords[uid];
                return (
                  <tr key={uid || i} className="hover:bg-gray-50">
                    <td className="py-3 px-4">
                      <div className="font-medium text-gray-900">{s.name}</div>
                      {s.nisn && <div className="text-xs text-gray-400 font-mono">NISN: {s.nisn}</div>}
                    </td>
                    <td className="py-3 px-4 text-center">
                      {allSubjects.length === 0 ? (
                        <span className="bg-gray-100 text-gray-500 text-xs font-medium px-2.5 py-0.5 rounded-full">
                          Belum ada nilai
                        </span>
                      ) : (
                        <span
                          className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${
                            isComplete ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {rows.length}/{allSubjects.length} Mapel
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-center font-bold text-gray-800">
                      {overallAvg !== null ? overallAvg : '-'}
                    </td>
                    <td className="py-3 px-4 text-center">
                      {rec?.status === 'PUBLISHED' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3" /> Terbit
                        </span>
                      ) : rec?.status === 'DRAFT' ? (
                        <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                          Draft
                        </span>
                      ) : (
                        <span className="text-xs text-gray-400">Belum disimpan</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => openStudentRaportModal(s)}
                        className="text-indigo-600 hover:text-indigo-900 font-semibold inline-flex items-center gap-1"
                      >
                        <FileText className="w-4 h-4" /> Kelola &amp; Cetak
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* FULL OFFICIAL KURIKULUM MERDEKA E-RAPORT MODAL */}
      {previewStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4 print:static print:bg-white print:p-0">
          <div className="bg-white rounded-2xl w-full max-w-4xl overflow-hidden shadow-2xl max-h-[92vh] flex flex-col print:max-w-none print:max-h-none print:shadow-none print:rounded-none">
            {/* Modal Toolbar (Hidden on print) */}
            <div className="bg-slate-900 text-white px-5 py-3.5 flex flex-wrap justify-between items-center gap-3 print:hidden">
              <div className="flex items-center gap-2">
                <div className="inline-flex rounded-lg bg-slate-800 p-0.5 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setModalView('preview')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-colors ${
                      modalView === 'preview' ? 'bg-blue-600 text-white' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" /> Pratinjau Resmi
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalView('edit')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-colors ${
                      modalView === 'edit' ? 'bg-blue-600 text-white' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Edit3 className="w-3.5 h-3.5" /> Edit Ekskul &amp; Catatan
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {!frozen && (
                  <>
                    <button
                      type="button"
                      disabled={savingRecord}
                      onClick={() => handleSaveStudentRaport('DRAFT')}
                      className="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 disabled:opacity-50 text-white text-xs font-semibold"
                    >
                      Simpan Draft
                    </button>
                    <button
                      type="button"
                      disabled={savingRecord}
                      onClick={() => handleSaveStudentRaport('PUBLISHED')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-slate-950 text-xs font-bold"
                    >
                      <Send className="w-3.5 h-3.5" /> Terbitkan ke Siswa/Ortu
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const doPrint = () =>
                      printIsolatedRaportElement(
                        raportPrintRef.current,
                        `Rapor_${previewStudent.name}_${className}_${academicYearLabel}_${paperSize}`,
                        paperSize
                      );
                    if (modalView !== 'preview') {
                      setModalView('preview');
                      setTimeout(doPrint, 120);
                    } else {
                      doPrint();
                    }
                  }}
                  className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold px-3.5 py-1.5 rounded-lg"
                >
                  <Printer className="w-4 h-4" /> Cetak {paperSize}
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewStudent(null)}
                  className="text-slate-400 hover:text-white p-1"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Print Options Sub-Bar (Paper A4/F4, Package Scope, Cover Theme) */}
            {modalView === 'preview' && (
              <div className="px-5 py-2.5 bg-slate-100 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs print:hidden">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-gray-600">Paket:</span>
                  <select
                    value={printScope}
                    onChange={(e) => setPrintScope(e.target.value as RaportPrintScope)}
                    className="border border-gray-300 rounded-lg px-2.5 py-1 bg-white font-semibold text-gray-800 outline-none focus:border-indigo-500"
                  >
                    <option value="full_bundle">Bundel Lengkap (Cover + Identitas + Nilai)</option>
                    <option value="grades_only">Hanya Rapor Nilai Semester</option>
                    <option value="front_matter">Hanya Cover &amp; Identitas (Hal. 1–3)</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-gray-600">Kertas:</span>
                    <div className="inline-flex rounded-lg bg-white border border-gray-300 p-0.5">
                      {(['A4', 'F4'] as RaportPaperSize[]).map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => setPaperSize(sz)}
                          className={`px-2.5 py-0.5 rounded font-bold transition-colors ${
                            paperSize === sz ? 'bg-indigo-600 text-white' : 'text-gray-600 hover:text-gray-900'
                          }`}
                        >
                          {sz === 'F4' ? 'F4 (Folio)' : 'A4'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {printScope !== 'grades_only' && (
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-gray-600">Cover:</span>
                      <div className="inline-flex items-center gap-1">
                        {(['navy', 'emerald', 'maroon'] as RaportCoverTheme[]).map((th) => {
                          const pal = RAPORT_COVER_PALETTES[th];
                          const selected = coverTheme === th;
                          return (
                            <button
                              key={th}
                              type="button"
                              onClick={() => setCoverTheme(th)}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold transition-colors ${
                                selected
                                  ? 'bg-white border-gray-900 text-gray-900 shadow-2xs'
                                  : 'bg-white/70 border-gray-300 text-gray-600 hover:bg-white'
                              }`}
                            >
                              <span
                                className="w-2.5 h-2.5 rounded-full inline-block"
                                style={{ backgroundColor: pal.primary }}
                              />
                              {pal.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {saveFeedback && (
              <div className="px-5 py-2 bg-emerald-50 border-b border-emerald-200 text-xs font-semibold text-emerald-800 print:hidden">
                {saveFeedback}
              </div>
            )}

            <div className="p-6 overflow-y-auto print:overflow-visible print:p-0">
              {modalView === 'preview' ? (
                <div ref={raportPrintRef}>
                  {printScope !== 'grades_only' && (
                    <OfficialRaportFrontMatter
                      letterhead={letterhead}
                      studentName={previewStudent.name}
                      nis={previewStudent.nis}
                      nisn={previewStudent.nisn}
                      studentPhotoUrl={previewStudent.photoUrl}
                      biodata={extractStudentBiodataFromUser(previewStudent)}
                      principalName={letterhead.principalName}
                      principalNip={letterhead.principalNip}
                      cityDateLabel={cityDateLabel}
                      coverTheme={coverTheme}
                    />
                  )}
                  {printScope !== 'front_matter' && (
                    <div className={printScope === 'full_bundle' ? 'raport-page-break-before pt-8 print:pt-0' : ''}>
                      <OfficialRaportDocument
                        letterhead={letterhead}
                        studentName={previewStudent.name}
                        nisn={previewStudent.nisn}
                        nis={previewStudent.nis}
                        className={className}
                        phase={phase}
                        semester={semesterLabel}
                        academicYear={academicYearLabel}
                        subjects={previewStudent.subjects || []}
                        extracurriculars={extracurriculars}
                        absences={effectiveAbsences}
                        homeroomNote={homeroomNote}
                        promotionStatus={promotionStatus}
                        homeroomTeacherName={profile?.name || 'Wali Kelas'}
                        homeroomTeacherNip={profile?.nip || ''}
                        principalName={letterhead.principalName}
                        principalNip={letterhead.principalNip}
                        cityDateLabel={cityDateLabel}
                        isDraft={savedRecords[previewStudent.uid]?.status !== 'PUBLISHED'}
                      />
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-6">
                  {/* Editor 1: Ekstrakurikuler */}
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-bold text-sm text-gray-900">Ekstrakurikuler Peserta Didik</h4>
                      {previewStudent &&
                        classEkskulEnrollments.some(
                          (e) =>
                            e.status === 'active' &&
                            (e.studentId === previewStudent.uid || e.userId === previewStudent.uid)
                        ) && (
                          <button
                            type="button"
                            onClick={() => {
                              const synced = mapEnrollmentsToRaportExtracurriculars(
                                classEkskulEnrollments.filter(
                                  (e) =>
                                    e.studentId === previewStudent.uid ||
                                    e.userId === previewStudent.uid
                                )
                              );
                              if (synced.length > 0) setExtracurriculars(synced);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold border border-indigo-200"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>Tarik dari Pembina Ekskul</span>
                          </button>
                        )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <input
                        type="text"
                        value={newEkskulName}
                        onChange={(e) => setNewEkskulName(e.target.value)}
                        placeholder="Nama kegiatan (mis: Pramuka, KIR, Basket)"
                        className="sm:col-span-4 border border-gray-300 rounded-lg px-3 py-2 text-xs bg-white outline-none focus:border-indigo-500"
                      />
                      <select
                        value={newEkskulPredicate}
                        onChange={(e) => setNewEkskulPredicate(e.target.value as any)}
                        className="sm:col-span-3 border border-gray-300 rounded-lg px-3 py-2 text-xs bg-white outline-none focus:border-indigo-500"
                      >
                        <option value="Sangat Baik">Sangat Baik</option>
                        <option value="Baik">Baik</option>
                        <option value="Cukup">Cukup</option>
                      </select>
                      <input
                        type="text"
                        value={newEkskulDesc}
                        onChange={(e) => setNewEkskulDesc(e.target.value)}
                        placeholder="Keterangan singkat capaian..."
                        className="sm:col-span-4 border border-gray-300 rounded-lg px-3 py-2 text-xs bg-white outline-none focus:border-indigo-500"
                      />
                      <button
                        type="button"
                        onClick={handleAddEkskul}
                        disabled={!newEkskulName.trim()}
                        className="sm:col-span-1 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white rounded-lg flex items-center justify-center py-2"
                        title="Tambah Ekstrakurikuler"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                    {extracurriculars.length > 0 && (
                      <div className="divide-y divide-gray-200 bg-white rounded-lg border border-gray-200">
                        {extracurriculars.map((ek) => (
                          <div key={ek.id} className="p-2.5 flex items-center justify-between gap-3 text-xs">
                            <div>
                              <span className="font-bold text-gray-900">{ek.name}</span>{' '}
                              <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold">
                                {ek.predicate}
                              </span>
                              {ek.description && <p className="text-gray-600 mt-0.5">{ek.description}</p>}
                            </div>
                            <button
                              type="button"
                              onClick={() => setExtracurriculars((prev) => prev.filter((x) => x.id !== ek.id))}
                              className="text-gray-400 hover:text-rose-600 p-1"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Editor 2: Ketidakhadiran (Otomatis dari Absensi Harian + Opsional Koreksi) */}
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-bold text-sm text-gray-900">Ketidakhadiran Semester</h4>
                      <span className="text-xs text-emerald-700 font-medium">
                        Otomatis dari absensi harian: Sakit {previewStudent.autoAbsences.sakit}, Izin {previewStudent.autoAbsences.izin}, Alpa {previewStudent.autoAbsences.alpa}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-gray-600 mb-1">Sakit (hari)</label>
                        <input
                          type="number"
                          min="0"
                          value={absenceOverride.sakit}
                          onChange={(e) => setAbsenceOverride((p) => ({ ...p, sakit: e.target.value }))}
                          placeholder={String(previewStudent.autoAbsences.sakit)}
                          className="w-full border border-gray-300 rounded-lg px-3 py-1.5 text-sm bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-gray-600 mb-1">Izin (hari)</label>
                        <input
                          type="number"
                          min="0"
                          value={absenceOverride.izin}
                          onChange={(e) => setAbsenceOverride((p) => ({ ...p, izin: e.target.value }))}
                          placeholder={String(previewStudent.autoAbsences.izin)}
                          className="w-full border border-gray-300 rounded-lg px-3 py-1.5 text-sm bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-gray-600 mb-1">Tanpa Keterangan (hari)</label>
                        <input
                          type="number"
                          min="0"
                          value={absenceOverride.alpa}
                          onChange={(e) => setAbsenceOverride((p) => ({ ...p, alpa: e.target.value }))}
                          placeholder={String(previewStudent.autoAbsences.alpa)}
                          className="w-full border border-gray-300 rounded-lg px-3 py-1.5 text-sm bg-white"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Editor 3: Catatan Wali Kelas + AI */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-bold text-gray-700 uppercase tracking-wider">
                        Catatan Wali Kelas
                      </label>
                      <button
                        type="button"
                        onClick={handleGenerateHomeroomNote}
                        disabled={generatingNote}
                        className="inline-flex items-center gap-1 text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-3 py-1 rounded-lg disabled:opacity-50"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        {generatingNote ? 'Merangkai...' : 'Susun dengan AI'}
                      </button>
                    </div>
                    {aiNoteError && (
                      <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2">
                        {aiNoteError}
                      </div>
                    )}
                    {aiEvidenceSummary && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>
                          Kehadiran {aiEvidenceSummary.attendancePercent ?? '-'}% • {aiEvidenceSummary.subjectCount || 0} mapel (rata-rata {aiEvidenceSummary.overallAvg ?? '-'})
                        </span>
                      </div>
                    )}
                    <textarea
                      value={homeroomNote}
                      onChange={(e) => setHomeroomNote(e.target.value)}
                      rows={3}
                      placeholder="Tulis catatan motivasi & perkembangan siswa..."
                      className="w-full border border-gray-300 rounded-lg p-3 text-sm text-gray-800 outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  {/* Editor 4: Keterangan Kenaikan Kelas & Tanggal Tanda Tangan */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">
                        Keterangan Kenaikan Kelas / Kelulusan (Khusus Genap)
                      </label>
                      <input
                        type="text"
                        value={promotionStatus}
                        onChange={(e) => setPromotionStatus(e.target.value)}
                        placeholder="Kosongkan untuk Ganjil; mis: NAIK KE KELAS XII (DUA BELAS)"
                        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">
                        Kota &amp; Tanggal Rapor
                      </label>
                      <input
                        type="text"
                        value={cityDateLabel}
                        onChange={(e) => setCityDateLabel(e.target.value)}
                        placeholder="Contoh: Malang, 18 Desember 2026"
                        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
