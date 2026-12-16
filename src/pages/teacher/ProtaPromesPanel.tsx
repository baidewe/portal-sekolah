import React, { useState, useEffect } from 'react';
import {
  BookOpen,
  Clock,
  CheckCircle,
  AlertTriangle,
  Layers,
  CalendarDays,
  Save,
  RotateCcw,
  Sparkles,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { getTeacherSchedulesResult, getCurriculumMasterResult } from '../../domains/teacher/services';
import { getAcademicCalendar } from '../../domains/academic/services';
import { normalizeCalendarEvent } from '../../lib/academicCalendarUtils';
import { useAuth } from '../../contexts/AuthContext';
import { useTenant } from '../../foundation/tenant/TenantContext';
import { usePeriod } from '../../contexts/PeriodContext';

interface TeachingMaterial {
  id: string;
  title: string;
  targetJP: number;
  cpElement?: string;
  tp?: string;
}

interface JPQuota {
  subject: string;
  className: string;
  jpPerWeek: number;
  effectiveWeeks: number;
  holidayDeductedJP: number;
  availableJP: number;
}

interface PrecisionEffectiveJpResponse {
  phaseInfo: {
    phase: string;
    gradeNumber: number | null;
    gradesLabel: string;
    jpMinutes: number;
    p5RatioHint: string;
  };
  jpCalc: {
    jpPerWeek: number;
    teachingDays: number[];
    effectiveWeeks: number;
    effectiveMeetings: number;
    holidayMeetingsCut: number;
    holidayDatesCut: { date: string; description: string }[];
    holidayDeductedJP: number;
    availableJP: number;
    semesterRange: { start: string; end: string; semesterName: string };
    source: 'calendar_precision' | 'teaching_load_fallback';
  };
  groundingPreview: {
    framework: string;
    schoolLevel: string;
    phase: string;
    kktp: number;
    nationalCpMatched: boolean;
    nationalCpSubject?: string;
    nationalCpElements: string[];
    schoolAtpApplied: boolean;
    schoolKospApplied: boolean;
  };
}

function formatFrameworkBadge(fw?: string): string {
  if (fw === 'K13') return 'Kurikulum 2013';
  if (fw === 'MADRASAH_KMA') return 'Kurikulum Merdeka Madrasah (KMA / BSKAP 046/2025)';
  return 'Kurikulum Merdeka (BSKAP 046/2025 & Deep Learning)';
}

function buildProtaDocId(tenantId: string, teacherUid: string, subject: string, className: string, semesterId: string) {
  const safe = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 40);
  return `pp_${safe(tenantId)}_${safe(teacherUid)}_${safe(subject)}_${safe(className)}_${safe(semesterId || 'active')}`;
}

export default function ProtaPromesPanel() {
  const { profile } = useAuth();
  const { activeTenant } = useTenant();
  const { activeYear, activeSemester } = usePeriod();

  const [quotas, setQuotas] = useState<JPQuota[]>([]);
  const [selectedQuota, setSelectedQuota] = useState<JPQuota | null>(null);
  const [precisionData, setPrecisionData] = useState<PrecisionEffectiveJpResponse | null>(null);
  const [loadingPrecision, setLoadingPrecision] = useState(false);
  const [showHolidayDetails, setShowHolidayDetails] = useState(false);

  const [materials, setMaterials] = useState<TeachingMaterial[]>([]);
  const [newTitle, setNewTitle] = useState('');
  const [newJP, setNewJP] = useState<number | ''>('');
  const [newTp, setNewTp] = useState('');
  const [editingTpId, setEditingTpId] = useState<string | null>(null);
  const [editingTpValue, setEditingTpValue] = useState('');
  const [status, setStatus] = useState<'DRAFT' | 'SUBMITTED' | 'VERIFIED'>('DRAFT');
  const [reviewNote, setReviewNote] = useState<string>('');
  const [verifiedBy, setVerifiedBy] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [loadingDoc, setLoadingDoc] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiNotes, setAiNotes] = useState('');
  const [feedback, setFeedback] = useState<string>('');
  const [aiError, setAiError] = useState<string>('');
  const [lastAiGrounding, setLastAiGrounding] = useState<{
    framework?: string;
    phase?: string;
    nationalCpMatched?: boolean;
    schoolKbApplied?: boolean;
    kktp?: number;
  } | null>(null);

  const tenantId = activeTenant?.id || 'default';
  const semesterKey = activeSemester?.id || activeYear?.id || 'current';

  useEffect(() => {
    async function loadQuotas() {
      if (!profile?.uid) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const [schedRes, masterRes, calRes] = await Promise.all([
          getTeacherSchedulesResult(profile.uid),
          getCurriculumMasterResult(),
          getAcademicCalendar(),
        ]);

        // Initial local fallback estimate before server precision calculator responds
        let holidayDaysCount = 0;
        if (calRes.isSuccess && Array.isArray(calRes.getValue()?.academic_calendar)) {
          const events = calRes.getValue()!.academic_calendar;
          for (const rawEv of events) {
            const ev = normalizeCalendarEvent(rawEv);
            if (!ev.suspendKbm) continue;
            if (String(ev.date || '').includes(' to ')) {
              const [start, end] = String(ev.date).split(' to ');
              const diff = Math.round((Date.parse(end) - Date.parse(start)) / (24 * 60 * 60 * 1000)) + 1;
              if (diff > 0 && diff < 60) holidayDaysCount += diff;
            } else if (ev.date) {
              holidayDaysCount += 1;
            }
          }
        }
        const effectiveWeeks = Math.max(12, Math.min(20, 18 - Math.floor(holidayDaysCount / 10)));
        const holidayWeeksEstimate = Math.min(3, Math.floor(holidayDaysCount / 6));

        const grouping: Record<string, { subject: string; className: string; jpPerWeek: number }> = {};

        // 1) Primary source: published schedules
        if (schedRes.isSuccess) {
          const scheds = schedRes.getValue() || [];
          scheds.forEach((sch: any) => {
            if (!sch.subject || !sch.className) return;
            const key = `${sch.subject}::${sch.className}`;
            if (!grouping[key]) {
              grouping[key] = { subject: sch.subject, className: sch.className, jpPerWeek: 0 };
            }
            grouping[key].jpPerWeek += Number(sch.duration || 1);
          });
        }

        // 2) Fallback source: teachingLoads in curriculum_data (if timetable isn't published yet)
        if (Object.keys(grouping).length === 0 && masterRes.isSuccess && Array.isArray(masterRes.getValue()?.teachingLoads)) {
          const myLoads = masterRes.getValue().teachingLoads.filter((l: any) => l.teacherId === profile.uid);
          myLoads.forEach((l: any) => {
            if (!l.subject || !l.className) return;
            const key = `${l.subject}::${l.className}`;
            grouping[key] = {
              subject: l.subject,
              className: l.className,
              jpPerWeek: Number(l.hours || 2),
            };
          });
        }

        const quotaList: JPQuota[] = Object.values(grouping).map((g) => {
          const grossJP = g.jpPerWeek * effectiveWeeks;
          const holidayDeductedJP = Math.min(Math.floor(grossJP * 0.25), holidayWeeksEstimate * Math.max(1, Math.round(g.jpPerWeek / 2)));
          return {
            subject: g.subject,
            className: g.className,
            jpPerWeek: g.jpPerWeek,
            effectiveWeeks,
            holidayDeductedJP,
            availableJP: Math.max(g.jpPerWeek, grossJP - holidayDeductedJP),
          };
        });

        setQuotas(quotaList);
        if (quotaList.length > 0) {
          setSelectedQuota(quotaList[0]);
        }
      } catch (e) {
        console.error('Failed to load Prota/Promes quotas', e);
      } finally {
        setLoading(false);
      }
    }
    loadQuotas();
  }, [profile?.uid]);

  // Fetch deterministic Precision Calendar Effective JP + Phase & CP Grounding from Rule Engine
  useEffect(() => {
    let cancelled = false;
    async function loadPrecisionJp() {
      if (!profile?.uid || !selectedQuota) {
        setPrecisionData(null);
        return;
      }
      setLoadingPrecision(true);
      setShowHolidayDetails(false);
      try {
        const res = await fetch('/api/curriculum-kb/effective-jp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            tenantId: activeTenant?.id,
            subject: selectedQuota.subject,
            className: selectedQuota.className,
            teacherId: profile.uid,
          }),
        });
        const json = await res.json().catch(() => null);
        if (!cancelled && res.ok && json?.success) {
          setPrecisionData({
            phaseInfo: json.phaseInfo,
            jpCalc: json.jpCalc,
            groundingPreview: json.groundingPreview,
          });
        } else if (!cancelled) {
          setPrecisionData(null);
        }
      } catch {
        if (!cancelled) setPrecisionData(null);
      } finally {
        if (!cancelled) setLoadingPrecision(false);
      }
    }
    loadPrecisionJp();
    return () => {
      cancelled = true;
    };
  }, [profile?.uid, selectedQuota?.subject, selectedQuota?.className, activeTenant?.id]);

  // Load saved Prota/Promes document whenever selectedQuota changes
  useEffect(() => {
    async function loadSavedProta() {
      if (!profile?.uid || !selectedQuota) return;
      setLoadingDoc(true);
      setFeedback('');
      setLastAiGrounding(null);
      try {
        const docId = buildProtaDocId(tenantId, profile.uid, selectedQuota.subject, selectedQuota.className, semesterKey);
        const snap = await getDoc(doc(db, 'prota_promes', docId));
        if (snap.exists()) {
          const data = snap.data() as any;
          setMaterials(Array.isArray(data.materials) ? data.materials : []);
          setStatus(data.status || 'DRAFT');
          setReviewNote(String(data.reviewNote || ''));
          setVerifiedBy(String(data.verifiedBy || ''));
        } else {
          setMaterials([]);
          setStatus('DRAFT');
          setReviewNote('');
          setVerifiedBy('');
        }
      } catch (err) {
        console.error('Error loading saved prota_promes:', err);
        setMaterials([]);
        setStatus('DRAFT');
      } finally {
        setLoadingDoc(false);
      }
    }
    loadSavedProta();
  }, [profile?.uid, selectedQuota?.subject, selectedQuota?.className, tenantId, semesterKey]);

  const effectiveJPPerWeek = precisionData?.jpCalc?.jpPerWeek ?? selectedQuota?.jpPerWeek ?? 0;
  const effectiveWeeks = precisionData?.jpCalc?.effectiveWeeks ?? selectedQuota?.effectiveWeeks ?? 18;
  const effectiveHolidayDeductedJP = precisionData?.jpCalc?.holidayDeductedJP ?? selectedQuota?.holidayDeductedJP ?? 0;
  const effectiveAvailableJP = precisionData?.jpCalc?.availableJP ?? selectedQuota?.availableJP ?? 0;

  const totalPlannedJP = materials.reduce((acc, curr) => acc + curr.targetJP, 0);
  const remainingJP = selectedQuota ? effectiveAvailableJP - totalPlannedJP : 0;

  const handleAddMaterial = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newJP || Number(newJP) <= 0) return;

    setMaterials([
      ...materials,
      {
        id: `mat_${Date.now()}`,
        title: newTitle.trim(),
        targetJP: Number(newJP),
        ...(newTp.trim() ? { tp: newTp.trim() } : {}),
      },
    ]);
    setNewTitle('');
    setNewJP('');
    setNewTp('');
    setFeedback('');
  };

  const handleStartEditTp = (m: TeachingMaterial) => {
    setEditingTpId(m.id);
    setEditingTpValue(m.tp || '');
  };

  const handleSaveTpEdit = (id: string) => {
    const trimmed = editingTpValue.trim();
    setMaterials(
      materials.map((m) =>
        m.id === id
          ? {
              ...m,
              tp: trimmed || undefined,
            }
          : m
      )
    );
    setEditingTpId(null);
    setEditingTpValue('');
    setFeedback('');
  };

  const handleRemoveMaterial = (id: string) => {
    setMaterials(materials.filter((m) => m.id !== id));
    setFeedback('');
  };

  const handleAiSuggestPromes = async () => {
    if (!selectedQuota) return;
    if (materials.length > 0 && !window.confirm('Rekomendasi AI akan mengganti daftar materi saat ini (sebelum disimpan). Lanjutkan?')) {
      return;
    }
    setAiGenerating(true);
    setAiError('');
    setFeedback('');
    try {
      const res = await fetch('/api/ai/teacher/suggest-promes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          tenantId: activeTenant?.id,
          subject: selectedQuota.subject,
          className: selectedQuota.className,
          availableJP: effectiveAvailableJP,
          effectiveWeeks,
          semesterName: precisionData?.jpCalc?.semesterRange?.semesterName || activeSemester?.name,
          notes: aiNotes.trim() || undefined,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setAiError(json?.error || 'Gagal menyusun rekomendasi Prota/Promes dengan AI.');
        return;
      }
      if (Array.isArray(json.materials)) {
        setMaterials(json.materials);
        if (json.grounding) {
          setLastAiGrounding(json.grounding);
        }
        setFeedback(`AI berhasil menyusun ${json.materials.length} bab dengan total tepat ${effectiveAvailableJP} JP berbasis standar kurikulum resmi. Silakan periksa/ubah lalu simpan.`);
      }
    } catch {
      setAiError('Gagal terhubung ke server AI.');
    } finally {
      setAiGenerating(false);
    }
  };

  const persistProta = async (targetStatus: 'DRAFT' | 'SUBMITTED') => {
    if (!profile?.uid || !selectedQuota) return;
    setIsSaving(true);
    setFeedback('');
    try {
      const docId = buildProtaDocId(tenantId, profile.uid, selectedQuota.subject, selectedQuota.className, semesterKey);
      await setDoc(
        doc(db, 'prota_promes', docId),
        {
          id: docId,
          tenantId,
          teacherId: profile.uid,
          teacherName: profile.name || profile.email,
          subject: selectedQuota.subject,
          className: selectedQuota.className,
          phase: precisionData?.phaseInfo?.phase || '',
          academicYearId: activeYear?.id || '',
          academicYearName: activeYear?.name || '',
          semesterId: activeSemester?.id || '',
          semesterName: activeSemester?.name || '',
          jpPerWeek: effectiveJPPerWeek,
          effectiveWeeks,
          holidayDeductedJP: effectiveHolidayDeductedJP,
          availableJP: effectiveAvailableJP,
          totalPlannedJP,
          materials,
          status: targetStatus,
          updatedAt: Date.now(),
        },
        { merge: true }
      );
      setStatus(targetStatus);
      setFeedback(
        targetStatus === 'SUBMITTED'
          ? 'Prota & Promes berhasil disimpan dan dikirim ke Kurikulum!'
          : 'Draft Prota & Promes berhasil disimpan ke database.'
      );
    } catch (err) {
      console.error('Failed saving prota_promes:', err);
      alert('Gagal menyimpan Prota & Promes ke database.');
    } finally {
      setIsSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center p-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  if (quotas.length === 0) {
    return (
      <div className="bg-gray-50 border border-gray-200 rounded-xl p-8 text-center">
        <Clock className="w-12 h-12 text-gray-400 mx-auto mb-3" />
        <h3 className="text-lg font-bold text-gray-900 mb-1">Belum Ada Jadwal / Beban Mengajar</h3>
        <p className="text-gray-500 text-sm">
          Waka Kurikulum belum menetapkan jadwal atau beban mengajar untuk akun Anda pada semester ini.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {feedback && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm font-medium flex items-center gap-2">
          <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {reviewNote && status === 'DRAFT' && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-sm flex items-start gap-2.5">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Catatan Revisi dari Waka Kurikulum:</p>
            <p className="mt-0.5">{reviewNote}</p>
          </div>
        </div>
      )}

      {status === 'VERIFIED' && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-sm flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
          <span>
            Dokumen Prota &amp; Promes ini telah <strong>Disetujui (VERIFIED)</strong>{verifiedBy ? ` oleh ${verifiedBy}` : ' oleh Waka Kurikulum'}.
          </span>
        </div>
      )}

      <div className="flex flex-col md:flex-row gap-6">
        {/* Left Column: Context & Quota */}
        <div className="w-full md:w-1/3 space-y-4">
          <div className="bg-white border border-gray-200 rounded-xl shadow-sm p-5">
            <h3 className="font-bold text-gray-900 mb-4 flex items-center gap-2">
              <Layers className="w-5 h-5 text-blue-600" />
              Pilih Mata Pelajaran
            </h3>
            <div className="space-y-2">
              {quotas.map((q, idx) => (
                <button
                  key={idx}
                  onClick={() => setSelectedQuota(q)}
                  className={`w-full text-left px-4 py-3 rounded-lg border transition-colors ${
                    selectedQuota?.subject === q.subject && selectedQuota?.className === q.className
                      ? 'bg-blue-50 border-blue-200 text-blue-700'
                      : 'bg-white border-gray-200 hover:bg-gray-50 text-gray-700'
                  }`}
                >
                  <div className="font-semibold text-sm">{q.subject}</div>
                  <div className="text-xs opacity-80">Kelas: {q.className} • {q.jpPerWeek} JP/minggu</div>
                </button>
              ))}
            </div>
          </div>

          {selectedQuota && (
            <div className="bg-blue-600 text-white rounded-xl shadow-sm p-6 relative overflow-hidden">
              <div className="relative z-10">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="text-blue-100 text-xs font-semibold uppercase tracking-wide">
                    Total JP Tersedia (Presisi Kalender)
                  </div>
                  {precisionData?.phaseInfo && (
                    <span className="text-[11px] font-bold bg-white/20 text-white px-2 py-0.5 rounded-full">
                      Fase {precisionData.phaseInfo.phase} • {precisionData.phaseInfo.jpMinutes} mnt/JP
                    </span>
                  )}
                </div>

                <div className="text-4xl font-bold mb-4 flex items-baseline gap-2">
                  <span>{effectiveAvailableJP}</span>
                  <span className="text-xl font-normal opacity-80">JP</span>
                  {loadingPrecision && (
                    <span className="text-xs font-normal text-blue-200 animate-pulse">menghitung...</span>
                  )}
                </div>

                <div className="space-y-2 text-sm text-blue-100 border-t border-blue-500/50 pt-4">
                  <div className="flex justify-between">
                    <span>Beban per Minggu</span>
                    <span className="font-semibold text-white">{effectiveJPPerWeek} JP</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Minggu Efektif</span>
                    <span className="font-semibold text-white">{effectiveWeeks} Minggu</span>
                  </div>
                  {precisionData?.jpCalc && (
                    <div className="flex justify-between">
                      <span>Pertemuan Efektif</span>
                      <span className="font-semibold text-white">{precisionData.jpCalc.effectiveMeetings} Pertemuan</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>Potongan Libur / Ujian</span>
                    <span className="font-semibold text-white">
                      {effectiveHolidayDeductedJP} JP
                      {precisionData?.jpCalc?.holidayMeetingsCut
                        ? ` (${precisionData.jpCalc.holidayMeetingsCut}x)`
                        : ''}
                    </span>
                  </div>
                </div>

                {precisionData?.jpCalc?.holidayDatesCut && precisionData.jpCalc.holidayDatesCut.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-blue-500/40">
                    <button
                      type="button"
                      onClick={() => setShowHolidayDetails((v) => !v)}
                      className="w-full flex items-center justify-between text-xs text-blue-100 hover:text-white font-semibold"
                    >
                      <span>Lihat {precisionData.jpCalc.holidayDatesCut.length} tanggal terpotong kalender</span>
                      {showHolidayDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                    {showHolidayDetails && (
                      <ul className="mt-2 space-y-1 text-[11px] text-blue-50 max-h-32 overflow-y-auto pr-1">
                        {precisionData.jpCalc.holidayDatesCut.map((h, i) => (
                          <li key={i} className="flex justify-between gap-2 bg-blue-700/40 px-2 py-1 rounded">
                            <span className="font-mono shrink-0">{h.date}</span>
                            <span className="truncate text-right">{h.description}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                {precisionData?.groundingPreview && (
                  <div className="mt-3 pt-3 border-t border-blue-500/40 text-[11px] text-blue-100 space-y-1">
                    <div className="flex items-center gap-1.5 font-semibold text-white">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                      <span>{formatFrameworkBadge(precisionData.groundingPreview.framework)}</span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      <span className="px-1.5 py-0.5 rounded bg-blue-700/60">
                        {precisionData.groundingPreview.schoolLevel} • KKTP {precisionData.groundingPreview.kktp}
                      </span>
                      {precisionData.groundingPreview.nationalCpMatched && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/30 text-emerald-100">
                          CP Nasional Aktif
                        </span>
                      )}
                      {(precisionData.groundingPreview.schoolAtpApplied || precisionData.groundingPreview.schoolKospApplied) && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-400/30 text-amber-100">
                          KOSP/ATP Sekolah Aktif
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
              <CalendarDays className="w-32 h-32 absolute -bottom-6 -right-6 text-blue-500 opacity-30" />
            </div>
          )}

          <div className="bg-white border border-gray-200 rounded-xl shadow-sm p-5">
            <h3 className="font-bold text-gray-900 mb-2 flex items-center gap-2">
              <CheckCircle className="w-5 h-5 text-green-600" />
              Status Dokumen
            </h3>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`px-3 py-1 rounded-full text-xs font-bold ${
                    status === 'DRAFT'
                      ? 'bg-gray-100 text-gray-600'
                      : status === 'SUBMITTED'
                        ? 'bg-blue-100 text-blue-700'
                        : 'bg-green-100 text-green-700'
                  }`}
                >
                  {status}
                </span>
                <span className="text-xs text-gray-500">
                  {status === 'DRAFT' ? 'Sedang disusun' : status === 'SUBMITTED' ? 'Tersimpan & dikirim' : 'Disetujui'}
                </span>
              </div>
              {status === 'SUBMITTED' && (
                <button
                  type="button"
                  onClick={() => persistProta('DRAFT')}
                  disabled={isSaving}
                  className="text-xs text-blue-600 hover:text-blue-800 font-semibold inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Revisi
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Planning Form */}
        <div className="w-full md:w-2/3 space-y-4">
          <div className="bg-white border border-gray-200 rounded-xl shadow-sm p-6">
            <div className="flex justify-between items-center mb-6">
              <div>
                <h3 className="text-lg font-bold text-gray-900">Distribusi Materi (Prota / Promes)</h3>
                <p className="text-sm text-gray-500">Petakan Capaian Pembelajaran ke alokasi waktu JP (tersimpan permanen per mapel).</p>
              </div>
              <div
                className={`px-4 py-2 rounded-lg text-sm font-bold flex flex-col items-end ${
                  remainingJP === 0
                    ? 'bg-green-50 text-green-700 border border-green-200'
                    : remainingJP < 0
                      ? 'bg-red-50 text-red-700 border border-red-200'
                      : 'bg-orange-50 text-orange-700 border border-orange-200'
                }`}
              >
                <span>Sisa Kuota: {remainingJP} JP</span>
                <span className="text-xs font-medium opacity-80">Dari {effectiveAvailableJP} JP</span>
              </div>
            </div>

            {loadingDoc ? (
              <div className="py-10 text-center text-sm text-gray-500">Memuat dokumen tersimpan...</div>
            ) : (
              <>
                {status === 'DRAFT' && (
                  <div className="mb-4 p-4 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 text-indigo-600" />
                        <span>
                          Asisten AI Kurikulum ({precisionData?.phaseInfo ? `Fase ${precisionData.phaseInfo.phase}` : 'BYOK'})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleAiSuggestPromes}
                        disabled={aiGenerating}
                        className="inline-flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold px-3.5 py-2 rounded-lg transition-colors"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        {aiGenerating ? 'Menyusun Bab & JP...' : `Susun Otomatis (${effectiveAvailableJP} JP)`}
                      </button>
                    </div>
                    {precisionData?.groundingPreview?.nationalCpElements && precisionData.groundingPreview.nationalCpElements.length > 0 && (
                      <div className="text-[11px] text-indigo-800 bg-white/70 border border-indigo-100 rounded-lg px-2.5 py-1.5">
                        <span className="font-semibold">Elemen CP BSKAP 046/2025: </span>
                        {precisionData.groundingPreview.nationalCpElements.join(' • ')}
                      </div>
                    )}
                    <input
                      type="text"
                      value={aiNotes}
                      onChange={(e) => setAiNotes(e.target.value)}
                      placeholder="Opsional: fokus tambahan guru (misal: tekankan praktikum, pembelajaran mendalam & kokurikuler, bagi 5 bab)..."
                      className="w-full border border-indigo-200 rounded-lg px-3 py-1.5 text-xs bg-white outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    {lastAiGrounding && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span className="font-semibold">Terverifikasi Standar:</span>
                        <span>{formatFrameworkBadge(lastAiGrounding.framework)}</span>
                        {lastAiGrounding.phase && <span>• Fase {lastAiGrounding.phase}</span>}
                        {lastAiGrounding.nationalCpMatched && <span>• CP BSKAP 046/2025</span>}
                        {lastAiGrounding.schoolKbApplied && <span>• KOSP/ATP Sekolah</span>}
                      </div>
                    )}
                    {aiError && (
                      <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5">
                        {aiError}
                      </div>
                    )}
                  </div>
                )}

                {status === 'DRAFT' && (
                  <form onSubmit={handleAddMaterial} className="space-y-3 mb-6 bg-gray-50 p-4 rounded-xl border border-gray-200">
                    <div className="flex flex-col sm:flex-row gap-3">
                      <div className="flex-1">
                        <label className="block text-xs font-bold text-gray-700 mb-1">Bab / Materi Pembelajaran</label>
                        <input
                          type="text"
                          value={newTitle}
                          onChange={(e) => setNewTitle(e.target.value)}
                          placeholder="Contoh: Bab 1. Kinematika Gerak..."
                          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500 bg-white"
                          required
                        />
                      </div>
                      <div className="w-full sm:w-28">
                        <label className="block text-xs font-bold text-gray-700 mb-1">Alokasi JP</label>
                        <input
                          type="number"
                          value={newJP}
                          onChange={(e) => setNewJP(e.target.value === '' ? '' : Number(e.target.value))}
                          min="1"
                          placeholder="6"
                          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500 bg-white"
                          required
                        />
                      </div>
                      <div className="flex items-end">
                        <button
                          type="submit"
                          className="w-full sm:w-auto bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-bold hover:bg-blue-700 transition-colors h-[38px]"
                        >
                          Tambah
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">
                        Tujuan Pembelajaran / TP (Opsional — terisi otomatis saat memakai Asisten AI)
                      </label>
                      <input
                        type="text"
                        value={newTp}
                        onChange={(e) => setNewTp(e.target.value)}
                        placeholder="Contoh: Peserta didik mampu menganalisis hubungan posisi, kecepatan, dan percepatan melalui percobaan sederhana..."
                        className="w-full border border-gray-300 rounded-lg px-3 py-1.5 text-xs outline-none focus:border-blue-500 bg-white"
                      />
                    </div>
                  </form>
                )}

                <div className="space-y-3 mb-6">
                  {materials.length === 0 ? (
                    <div className="text-center py-8 text-gray-400 text-sm">
                      Belum ada materi yang ditambahkan untuk {selectedQuota?.subject} Kelas {selectedQuota?.className}.
                    </div>
                  ) : (
                    materials.map((m, index) => (
                      <div
                        key={m.id}
                        className="flex items-start justify-between gap-4 p-4 border border-gray-100 bg-white rounded-xl shadow-sm hover:border-blue-100 transition-colors"
                      >
                        <div className="flex items-start gap-4 flex-1 min-w-0">
                          <div className="w-8 h-8 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center font-bold text-sm shrink-0 mt-0.5">
                            {index + 1}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="font-medium text-gray-900">{m.title}</div>
                            {m.cpElement && (
                              <span className="inline-block mt-1 text-[11px] font-medium px-2 py-0.5 rounded bg-indigo-50 text-indigo-700">
                                Elemen: {m.cpElement}
                              </span>
                            )}
                            {editingTpId === m.id ? (
                              <div className="mt-2 space-y-2">
                                <textarea
                                  rows={2}
                                  value={editingTpValue}
                                  onChange={(e) => setEditingTpValue(e.target.value)}
                                  placeholder="Tuliskan rumusan Tujuan Pembelajaran (TP) yang operasional..."
                                  className="w-full border border-indigo-300 rounded-lg px-2.5 py-1.5 text-xs outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                                />
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => handleSaveTpEdit(m.id)}
                                    className="px-2.5 py-1 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold"
                                  >
                                    Simpan TP
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingTpId(null);
                                      setEditingTpValue('');
                                    }}
                                    className="px-2.5 py-1 rounded-md bg-gray-100 hover:bg-gray-200 text-gray-700 text-[11px] font-semibold"
                                  >
                                    Batal
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <>
                                {m.tp && (
                                  <p className="mt-1.5 text-xs text-gray-600 leading-relaxed bg-slate-50 border border-slate-200/70 rounded-lg px-2.5 py-1.5">
                                    <span className="font-semibold text-slate-800">TP: </span>
                                    {m.tp}
                                  </p>
                                )}
                                {status === 'DRAFT' && (
                                  <button
                                    type="button"
                                    onClick={() => handleStartEditTp(m)}
                                    className="mt-1.5 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800"
                                  >
                                    {m.tp ? 'Edit TP' : '+ Tambah Tujuan Pembelajaran (TP)'}
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-4 shrink-0">
                          <div className="px-3 py-1 bg-gray-100 text-gray-700 rounded-md text-sm font-semibold">
                            {m.targetJP} JP
                          </div>
                          {status === 'DRAFT' && (
                            <button
                              type="button"
                              onClick={() => handleRemoveMaterial(m.id)}
                              className="text-xs text-red-500 hover:text-red-700 font-semibold"
                            >
                              Hapus
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {remainingJP < 0 && (
                  <div className="flex items-start gap-3 p-4 bg-red-50 text-red-700 rounded-xl mb-6">
                    <AlertTriangle className="w-5 h-5 flex-shrink-0 mt-0.5" />
                    <div className="text-sm">
                      <p className="font-bold">Alokasi Berlebih</p>
                      <p>
                        Total alokasi JP ({totalPlannedJP} JP) melebihi kuota tersedia ({effectiveAvailableJP} JP). Kurangi alokasi agar sesuai.
                      </p>
                    </div>
                  </div>
                )}

                {materials.length > 0 && remainingJP === 0 && status === 'DRAFT' && (
                  <div className="flex items-start gap-3 p-4 bg-green-50 text-green-800 rounded-xl mb-6">
                    <CheckCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
                    <div className="text-sm">
                      <p className="font-bold">Alokasi Sempurna</p>
                      <p>Seluruh JP telah terdistribusi tepat. Anda siap mengirim Prota &amp; Promes ke Kurikulum.</p>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap justify-end gap-3 pt-4 border-t border-gray-100">
                  {status === 'DRAFT' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => persistProta('DRAFT')}
                        disabled={isSaving || materials.length === 0}
                        className="flex items-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-sm border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 disabled:opacity-40"
                      >
                        <Save className="w-4 h-4" />
                        Simpan Draft
                      </button>
                      <button
                        type="button"
                        onClick={() => persistProta('SUBMITTED')}
                        disabled={remainingJP !== 0 || isSaving || materials.length === 0}
                        className={`flex items-center gap-2 px-6 py-2.5 rounded-xl font-bold text-sm transition-all ${
                          remainingJP === 0 && !isSaving && materials.length > 0
                            ? 'bg-blue-600 text-white shadow-md hover:bg-blue-700'
                            : 'bg-gray-100 text-gray-400 cursor-not-allowed'
                        }`}
                      >
                        <BookOpen className="w-4 h-4" />
                        {isSaving ? 'Menyimpan...' : 'Simpan & Submit Promes'}
                      </button>
                    </>
                  ) : (
                    <div className="text-sm font-medium text-emerald-700 flex items-center gap-2">
                      <CheckCircle className="w-4 h-4" />
                      Dokumen tersimpan permanen di database &amp; telah dikirim ke Kurikulum.
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
