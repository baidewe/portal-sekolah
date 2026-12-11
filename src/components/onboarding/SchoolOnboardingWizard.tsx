import React, { useState, useEffect } from 'react';
import {
  Building2,
  Calendar,
  Clock,
  Users,
  CheckCircle2,
  ChevronRight,
  ChevronLeft,
  Sparkles,
  Plus,
  X,
  AlertCircle,
  GraduationCap,
  ShieldCheck,
  SkipForward,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTenant } from '../../foundation/tenant/TenantContext';
import { useOnboarding } from '../../contexts/OnboardingContext';
import { onboardingService } from '../../domains/onboarding/onboardingService';
import {
  CoreTeamInvite,
  FoundationWizardPayload,
  SchoolLevel,
} from '../../domains/onboarding/types';
import {
  SCHOOL_LEVEL_PRESETS,
  getSuggestedAcademicPeriod,
} from '../../domains/onboarding/presets';

function toDateInput(ms?: number, fallback?: string): string {
  if (!ms || !Number.isFinite(ms)) return fallback || '';
  const d = new Date(ms);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function estimateEndTime(
  startTime: string,
  periodsPerDay: number,
  periodDuration: number,
  breakDuration: number,
  break1: number,
  break2: number,
): string {
  const [hStr, mStr] = (startTime || '07:00').split(':');
  const startMinutes = (Number(hStr) || 7) * 60 + (Number(mStr) || 0);
  let breaks = 0;
  if (break1 > 0 && break1 < periodsPerDay) breaks += 1;
  if (break2 > break1 && break2 < periodsPerDay) breaks += 1;
  const totalMinutes = startMinutes + periodsPerDay * periodDuration + breaks * breakDuration;
  const endH = Math.floor(totalMinutes / 60) % 24;
  const endM = totalMinutes % 60;
  return `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;
}

const STEPS = [
  { id: 1, title: 'Profil Sekolah', icon: Building2 },
  { id: 2, title: 'Periode Akademik', icon: Calendar },
  { id: 3, title: 'Daftar Kelas', icon: GraduationCap },
  { id: 4, title: 'Jam Pelajaran', icon: Clock },
  { id: 5, title: 'Tim & Aktivasi', icon: Users },
];

export default function SchoolOnboardingWizard() {
  const { profile } = useAuth();
  const { activeTenant, securityContext } = useTenant();
  const { readiness, isWizardOpen, wizardInitialStep, closeWizard, refreshReadiness } =
    useOnboarding();

  const suggested = getSuggestedAcademicPeriod();
  const existing = readiness?.existingData;

  const [step, setStep] = useState<number>(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [newClassInput, setNewClassInput] = useState('');

  const [form, setForm] = useState<FoundationWizardPayload>(() => ({
    schoolName: existing?.schoolName || activeTenant?.name || '',
    schoolLevel: existing?.schoolLevel || 'SMA',
    npsn: existing?.npsn || '',
    headmasterName: existing?.headmasterName || '',
    address: existing?.address || '',
    logoUrl: existing?.logoUrl || '',
    academicYearName:
      existing?.activeYear?.name || existing?.planningYear?.name || suggested.academicYearName,
    academicYearStart: toDateInput(
      existing?.activeYear?.startDate || existing?.planningYear?.startDate,
      suggested.academicYearStart,
    ),
    academicYearEnd: toDateInput(
      existing?.activeYear?.endDate || existing?.planningYear?.endDate,
      suggested.academicYearEnd,
    ),
    semesterType:
      (existing?.activeSemester?.type as 'GANJIL' | 'GENAP') ||
      (existing?.planningSemester?.type as 'GANJIL' | 'GENAP') ||
      suggested.semesterType,
    semesterStart: toDateInput(
      existing?.activeSemester?.startDate || existing?.planningSemester?.startDate,
      suggested.semesterStart,
    ),
    semesterEnd: toDateInput(
      existing?.activeSemester?.endDate || existing?.planningSemester?.endDate,
      suggested.semesterEnd,
    ),
    classes: existing?.classes?.length
      ? existing.classes
      : SCHOOL_LEVEL_PRESETS.SMA.defaultClasses,
    daysPerWeek: existing?.daysPerWeek || 5,
    periodsPerDay: existing?.periodsPerDay || 9,
    startTime: existing?.startTime || '07:00',
    periodDuration: existing?.periodDuration || 45,
    breakDuration: existing?.breakDuration || 15,
    break1AfterPeriod: existing?.break1AfterPeriod || 4,
    break2AfterPeriod: existing?.break2AfterPeriod || 7,
    managementMode: readiness?.onboardingState?.managementMode || 'single_operator',
    coreTeamInvites: readiness?.onboardingState?.coreTeamInvites?.length
      ? readiness.onboardingState.coreTeamInvites
      : [
          { role: 'curriculum', label: 'Waka Kurikulum', email: '', name: '' },
          { role: 'tu', label: 'Staf Tata Usaha (TU)', email: '', name: '' },
          { role: 'bendahara', label: 'Bendahara Sekolah', email: '', name: '' },
        ],
  }));

  useEffect(() => {
    if (isWizardOpen) {
      setStep(wizardInitialStep || 1);
      setError('');
    }
  }, [isWizardOpen, wizardInitialStep]);

  useEffect(() => {
    if (!existing) return;
    setForm((prev) => ({
      ...prev,
      schoolName: existing.schoolName || activeTenant?.name || prev.schoolName,
      schoolLevel: existing.schoolLevel || prev.schoolLevel,
      npsn: existing.npsn || prev.npsn,
      headmasterName: existing.headmasterName || prev.headmasterName,
      address: existing.address || prev.address,
      logoUrl: existing.logoUrl || prev.logoUrl,
      academicYearName:
        existing.activeYear?.name || existing.planningYear?.name || prev.academicYearName,
      academicYearStart: toDateInput(
        existing.activeYear?.startDate || existing.planningYear?.startDate,
        prev.academicYearStart,
      ),
      academicYearEnd: toDateInput(
        existing.activeYear?.endDate || existing.planningYear?.endDate,
        prev.academicYearEnd,
      ),
      semesterType:
        (existing.activeSemester?.type as 'GANJIL' | 'GENAP') ||
        (existing.planningSemester?.type as 'GANJIL' | 'GENAP') ||
        prev.semesterType,
      semesterStart: toDateInput(
        existing.activeSemester?.startDate || existing.planningSemester?.startDate,
        prev.semesterStart,
      ),
      semesterEnd: toDateInput(
        existing.activeSemester?.endDate || existing.planningSemester?.endDate,
        prev.semesterEnd,
      ),
      classes: existing.classes?.length ? existing.classes : prev.classes,
      daysPerWeek: existing.daysPerWeek || prev.daysPerWeek,
      periodsPerDay: existing.periodsPerDay || prev.periodsPerDay,
      startTime: existing.startTime || prev.startTime,
      periodDuration: existing.periodDuration || prev.periodDuration,
      breakDuration: existing.breakDuration || prev.breakDuration,
      break1AfterPeriod: existing.break1AfterPeriod || prev.break1AfterPeriod,
      break2AfterPeriod: existing.break2AfterPeriod || prev.break2AfterPeriod,
    }));
  }, [existing, activeTenant?.name]);

  if (!isWizardOpen) return null;

  const hasActiveYear = Boolean(existing?.activeYear);
  const hasActiveSemester = Boolean(existing?.activeSemester);

  const applyLevelPreset = (level: SchoolLevel, forceReplace = false) => {
    const preset = SCHOOL_LEVEL_PRESETS[level];
    setForm((prev) => ({
      ...prev,
      schoolLevel: level,
      ...(forceReplace || !existing?.hasExistingCurriculumConfig
        ? {
            classes: [...preset.defaultClasses],
            daysPerWeek: preset.daysPerWeek,
            periodsPerDay: preset.periodsPerDay,
            startTime: preset.startTime,
            periodDuration: preset.periodDuration,
            breakDuration: preset.breakDuration,
            break1AfterPeriod: preset.break1AfterPeriod,
            break2AfterPeriod: preset.break2AfterPeriod,
          }
        : {}),
    }));
  };

  const handleSemesterTypeChange = (type: 'GANJIL' | 'GENAP') => {
    const startYear = Number((form.academicYearStart || '').slice(0, 4)) || new Date().getFullYear();
    const endYear = Number((form.academicYearEnd || '').slice(0, 4)) || startYear + 1;
    setForm((prev) => ({
      ...prev,
      semesterType: type,
      semesterStart: type === 'GANJIL' ? `${startYear}-07-01` : `${endYear}-01-01`,
      semesterEnd: type === 'GANJIL' ? `${startYear}-12-31` : `${endYear}-06-30`,
    }));
  };

  const handleAddClasses = () => {
    const parts = newClassInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    setForm((prev) => ({
      ...prev,
      classes: Array.from(new Set([...prev.classes, ...parts])),
    }));
    setNewClassInput('');
  };

  const handleRemoveClass = (cls: string) => {
    setForm((prev) => ({
      ...prev,
      classes: prev.classes.filter((c) => c !== cls),
    }));
  };

  const handleInviteChange = (
    role: CoreTeamInvite['role'],
    field: 'email' | 'name',
    value: string,
  ) => {
    setForm((prev) => ({
      ...prev,
      coreTeamInvites: prev.coreTeamInvites.map((inv) =>
        inv.role === role ? { ...inv, [field]: value } : inv,
      ),
    }));
  };

  const validateCurrentStep = (): boolean => {
    setError('');
    if (step === 1 && !form.schoolName.trim()) {
      setError('Nama sekolah wajib diisi.');
      return false;
    }
    if (step === 2) {
      if (!form.academicYearName.trim() || !form.academicYearStart || !form.academicYearEnd) {
        setError('Lengkapi nama dan rentang tanggal Tahun Ajaran.');
        return false;
      }
      if (form.academicYearStart >= form.academicYearEnd) {
        setError('Tanggal mulai Tahun Ajaran harus lebih awal dari tanggal selesai.');
        return false;
      }
    }
    if (step === 3 && form.classes.length === 0) {
      setError('Tambahkan minimal 1 kelas / rombel.');
      return false;
    }
    return true;
  };

  const handleNext = () => {
    if (!validateCurrentStep()) return;
    setStep((s) => Math.min(5, s + 1));
  };

  const handleSkip = async () => {
    if (profile?.uid) {
      await onboardingService
        .skipWizard(activeTenant?.id || null, profile.uid)
        .catch(() => {});
    }
    closeWizard();
  };

  const handleSubmit = async () => {
    if (!validateCurrentStep() || !profile?.uid) return;
    setSaving(true);
    setError('');
    try {
      const result = await onboardingService.saveFoundationWizard(
        form,
        profile.uid,
        activeTenant?.id || null,
        securityContext,
      );
      if (!result.success) {
        setError(result.error || 'Gagal menyimpan inisialisasi awal.');
        setSaving(false);
        return;
      }
      await refreshReadiness();
    } catch (e: any) {
      setError(e?.message || 'Terjadi kesalahan saat menyimpan konfigurasi.');
    } finally {
      setSaving(false);
    }
  };

  const estEndTime = estimateEndTime(
    form.startTime,
    form.periodsPerDay,
    form.periodDuration,
    form.breakDuration,
    form.break1AfterPeriod,
    form.break2AfterPeriod,
  );

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white w-full max-w-3xl rounded-2xl shadow-2xl border border-gray-100 overflow-hidden my-6">
        {/* Header */}
        <div className="bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-700 px-6 py-5 text-white flex items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 bg-white/15 text-blue-50 text-xs font-semibold px-2.5 py-1 rounded-full mb-2">
              <Sparkles className="w-3.5 h-3.5" />
              Tahap A • Inisialisasi Awal Portal Sekolah
            </div>
            <h2 className="text-xl font-bold">Siapkan Fondasi Sekolah Anda</h2>
            <p className="text-blue-100 text-xs sm:text-sm mt-0.5">
              Cukup 3–5 menit untuk mengaktifkan periode akademik, kelas, dan jam pelajaran agar seluruh role siap digunakan.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSkip}
            disabled={saving}
            className="text-xs font-medium text-blue-100 hover:text-white bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <SkipForward className="w-3.5 h-3.5" />
            Lewati dulu
          </button>
        </div>

        {/* Stepper */}
        <div className="px-6 py-3.5 bg-slate-50 border-b border-gray-200 overflow-x-auto">
          <div className="flex items-center justify-between min-w-[540px] gap-2">
            {STEPS.map((s) => {
              const Icon = s.icon;
              const isActive = step === s.id;
              const isDone = step > s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStep(s.id)}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-sm'
                      : isDone
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'text-gray-500 hover:bg-gray-100'
                  }`}
                >
                  {isDone ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <Icon className="w-4 h-4" />
                  )}
                  <span>
                    {s.id}. {s.title}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="p-6 max-h-[65vh] overflow-y-auto space-y-5">
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-sm flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* STEP 1: School Profile & Level */}
          {step === 1 && (
            <div className="space-y-5">
              <div>
                <label className="block text-sm font-semibold text-gray-800 mb-2">
                  Pilih Jenjang Sekolah
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {(Object.keys(SCHOOL_LEVEL_PRESETS) as SchoolLevel[]).map((lvl) => {
                    const preset = SCHOOL_LEVEL_PRESETS[lvl];
                    const selected = form.schoolLevel === lvl;
                    return (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => applyLevelPreset(lvl, false)}
                        className={`text-left p-3 rounded-xl border-2 transition-all ${
                          selected
                            ? 'border-blue-600 bg-blue-50/70 shadow-sm'
                            : 'border-gray-200 hover:border-blue-300 bg-white'
                        }`}
                      >
                        <div className="font-bold text-sm text-gray-900">{preset.label}</div>
                        <div className="text-[11px] text-gray-500 mt-0.5 leading-snug">
                          {preset.defaultClasses.length} rombel preset • {preset.periodDuration} mnt/JP
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Nama Resmi Sekolah <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={form.schoolName}
                    onChange={(e) => setForm({ ...form, schoolName: e.target.value })}
                    placeholder="Contoh: SMA Negeri 1 Nusantara"
                    className="w-full border border-gray-300 rounded-lg px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    NPSN (Opsional)
                  </label>
                  <input
                    type="text"
                    value={form.npsn}
                    onChange={(e) => setForm({ ...form, npsn: e.target.value })}
                    placeholder="8 digit NPSN"
                    className="w-full border border-gray-300 rounded-lg px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Nama Kepala Sekolah (Opsional)
                  </label>
                  <input
                    type="text"
                    value={form.headmasterName}
                    onChange={(e) => setForm({ ...form, headmasterName: e.target.value })}
                    placeholder="Untuk kop surat & dokumen resmi"
                    className="w-full border border-gray-300 rounded-lg px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Alamat Singkat Sekolah
                  </label>
                  <input
                    type="text"
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    placeholder="Jl. Pendidikan No. 1, Kecamatan, Kota/Kabupaten"
                    className="w-full border border-gray-300 rounded-lg px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    URL Logo Sekolah (Opsional)
                  </label>
                  <input
                    type="text"
                    value={form.logoUrl}
                    onChange={(e) => setForm({ ...form, logoUrl: e.target.value })}
                    placeholder="https://... atau biarkan kosong untuk diatur nanti di Website Sekolah"
                    className="w-full border border-gray-300 rounded-lg px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: Academic Year & Semester */}
          {step === 2 && (
            <div className="space-y-5">
              {(hasActiveYear || hasActiveSemester) && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 text-xs sm:text-sm text-emerald-800 flex items-start gap-2.5">
                  <ShieldCheck className="w-5 h-5 text-emerald-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">Periode Aktif Sudah Terdeteksi: </span>
                    {existing?.activeYear?.name ? `TA ${existing.activeYear.name}` : ''}{' '}
                    {existing?.activeSemester?.type ? `• Semester ${existing.activeSemester.type}` : ''}.
                    Data periode aktif yang sudah ada akan dipertahankan dan tidak diduplikasi.
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-3">
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Nama Tahun Ajaran <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    disabled={hasActiveYear}
                    value={form.academicYearName}
                    onChange={(e) => setForm({ ...form, academicYearName: e.target.value })}
                    placeholder="Contoh: 2026/2027"
                    className="w-full border border-gray-300 rounded-lg px-3.5 py-2.5 text-sm disabled:bg-gray-100 disabled:text-gray-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Mulai Tahun Ajaran
                  </label>
                  <input
                    type="date"
                    disabled={hasActiveYear}
                    value={form.academicYearStart}
                    onChange={(e) => setForm({ ...form, academicYearStart: e.target.value })}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm disabled:bg-gray-100"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Selesai Tahun Ajaran
                  </label>
                  <input
                    type="date"
                    disabled={hasActiveYear}
                    value={form.academicYearEnd}
                    onChange={(e) => setForm({ ...form, academicYearEnd: e.target.value })}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm disabled:bg-gray-100"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Semester Aktif
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['GANJIL', 'GENAP'] as const).map((sem) => (
                      <button
                        key={sem}
                        type="button"
                        disabled={hasActiveSemester}
                        onClick={() => handleSemesterTypeChange(sem)}
                        className={`py-2 px-3 rounded-lg text-xs font-bold border transition-colors ${
                          form.semesterType === sem
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
                        } disabled:opacity-60`}
                      >
                        {sem}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-gray-100">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Tanggal Mulai Semester {form.semesterType}
                  </label>
                  <input
                    type="date"
                    disabled={hasActiveSemester}
                    value={form.semesterStart}
                    onChange={(e) => setForm({ ...form, semesterStart: e.target.value })}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm disabled:bg-gray-100"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Tanggal Selesai Semester {form.semesterType}
                  </label>
                  <input
                    type="date"
                    disabled={hasActiveSemester}
                    value={form.semesterEnd}
                    onChange={(e) => setForm({ ...form, semesterEnd: e.target.value })}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm disabled:bg-gray-100"
                  />
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: Classes / Rombel */}
          {step === 3 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-gray-900">Daftar Kelas / Rombel Aktif</h3>
                  <p className="text-xs text-gray-500">
                    Digunakan oleh Kurikulum (jadwal), Guru (absensi/nilai), Siswa, dan Bendahara (tagihan).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => applyLevelPreset(form.schoolLevel, true)}
                  className="text-xs font-semibold text-blue-600 hover:text-blue-700 bg-blue-50 px-3 py-1.5 rounded-lg"
                >
                  Muat Preset {SCHOOL_LEVEL_PRESETS[form.schoolLevel].label}
                </button>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={newClassInput}
                  onChange={(e) => setNewClassInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddClasses();
                    }
                  }}
                  placeholder="Tambah kelas (bisa pisah koma, mis: X-3, XI-IPA-1, XII-IPS-2)"
                  className="flex-1 border border-gray-300 rounded-lg px-3.5 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddClasses}
                  className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-semibold inline-flex items-center gap-1"
                >
                  <Plus className="w-4 h-4" /> Tambah
                </button>
              </div>

              <div className="bg-slate-50 border border-gray-200 rounded-xl p-4 min-h-[120px]">
                {form.classes.length === 0 ? (
                  <p className="text-xs text-gray-400 text-center py-6">
                    Belum ada kelas. Tambahkan di atas atau klik tombol Muat Preset.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {form.classes.map((cls) => (
                      <span
                        key={cls}
                        className="inline-flex items-center gap-1.5 bg-white border border-blue-200 text-blue-900 px-3 py-1.5 rounded-lg text-sm font-semibold shadow-xs"
                      >
                        {cls}
                        <button
                          type="button"
                          onClick={() => handleRemoveClass(cls)}
                          className="text-gray-400 hover:text-red-500"
                          aria-label={`Hapus kelas ${cls}`}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <p className="text-xs text-gray-500">
                Total: <span className="font-bold text-gray-800">{form.classes.length} kelas</span>.
                Data kelas yang sudah ada di kurikulum akan digabungkan dengan aman.
              </p>
            </div>
          )}

          {/* STEP 4: Time Structure */}
          {step === 4 && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">
                    Hari Belajar per Minggu
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { val: 5, label: '5 Hari (Sen–Jum)' },
                      { val: 6, label: '6 Hari (Sen–Sab)' },
                    ].map((opt) => (
                      <button
                        key={opt.val}
                        type="button"
                        onClick={() => setForm({ ...form, daysPerWeek: opt.val })}
                        className={`py-2.5 px-3 rounded-lg text-xs font-bold border transition-colors ${
                          form.daysPerWeek === opt.val
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">
                    Jam Masuk Pelajaran Pertama
                  </label>
                  <input
                    type="time"
                    value={form.startTime}
                    onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                    className="w-full border border-gray-300 rounded-lg px-3.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Jumlah Jam Pelajaran (JP) per Hari
                  </label>
                  <input
                    type="number"
                    min={3}
                    max={14}
                    value={form.periodsPerDay}
                    onChange={(e) =>
                      setForm({ ...form, periodsPerDay: Math.max(3, Number(e.target.value) || 6) })
                    }
                    className="w-full border border-gray-300 rounded-lg px-3.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Durasi per 1 JP (Menit)
                  </label>
                  <input
                    type="number"
                    min={20}
                    max={90}
                    value={form.periodDuration}
                    onChange={(e) =>
                      setForm({ ...form, periodDuration: Math.max(20, Number(e.target.value) || 45) })
                    }
                    className="w-full border border-gray-300 rounded-lg px-3.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Durasi Istirahat (Menit)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={60}
                    value={form.breakDuration}
                    onChange={(e) =>
                      setForm({ ...form, breakDuration: Math.max(5, Number(e.target.value) || 15) })
                    }
                    className="w-full border border-gray-300 rounded-lg px-3.5 py-2 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">
                      Istirahat 1 (stlh JP)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={form.periodsPerDay}
                      value={form.break1AfterPeriod}
                      onChange={(e) =>
                        setForm({ ...form, break1AfterPeriod: Number(e.target.value) || 4 })
                      }
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">
                      Istirahat 2 (stlh JP)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={form.periodsPerDay}
                      value={form.break2AfterPeriod}
                      onChange={(e) =>
                        setForm({ ...form, break2AfterPeriod: Number(e.target.value) || 6 })
                      }
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              </div>

              <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 text-xs sm:text-sm text-blue-900 flex items-center justify-between">
                <span>
                  Estimasi jam KBM harian: <strong>{form.startTime}</strong> –{' '}
                  <strong>{estEndTime}</strong> ({form.periodsPerDay} JP × {form.periodDuration} menit)
                </span>
                <span className="text-blue-600 font-semibold hidden sm:inline">
                  Bisa disesuaikan kapan saja
                </span>
              </div>
            </div>
          )}

          {/* STEP 5: Team Mode & Summary */}
          {step === 5 && (
            <div className="space-y-5">
              <div>
                <label className="block text-sm font-bold text-gray-800 mb-2">
                  Bagaimana pembagian pengisian data lanjutan (Tahap B)?
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, managementMode: 'single_operator' })}
                    className={`text-left p-3.5 rounded-xl border-2 transition-all ${
                      form.managementMode === 'single_operator'
                        ? 'border-blue-600 bg-blue-50/70'
                        : 'border-gray-200 hover:border-blue-300'
                    }`}
                  >
                    <div className="font-bold text-sm text-gray-900">
                      Kelola Sendiri Dulu (1 Operator)
                    </div>
                    <p className="text-xs text-gray-500 mt-1">
                      Anda akan mengisi data guru, siswa, kalender, dan tagihan terlebih dahulu dari dashboard.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, managementMode: 'delegated_team' })}
                    className={`text-left p-3.5 rounded-xl border-2 transition-all ${
                      form.managementMode === 'delegated_team'
                        ? 'border-blue-600 bg-blue-50/70'
                        : 'border-gray-200 hover:border-blue-300'
                    }`}
                  >
                    <div className="font-bold text-sm text-gray-900">
                      Bagikan ke Tim Inti Sekolah
                    </div>
                    <p className="text-xs text-gray-500 mt-1">
                      Catat email Waka Kurikulum, TU, dan Bendahara agar tiap peran melihat checklist tugasnya sendiri.
                    </p>
                  </button>
                </div>
              </div>

              {form.managementMode === 'delegated_team' && (
                <div className="space-y-3 bg-slate-50 border border-gray-200 rounded-xl p-4">
                  <div className="text-xs font-bold text-gray-600 uppercase tracking-wider">
                    Daftar Pengurus Inti (Opsional)
                  </div>
                  {form.coreTeamInvites.map((inv) => (
                    <div key={inv.role} className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center">
                      <span className="text-xs font-semibold text-gray-800">{inv.label}</span>
                      <input
                        type="text"
                        value={inv.name || ''}
                        onChange={(e) => handleInviteChange(inv.role, 'name', e.target.value)}
                        placeholder="Nama lengkap"
                        className="border border-gray-300 bg-white rounded-lg px-3 py-1.5 text-xs"
                      />
                      <input
                        type="email"
                        value={inv.email}
                        onChange={(e) => handleInviteChange(inv.role, 'email', e.target.value)}
                        placeholder="email@sekolah.sch.id"
                        className="border border-gray-300 bg-white rounded-lg px-3 py-1.5 text-xs"
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* Summary */}
              <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-4 space-y-2 text-xs sm:text-sm text-emerald-950">
                <div className="font-bold flex items-center gap-2 text-emerald-800">
                  <CheckCircle2 className="w-4 h-4" />
                  Ringkasan Inisialisasi Portal Sekolah
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-xs">
                  <div>
                    <span className="text-emerald-700">Sekolah:</span>{' '}
                    <strong>{form.schoolName}</strong> ({SCHOOL_LEVEL_PRESETS[form.schoolLevel].label})
                  </div>
                  <div>
                    <span className="text-emerald-700">Periode Aktif:</span>{' '}
                    <strong>
                      TA {form.academicYearName} • {form.semesterType}
                    </strong>
                  </div>
                  <div>
                    <span className="text-emerald-700">Jumlah Kelas:</span>{' '}
                    <strong>{form.classes.length} kelas</strong> ({form.classes.slice(0, 4).join(', ')}
                    {form.classes.length > 4 ? ', ...' : ''})
                  </div>
                  <div>
                    <span className="text-emerald-700">Struktur Waktu:</span>{' '}
                    <strong>
                      {form.daysPerWeek} hari • {form.periodsPerDay} JP ({form.startTime}–{estEndTime})
                    </strong>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-gray-50 border-t border-gray-200 flex items-center justify-between">
          <div>
            {step > 1 && (
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setStep((s) => Math.max(1, s - 1));
                }}
                disabled={saving}
                className="px-4 py-2 rounded-lg text-sm font-semibold text-gray-700 bg-white border border-gray-300 hover:bg-gray-100 inline-flex items-center gap-1"
              >
                <ChevronLeft className="w-4 h-4" /> Sebelumnya
              </button>
            )}
          </div>

          <div className="flex items-center gap-3">
            <span className="text-xs text-gray-400 hidden sm:inline">
              Langkah {step} dari {STEPS.length}
            </span>
            {step < 5 ? (
              <button
                type="button"
                onClick={handleNext}
                className="px-5 py-2.5 rounded-lg text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 shadow-sm inline-flex items-center gap-1.5"
              >
                Lanjutkan <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSubmit}
                disabled={saving}
                className="px-5 py-2.5 rounded-lg text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 shadow-sm inline-flex items-center gap-2 disabled:opacity-60"
              >
                {saving ? (
                  <>
                    <div className="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full" />
                    Mengaktifkan Portal...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    Simpan & Aktifkan Portal
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
