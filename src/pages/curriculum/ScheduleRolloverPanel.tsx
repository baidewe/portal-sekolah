import React, { useState, useEffect, useMemo } from 'react';
import { Play, Check, AlertTriangle, Save, Loader2, ArrowRight, RefreshCw, CheckCircle2 } from 'lucide-react';
import { collection, getDocs } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import {
  getCurriculumConfig,
  updateCurriculumConfig,
  getSchedules,
  replaceAllSchedules,
  getUsersByRoles,
} from '../../domains/academic/services';
import { useTenant } from '../../foundation/tenant/TenantContext';
import { usePeriod } from '../../contexts/PeriodContext';

interface AcademicYearItem {
  id: string;
  name: string;
  isActive?: boolean;
}

interface RolloverLoadPreview {
  id: string;
  teacherId: string;
  teacherName: string;
  subject: string;
  className: string;
  hours: number;
  selected: boolean;
}

interface RolloverSchedulePreview {
  id: string;
  teacherId: string;
  teacherName: string;
  dayIndex: number;
  periodIndex: number;
  subject: string;
  className: string;
  duration: number;
  selected: boolean;
}

const DAY_LABELS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export default function ScheduleRolloverPanel({ isReadOnly = false }: { isReadOnly?: boolean }) {
  const { activeTenant } = useTenant();
  const { activeYear } = usePeriod();
  const tenantId = activeTenant?.id || '';

  const [years, setYears] = useState<AcademicYearItem[]>([]);
  const [teacherNames, setTeacherNames] = useState<Record<string, string>>({});
  const [sourceYearId, setSourceYearId] = useState('');
  const [targetYearId, setTargetYearId] = useState('');

  const [step, setStep] = useState<1 | 2>(1);
  const [sourceConfig, setSourceConfig] = useState<any | null>(null);
  const [loadPreviews, setLoadPreviews] = useState<RolloverLoadPreview[]>([]);
  const [schedulePreviews, setSchedulePreviews] = useState<RolloverSchedulePreview[]>([]);
  const [copyClassesAndStructure, setCopyClassesAndStructure] = useState(true);

  const [loading, setLoading] = useState(false);
  const [initLoading, setInitLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    const loadInitial = async () => {
      setInitLoading(true);
      try {
        const [yearsSnap, teachersRes] = await Promise.all([
          getDocs(collection(db, 'academic_years')),
          getUsersByRoles(['teacher', 'admin', 'super_admin', 'curriculum', 'tu'], tenantId || undefined),
        ]);

        const yearList: AcademicYearItem[] = yearsSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as any) }))
          .filter((y) => !tenantId || !y.tenantId || y.tenantId === tenantId)
          .map((y) => ({ id: y.id, name: y.name || y.id, isActive: Boolean(y.isActive) }))
          .sort((a, b) => a.name.localeCompare(b.name));

        setYears(yearList);
        if (yearList.length >= 2) {
          setSourceYearId(yearList[yearList.length - 2].id);
          setTargetYearId(yearList[yearList.length - 1].id);
        } else if (yearList.length === 1) {
          setSourceYearId(yearList[0].id);
          setTargetYearId(yearList[0].id);
        } else if (activeYear?.id) {
          setSourceYearId(activeYear.id);
          setTargetYearId(activeYear.id);
        }

        if (teachersRes.isSuccess) {
          const map: Record<string, string> = {};
          teachersRes.getValue().forEach((u: any) => {
            const uid = u.uid || u.id;
            if (uid) map[uid] = u.name || u.displayName || u.email || uid;
          });
          setTeacherNames(map);
        }
      } catch (err) {
        console.error('Failed loading rollover context:', err);
      } finally {
        setInitLoading(false);
      }
    };
    loadInitial();
  }, [tenantId, activeYear?.id]);

  const sameYearSelected = useMemo(
    () => Boolean(sourceYearId && targetYearId && sourceYearId === targetYearId),
    [sourceYearId, targetYearId]
  );

  const handleGenerateConfigPreview = async () => {
    if (!sourceYearId) return;
    setLoading(true);
    setFeedback(null);
    try {
      const res = await getCurriculumConfig(sourceYearId);
      const cfg = res.isSuccess ? res.getValue() : null;
      if (!cfg) {
        setSourceConfig(null);
        setLoadPreviews([]);
        setFeedback({
          type: 'error',
          text: 'Tidak ditemukan data konfigurasi Kurikulum (kelas & beban mengajar) pada tahun ajaran sumber.',
        });
        return;
      }
      setSourceConfig(cfg);
      const rawLoads = Array.isArray((cfg as any).teachingLoads) ? (cfg as any).teachingLoads : [];
      const mapped: RolloverLoadPreview[] = rawLoads.map((l: any, idx: number) => ({
        id: l.id || `load_${idx}`,
        teacherId: l.teacherId,
        teacherName: teacherNames[l.teacherId] || l.teacherId || 'Guru',
        subject: l.subject || '-',
        className: l.className || '-',
        hours: Number(l.hours || 2),
        selected: true,
      }));
      setLoadPreviews(mapped);
      setFeedback({
        type: 'success',
        text: `Berhasil memuat ${mapped.length} beban mengajar & ${Array.isArray((cfg as any).classes) ? (cfg as any).classes.length : 0} kelas dari tahun ajaran sumber.`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Gagal memuat pratinjau beban mengajar.' });
    } finally {
      setLoading(false);
    }
  };

  const handleApproveConfigRollover = async () => {
    if (isReadOnly) return;
    if (!targetYearId) {
      setFeedback({ type: 'error', text: 'Pilih tahun ajaran tujuan terlebih dahulu.' });
      return;
    }
    if (sameYearSelected && !window.confirm('Tahun ajaran sumber dan tujuan sama. Lanjutkan menimpa konfigurasi tahun ini?')) {
      return;
    }

    setLoading(true);
    setFeedback(null);
    try {
      const chosenLoads = loadPreviews
        .filter((p) => p.selected)
        .map((p) => ({
          id: `ro_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          className: p.className,
          subject: p.subject,
          teacherId: p.teacherId,
          hours: p.hours,
        }));

      const payload: any = {
        teachingLoads: chosenLoads,
        ...(tenantId ? { tenantId } : {}),
      };

      if (copyClassesAndStructure && sourceConfig) {
        if (Array.isArray(sourceConfig.classes)) payload.classes = sourceConfig.classes;
        if (Array.isArray(sourceConfig.homeroomTeachers)) payload.homeroomTeachers = sourceConfig.homeroomTeachers;
        if (Array.isArray(sourceConfig.piketTeachers)) payload.piketTeachers = sourceConfig.piketTeachers;
        if (sourceConfig.daysPerWeek) payload.daysPerWeek = sourceConfig.daysPerWeek;
        if (sourceConfig.periodsPerDay) payload.periodsPerDay = sourceConfig.periodsPerDay;
        if (sourceConfig.startTime) payload.startTime = sourceConfig.startTime;
        if (sourceConfig.periodDuration) payload.periodDuration = sourceConfig.periodDuration;
        if (sourceConfig.breakCount !== undefined) payload.breakCount = sourceConfig.breakCount;
        if (sourceConfig.breakDuration) payload.breakDuration = sourceConfig.breakDuration;
        if (sourceConfig.break1AfterPeriod) payload.break1AfterPeriod = sourceConfig.break1AfterPeriod;
        if (sourceConfig.break2AfterPeriod) payload.break2AfterPeriod = sourceConfig.break2AfterPeriod;
        if (sourceConfig.fridayStartTime) payload.fridayStartTime = sourceConfig.fridayStartTime;
        if (sourceConfig.fridayPeriodDuration) payload.fridayPeriodDuration = sourceConfig.fridayPeriodDuration;
        if (sourceConfig.fridayBreakCount !== undefined) payload.fridayBreakCount = sourceConfig.fridayBreakCount;
        if (sourceConfig.fridayBreakDuration) payload.fridayBreakDuration = sourceConfig.fridayBreakDuration;
        if (sourceConfig.fridayBreak1AfterPeriod) payload.fridayBreak1AfterPeriod = sourceConfig.fridayBreak1AfterPeriod;
        if (sourceConfig.fridayBreak2AfterPeriod) payload.fridayBreak2AfterPeriod = sourceConfig.fridayBreak2AfterPeriod;
      }

      const res = await updateCurriculumConfig(targetYearId, payload);
      if (res.isFailure) throw new Error(res.getError());

      setFeedback({
        type: 'success',
        text: `Berhasil menyalin ${chosenLoads.length} beban mengajar${copyClassesAndStructure ? ' beserta struktur waktu, kelas & piket' : ''} ke tahun ajaran tujuan. Lanjut ke Tahap 2 untuk menyalin Jadwal KBM.`,
      });
      setStep(2);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Gagal menyalin beban mengajar ke tahun ajaran tujuan.' });
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateSchedulePreview = async () => {
    if (!sourceYearId) return;
    setLoading(true);
    setFeedback(null);
    try {
      const res = await getSchedules(tenantId || undefined, sourceYearId);
      if (res.isFailure) throw new Error(res.getError());
      const raw = res.getValue() || [];
      const mapped: RolloverSchedulePreview[] = raw
        .map((s: any, idx: number) => ({
          id: s.id || `sch_${idx}`,
          teacherId: s.teacherId,
          teacherName: teacherNames[s.teacherId] || s.teacherId || 'Guru',
          dayIndex: Number(s.dayIndex ?? 0),
          periodIndex: Number(s.periodIndex ?? 0),
          subject: s.subject || '-',
          className: s.className || '-',
          duration: Number(s.duration || 1),
          selected: true,
        }))
        .sort((a, b) => a.dayIndex - b.dayIndex || a.periodIndex - b.periodIndex || a.className.localeCompare(b.className));

      setSchedulePreviews(mapped);
      if (mapped.length === 0) {
        setFeedback({
          type: 'error',
          text: 'Belum ada jadwal KBM tersimpan pada tahun ajaran sumber. Simpan jadwal dulu di tab Otomatisasi Jadwal.',
        });
      } else {
        setFeedback({
          type: 'success',
          text: `Ditemukan ${mapped.length} slot jadwal KBM dari tahun ajaran sumber siap disalin.`,
        });
      }
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Gagal memuat pratinjau jadwal KBM.' });
    } finally {
      setLoading(false);
    }
  };

  const handlePublishSchedules = async () => {
    if (isReadOnly || !targetYearId) return;
    const chosen = schedulePreviews.filter((s) => s.selected);
    if (chosen.length === 0) {
      setFeedback({ type: 'error', text: 'Pilih minimal 1 slot jadwal untuk disalin.' });
      return;
    }
    if (sameYearSelected && !window.confirm('Tahun ajaran sumber dan tujuan sama. Lanjutkan menimpa jadwal tahun ini?')) {
      return;
    }

    setLoading(true);
    setFeedback(null);
    try {
      const payload = chosen.map((s) => ({
        teacherId: s.teacherId,
        dayIndex: s.dayIndex,
        periodIndex: s.periodIndex,
        subject: s.subject,
        className: s.className,
        duration: s.duration,
      })) as any[];

      const res = await replaceAllSchedules(payload, {
        tenantId: tenantId || undefined,
        academicYearId: targetYearId,
      });
      if (res.isFailure) throw new Error(res.getError());

      setFeedback({
        type: 'success',
        text: `${chosen.length} slot jadwal KBM berhasil disalin & dipublikasikan ke tahun ajaran tujuan!`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Gagal mempublikasikan jadwal rollover.' });
    } finally {
      setLoading(false);
    }
  };

  if (initLoading) {
    return (
      <div className="py-12 text-center">
        <div className="animate-spin w-8 h-8 border-4 border-indigo-500 border-t-transparent rounded-full mx-auto mb-2" />
        <p className="text-sm text-gray-500">Memuat daftar tahun ajaran sekolah...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
              <RefreshCw className="w-5 h-5 text-indigo-600" />
              Rollover Konfigurasi Kurikulum &amp; Jadwal KBM
            </h3>
            <p className="text-xs text-gray-500 mt-0.5">
              Salin struktur waktu, rombel, beban mengajar, dan jadwal KBM nyata dari satu tahun ajaran ke tahun ajaran baru tanpa input ulang dari nol.
            </p>
          </div>
          <div className="flex gap-1 bg-gray-100 p-1 rounded-lg text-xs font-semibold">
            <button
              type="button"
              onClick={() => setStep(1)}
              className={`px-3 py-1.5 rounded-md ${step === 1 ? 'bg-white text-indigo-700 shadow-sm' : 'text-gray-600'}`}
            >
              1. Beban &amp; Struktur
            </button>
            <button
              type="button"
              onClick={() => setStep(2)}
              className={`px-3 py-1.5 rounded-md ${step === 2 ? 'bg-white text-indigo-700 shadow-sm' : 'text-gray-600'}`}
            >
              2. Jadwal KBM
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-4 items-end">
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-gray-600 mb-1">Tahun Ajaran Sumber</label>
            <select
              value={sourceYearId}
              onChange={(e) => setSourceYearId(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
            >
              {years.length === 0 && <option value="master">Master Kurikulum</option>}
              {years.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name} {y.isActive ? '(Aktif)' : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-center pb-2">
            <ArrowRight className="text-gray-400" />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-gray-600 mb-1">Tahun Ajaran Tujuan</label>
            <select
              value={targetYearId}
              onChange={(e) => setTargetYearId(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
            >
              {years.length === 0 && <option value="master">Master Kurikulum</option>}
              {years.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name} {y.isActive ? '(Aktif)' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        {years.length < 2 && (
          <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
            <span>
              Saat ini baru terdaftar {years.length} tahun ajaran. Untuk menyalin ke tahun ajaran baru, buat dulu tahun ajaran target di menu <strong>Admin Sekolah → Periode Akademik</strong>.
            </span>
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-sm flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {step === 1 && (
        <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h4 className="font-bold text-gray-900">Tahap 1: Pratinjau &amp; Salin Beban Mengajar + Struktur Kurikulum</h4>
              <label className="inline-flex items-center gap-2 text-xs text-gray-600 mt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={copyClassesAndStructure}
                  onChange={(e) => setCopyClassesAndStructure(e.target.checked)}
                  className="rounded border-gray-300"
                />
                <span>Ikut salin Daftar Kelas, Wali Kelas, Jadwal Piket, dan Struktur Jam Pelajaran</span>
              </label>
            </div>
            <button
              type="button"
              onClick={handleGenerateConfigPreview}
              disabled={loading}
              className="inline-flex items-center justify-center px-4 py-2 bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-lg text-sm font-semibold hover:bg-indigo-100 disabled:opacity-50"
            >
              <Play className="w-4 h-4 mr-2" />
              Muat Data Sumber
            </button>
          </div>

          {loadPreviews.length > 0 && (
            <div className="space-y-4">
              <div className="overflow-x-auto border border-gray-200 rounded-xl">
                <table className="w-full text-left text-sm">
                  <thead className="bg-gray-50 border-b border-gray-200">
                    <tr>
                      <th className="py-2.5 px-4 w-10">Salin</th>
                      <th className="py-2.5 px-4 font-semibold text-gray-600">Guru</th>
                      <th className="py-2.5 px-4 font-semibold text-gray-600">Mata Pelajaran</th>
                      <th className="py-2.5 px-4 font-semibold text-gray-600">Kelas</th>
                      <th className="py-2.5 px-4 font-semibold text-gray-600 text-center">JP / Minggu</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {loadPreviews.map((p, idx) => (
                      <tr key={p.id} className="hover:bg-gray-50">
                        <td className="py-2.5 px-4">
                          <input
                            type="checkbox"
                            checked={p.selected}
                            onChange={(e) =>
                              setLoadPreviews((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, selected: e.target.checked } : item))
                              )
                            }
                          />
                        </td>
                        <td className="py-2.5 px-4 font-medium text-gray-900">{p.teacherName}</td>
                        <td className="py-2.5 px-4 text-gray-700">{p.subject}</td>
                        <td className="py-2.5 px-4 font-semibold text-blue-700">{p.className}</td>
                        <td className="py-2.5 px-4 text-center font-bold">{p.hours}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleApproveConfigRollover}
                  disabled={loading || isReadOnly}
                  className="inline-flex items-center px-6 py-2.5 bg-indigo-600 text-white rounded-xl text-sm font-bold hover:bg-indigo-700 disabled:opacity-50"
                >
                  {loading ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Check className="w-4 h-4 mr-2" />}
                  Salin ({loadPreviews.filter((p) => p.selected).length} Beban) ke Tahun Tujuan
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {step === 2 && (
        <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h4 className="font-bold text-gray-900">Tahap 2: Pratinjau &amp; Salin Jadwal KBM</h4>
              <p className="text-xs text-gray-500">Menarik seluruh slot jadwal KBM nyata dari tahun ajaran sumber.</p>
            </div>
            <button
              type="button"
              onClick={handleGenerateSchedulePreview}
              disabled={loading}
              className="inline-flex items-center justify-center px-4 py-2 bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-lg text-sm font-semibold hover:bg-indigo-100 disabled:opacity-50"
            >
              <Play className="w-4 h-4 mr-2" />
              Muat Jadwal Sumber
            </button>
          </div>

          {schedulePreviews.length > 0 && (
            <div className="space-y-4">
              <div className="overflow-x-auto border border-gray-200 rounded-xl max-h-96 overflow-y-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-gray-50 border-b border-gray-200 sticky top-0">
                    <tr>
                      <th className="py-2.5 px-4 w-10">Salin</th>
                      <th className="py-2.5 px-4 font-semibold text-gray-600">Hari</th>
                      <th className="py-2.5 px-4 font-semibold text-gray-600">Jam Ke-</th>
                      <th className="py-2.5 px-4 font-semibold text-gray-600">Kelas</th>
                      <th className="py-2.5 px-4 font-semibold text-gray-600">Mapel</th>
                      <th className="py-2.5 px-4 font-semibold text-gray-600">Guru</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {schedulePreviews.map((s, idx) => (
                      <tr key={s.id} className="hover:bg-gray-50">
                        <td className="py-2 px-4">
                          <input
                            type="checkbox"
                            checked={s.selected}
                            onChange={(e) =>
                              setSchedulePreviews((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, selected: e.target.checked } : item))
                              )
                            }
                          />
                        </td>
                        <td className="py-2 px-4 font-medium">{DAY_LABELS[s.dayIndex] || `Hari ${s.dayIndex + 1}`}</td>
                        <td className="py-2 px-4">Jam {s.periodIndex + 1}</td>
                        <td className="py-2 px-4 font-semibold text-blue-700">{s.className}</td>
                        <td className="py-2 px-4">{s.subject}</td>
                        <td className="py-2 px-4 text-gray-700">{s.teacherName}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handlePublishSchedules}
                  disabled={loading || isReadOnly}
                  className="inline-flex items-center px-6 py-2.5 bg-indigo-600 text-white rounded-xl text-sm font-bold hover:bg-indigo-700 disabled:opacity-50"
                >
                  {loading ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Save className="w-4 h-4 mr-2" />}
                  Publikasikan ({schedulePreviews.filter((s) => s.selected).length} Slot) ke Tahun Tujuan
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
