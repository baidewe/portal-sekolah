import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, FileDown, Printer, AlertTriangle, RefreshCw } from 'lucide-react';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useTenant } from '../../foundation/tenant/TenantContext';
import { exportToCSV } from '../../lib/exportUtils';
import OfficialSchoolLetterhead from '../../components/common/OfficialSchoolLetterhead';
import { loadSchoolLetterhead } from '../../domains/legal/legalDocumentService';
import { SchoolLetterheadInfo } from '../../domains/legal/legalDocumentTypes';

interface TeacherJournalHistoryPanelProps {
  profile: any;
}

export default function TeacherJournalHistoryPanel({ profile }: TeacherJournalHistoryPanelProps) {
  const { activeTenant } = useTenant();
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [classFilter, setClassFilter] = useState('all');
  const [monthFilter, setMonthFilter] = useState(new Date().toISOString().slice(0, 7));
  const [letterhead, setLetterhead] = useState<SchoolLetterheadInfo>({
    schoolName: activeTenant?.name || 'SEKOLAH',
    logoUrl: '/logo.png',
  });

  useEffect(() => {
    loadSchoolLetterhead(activeTenant?.id || 'default', activeTenant?.name).then(setLetterhead);
  }, [activeTenant?.id, activeTenant?.name]);

  const loadHistory = async () => {
    if (!profile?.uid) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const snap = await getDocs(query(collection(db, 'attendance_logs'), where('teacherId', '==', profile.uid)));
      const tenantId = activeTenant?.id;
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as any) }))
        .filter((l) => !tenantId || !l.tenantId || l.tenantId === tenantId)
        .sort((a, b) => String(b.tanggal || b.date || '').localeCompare(String(a.tanggal || a.date || '')));
      setLogs(list);
    } catch (err) {
      console.error('Error loading teacher journal history:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, [profile?.uid, activeTenant?.id]);

  const classOptions = useMemo(
    () => Array.from(new Set(logs.map((l) => l.className).filter(Boolean))).sort(),
    [logs]
  );

  const filteredLogs = useMemo(() => {
    return logs.filter((l) => {
      const dt = String(l.tanggal || l.date || '');
      const matchMonth = !monthFilter || dt.startsWith(monthFilter);
      const matchClass = classFilter === 'all' || l.className === classFilter;
      return matchMonth && matchClass;
    });
  }, [logs, monthFilter, classFilter]);

  // Radar: Students with repeated Alfa/Terlambat in this teacher's filtered sessions
  const attentionStudents = useMemo(() => {
    const counts = new Map<string, { name: string; className: string; alfa: number; telat: number }>();
    for (const log of filteredLogs) {
      if (!Array.isArray(log.students)) continue;
      for (const s of log.students) {
        const st = String(s.status || '').toUpperCase();
        if (st !== 'A' && st !== 'T') continue;
        const key = `${s.uid || s.name}::${log.className}`;
        const cur = counts.get(key) || { name: s.name || 'Siswa', className: log.className || '-', alfa: 0, telat: 0 };
        if (st === 'A') cur.alfa++;
        if (st === 'T') cur.telat++;
        counts.set(key, cur);
      }
    }
    return Array.from(counts.values())
      .filter((x) => x.alfa >= 2 || x.telat >= 3)
      .sort((a, b) => b.alfa - a.alfa || b.telat - a.telat)
      .slice(0, 8);
  }, [filteredLogs]);

  const handleExportCsv = () => {
    if (filteredLogs.length === 0) return;
    exportToCSV(
      filteredLogs.map((l, idx) => ({
        No: idx + 1,
        Tanggal: l.tanggal || l.date || '-',
        Kelas: l.className || '-',
        'Mata Pelajaran': l.subject || '-',
        Pertemuan: l.pertemuan || '-',
        'Sesi Jam': l.periodRange || '-',
        'Jumlah JP': l.jpCount || 1,
        Materi: l.materi || '-',
        'Batas Akhir Materi': l.lastTaughtNote || '-',
        'RPP / LKPD Terkait': Array.isArray(l.linkedDocs) && l.linkedDocs.length > 0
          ? l.linkedDocs.map((d: any) => `[${d.jenis}] ${d.judul}`).join('; ')
          : '-',
        'Kondisi Kelas': l.classCondition || 'Kondusif',
        Ketercapaian: l.targetAchieved === false ? 'Lanjut Pertemuan Berikutnya' : 'Tuntas',
        'Tugas / PR': l.homework || '-',
        Hadir: l.stats?.hadir ?? 0,
        Terlambat: l.stats?.terlambat ?? 0,
        Sakit: l.stats?.sakit ?? 0,
        Izin: l.stats?.izin ?? 0,
        Alfa: l.stats?.alfa ?? 0,
      })),
      `Jurnal_KBM_${monthFilter || 'Semua'}.csv`
    );
  };

  return (
    <div className="space-y-5">
      {/* Official Kop Surat appears automatically when printing Jurnal KBM */}
      <div className="hidden print:block space-y-2 mb-4">
        <OfficialSchoolLetterhead letterhead={letterhead} compact />
        <div className="text-center pt-1">
          <h2 className="text-sm font-extrabold uppercase">Rekapitulasi Jurnal Kegiatan Belajar Mengajar (KBM)</h2>
          <p className="text-xs text-slate-700">
            Guru: {profile?.displayName || profile?.name || '-'} • Periode: {monthFilter || 'Semua Bulan'}
          </p>
        </div>
      </div>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 print:hidden">
        <div>
          <h4 className="font-bold text-gray-900 text-base flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-blue-600" />
            Riwayat Jurnal KBM &amp; Kehadiran Saya
          </h4>
          <p className="text-xs text-gray-500 mt-0.5">
            Rekap seluruh pertemuan yang sudah Anda simpan — siap diekspor untuk laporan bulanan &amp; supervisi.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="border border-gray-300 rounded-lg px-3 py-1.5 text-xs bg-white"
          />
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="border border-gray-300 rounded-lg px-3 py-1.5 text-xs bg-white"
          >
            <option value="all">Semua Kelas</option>
            {classOptions.map((c) => (
              <option key={c} value={c}>Kelas {c}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={loadHistory}
            className="p-2 rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-50"
            title="Muat ulang"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredLogs.length === 0}
            className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-bold px-3.5 py-2 rounded-lg"
          >
            <FileDown className="w-4 h-4" /> Ekspor CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={filteredLogs.length === 0}
            className="inline-flex items-center gap-1.5 bg-white border border-gray-300 hover:bg-gray-50 disabled:opacity-40 text-gray-700 text-xs font-bold px-3.5 py-2 rounded-lg"
          >
            <Printer className="w-4 h-4" /> Cetak
          </button>
        </div>
      </div>

      {attentionStudents.length > 0 && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
          <div className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            Radar Siswa Perlu Perhatian Kehadiran (Periode Terpilih)
          </div>
          <div className="flex flex-wrap gap-2">
            {attentionStudents.map((st, idx) => (
              <span
                key={idx}
                className="text-xs bg-white border border-amber-200 px-2.5 py-1 rounded-lg text-amber-900"
              >
                <strong>{st.name}</strong> ({st.className}): {st.alfa > 0 ? `${st.alfa} Alfa` : ''}{st.alfa > 0 && st.telat > 0 ? ', ' : ''}{st.telat > 0 ? `${st.telat} Telat` : ''}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 border-b border-gray-200 text-xs uppercase text-gray-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Tanggal</th>
                <th className="px-4 py-3 font-semibold">Kelas / Mapel</th>
                <th className="px-4 py-3 font-semibold">Materi &amp; Jurnal KBM</th>
                <th className="px-4 py-3 font-semibold text-center">Kondisi</th>
                <th className="px-4 py-3 font-semibold text-center">Kehadiran (H/T/S/I/A)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-gray-500">Memuat riwayat jurnal KBM...</td>
                </tr>
              ) : filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-gray-500">
                    Belum ada riwayat absensi / jurnal KBM pada filter bulan ini.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((l) => (
                  <tr key={l.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 whitespace-nowrap text-xs font-mono text-gray-600">
                      <div>{l.tanggal || l.date || '-'}</div>
                      <div className="text-gray-400">Pertemuan ke-{l.pertemuan || '-'}</div>
                      {(l.periodRange || l.jpCount) && (
                        <div className="mt-1 inline-block px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-sans font-semibold">
                          {l.periodRange ? `${l.periodRange} • ` : ''}{l.jpCount || 1} JP
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-bold text-gray-900">{l.className || '-'}</div>
                      <div className="text-xs text-gray-500">{l.subject || '-'}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-700 max-w-md">
                      <div className="font-semibold text-gray-900">{l.materi || '-'}</div>
                      {l.lastTaughtNote && l.lastTaughtNote !== l.materi && (
                        <div className="text-slate-600 mt-0.5 italic">
                          <strong>Batas akhir:</strong> {l.lastTaughtNote}
                        </div>
                      )}
                      {Array.isArray(l.linkedDocs) && l.linkedDocs.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {l.linkedDocs.map((d: any) => (
                            <a
                              key={d.id}
                              href={d.fileUrl || '#'}
                              target={d.fileUrl ? '_blank' : undefined}
                              rel={d.fileUrl ? 'noopener noreferrer' : undefined}
                              className="inline-flex items-center px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-700 text-[10px] font-semibold hover:bg-indigo-100"
                            >
                              [{d.jenis}] {d.judul}
                            </a>
                          ))}
                        </div>
                      )}
                      {l.homework && (
                        <div className="text-blue-700 mt-0.5">
                          <strong>PR/Tugas:</strong> {l.homework}
                        </div>
                      )}
                      {l.targetAchieved === false && (
                        <span className="inline-block mt-1 px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                          Lanjut Pertemuan Berikutnya
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className="inline-block text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700">
                        {l.classCondition || 'Kondusif'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center text-xs font-mono whitespace-nowrap">
                      <span className="text-emerald-700 font-bold">{l.stats?.hadir ?? 0}</span>/
                      <span className="text-amber-600 font-bold">{l.stats?.terlambat ?? 0}</span>/
                      <span className="text-purple-600 font-bold">{l.stats?.sakit ?? 0}</span>/
                      <span className="text-blue-600 font-bold">{l.stats?.izin ?? 0}</span>/
                      <span className="text-red-600 font-bold">{l.stats?.alfa ?? 0}</span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
