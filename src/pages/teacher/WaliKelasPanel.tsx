import React, { useState, useEffect, useMemo } from 'react';
import { FileText, AlertTriangle, Printer, FileDown, Trash2, X, Sparkles, ShieldCheck } from 'lucide-react';
import { collection, query, where, getDocs, addDoc, deleteDoc, doc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useTenant } from '../../foundation/tenant/TenantContext';
import { exportToCSV } from '../../lib/exportUtils';
import OfficialSchoolLetterhead from '../../components/common/OfficialSchoolLetterhead';
import { loadSchoolLetterhead } from '../../domains/legal/legalDocumentService';
import { SchoolLetterheadInfo } from '../../domains/legal/legalDocumentTypes';
import {
  normalizeAttendanceCode,
  resolveDailyStudentStatus,
  aggregateStudentMonthlyAttendance,
  extractLogDateIso,
} from '../../domains/academic/dailyAttendanceUtils';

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
        {activeSubTab === 'siswa' && <DaftarSiswaTab className={className} />}
        {activeSubTab === 'kasus' && (
          <CatatanKasusTab
            className={className}
            profile={profile}
            frozen={frozen}
            preselectedStudentId={preselectedStudentId}
            onClearPreselect={() => setPreselectedStudentId('')}
          />
        )}
        {activeSubTab === 'raport' && <ERaportTab className={className} />}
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

function DaftarSiswaTab({ className }: { className: string }) {
  const [students, setStudents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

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
      <div className="p-4 border-b border-gray-200 bg-gray-50 flex justify-between items-center">
        <h4 className="font-semibold text-gray-800">Daftar Siswa Kelas {className}</h4>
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
              <th className="py-3 px-4 font-semibold text-center">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {students.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-8 text-center text-gray-500">Belum ada data siswa.</td>
              </tr>
            ) : (
              students.map((s, i) => (
                <tr key={s.uid || s.id || i} className="hover:bg-gray-50">
                  <td className="py-3 px-4 font-medium text-gray-600 font-mono text-xs">{s.nisn || s.nis || '-'}</td>
                  <td className="py-3 px-4 font-medium text-gray-900">{s.name}</td>
                  <td className="py-3 px-4 text-gray-600">{s.email || '-'}</td>
                  <td className="py-3 px-4 text-center">
                    <span className="bg-emerald-100 text-emerald-800 text-xs font-medium px-2.5 py-0.5 rounded-full">Aktif</span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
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

function ERaportTab({ className }: { className: string }) {
  const { activeTenant } = useTenant();
  const [students, setStudents] = useState<any[]>([]);
  const [assessments, setAssessments] = useState<any[]>([]);
  const [grades, setGrades] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [previewStudent, setPreviewStudent] = useState<any | null>(null);
  const [homeroomNote, setHomeroomNote] = useState('');
  const [generatingNote, setGeneratingNote] = useState(false);
  const [aiNoteError, setAiNoteError] = useState('');
  const [aiEvidenceSummary, setAiEvidenceSummary] = useState<{
    attendancePercent?: number | null;
    totalSessions?: number;
    subjectCount?: number;
    overallAvg?: number | null;
    notesCount?: number;
  } | null>(null);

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
          subjectBreakdown: previewStudent.breakdown,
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

  const [letterhead, setLetterhead] = useState<SchoolLetterheadInfo>({
    schoolName: activeTenant?.name || 'SEKOLAH',
    logoUrl: '/logo.png',
  });

  useEffect(() => {
    loadSchoolLetterhead(activeTenant?.id || 'default', activeTenant?.name).then(setLetterhead);
  }, [activeTenant?.id, activeTenant?.name]);

  useEffect(() => {
    const fetchRaportData = async () => {
      setLoading(true);
      try {
        const { getStudentsByClassResult } = await import('../../domains/teacher/services');
        const [stRes, assSnap, gradesSnap] = await Promise.all([
          getStudentsByClassResult(className),
          getDocs(query(collection(db, 'academic_assessments'), where('className', '==', className))),
          getDocs(collection(db, 'academic_grades')),
        ]);

        const tenantId = activeTenant?.id;
        const assList = assSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as any) }))
          .filter((a) => !tenantId || !a.tenantId || a.tenantId === tenantId);
        const assIds = new Set(assList.map((a) => a.id));

        const grList = gradesSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as any) }))
          .filter((g) => assIds.has(g.assessmentId) || (g.className === className && (!tenantId || !g.tenantId || g.tenantId === tenantId)));

        setAssessments(assList);
        setGrades(grList);
        if (stRes.isSuccess) setStudents(stRes.getValue() || []);
      } catch (err) {
        console.error('Error fetching e-raport data:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchRaportData();
  }, [className, activeTenant?.id]);

  const allSubjects = Array.from(new Set(assessments.map((a) => a.subject).filter(Boolean))).sort();

  const getStudentSubjectBreakdown = (studentId: string) => {
    const bySubject = new Map<string, number[]>();
    const assMap = new Map<string, any>(assessments.map((a: any) => [a.id, a]));

    grades
      .filter((g) => g.studentId === studentId && typeof g.score === 'number')
      .forEach((g) => {
        const subj = g.subject || assMap.get(g.assessmentId)?.subject || 'Mata Pelajaran';
        const list = bySubject.get(subj) || [];
        list.push(Number(g.score));
        bySubject.set(subj, list);
      });

    const rows = Array.from(bySubject.entries())
      .map(([subject, scores]) => ({
        subject,
        count: scores.length,
        avg: Math.round(scores.reduce((s, v) => s + v, 0) / scores.length),
      }))
      .sort((a, b) => a.subject.localeCompare(b.subject));

    const overallAvg =
      rows.length > 0 ? Math.round(rows.reduce((s, r) => s + r.avg, 0) / rows.length) : null;

    return { rows, overallAvg };
  };

  const handleExportClassCsv = () => {
    if (students.length === 0) return;
    exportToCSV(
      students.map((s, idx) => {
        const uid = s.uid || s.id;
        const { rows, overallAvg } = getStudentSubjectBreakdown(uid);
        return {
          No: idx + 1,
          NISN: s.nisn || '-',
          'Nama Siswa': s.name,
          Kelas: className,
          'Mapel Terisi': `${rows.length}/${allSubjects.length}`,
          'Rata-Rata Nilai': overallAvg ?? 'Belum Ada Nilai',
        };
      }),
      `Rekap_ERaport_Kelas_${className}.csv`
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
      <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-200 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h4 className="font-semibold text-gray-800">Rekap &amp; Cetak E-Raport Kelas {className}</h4>
          <p className="text-sm text-gray-500">
            Data nilai dikompilasi langsung dari input nilai guru mata pelajaran ({allSubjects.length} mata pelajaran tercatat).
          </p>
        </div>
        <button
          onClick={handleExportClassCsv}
          disabled={students.length === 0}
          className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap flex items-center"
        >
          <FileDown className="w-4 h-4 mr-2" /> Ekspor Rekap Kelas (CSV)
        </button>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="bg-gray-50 text-gray-600 border-b border-gray-200">
            <tr>
              <th className="py-3 px-4 font-semibold">Nama Siswa</th>
              <th className="py-3 px-4 font-semibold text-center">Kelengkapan Mapel</th>
              <th className="py-3 px-4 font-semibold text-center">Rata-Rata</th>
              <th className="py-3 px-4 font-semibold text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {students.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-8 text-center text-gray-500">Belum ada data siswa.</td>
              </tr>
            ) : (
              students.map((s, i) => {
                const uid = s.uid || s.id;
                const { rows, overallAvg } = getStudentSubjectBreakdown(uid);
                const isComplete = allSubjects.length > 0 && rows.length >= allSubjects.length;
                return (
                  <tr key={uid || i} className="hover:bg-gray-50">
                    <td className="py-3 px-4">
                      <div className="font-medium text-gray-900">{s.name}</div>
                      {s.nisn && <div className="text-xs text-gray-400 font-mono">NISN: {s.nisn}</div>}
                    </td>
                    <td className="py-3 px-4 text-center">
                      {allSubjects.length === 0 ? (
                        <span className="bg-gray-100 text-gray-500 text-xs font-medium px-2.5 py-0.5 rounded-full">
                          Belum ada nilai masuk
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
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => {
                          setHomeroomNote('');
                          setAiNoteError('');
                          setAiEvidenceSummary(null);
                          setPreviewStudent({ ...s, uid, breakdown: rows, overallAvg });
                        }}
                        className="text-indigo-600 hover:text-indigo-900 font-semibold inline-flex items-center gap-1"
                      >
                        <FileText className="w-4 h-4" /> Lihat Raport
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* REAL PRINTABLE E-RAPORT PREVIEW MODAL */}
      {previewStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-2xl overflow-hidden shadow-2xl max-h-[90vh] flex flex-col">
            <div className="bg-indigo-50 px-6 py-4 border-b border-indigo-100 flex justify-between items-center print:hidden">
              <div>
                <h3 className="font-bold text-indigo-950">Pratinjau E-Raport Sementara</h3>
                <p className="text-xs text-indigo-700">{activeTenant?.name || 'Sekolah'} • Kelas {className}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold px-3.5 py-2 rounded-lg"
                >
                  <Printer className="w-4 h-4" /> Cetak / PDF
                </button>
                <button onClick={() => setPreviewStudent(null)} className="text-gray-500 hover:text-gray-800 p-1">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              <OfficialSchoolLetterhead letterhead={letterhead} compact />
              <div className="border-b pb-4">
                <h4 className="text-base font-extrabold text-center uppercase tracking-wide text-gray-900">
                  Laporan Hasil Belajar Siswa (E-Raport Sementara)
                </h4>
                <div className="grid grid-cols-2 gap-2 mt-3 text-sm">
                  <div><span className="text-gray-500">Nama Siswa:</span> <strong>{previewStudent.name}</strong></div>
                  <div><span className="text-gray-500">Kelas:</span> <strong>{className}</strong></div>
                  <div><span className="text-gray-500">NISN:</span> <strong className="font-mono">{previewStudent.nisn || '-'}</strong></div>
                  <div><span className="text-gray-500">Rata-Rata Akhir:</span> <strong className="text-indigo-700">{previewStudent.overallAvg ?? '-'}</strong></div>
                </div>
              </div>

              {previewStudent.breakdown.length === 0 ? (
                <div className="py-8 text-center text-sm text-gray-500 bg-gray-50 rounded-xl border border-gray-200">
                  Belum ada nilai yang difinalisasi untuk siswa ini.
                </div>
              ) : (
                <table className="w-full text-sm border border-gray-200 rounded-lg overflow-hidden">
                  <thead className="bg-gray-50 border-b border-gray-200">
                    <tr>
                      <th className="px-4 py-2.5 text-left font-semibold text-gray-600">No</th>
                      <th className="px-4 py-2.5 text-left font-semibold text-gray-600">Mata Pelajaran</th>
                      <th className="px-4 py-2.5 text-center font-semibold text-gray-600">Jml Penilaian</th>
                      <th className="px-4 py-2.5 text-center font-semibold text-gray-600">Nilai Akhir</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {previewStudent.breakdown.map((row: any, idx: number) => (
                      <tr key={row.subject}>
                        <td className="px-4 py-2.5 text-gray-500">{idx + 1}</td>
                        <td className="px-4 py-2.5 font-medium text-gray-900">{row.subject}</td>
                        <td className="px-4 py-2.5 text-center text-gray-600">{row.count}</td>
                        <td className="px-4 py-2.5 text-center font-bold text-gray-900">{row.avg}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {/* CATATAN WALI KELAS + AI GENERATOR */}
              <div className="pt-3 border-t border-gray-200 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-gray-700 uppercase tracking-wider">
                    Catatan Wali Kelas untuk Orang Tua
                  </label>
                  <button
                    type="button"
                    onClick={handleGenerateHomeroomNote}
                    disabled={generatingNote}
                    className="print:hidden inline-flex items-center gap-1 text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-3 py-1 rounded-lg disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {generatingNote ? 'Merangkai...' : 'Susun Catatan dengan AI'}
                  </button>
                </div>
                {aiNoteError && (
                  <div className="print:hidden text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2">
                    {aiNoteError}
                  </div>
                )}
                {aiEvidenceSummary && (
                  <div className="print:hidden flex flex-wrap items-center gap-1.5 text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="font-semibold">Berbasis data nyata (BSKAP 2024):</span>
                    <span>
                      {aiEvidenceSummary.totalSessions
                        ? `Kehadiran ${aiEvidenceSummary.attendancePercent}% (${aiEvidenceSummary.totalSessions} sesi)`
                        : 'Belum ada log absensi'}
                    </span>
                    <span>•</span>
                    <span>
                      {aiEvidenceSummary.subjectCount
                        ? `${aiEvidenceSummary.subjectCount} mapel (rata-rata ${aiEvidenceSummary.overallAvg ?? '-'})`
                        : 'Belum ada nilai mapel'}
                    </span>
                    <span>•</span>
                    <span>{aiEvidenceSummary.notesCount || 0} catatan guru</span>
                  </div>
                )}
                <textarea
                  value={homeroomNote}
                  onChange={(e) => setHomeroomNote(e.target.value)}
                  rows={3}
                  placeholder="Tulis catatan motivasi wali kelas atau klik 'Susun Catatan dengan AI'..."
                  className="w-full border border-gray-300 rounded-lg p-3 text-sm text-gray-800 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
