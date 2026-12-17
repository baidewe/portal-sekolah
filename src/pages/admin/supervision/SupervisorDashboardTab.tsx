import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../../contexts/AuthContext';
import { useTenant } from '../../../foundation/tenant/TenantContext';
import { usePeriod } from '../../../contexts/PeriodContext';
import { SupervisionRepositoryImpl } from '../../../domains/supervision/repositories/SupervisionRepositoryImpl';
import { SupervisionFollowUpRepositoryImpl } from '../../../domains/supervision/repositories/SupervisionFollowUpRepositoryImpl';
import { SupervisionService } from '../../../domains/supervision/services/SupervisionService';
import { SupervisionSession } from '../../../domains/supervision/models/SupervisionSession';
import { SupervisionReportingService, SupervisionDashboardSummary } from '../../../domains/supervision/services/SupervisionReportingService';
import { getUsersByRoles } from '../../../domains/academic/services';
import {
  Search,
  BookOpen,
  AlertCircle,
  Eye,
  FileText,
  Download,
  BarChart2,
  Plus,
  Users,
  Calendar,
  X,
  Lock,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import SupervisionDetailModal from './SupervisionDetailModal';
import ProtaVerificationPanel from '../../curriculum/ProtaVerificationPanel';

interface SupervisorDashboardTabProps {
  roleMode?: 'principal' | 'curriculum';
}

export default function SupervisorDashboardTab({ roleMode }: SupervisorDashboardTabProps) {
  const { profile, activeRole } = useAuth();
  const { activeTenant, loading: tenantLoading } = useTenant();
  const { activeYear, activeSemester, viewingYear, viewingSemester, isReadOnly } = usePeriod();

  const resolvedMode: 'principal' | 'curriculum' =
    roleMode || (activeRole === 'curriculum' ? 'curriculum' : 'principal');

  const targetYear = viewingYear || activeYear;
  const targetSemester = viewingSemester || activeSemester;
  const tenantId = activeTenant?.id || '';

  const [activeTab, setActiveTab] = useState<'dashboard' | 'list' | 'prota_approval'>('dashboard');
  const [supervisions, setSupervisions] = useState<SupervisionSession[]>([]);
  const [teachers, setTeachers] = useState<any[]>([]);
  const [principalUid, setPrincipalUid] = useState<string>('');
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedSupervision, setSelectedSupervision] = useState<SupervisionSession | null>(null);
  const [summary, setSummary] = useState<SupervisionDashboardSummary | null>(null);

  // Schedule Modal state
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [scheduleTeacherId, setScheduleTeacherId] = useState('');
  const [scheduleDate, setScheduleDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [scheduleType, setScheduleType] = useState<'ADMINISTRATION' | 'KBM'>('ADMINISTRATION');
  const [scheduling, setScheduling] = useState(false);

  const supervisionRepo = useMemo(() => new SupervisionRepositoryImpl(), []);
  const followUpRepo = useMemo(() => new SupervisionFollowUpRepositoryImpl(), []);
  const reportingService = useMemo(
    () => new SupervisionReportingService(supervisionRepo, followUpRepo),
    [supervisionRepo, followUpRepo]
  );
  const supervisionService = useMemo(
    () => new SupervisionService(supervisionRepo, undefined, followUpRepo),
    [supervisionRepo, followUpRepo]
  );

  const loadData = async () => {
    if (tenantLoading) return;
    if (!profile?.uid || !tenantId || !targetYear || !targetSemester) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [summaryResult, sessionsRaw, teacherUsersRes, adminUsersRes] = await Promise.all([
        reportingService.getDashboardSummary({
          tenantId,
          academicYearId: targetYear.id,
          semesterId: targetSemester.id,
        }),
        supervisionRepo.findByPeriod(tenantId, targetYear.id, targetSemester.id),
        getUsersByRoles(['teacher'], tenantId),
        getUsersByRoles(['admin'], tenantId),
      ]);

      if (summaryResult.isSuccess) {
        setSummary(summaryResult.getValue()!);
      }

      const activeSessions = sessionsRaw.filter((s) => s.props.status.value !== 'CANCELLED');
      setSupervisions(activeSessions);

      if (teacherUsersRes.isSuccess) {
        setTeachers(teacherUsersRes.getValue() || []);
      }

      if (adminUsersRes.isSuccess) {
        const admins = adminUsersRes.getValue() || [];
        const firstPrincipal = admins[0];
        setPrincipalUid(firstPrincipal?.uid || firstPrincipal?.id || profile.uid);
      } else {
        setPrincipalUid(profile.uid);
      }
    } catch (error) {
      console.error('Error loading supervision dashboard:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.uid, tenantId, tenantLoading, targetYear?.id, targetSemester?.id]);

  const teacherNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    teachers.forEach((t) => {
      const id = t.uid || t.id;
      if (id) map[id] = t.displayName || t.name || t.email || id;
    });
    return map;
  }, [teachers]);

  const getTeacherName = (id: string) => teacherNameMap[id] || `Guru (${id.slice(0, 8)})`;

  const unscheduledTeachers = useMemo(() => {
    const scheduledSet = new Set(
      supervisions
        .filter((s) => s.props.type.value === scheduleType && s.props.status.value !== 'CANCELLED')
        .map((s) => s.props.teacherId)
    );
    return teachers.filter((t) => {
      const tid = t.uid || t.id;
      return tid && !scheduledSet.has(tid);
    });
  }, [teachers, supervisions, scheduleType]);

  const handleScheduleSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;
    if (!scheduleTeacherId || !scheduleDate || !targetYear || !targetSemester || !profile?.uid) {
      alert('Pilih guru dan tanggal jadwal supervisi terlebih dahulu.');
      return;
    }

    setScheduling(true);
    try {
      const scheduledTs = new Date(`${scheduleDate}T08:00:00`).getTime();
      const res = await supervisionService.createSupervision({
        tenantId,
        academicYearId: targetYear.id,
        semesterId: targetSemester.id,
        principalId: principalUid || profile.uid,
        teacherId: scheduleTeacherId,
        scheduledDate: scheduledTs,
        type: scheduleType,
        createdBy: profile.uid,
      });

      if (res.isFailure) {
        alert((res as any).getError() || 'Gagal menjadwalkan supervisi.');
      } else {
        setShowScheduleModal(false);
        setScheduleTeacherId('');
        await loadData();
        setActiveTab('list');
      }
    } catch (err) {
      console.error(err);
      alert('Terjadi kesalahan saat membuat jadwal supervisi.');
    } finally {
      setScheduling(false);
    }
  };

  const handleScheduleAll = async () => {
    if (isReadOnly || !targetYear || !targetSemester || !profile?.uid) return;
    if (unscheduledTeachers.length === 0) {
      alert('Semua guru sudah memiliki jadwal supervisi aktif pada tipe & periode ini.');
      return;
    }
    if (
      !confirm(
        `Jadwalkan supervisi ${scheduleType === 'ADMINISTRATION' ? 'Administrasi' : 'KBM'} secara serentak untuk ${unscheduledTeachers.length} guru yang belum terjadwal?`
      )
    ) {
      return;
    }

    setScheduling(true);
    try {
      const scheduledTs = new Date(`${scheduleDate}T08:00:00`).getTime();
      let successCount = 0;
      for (const t of unscheduledTeachers) {
        const tid = t.uid || t.id;
        const res = await supervisionService.createSupervision({
          tenantId,
          academicYearId: targetYear.id,
          semesterId: targetSemester.id,
          principalId: principalUid || profile.uid,
          teacherId: tid,
          scheduledDate: scheduledTs,
          type: scheduleType,
          createdBy: profile.uid,
        });
        if (res.isSuccess) successCount++;
      }
      alert(`Berhasil menjadwalkan supervisi untuk ${successCount} guru.`);
      setShowScheduleModal(false);
      await loadData();
      setActiveTab('list');
    } catch (err) {
      console.error(err);
      alert('Terjadi kesalahan saat penjadwalan massal.');
    } finally {
      setScheduling(false);
    }
  };

  const handleCancelSession = async (session: SupervisionSession) => {
    if (isReadOnly || !profile?.uid) return;
    if (!confirm(`Batalkan jadwal supervisi untuk ${getTeacherName(session.props.teacherId)}?`)) return;
    try {
      const res = await supervisionService.updateSessionStatus(session.props.id!, 'CANCELLED', profile.uid);
      if (res.isFailure) {
        alert((res as any).getError() || 'Gagal membatalkan jadwal supervisi.');
      } else {
        await loadData();
      }
    } catch (err) {
      console.error(err);
      alert('Terjadi kesalahan saat membatalkan supervisi.');
    }
  };

  const handleExport = async (format: 'pdf' | 'excel' | 'csv') => {
    if (!tenantId || !targetYear || !targetSemester) return;
    try {
      await reportingService.exportReport(
        {
          tenantId,
          academicYearId: targetYear.id,
          semesterId: targetSemester.id,
        },
        format,
        teacherNameMap
      );
    } catch (error) {
      console.error('Export failed', error);
      alert('Gagal mengekspor laporan.');
    }
  };

  if (loading || tenantLoading) {
    return (
      <div className="p-10 text-center">
        <div className="animate-spin h-8 w-8 border-4 border-blue-500 rounded-full border-t-transparent mx-auto"></div>
      </div>
    );
  }

  if (!targetYear || !targetSemester) {
    return (
      <div className="p-8 text-center text-gray-500">
        <AlertCircle className="w-12 h-12 text-gray-400 mx-auto mb-4" />
        <h3 className="text-lg font-medium text-gray-900 mb-1">Periode Aktif Belum Diatur</h3>
        <p>Silakan atur tahun ajaran dan semester aktif terlebih dahulu di Admin Sekolah.</p>
      </div>
    );
  }

  const filteredSessions = supervisions.filter((s) => {
    if (statusFilter !== 'ALL' && s.props.status.value !== statusFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      const teacherName = getTeacherName(s.props.teacherId).toLowerCase();
      if (!teacherName.includes(q)) return false;
    }
    return true;
  });

  return (
    <div className="space-y-6 mt-2">
      {/* Banner Peran RBAC */}
      <div
        className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
          resolvedMode === 'curriculum'
            ? 'bg-indigo-50/70 border-indigo-200 text-indigo-950'
            : 'bg-blue-50/70 border-blue-200 text-blue-950'
        }`}
      >
        <div className="flex items-start gap-3">
          <ShieldCheck
            className={`w-5 h-5 mt-0.5 shrink-0 ${
              resolvedMode === 'curriculum' ? 'text-indigo-600' : 'text-blue-600'
            }`}
          />
          <div className="text-sm">
            {resolvedMode === 'curriculum' ? (
              <>
                <p className="font-bold">Mode Koordinator Kurikulum (Verifikasi Administrasi & Penjadwalan)</p>
                <p className="text-indigo-800/90 text-xs mt-0.5">
                  Waka Kurikulum dapat menjadwalkan supervisi, memeriksa kelengkapan bukti perangkat ajar (Prota/Promes/RPP/LKPD),
                  dan meminta revisi. Penilaian rubrik akhir &amp; finalisasi tetap menjadi wewenang Kepala Sekolah (RBAC).
                </p>
              </>
            ) : (
              <>
                <p className="font-bold">Mode Supervisor Utama — Kepala Sekolah</p>
                <p className="text-blue-800/90 text-xs mt-0.5">
                  Menjadwalkan supervisi, memeriksa bukti administrasi guru, memberikan skor rubrik, umpan balik,
                  finalisasi hasil supervisi, dan memantau tindak lanjut pembinaan.
                </p>
              </>
            )}
          </div>
        </div>

        {!isReadOnly && (
          <button
            onClick={() => setShowScheduleModal(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-xl shadow-sm shrink-0 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Jadwalkan Supervisi
          </button>
        )}
      </div>

      {isReadOnly && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 flex items-center gap-2.5 text-sm text-amber-900">
          <Lock className="w-4 h-4 text-amber-600 shrink-0" />
          <span>Mode Arsip (Read-Only): Penjadwalan dan perubahan review dinonaktifkan pada periode historis.</span>
        </div>
      )}

      <div className="flex border-b border-gray-200">
        <button
          onClick={() => setActiveTab('dashboard')}
          className={`py-3 px-6 text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'dashboard'
              ? 'border-blue-600 text-blue-700'
              : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50'
          }`}
        >
          <BarChart2 className="inline-block w-4 h-4 mr-2" />
          Dashboard &amp; Laporan
        </button>
        <button
          onClick={() => setActiveTab('list')}
          className={`py-3 px-6 text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'list'
              ? 'border-blue-600 text-blue-700'
              : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50'
          }`}
        >
          <BookOpen className="inline-block w-4 h-4 mr-2" />
          Daftar Supervisi ({supervisions.length})
        </button>
        {resolvedMode === 'principal' && (
          <button
            onClick={() => setActiveTab('prota_approval')}
            className={`py-3 px-6 text-sm font-medium border-b-2 transition-colors ${
              activeTab === 'prota_approval'
                ? 'border-emerald-600 text-emerald-700'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50'
            }`}
          >
            <ShieldCheck className="inline-block w-4 h-4 mr-2" />
            Pengesahan Prota &amp; Promes
          </button>
        )}
      </div>

      {activeTab === 'prota_approval' && resolvedMode === 'principal' && (
        <div className="bg-white rounded-2xl border border-gray-100 p-5 shadow-2xs">
          <ProtaVerificationPanel roleMode="principal" isReadOnly={isReadOnly} />
        </div>
      )}

      {activeTab === 'dashboard' && summary && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h3 className="text-lg font-bold text-gray-900">
              Ringkasan Supervisi — {targetYear.name} ({targetSemester.name})
            </h3>
            <div className="flex items-center gap-2">
              <button
                onClick={() => handleExport('pdf')}
                className="inline-flex items-center px-3 py-1.5 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
              >
                <FileText className="w-4 h-4 mr-2" /> PDF
              </button>
              <button
                onClick={() => handleExport('excel')}
                className="inline-flex items-center px-3 py-1.5 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
              >
                <FileText className="w-4 h-4 mr-2" /> Excel
              </button>
              <button
                onClick={() => handleExport('csv')}
                className="inline-flex items-center px-3 py-1.5 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
              >
                <Download className="w-4 h-4 mr-2" /> CSV
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-4">
            <StatCard title="Total" value={summary.overview.total} />
            <StatCard title="Jadwal" value={summary.overview.scheduled} />
            <StatCard title="Submit" value={summary.overview.submitted} highlight />
            <StatCard title="Review" value={summary.overview.underReview} highlight />
            <StatCard title="Revisi" value={summary.overview.revisionRequired} alert />
            <StatCard title="Resubmit" value={summary.overview.resubmitted} highlight />
            <StatCard title="Selesai" value={summary.overview.completed} success />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
              <h4 className="text-base font-semibold text-gray-900 mb-4">Ringkasan Nilai</h4>
              <div className="grid grid-cols-3 gap-4 mb-6">
                <div>
                  <p className="text-xs text-gray-500 font-medium uppercase">Rata-rata</p>
                  <p className="text-2xl font-bold text-blue-700">{summary.score.average.toFixed(1)}%</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500 font-medium uppercase">Tertinggi</p>
                  <p className="text-2xl font-bold text-green-600">{summary.score.highest.toFixed(1)}%</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500 font-medium uppercase">Terendah</p>
                  <p className="text-2xl font-bold text-red-600">
                    {summary.score.lowest === 100 && summary.overview.completed === 0
                      ? '0.0'
                      : summary.score.lowest.toFixed(1)}
                    %
                  </p>
                </div>
              </div>
              <h5 className="text-sm font-medium text-gray-700 mb-2">Distribusi Kategori</h5>
              <div className="space-y-2">
                {Object.entries(summary.score.categoryDistribution).length > 0 ? (
                  Object.entries(summary.score.categoryDistribution).map(([cat, count]) => (
                    <div key={cat} className="flex justify-between items-center text-sm">
                      <span className="text-gray-600">{cat}</span>
                      <span className="font-medium">{count} Guru</span>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-gray-500 italic">Belum ada data kategori nilai</p>
                )}
              </div>
            </div>

            <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
              <h4 className="text-base font-semibold text-gray-900 mb-4">Tindak Lanjut (Follow-up)</h4>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                <StatCard title="Total" value={summary.followUp.total} size="small" />
                <StatCard title="Open" value={summary.followUp.open} size="small" highlight />
                <StatCard title="In Progress" value={summary.followUp.inProgress} size="small" highlight />
                <StatCard title="Selesai" value={summary.followUp.completed} size="small" success />
                <StatCard title="Overdue" value={summary.followUp.overdue} size="small" alert />
              </div>
            </div>
          </div>

          <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between">
              <h4 className="font-semibold text-gray-900">Performa Guru</h4>
              <span className="text-xs text-gray-500">
                Terdaftar: <strong>{teachers.length}</strong> guru • Terjadwal:{' '}
                <strong>{summary.teacherPerformance.length}</strong> guru
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm whitespace-nowrap">
                <thead className="bg-gray-50 border-b border-gray-200 text-gray-600">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Guru</th>
                    <th className="px-5 py-3 font-semibold text-center">Supervisi</th>
                    <th className="px-5 py-3 font-semibold text-center">Status Terakhir</th>
                    <th className="px-5 py-3 font-semibold text-center">Nilai (%)</th>
                    <th className="px-5 py-3 font-semibold">Rekomendasi</th>
                    <th className="px-5 py-3 font-semibold text-center">Tindak Lanjut</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {summary.teacherPerformance.length > 0 ? (
                    summary.teacherPerformance.map((t) => (
                      <tr key={t.teacherId} className="hover:bg-gray-50">
                        <td className="px-5 py-3 font-medium text-gray-900">{getTeacherName(t.teacherId)}</td>
                        <td className="px-5 py-3 text-center">{t.supervisionCount}</td>
                        <td className="px-5 py-3 text-center">
                          <StatusBadge status={t.latestStatus} />
                        </td>
                        <td
                          className={`px-5 py-3 text-center font-medium ${
                            t.latestScore != null ? 'text-gray-900' : 'text-gray-400'
                          }`}
                        >
                          {t.latestScore != null ? t.latestScore.toFixed(1) : '-'}
                        </td>
                        <td className="px-5 py-3 text-gray-700">
                          {t.recommendation === 'CONTINUE'
                            ? 'Lanjutkan'
                            : t.recommendation === 'IMPROVEMENT_REQUIRED'
                            ? 'Perlu Peningkatan'
                            : t.recommendation === 'FOLLOW_UP_REQUIRED'
                            ? 'Perlu Tindak Lanjut'
                            : '-'}
                        </td>
                        <td className="px-5 py-3 text-center">
                          {t.followUpStatus === 'OVERDUE' ? (
                            <span className="text-xs font-bold text-red-600 bg-red-100 px-2 py-1 rounded">OVERDUE</span>
                          ) : t.followUpStatus === 'OPEN' || t.followUpStatus === 'IN_PROGRESS' ? (
                            <span className="text-xs font-bold text-yellow-700 bg-yellow-100 px-2 py-1 rounded">
                              AKTIF
                            </span>
                          ) : (
                            <span className="text-gray-400">-</span>
                          )}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={6} className="px-5 py-8 text-center text-gray-500">
                        Belum ada jadwal supervisi pada periode ini. Klik <strong>Jadwalkan Supervisi</strong> di atas untuk memulai.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'list' && (
        <div className="bg-white border border-gray-200 rounded-xl shadow-sm p-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
            <h3 className="text-lg font-bold text-gray-900">Daftar Supervisi Guru</h3>
            <div className="flex flex-col md:flex-row gap-3">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  type="text"
                  placeholder="Cari guru..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-9 pr-4 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:border-blue-500"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
              >
                <option value="ALL">Semua Status</option>
                <option value="SCHEDULED">Terjadwal</option>
                <option value="SUBMITTED">Baru Submit</option>
                <option value="RESUBMITTED">Resubmit</option>
                <option value="UNDER_REVIEW">Sedang Review</option>
                <option value="REVISION_REQUIRED">Perlu Revisi</option>
                <option value="COMPLETED">Selesai</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm whitespace-nowrap">
              <thead className="bg-gray-50 border-b border-gray-200 text-gray-600">
                <tr>
                  <th className="px-4 py-3 font-semibold rounded-tl-lg">Guru</th>
                  <th className="px-4 py-3 font-semibold">Tipe Supervisi</th>
                  <th className="px-4 py-3 font-semibold">Tanggal Jadwal</th>
                  <th className="px-4 py-3 font-semibold text-center">Status</th>
                  <th className="px-4 py-3 font-semibold text-center rounded-tr-lg">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredSessions.length > 0 ? (
                  filteredSessions.map((session) => (
                    <tr key={session.props.id} className="hover:bg-gray-50">
                      <td className="px-4 py-3 font-medium text-gray-900">
                        {getTeacherName(session.props.teacherId)}
                      </td>
                      <td className="px-4 py-3">
                        {session.props.type.value === 'ADMINISTRATION' ? 'Administrasi' : 'KBM'}
                      </td>
                      <td className="px-4 py-3 text-gray-600">
                        {new Date(session.props.scheduledDate).toLocaleDateString('id-ID')}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <StatusBadge status={session.props.status.value} />
                      </td>
                      <td className="px-4 py-3 text-center">
                        <div className="inline-flex items-center gap-2">
                          <button
                            onClick={() => setSelectedSupervision(session)}
                            className="inline-flex items-center text-blue-600 hover:text-blue-800 font-medium bg-blue-50 px-3 py-1.5 rounded-lg"
                          >
                            <Eye className="w-4 h-4 mr-1" />
                            Review
                          </button>
                          {!isReadOnly &&
                            (session.props.status.value === 'SCHEDULED' || session.props.status.value === 'DRAFT') && (
                              <button
                                onClick={() => handleCancelSession(session)}
                                title="Batalkan jadwal"
                                className="inline-flex items-center text-red-600 hover:text-red-800 bg-red-50 p-1.5 rounded-lg"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-gray-500">
                      Tidak ada data supervisi yang sesuai filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Jadwalkan Supervisi */}
      {showScheduleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
              <div className="flex items-center gap-2">
                <Calendar className="w-5 h-5 text-blue-600" />
                <h3 className="text-lg font-bold text-gray-900">Jadwalkan Supervisi Guru</h3>
              </div>
              <button
                onClick={() => setShowScheduleModal(false)}
                className="p-1.5 hover:bg-gray-100 rounded-full text-gray-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleScheduleSingle} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Tipe Supervisi</label>
                  <select
                    value={scheduleType}
                    onChange={(e) => setScheduleType(e.target.value as 'ADMINISTRATION' | 'KBM')}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:border-blue-500 outline-none"
                  >
                    <option value="ADMINISTRATION">Administrasi Pembelajaran</option>
                    <option value="KBM">Observasi KBM</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Tanggal Jadwal</label>
                  <input
                    type="date"
                    value={scheduleDate}
                    onChange={(e) => setScheduleDate(e.target.value)}
                    required
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:border-blue-500 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Pilih Guru ({unscheduledTeachers.length} guru belum terjadwal)
                </label>
                <select
                  value={scheduleTeacherId}
                  onChange={(e) => setScheduleTeacherId(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:border-blue-500 outline-none"
                >
                  <option value="">-- Pilih 1 Guru --</option>
                  {unscheduledTeachers.map((t) => {
                    const tid = t.uid || t.id;
                    return (
                      <option key={tid} value={tid}>
                        {t.displayName || t.name || t.email}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="pt-3 border-t border-gray-100 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleScheduleAll}
                  disabled={scheduling || unscheduledTeachers.length === 0}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-sm font-semibold rounded-lg disabled:opacity-50"
                >
                  <Users className="w-4 h-4" />
                  Jadwalkan Semua ({unscheduledTeachers.length})
                </button>
                <div className="flex gap-2 justify-end">
                  <button
                    type="button"
                    onClick={() => setShowScheduleModal(false)}
                    className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={scheduling || !scheduleTeacherId}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold disabled:opacity-50"
                  >
                    {scheduling ? 'Menyimpan...' : 'Simpan Jadwal'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {selectedSupervision && (
        <SupervisionDetailModal
          supervision={selectedSupervision}
          teacherName={getTeacherName(selectedSupervision.props.teacherId)}
          roleMode={resolvedMode}
          isReadOnly={isReadOnly}
          onClose={() => setSelectedSupervision(null)}
          onUpdate={loadData}
        />
      )}
    </div>
  );
}

function StatCard({ title, value, highlight, success, alert, size = 'default' }: any) {
  const isSmall = size === 'small';
  return (
    <div
      className={`rounded-xl border ${
        highlight
          ? 'bg-blue-50 border-blue-100'
          : success
          ? 'bg-emerald-50 border-emerald-100'
          : alert
          ? 'bg-red-50 border-red-100'
          : 'bg-gray-50 border-gray-100'
      } ${isSmall ? 'p-3' : 'p-4'}`}
    >
      <p className={`text-gray-500 font-medium uppercase tracking-wider mb-1 ${isSmall ? 'text-[10px]' : 'text-xs'}`}>
        {title}
      </p>
      <p
        className={`font-bold ${
          highlight ? 'text-blue-700' : success ? 'text-emerald-700' : alert ? 'text-red-700' : 'text-gray-900'
        } ${isSmall ? 'text-xl' : 'text-2xl'}`}
      >
        {value}
      </p>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { color: string; label: string }> = {
    DRAFT: { color: 'bg-gray-100 text-gray-700', label: 'Belum Dimulai' },
    SCHEDULED: { color: 'bg-gray-100 text-gray-700', label: 'Terjadwal' },
    SUBMITTED: { color: 'bg-indigo-100 text-indigo-700', label: 'Baru Submit' },
    UNDER_REVIEW: { color: 'bg-yellow-100 text-yellow-700', label: 'Sedang Diperiksa' },
    REVISION_REQUIRED: { color: 'bg-red-100 text-red-700', label: 'Perlu Revisi' },
    RESUBMITTED: { color: 'bg-indigo-100 text-indigo-700', label: 'Resubmit' },
    COMPLETED: { color: 'bg-green-100 text-green-700', label: 'Selesai' },
    CANCELLED: { color: 'bg-gray-100 text-gray-500', label: 'Batal' },
  };
  const config = map[status] || { color: 'bg-gray-100 text-gray-700', label: status };
  return (
    <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold tracking-wide uppercase ${config.color}`}>
      {config.label}
    </span>
  );
}
