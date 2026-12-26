import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Calendar,
  Plus,
  Trash2,
  Save,
  Send,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Sparkles,
  Loader2,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  Download,
  Minus,
  ArrowLeftRight,
  Table2,
  ListChecks,
  Lock,
  RotateCcw,
} from 'lucide-react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { useTenant } from '../../foundation/tenant/TenantContext';
import { usePeriod } from '../../contexts/PeriodContext';
import {
  getTeacherSchedulesResult,
  getCurriculumMasterResult,
} from '../../domains/teacher/services';
import { getAcademicCalendar } from '../../domains/academic/services';
import { normalizeCalendarEvent } from '../../lib/academicCalendarUtils';
import { loadSchoolLetterhead } from '../../domains/legal/legalDocumentService';
import { SchoolLetterheadInfo } from '../../domains/legal/legalDocumentTypes';
import {
  AnnualCalcSummary,
  ProtaApprovalStatus,
  ProtaChapterItem,
  ProtaPromesDocument,
  ProtaSemesterKey,
  PROTA_STATUS_META,
  buildAnnualProtaDocId,
  buildPromesAllocation,
  flattenChaptersToLegacyMaterials,
  migrateLegacyMaterialsToChapters,
  resolveSemesterKeyFromMaster,
  formatSemesterDisplayName,
} from '../../domains/academic/protaPromesTypes';
import {
  moveProtaChapterToOtherSemester,
  renumberProtaChapters,
  reorderProtaChapterWithinSemester,
  reorderProtaTpWithinChapter,
} from '../../domains/academic/protaOrderUtils';
import { evaluateCpElementCoverage } from '../../domains/curriculum/cpCoverageUtils';
import { downloadProtaAnnualPdf, downloadPromesMatrixPdf } from '../../domains/academic/protaPromesPdf';

interface ProtaPromesPanelProps {
  profile?: any;
  frozen?: boolean;
}

interface SubjectClassQuota {
  subject: string;
  className: string;
  jpPerWeek: number;
  fallbackMeetings: number;
  fallbackAvailableJP: number;
}

interface PrecisionApiPayload {
  phaseInfo: { phase: string; gradesLabel: string; jpMinutes: number; p5RatioHint: string };
  annualCalc: AnnualCalcSummary;
  groundingPreview: {
    framework: string;
    schoolLevel: string;
    phase: string;
    kktp: number;
    nationalCpMatched: boolean;
    nationalCpElements: string[];
    schoolKbApplied: boolean;
  };
}

function buildLegacyProtaDocId(
  tenantId: string,
  teacherId: string,
  subject: string,
  className: string,
  semesterKey: string
) {
  const slug = (s: string) =>
    String(s || 'default')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40);
  return `prota_${slug(tenantId)}_${slug(teacherId)}_${slug(subject)}_${slug(className)}_${slug(semesterKey)}`;
}

export default function ProtaPromesPanel({ profile: propProfile, frozen }: ProtaPromesPanelProps) {
  const { profile: authProfile } = useAuth();
  const profile = propProfile || authProfile;
  const { activeTenant } = useTenant();
  const { activeYear, activeSemester, viewingYear, viewingSemester, isReadOnly } = usePeriod();
  const effectiveYear = viewingYear || activeYear;
  const effectiveSemester = viewingSemester || activeSemester;
  const tenantId = activeTenant?.id || 'default';
  const academicYearKey = effectiveYear?.id || effectiveYear?.name || 'current_year';
  const legacySemesterKey = effectiveSemester?.id || effectiveSemester?.type || (effectiveSemester as any)?.name || 'current';
  const activeSemKey: ProtaSemesterKey = resolveSemesterKeyFromMaster(effectiveSemester as any);

  const [quotas, setQuotas] = useState<SubjectClassQuota[]>([]);
  const [selectedQuota, setSelectedQuota] = useState<SubjectClassQuota | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingDoc, setLoadingDoc] = useState(false);

  // Sub-tabs & semester filter
  const [viewTab, setViewTab] = useState<'prota' | 'promes'>('prota');
  const [promesSemester, setPromesSemester] = useState<ProtaSemesterKey>(activeSemKey);

  // Precision Calendar Annual Calc (Ganjil + Genap)
  const [precisionData, setPrecisionData] = useState<PrecisionApiPayload | null>(null);
  const [loadingPrecision, setLoadingPrecision] = useState(false);
  const [showHolidayDetails, setShowHolidayDetails] = useState(false);

  // Unified School Letterhead for PDF export
  const [letterhead, setLetterhead] = useState<SchoolLetterheadInfo>({
    schoolName: activeTenant?.name || 'SEKOLAH',
    logoUrl: '/logo.png',
  });

  // Document state
  const [chapters, setChapters] = useState<ProtaChapterItem[]>([]);
  const [docMeta, setDocMeta] = useState<Partial<ProtaPromesDocument>>({});
  const [status, setStatus] = useState<ProtaApprovalStatus>('DRAFT');
  const [saving, setSaving] = useState(false);
  const [exportingPdf, setExportingPdf] = useState<'prota' | 'promes' | null>(null);
  const [feedback, setFeedback] = useState('');

  // Add Chapter form state
  const [newBabSemester, setNewBabSemester] = useState<ProtaSemesterKey>(activeSemKey);
  const [newBabTitle, setNewBabTitle] = useState('');
  const [newBabTp, setNewBabTp] = useState('');
  const [newBabMeetings, setNewBabMeetings] = useState('2');

  // Inline editing state for TP / Bab
  const [editingTpId, setEditingTpId] = useState<string | null>(null);
  const [editingTpText, setEditingTpText] = useState('');

  // AI Roadmap Assistant
  const [aiNotes, setAiNotes] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');

  useEffect(() => {
    setPromesSemester(activeSemKey);
    setNewBabSemester(activeSemKey);
  }, [activeSemKey]);

  useEffect(() => {
    loadSchoolLetterhead(tenantId, activeTenant?.name).then(setLetterhead);
  }, [tenantId, activeTenant?.name]);

  // 1. Load teacher's official assigned subject-class list (strict RBAC from schedules / teachingLoads)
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
          getAcademicCalendar(activeTenant?.id),
        ]);

        let holidayDaysCount = 0;
        if (calRes.isSuccess && Array.isArray(calRes.getValue()?.academic_calendar)) {
          for (const rawEv of calRes.getValue()!.academic_calendar) {
            const ev = normalizeCalendarEvent(rawEv);
            if (!ev.suspendKbm) continue;
            holidayDaysCount += 1;
          }
        }
        const fallbackMeetings = Math.max(12, Math.min(20, 18 - Math.floor(holidayDaysCount / 6)));

        const grouping: Record<string, { subject: string; className: string; jpPerWeek: number }> = {};

        if (schedRes.isSuccess) {
          for (const sch of schedRes.getValue() || []) {
            if (!sch.subject || !sch.className) continue;
            const key = `${sch.subject}::${sch.className}`;
            if (!grouping[key]) {
              grouping[key] = { subject: sch.subject, className: sch.className, jpPerWeek: 0 };
            }
            grouping[key].jpPerWeek += Number(sch.duration || 1);
          }
        }

        if (
          Object.keys(grouping).length === 0 &&
          masterRes.isSuccess &&
          Array.isArray(masterRes.getValue()?.teachingLoads)
        ) {
          const myLoads = masterRes.getValue().teachingLoads.filter((l: any) => l.teacherId === profile.uid);
          for (const l of myLoads) {
            if (!l.subject || !l.className) continue;
            const key = `${l.subject}::${l.className}`;
            grouping[key] = {
              subject: l.subject,
              className: l.className,
              jpPerWeek: Number(l.hours || 2),
            };
          }
        }

        const list: SubjectClassQuota[] = Object.values(grouping).map((g) => ({
          subject: g.subject,
          className: g.className,
          jpPerWeek: g.jpPerWeek,
          fallbackMeetings,
          fallbackAvailableJP: fallbackMeetings * g.jpPerWeek,
        }));

        setQuotas(list);
        if (list.length > 0) {
          setSelectedQuota(list[0]);
        }
      } catch (e) {
        console.error('Failed loading Prota/Promes quotas:', e);
      } finally {
        setLoading(false);
      }
    }
    loadQuotas();
  }, [profile?.uid]);

  // 2. Fetch deterministic 1-Year Precision Calendar × Schedule slots
  useEffect(() => {
    let cancelled = false;
    async function loadPrecision() {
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
        if (!cancelled && res.ok && json?.success && json?.annualCalc) {
          setPrecisionData({
            phaseInfo: json.phaseInfo,
            annualCalc: json.annualCalc,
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
    loadPrecision();
    return () => {
      cancelled = true;
    };
  }, [profile?.uid, selectedQuota?.subject, selectedQuota?.className, activeTenant?.id]);

  // 3. Load saved Annual Prota/Promes document (with seamless fallback migration from legacy per-semester doc)
  useEffect(() => {
    async function loadSavedDoc() {
      if (!profile?.uid || !selectedQuota) return;
      setLoadingDoc(true);
      setFeedback('');
      setAiError('');
      try {
        const annualId = buildAnnualProtaDocId(
          tenantId,
          profile.uid,
          selectedQuota.subject,
          selectedQuota.className,
          academicYearKey
        );
        const snap = await getDoc(doc(db, 'prota_promes', annualId));
        if (snap.exists()) {
          const data = { id: snap.id, ...(snap.data() as any) } as ProtaPromesDocument;
          setDocMeta(data);
          setStatus(data.status || 'DRAFT');
          if (Array.isArray(data.chapters) && data.chapters.length > 0) {
            setChapters(data.chapters);
          } else if (Array.isArray(data.materials) && data.materials.length > 0) {
            setChapters(migrateLegacyMaterialsToChapters(data.materials, activeSemKey, selectedQuota.jpPerWeek));
          } else {
            setChapters([]);
          }
          return;
        }

        // Backward-compat: check legacy semester doc if annual doc doesn't exist yet
        const legacyId = buildLegacyProtaDocId(
          tenantId,
          profile.uid,
          selectedQuota.subject,
          selectedQuota.className,
          legacySemesterKey
        );
        const legacySnap = await getDoc(doc(db, 'prota_promes', legacyId));
        if (legacySnap.exists()) {
          const legacyData = { id: legacySnap.id, ...(legacySnap.data() as any) } as ProtaPromesDocument;
          setDocMeta(legacyData);
          setStatus(legacyData.status || 'DRAFT');
          if (Array.isArray(legacyData.chapters) && legacyData.chapters.length > 0) {
            setChapters(legacyData.chapters);
          } else if (Array.isArray(legacyData.materials) && legacyData.materials.length > 0) {
            setChapters(migrateLegacyMaterialsToChapters(legacyData.materials, activeSemKey, selectedQuota.jpPerWeek));
          } else {
            setChapters([]);
          }
        } else {
          setDocMeta({});
          setChapters([]);
          setStatus('DRAFT');
        }
      } catch (err) {
        console.error('Error loading prota_promes:', err);
        setChapters([]);
        setStatus('DRAFT');
      } finally {
        setLoadingDoc(false);
      }
    }
    loadSavedDoc();
  }, [profile?.uid, selectedQuota?.subject, selectedQuota?.className, tenantId, academicYearKey, legacySemesterKey, activeSemKey]);

  const ganjilCalc = precisionData?.annualCalc?.ganjil || null;
  const genapCalc = precisionData?.annualCalc?.genap || null;

  const fallbackJpPerMeeting = selectedQuota?.jpPerWeek || 2;
  const ganjilAlloc = useMemo(
    () =>
      buildPromesAllocation({
        semester: 'ganjil',
        chapters,
        meetingSlots: ganjilCalc?.meetingSlots || [],
        blockedSlots: ganjilCalc?.blockedSlots || [],
        fallbackJpPerMeeting,
        fallbackAvailableMeetings: selectedQuota?.fallbackMeetings || 18,
        fallbackAvailableJP: selectedQuota?.fallbackAvailableJP,
      }),
    [chapters, ganjilCalc, fallbackJpPerMeeting, selectedQuota]
  );

  const genapAlloc = useMemo(
    () =>
      buildPromesAllocation({
        semester: 'genap',
        chapters,
        meetingSlots: genapCalc?.meetingSlots || [],
        blockedSlots: genapCalc?.blockedSlots || [],
        fallbackJpPerMeeting,
        fallbackAvailableMeetings: Math.max(12, (selectedQuota?.fallbackMeetings || 18) - 2),
        fallbackAvailableJP: Math.max(12, (selectedQuota?.fallbackMeetings || 18) - 2) * fallbackJpPerMeeting,
      }),
    [chapters, genapCalc, fallbackJpPerMeeting, selectedQuota]
  );

  const activePromesAlloc = promesSemester === 'ganjil' ? ganjilAlloc : genapAlloc;

  // Map tpId -> allocated row for real-time meeting range & JP display inside Prota cards
  const allocByTpId = useMemo(() => {
    const map = new Map<string, (typeof ganjilAlloc.rows)[number]>();
    for (const r of [...ganjilAlloc.rows, ...genapAlloc.rows]) {
      map.set(r.tpId, r);
    }
    return map;
  }, [ganjilAlloc.rows, genapAlloc.rows]);

  const isLocked = Boolean(frozen || isReadOnly || status === 'SUBMITTED' || status === 'CURRICULUM_VERIFIED' || status === 'APPROVED' || status === 'VERIFIED');

  // --- Mutators (All respect locked state) ---
  const handleAdjustTpMeetings = (chapterId: string, tpId: string, delta: number) => {
    if (isLocked) return;
    setChapters((prev) =>
      prev.map((c) =>
        c.id !== chapterId
          ? c
          : {
              ...c,
              tps: c.tps.map((tp) =>
                tp.id !== tpId ? tp : { ...tp, meetings: Math.max(1, Math.min(30, tp.meetings + delta)) }
              ),
            }
      )
    );
  };

  const handleAddTpToChapter = (chapterId: string) => {
    if (isLocked) return;
    const newId = `tp_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    setEditingTpId(newId);
    setEditingTpText('Peserta didik mampu ...');
    setChapters((prev) =>
      renumberProtaChapters(
        prev.map((c, cIdx) => {
          if (c.id !== chapterId) return c;
          const nextNum = c.tps.length + 1;
          return {
            ...c,
            tps: [
              ...c.tps,
              {
                id: newId,
                code: `TP ${cIdx + 1}.${nextNum}`,
                description: 'Peserta didik mampu ...',
                meetings: 2,
              },
            ],
          };
        })
      )
    );
  };

  const handleDeleteTp = (chapterId: string, tpId: string) => {
    if (isLocked) return;
    setChapters((prev) =>
      renumberProtaChapters(
        prev
          .map((c) => (c.id !== chapterId ? c : { ...c, tps: c.tps.filter((t) => t.id !== tpId) }))
          .filter((c) => c.tps.length > 0)
      )
    );
  };

  const handleSaveTpEdit = (chapterId: string, tpId: string) => {
    setChapters((prev) =>
      prev.map((c) =>
        c.id !== chapterId
          ? c
          : {
              ...c,
              tps: c.tps.map((t) => (t.id !== tpId ? t : { ...t, description: editingTpText.trim() || t.description })),
            }
      )
    );
    setEditingTpId(null);
    setEditingTpText('');
  };

  const handleRenameChapter = (chapterId: string, title: string) => {
    if (isLocked) return;
    setChapters((prev) => prev.map((c) => (c.id === chapterId ? { ...c, title } : c)));
  };

  const handleMoveChapterSemester = (chapterId: string) => {
    if (isLocked) return;
    setChapters((prev) => moveProtaChapterToOtherSemester(prev, chapterId));
  };

  const handleReorderChapter = (chapterId: string, direction: 'up' | 'down') => {
    if (isLocked) return;
    setChapters((prev) => reorderProtaChapterWithinSemester(prev, chapterId, direction));
  };

  const handleReorderTp = (chapterId: string, tpId: string, direction: 'up' | 'down') => {
    if (isLocked) return;
    setChapters((prev) => reorderProtaTpWithinChapter(prev, chapterId, tpId, direction));
  };

  const handleDeleteChapter = (chapterId: string) => {
    if (isLocked) return;
    setChapters((prev) => renumberProtaChapters(prev.filter((c) => c.id !== chapterId)));
  };

  const handleAddNewChapter = (e: React.FormEvent) => {
    e.preventDefault();
    if (isLocked || !newBabTitle.trim()) return;
    const semCount = chapters.filter((c) => c.semester === newBabSemester).length + 1;
    const babNum = newBabSemester === 'ganjil' ? semCount : chapters.filter((c) => c.semester === 'ganjil').length + semCount;
    const m = Math.max(1, Math.round(Number(newBabMeetings) || 2));
    const newChapter: ProtaChapterItem = {
      id: `bab_${Date.now()}`,
      semester: newBabSemester,
      title: newBabTitle.trim(),
      cpElement: precisionData?.groundingPreview?.nationalCpElements?.[0] || '',
      tps: [
        {
          id: `tp_${Date.now()}_1`,
          code: `TP ${babNum}.1`,
          description: newBabTp.trim() || `Peserta didik mampu memahami dan mengaplikasikan konsep ${newBabTitle.trim()}.`,
          meetings: m,
        },
      ],
    };
    setChapters((prev) => renumberProtaChapters([...prev, newChapter]));
    setNewBabTitle('');
    setNewBabTp('');
    setNewBabMeetings('2');
  };

  // --- AI 1-Year Roadmap Generator (Exact Integer Meetings for Ganjil + Genap) ---
  const handleAiSuggestAnnual = async () => {
    if (!selectedQuota || isLocked) return;
    if (chapters.length > 0 && !window.confirm('Susun ulang Roadmap Prota 1 Tahun (Ganjil + Genap) dengan AI? Susunan draft saat ini akan diganti.')) {
      return;
    }
    setAiLoading(true);
    setAiError('');
    setFeedback('');
    try {
      const res = await fetch('/api/ai/teacher/suggest-promes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          tenantId: activeTenant?.id,
          scope: 'annual',
          subject: selectedQuota.subject,
          className: selectedQuota.className,
          academicYearName: effectiveYear?.name || precisionData?.annualCalc?.academicYearName || '',
          schedulePatternLabel: precisionData?.annualCalc?.schedulePatternLabel || `${selectedQuota.jpPerWeek} JP/minggu`,
          ganjilMeetings: ganjilAlloc.availableMeetings,
          ganjilJP: ganjilAlloc.availableJP,
          genapMeetings: genapAlloc.availableMeetings,
          genapJP: genapAlloc.availableJP,
          notes: aiNotes.trim(),
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Gagal menyusun roadmap Prota 1 Tahun dengan AI.');
      }
      const nextChapters: ProtaChapterItem[] = [
        ...(Array.isArray(json.ganjil) ? json.ganjil : []),
        ...(Array.isArray(json.genap) ? json.genap : []),
      ];
      if (nextChapters.length === 0) {
        throw new Error('AI tidak mengembalikan daftar Bab & TP.');
      }
      setChapters(nextChapters);
      const missingEls: string[] = Array.isArray(json.cpCoverage?.missingElements)
        ? json.cpCoverage.missingElements
        : [];
      const coverageSuffix =
        missingEls.length > 0
          ? ` Perhatian: elemen CP belum tercakup (${missingEls.join(', ')}).`
          : json.cpCoverage?.totalElements > 0
            ? ` Semua ${json.cpCoverage.totalElements}/${json.cpCoverage.totalElements} elemen CP resmi tercakup.`
            : '';
      setFeedback(
        `AI berhasil menyusun Roadmap 1 Tahun: ${json.ganjil?.length || 0} Bab Ganjil (${ganjilAlloc.availableMeetings} Pertemuan / ${ganjilAlloc.availableJP} JP) + ${json.genap?.length || 0} Bab Genap (${genapAlloc.availableMeetings} Pertemuan / ${genapAlloc.availableJP} JP).${coverageSuffix} Silakan review & sesuaikan jumlah pertemuan tiap TP lalu simpan.`
      );
    } catch (err: any) {
      setAiError(err?.message || 'Gagal menghubungi Asisten AI sekolah.');
    } finally {
      setAiLoading(false);
    }
  };

  const cpCoverage = useMemo(() => {
    const officialElements = precisionData?.groundingPreview?.nationalCpMatched
      ? precisionData.groundingPreview.nationalCpElements || []
      : [];
    return evaluateCpElementCoverage(officialElements, chapters);
  }, [precisionData?.groundingPreview, chapters]);

  // --- Save Draft / Submit to Curriculum / Withdraw Submission ---
  const buildDocumentPayload = (targetStatus: ProtaApprovalStatus): ProtaPromesDocument => {
    const annualId = buildAnnualProtaDocId(
      tenantId,
      profile.uid,
      selectedQuota!.subject,
      selectedQuota!.className,
      academicYearKey
    );
    const activeSlots = activeSemKey === 'ganjil' ? ganjilCalc?.meetingSlots || [] : genapCalc?.meetingSlots || [];
    const activeAlloc = activeSemKey === 'ganjil' ? ganjilAlloc : genapAlloc;
    const legacyMaterials = flattenChaptersToLegacyMaterials(chapters, activeSemKey, activeSlots, fallbackJpPerMeeting);
    const now = Date.now();

    return {
      ...docMeta,
      id: annualId,
      tenantId,
      teacherId: profile.uid,
      teacherName: profile.name || profile.displayName || profile.email || 'Guru',
      subject: selectedQuota!.subject,
      className: selectedQuota!.className,
      phase: precisionData?.phaseInfo?.phase || docMeta.phase || '',
      academicYearId: effectiveYear?.id || '',
      academicYearName: effectiveYear?.name || precisionData?.annualCalc?.academicYearName || '',
      semesterId: effectiveSemester?.id || '',
      semesterName: formatSemesterDisplayName(effectiveSemester as any) || '',
      jpPerWeek: precisionData?.annualCalc?.jpPerWeek ?? selectedQuota!.jpPerWeek,
      schedulePatternLabel:
        precisionData?.annualCalc?.schedulePatternLabel || `${selectedQuota!.jpPerWeek} JP/minggu`,
      chapters,
      ganjilAvailableMeetings: ganjilAlloc.availableMeetings,
      ganjilAvailableJP: ganjilAlloc.availableJP,
      genapAvailableMeetings: genapAlloc.availableMeetings,
      genapAvailableJP: genapAlloc.availableJP,
      effectiveWeeks: activeSemKey === 'ganjil' ? ganjilCalc?.effectiveWeeks || 18 : genapCalc?.effectiveWeeks || 16,
      availableJP: activeAlloc.availableJP,
      totalPlannedJP: ganjilAlloc.totalPlannedJP + genapAlloc.totalPlannedJP,
      totalPlannedMeetings: ganjilAlloc.totalPlannedMeetings + genapAlloc.totalPlannedMeetings,
      materials: legacyMaterials,
      status: targetStatus,
      ...(targetStatus === 'SUBMITTED' ? { submittedAt: now, reviewNote: '' } : {}),
      updatedAt: now,
    };
  };

  const handleSaveProta = async (targetStatus: ProtaApprovalStatus) => {
    if (!profile?.uid || !selectedQuota) return;
    if (targetStatus === 'SUBMITTED' && chapters.length === 0) {
      setFeedback('Susun minimal 1 Bab & TP sebelum mengajukan ke Waka Kurikulum.');
      return;
    }
    setSaving(true);
    setFeedback('');
    try {
      const payload = buildDocumentPayload(targetStatus);
      await setDoc(doc(db, 'prota_promes', payload.id), payload, { merge: true });
      setDocMeta(payload);
      setStatus(targetStatus);
      setFeedback(
        targetStatus === 'SUBMITTED'
          ? 'Prota & Promes 1 Tahun berhasil diajukan ke Waka Kurikulum untuk verifikasi berjenjang.'
          : 'Draft Prota & Promes 1 Tahun berhasil disimpan ke database.'
      );
    } catch (err: any) {
      console.error('Failed saving prota_promes:', err);
      setFeedback('Gagal menyimpan Prota & Promes: ' + (err?.message || 'Error'));
    } finally {
      setSaving(false);
    }
  };

  const handleExportPdf = async (kind: 'prota' | 'promes') => {
    if (!selectedQuota || chapters.length === 0) return;
    setExportingPdf(kind);
    try {
      const snapshotDoc = buildDocumentPayload(status);
      if (kind === 'prota') {
        await downloadProtaAnnualPdf({
          docData: snapshotDoc,
          chapters,
          letterhead,
          ganjilCalc,
          genapCalc,
        });
      } else {
        await downloadPromesMatrixPdf({
          docData: snapshotDoc,
          semester: promesSemester,
          chapters,
          letterhead,
          semesterCalc: promesSemester === 'ganjil' ? ganjilCalc : genapCalc,
        });
      }
    } catch (err) {
      console.error('Export PDF Prota/Promes error:', err);
      alert('Gagal membuat PDF Prota/Promes.');
    } finally {
      setExportingPdf(null);
    }
  };

  if (loading) {
    return (
      <div className="p-8 text-center text-gray-500">
        Memuat jatah tatap muka kalender &amp; distribusi Prota/Promes...
      </div>
    );
  }

  if (quotas.length === 0) {
    return (
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-6 text-center">
        <AlertCircle className="w-8 h-8 text-amber-500 mx-auto mb-2" />
        <h4 className="font-bold text-amber-900">Belum Ada Jadwal Mengajar Terverifikasi</h4>
        <p className="text-sm text-amber-700 mt-1">
          Alokasi Prota &amp; Promes dihitung otomatis dari Jadwal Pelajaran / Beban Mengajar yang ditetapkan Waka Kurikulum.
        </p>
      </div>
    );
  }

  const statusMeta = PROTA_STATUS_META[status] || PROTA_STATUS_META.DRAFT;
  const ganjilChapters = chapters.filter((c) => c.semester === 'ganjil');
  const genapChapters = chapters.filter((c) => c.semester === 'genap');

  const renderSemesterSection = (
    sem: ProtaSemesterKey,
    title: string,
    accentClass: string,
    semChapters: ProtaChapterItem[],
    alloc: typeof ganjilAlloc
  ) => (
    <div className="rounded-xl border border-slate-200 overflow-hidden bg-white">
      <div className={`px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 ${accentClass}`}>
        <div>
          <h5 className="font-bold text-sm">{title}</h5>
          <p className="text-[11px] opacity-80">
            Target Kalender: <strong>{alloc.availableMeetings} Pertemuan ({alloc.availableJP} JP)</strong> •{' '}
            {sem === 'ganjil' ? 'Juli – Desember' : 'Januari – Juni'}
          </p>
        </div>
        <div
          className={`px-3 py-1 rounded-lg text-xs font-bold border ${
            alloc.remainingMeetings === 0
              ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
              : alloc.remainingMeetings < 0
                ? 'bg-rose-50 text-rose-700 border-rose-300'
                : 'bg-white text-slate-700 border-slate-300'
          }`}
        >
          Terencana: {alloc.totalPlannedMeetings}/{alloc.availableMeetings} Pertemuan ({alloc.totalPlannedJP}/{alloc.availableJP} JP)
          {alloc.remainingMeetings > 0 && ` • Sisa ${alloc.remainingMeetings} Pert.`}
          {alloc.remainingMeetings < 0 && ` • Lebih ${Math.abs(alloc.remainingMeetings)} Pert.`}
        </div>
      </div>

      {semChapters.length === 0 ? (
        <div className="p-6 text-center text-xs text-slate-400">
          Belum ada Bab &amp; TP untuk {title}. Klik <strong>Susun Roadmap 1 Tahun (AI)</strong> di atas atau tambah Bab manual di bawah.
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {semChapters.map((chap, cIdx) => {
            const chapMeetings = chap.tps.reduce((s, t) => s + t.meetings, 0);
            const chapJp = chap.tps.reduce((s, t) => s + (allocByTpId.get(t.id)?.jp || 0), 0);
            return (
              <div key={chap.id} className="p-4 space-y-3">
                {/* Chapter Header */}
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex-1 min-w-[200px] space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-full bg-slate-900 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                        {cIdx + 1}
                      </span>
                      {!isLocked ? (
                        <input
                          type="text"
                          value={chap.title}
                          onChange={(e) => handleRenameChapter(chap.id, e.target.value)}
                          className="flex-1 font-bold text-sm text-slate-900 bg-transparent border-b border-transparent hover:border-slate-300 focus:border-blue-500 outline-none py-0.5"
                        />
                      ) : (
                        <span className="font-bold text-sm text-slate-900">{chap.title}</span>
                      )}
                    </div>
                    {chap.cpElement && (
                      <div className="pl-8">
                        <span className="inline-block text-[10px] font-semibold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-100">
                          Elemen CP: {chap.cpElement}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 text-xs font-bold">
                      {chapMeetings} Pert. • {chapJp} JP
                    </span>
                    {!isLocked && (
                      <>
                        {semChapters.length > 1 && (
                          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white overflow-hidden">
                            <button
                              type="button"
                              disabled={cIdx === 0}
                              onClick={() => handleReorderChapter(chap.id, 'up')}
                              className="p-1.5 text-slate-600 hover:bg-slate-100 hover:text-blue-700 disabled:opacity-30 disabled:hover:bg-transparent"
                              title="Geser urutan Bab lebih awal (jadwal pertemuan & tanggal ikut menyesuaikan)"
                              aria-label="Geser Bab ke atas"
                            >
                              <ChevronUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={cIdx === semChapters.length - 1}
                              onClick={() => handleReorderChapter(chap.id, 'down')}
                              className="p-1.5 text-slate-600 hover:bg-slate-100 hover:text-blue-700 disabled:opacity-30 disabled:hover:bg-transparent border-l border-slate-200"
                              title="Geser urutan Bab lebih akhir (jadwal pertemuan & tanggal ikut menyesuaikan)"
                              aria-label="Geser Bab ke bawah"
                            >
                              <ChevronDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => handleAddTpToChapter(chap.id)}
                          className="px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-[11px] font-bold inline-flex items-center gap-1"
                          title="Tambah TP di Bab ini"
                        >
                          <Plus className="w-3 h-3" /> TP
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveChapterSemester(chap.id)}
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-indigo-700"
                          title={`Pindahkan Bab ini ke Semester ${sem === 'ganjil' ? 'Genap' : 'Ganjil'}`}
                        >
                          <ArrowLeftRight className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteChapter(chap.id)}
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50"
                          title="Hapus Bab"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* TP Rows inside Chapter */}
                <div className="pl-4 sm:pl-8 space-y-2">
                  {chap.tps.map((tp, tpIdx) => {
                    const rowAlloc = allocByTpId.get(tp.id);
                    const isEditingThis = editingTpId === tp.id;
                    return (
                      <div
                        key={tp.id}
                        className={`p-3 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                          rowAlloc?.overflowMeetings
                            ? 'bg-rose-50/60 border-rose-200'
                            : 'bg-slate-50/80 border-slate-200'
                        }`}
                      >
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono font-bold text-[11px] px-1.5 py-0.5 rounded bg-white border border-slate-300 text-slate-800">
                              {tp.code}
                            </span>
                            {rowAlloc && (
                              <span className="text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full">
                                Pertemuan {rowAlloc.startMeeting}
                                {rowAlloc.endMeeting > rowAlloc.startMeeting ? `–${rowAlloc.endMeeting}` : ''} ({rowAlloc.jp} JP) •{' '}
                                {rowAlloc.dateRangeLabel}
                              </span>
                            )}
                            {rowAlloc && rowAlloc.overflowMeetings > 0 && (
                              <span className="text-[10px] font-bold text-rose-700 bg-rose-100 px-2 py-0.5 rounded-full">
                                Melebihi kuota kalender (+{rowAlloc.overflowMeetings} Pert.)
                              </span>
                            )}
                          </div>

                          {isEditingThis ? (
                            <div className="space-y-1.5 pt-1">
                              <textarea
                                rows={2}
                                value={editingTpText}
                                onChange={(e) => setEditingTpText(e.target.value)}
                                className="w-full text-xs border border-indigo-300 rounded-lg px-2.5 py-1.5 bg-white outline-none focus:ring-2 focus:ring-indigo-400"
                              />
                              <div className="flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleSaveTpEdit(chap.id, tp.id)}
                                  className="px-2.5 py-1 rounded bg-indigo-600 text-white text-[11px] font-bold"
                                >
                                  Simpan TP
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingTpId(null)}
                                  className="px-2.5 py-1 rounded bg-slate-200 text-slate-700 text-[11px] font-semibold"
                                >
                                  Batal
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="text-slate-700 leading-relaxed">
                              {tp.description}
                              {!isLocked && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingTpId(tp.id);
                                    setEditingTpText(tp.description);
                                  }}
                                  className="ml-2 text-[11px] font-semibold text-indigo-600 hover:underline"
                                >
                                  Edit TP
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Meeting Count Stepper (- / + Pertemuan) */}
                        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                          <div className="flex items-center border border-slate-300 rounded-lg bg-white overflow-hidden">
                            <button
                              type="button"
                              disabled={isLocked || tp.meetings <= 1}
                              onClick={() => handleAdjustTpMeetings(chap.id, tp.id, -1)}
                              className="px-2 py-1.5 hover:bg-slate-100 disabled:opacity-30 text-slate-700"
                              title="Kurangi 1 Pertemuan"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <div className="px-2.5 py-1 text-center min-w-[74px]">
                              <div className="font-extrabold text-slate-900 text-xs">{tp.meetings} Pert.</div>
                              <div className="text-[10px] text-slate-500">{rowAlloc?.jp ?? tp.meetings * fallbackJpPerMeeting} JP</div>
                            </div>
                            <button
                              type="button"
                              disabled={isLocked}
                              onClick={() => handleAdjustTpMeetings(chap.id, tp.id, 1)}
                              className="px-2 py-1.5 hover:bg-slate-100 disabled:opacity-30 text-slate-700"
                              title="Tambah 1 Pertemuan"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {!isLocked && chap.tps.length > 1 && (
                            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white overflow-hidden">
                              <button
                                type="button"
                                disabled={tpIdx === 0}
                                onClick={() => handleReorderTp(chap.id, tp.id, 'up')}
                                className="p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-700 disabled:opacity-30 disabled:hover:bg-transparent"
                                title="Geser urutan TP lebih awal"
                                aria-label="Geser TP ke atas"
                              >
                                <ChevronUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={tpIdx === chap.tps.length - 1}
                                onClick={() => handleReorderTp(chap.id, tp.id, 'down')}
                                className="p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-700 disabled:opacity-30 disabled:hover:bg-transparent border-l border-slate-200"
                                title="Geser urutan TP lebih akhir"
                                aria-label="Geser TP ke bawah"
                              >
                                <ChevronDown className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}

                          {!isLocked && (
                            <button
                              type="button"
                              onClick={() => handleDeleteTp(chap.id, tp.id)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                              title="Hapus TP"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-5">
      {feedback && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs sm:text-sm flex items-center gap-2 font-medium">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
          <span>{feedback}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* LEFT COLUMN: Subject Selector + 1-Year Calendar Reality + 3-Stage Approval Archive */}
        <div className="lg:col-span-4 space-y-4">
          {/* 1. Subject Selector */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5 shadow-2xs">
            <h4 className="font-bold text-slate-900 text-sm flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-blue-600" />
              Pilih Mata Pelajaran
            </h4>
            <div className="space-y-1.5">
              {quotas.map((q) => {
                const active = selectedQuota?.subject === q.subject && selectedQuota?.className === q.className;
                return (
                  <button
                    key={`${q.subject}_${q.className}`}
                    type="button"
                    onClick={() => setSelectedQuota(q)}
                    className={`w-full text-left p-3 rounded-xl border transition-all ${
                      active
                        ? 'bg-blue-50 border-blue-400 ring-1 ring-blue-300'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="font-bold text-sm text-slate-900">{q.subject}</div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      Kelas: <strong>{q.className}</strong> • {q.jpPerWeek} JP/minggu
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. 1-Year Calendar × Schedule Reality Card */}
          {selectedQuota && (
            <div className="bg-gradient-to-br from-blue-700 via-indigo-700 to-indigo-800 rounded-xl p-5 text-white shadow-sm space-y-3.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-blue-200">
                    Realita Kalender × Jadwal (1 Tahun)
                  </div>
                  <div className="text-2xl font-extrabold mt-0.5">
                    {ganjilAlloc.availableMeetings + genapAlloc.availableMeetings} Pertemuan
                  </div>
                  <div className="text-xs text-blue-100 font-semibold">
                    Total {ganjilAlloc.availableJP + genapAlloc.availableJP} JP • TA{' '}
                    {effectiveYear?.name || precisionData?.annualCalc?.academicYearName || 'Aktif'}
                  </div>
                </div>
                {precisionData?.phaseInfo && (
                  <span className="px-2 py-0.5 rounded-full bg-white/15 border border-white/25 text-[10px] font-bold">
                    Fase {precisionData.phaseInfo.phase} • {precisionData.phaseInfo.jpMinutes} mnt/JP
                  </span>
                )}
              </div>

              <div className="text-xs bg-white/10 border border-white/15 rounded-lg px-3 py-2 flex items-center gap-2">
                <Clock className="w-3.5 h-3.5 text-blue-200 shrink-0" />
                <span>
                  Pola Jadwal:{' '}
                  <strong>
                    {precisionData?.annualCalc?.schedulePatternLabel || `${selectedQuota.jpPerWeek} JP/minggu`}
                  </strong>
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-white/10 rounded-lg p-2.5 border border-white/15">
                  <div className="text-[10px] uppercase text-blue-200 font-bold">Semester Ganjil</div>
                  <div className="text-base font-extrabold mt-0.5">{ganjilAlloc.availableMeetings} Pertemuan</div>
                  <div className="text-[11px] text-blue-100">
                    {ganjilAlloc.availableJP} JP • Potong {ganjilCalc?.holidayMeetingsCut ?? 0}× libur/ujian
                  </div>
                </div>
                <div className="bg-white/10 rounded-lg p-2.5 border border-white/15">
                  <div className="text-[10px] uppercase text-emerald-200 font-bold">Semester Genap</div>
                  <div className="text-base font-extrabold mt-0.5">{genapAlloc.availableMeetings} Pertemuan</div>
                  <div className="text-[11px] text-emerald-100">
                    {genapAlloc.availableJP} JP • Potong {genapCalc?.holidayMeetingsCut ?? 0}× libur/ujian
                  </div>
                </div>
              </div>

              {(ganjilCalc?.holidayDatesCut?.length || 0) + (genapCalc?.holidayDatesCut?.length || 0) > 0 && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowHolidayDetails((v) => !v)}
                    className="w-full text-[11px] text-blue-100 hover:text-white flex items-center justify-between py-1"
                  >
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" />
                      Lihat tanggal terpotong kalender (Ganjil &amp; Genap)
                    </span>
                    {showHolidayDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                  {showHolidayDetails && (
                    <div className="mt-1.5 max-h-36 overflow-y-auto space-y-1 bg-slate-950/25 rounded-lg p-2 text-[11px]">
                      {[...(ganjilCalc?.holidayDatesCut || []), ...(genapCalc?.holidayDatesCut || [])].map((h, i) => (
                        <div key={i} className="flex justify-between gap-2 text-blue-100">
                          <span className="font-mono shrink-0">{h.date}</span>
                          <span className="truncate text-right">{h.description}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {loadingPrecision && (
                <div className="text-[11px] text-blue-200 flex items-center gap-1.5">
                  <Loader2 className="w-3 h-3 animate-spin" /> Menghitung kalender presisi 1 tahun...
                </div>
              )}
            </div>
          )}

          {/* 3. 3-Stage Verification Status & Official PDF Archive Card */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                Status Pengesahan &amp; Arsip
              </h4>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusMeta.badgeClass}`}>
                {statusMeta.shortLabel}
              </span>
            </div>

            {/* 3-Step Approval Progress */}
            <div className="space-y-2 text-xs">
              <div className="flex items-center gap-2">
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                    statusMeta.stepIndex >= 1 ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  1
                </span>
                <div className="flex-1">
                  <div className="font-semibold text-slate-800">Guru Mata Pelajaran</div>
                  <div className="text-[11px] text-slate-500">
                    {statusMeta.stepIndex >= 1 ? 'Diajukan untuk verifikasi' : 'Menyusun roadmap bersama AI'}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                    statusMeta.stepIndex >= 2 ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  2
                </span>
                <div className="flex-1">
                  <div className="font-semibold text-slate-800">Verifikasi Waka Kurikulum</div>
                  <div className="text-[11px] text-slate-500">
                    {docMeta.curriculumVerifiedBy || docMeta.verifiedBy
                      ? `Lolos oleh ${docMeta.curriculumVerifiedBy || docMeta.verifiedBy}`
                      : status === 'SUBMITTED'
                        ? 'Menunggu pemeriksaan Kurikulum'
                        : 'Belum diverifikasi'}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                    status === 'APPROVED' ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  3
                </span>
                <div className="flex-1">
                  <div className="font-semibold text-slate-800">Pengesahan &amp; E-Sign Kepala Sekolah</div>
                  <div className="text-[11px] text-slate-500">
                    {status === 'APPROVED'
                      ? `Sah & Terarsip oleh ${docMeta.principalApprovedBy || 'Kepala Sekolah'}`
                      : status === 'CURRICULUM_VERIFIED' || status === 'VERIFIED'
                        ? 'Menunggu E-Sign Kepala Sekolah'
                        : 'Menunggu tahap sebelumnya'}
                  </div>
                </div>
              </div>
            </div>

            {docMeta.reviewNote && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                <div className="font-bold">Catatan Revisi ({docMeta.reviewedBy || 'Reviewer'}):</div>
                <p className="mt-0.5">{docMeta.reviewNote}</p>
              </div>
            )}

            {/* Official PDF Downloads */}
            <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
              <button
                type="button"
                disabled={chapters.length === 0 || exportingPdf !== null}
                onClick={() => handleExportPdf('prota')}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-bold"
              >
                <Download className="w-3.5 h-3.5" />
                {exportingPdf === 'prota' ? 'Menyiapkan PDF...' : 'Unduh PDF PROTA (1 Tahun)'}
              </button>
              <button
                type="button"
                disabled={chapters.length === 0 || exportingPdf !== null}
                onClick={() => handleExportPdf('promes')}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-50 hover:bg-indigo-100 disabled:opacity-40 text-indigo-800 border border-indigo-200 text-xs font-bold"
              >
                <Download className="w-3.5 h-3.5" />
                {exportingPdf === 'promes'
                  ? 'Menyiapkan PDF...'
                  : `Unduh PDF PROMES (${promesSemester === 'ganjil' ? 'Ganjil' : 'Genap'})`}
              </button>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Dual-Tab PROTA (1 Year Editor) & PROMES (Month × Week Matrix) */}
        <div className="lg:col-span-8 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            {/* Top Bar with Sub-Tab Switcher */}
            <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-slate-900 text-base">
                  Roadmap Prota &amp; Promes — {selectedQuota?.subject} ({selectedQuota?.className})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Atur jumlah pertemuan tiap TP di Prota (1 Tahun) → otomatis terpetakan ke matriks bulan &amp; minggu Promes.
                </p>
              </div>

              <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setViewTab('prota')}
                  className={`px-3.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition-colors ${
                    viewTab === 'prota' ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ListChecks className="w-3.5 h-3.5" />
                  1. PROTA (1 Tahun)
                </button>
                <button
                  type="button"
                  onClick={() => setViewTab('promes')}
                  className={`px-3.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition-colors ${
                    viewTab === 'promes' ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                  2. PROMES (Matriks Minggu)
                </button>
              </div>
            </div>

            {loadingDoc ? (
              <div className="p-10 text-center text-sm text-slate-500">Memuat dokumen Prota &amp; Promes...</div>
            ) : viewTab === 'prota' ? (
              <div className="p-4 sm:p-5 space-y-5">
                {/* Lock Banner when Submitted / Verified / Approved */}
                {isLocked && (
                  <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Lock className="w-4 h-4 text-blue-600 shrink-0" />
                      <span>
                        <strong>{statusMeta.label}.</strong> Dokumen sedang terkunci agar tidak berubah selama proses pengesahan / arsip.
                      </span>
                    </div>
                    {status === 'SUBMITTED' && !frozen && !isReadOnly && (
                      <button
                        type="button"
                        onClick={() => handleSaveProta('DRAFT')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-blue-300 text-blue-800 font-bold hover:bg-blue-100"
                      >
                        <RotateCcw className="w-3 h-3" /> Tarik ke Draft
                      </button>
                    )}
                  </div>
                )}

                {/* AI 1-Year Roadmap Assistant */}
                {!isLocked && (
                  <div className="p-4 rounded-xl bg-gradient-to-r from-indigo-50 via-blue-50 to-slate-50 border border-indigo-200 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-indigo-950 text-xs sm:text-sm flex items-center gap-1.5">
                          <Sparkles className="w-4 h-4 text-indigo-600" />
                          Asisten AI Kurikulum — Susun Roadmap 1 Tahun Otomatis
                        </div>
                        <p className="text-[11px] text-indigo-800/80 mt-0.5">
                          Membagi CP {precisionData?.phaseInfo?.phase ? `Fase ${precisionData.phaseInfo.phase}` : ''} menjadi Bab &amp; TP Ganjil ({ganjilAlloc.availableMeetings} Pertemuan) + Genap ({genapAlloc.availableMeetings} Pertemuan) dalam bilangan bulat pertemuan.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={aiLoading}
                        onClick={handleAiSuggestAnnual}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold shadow-xs shrink-0"
                      >
                        {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                        {aiLoading
                          ? 'Menyusun 1 Tahun...'
                          : `Susun 1 Tahun (${ganjilAlloc.availableMeetings + genapAlloc.availableMeetings} Pert.)`}
                      </button>
                    </div>

                    <input
                      type="text"
                      value={aiNotes}
                      onChange={(e) => setAiNotes(e.target.value)}
                      placeholder="Opsional fokus tambahan guru (misal: tekankan studi kasus lokal, sisipkan 2 pertemuan proyek kokurikuler)..."
                      className="w-full text-xs border border-indigo-200 rounded-lg px-3 py-2 bg-white outline-none focus:ring-2 focus:ring-indigo-400"
                    />

                    {aiError && (
                      <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                        {aiError}
                      </div>
                    )}
                  </div>
                )}

                {/* Live CP Element Coverage Indicator (BSKAP 046/2025) */}
                {precisionData?.groundingPreview?.nationalCpMatched && cpCoverage.totalElements > 0 && (
                  <div
                    className={`p-3.5 rounded-xl border text-xs space-y-2 ${
                      cpCoverage.missingElements.length === 0
                        ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                        : 'bg-amber-50/80 border-amber-200 text-amber-950'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold flex items-center gap-1.5">
                        {cpCoverage.missingElements.length === 0 ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                        )}
                        Cakupan Elemen CP Resmi Fase {precisionData.phaseInfo.phase}: {cpCoverage.coveredElements.length}/{cpCoverage.totalElements} Elemen Tercakup
                      </span>
                      {cpCoverage.missingElements.length > 0 && (
                        <span className="text-[11px] font-semibold text-amber-800">
                          Klik "Susun 1 Tahun" ulang atau tambah Bab untuk melengkapi elemen yang belum masuk.
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(precisionData.groundingPreview.nationalCpElements || []).map((el) => {
                        const covered = cpCoverage.coveredElements.includes(el);
                        return (
                          <span
                            key={el}
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                              covered
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                : 'bg-amber-100 text-amber-900 border-amber-300'
                            }`}
                          >
                            {covered ? '✓' : '⚠'} {el}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Manual Add Chapter Form */}
                {!isLocked && (
                  <form
                    onSubmit={handleAddNewChapter}
                    className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs"
                  >
                    <div className="font-bold text-slate-700">Tambah Bab / TP Manual</div>
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <select
                        value={newBabSemester}
                        onChange={(e) => setNewBabSemester(e.target.value as ProtaSemesterKey)}
                        className="sm:col-span-3 border border-slate-300 rounded-lg px-2.5 py-2 bg-white font-semibold"
                      >
                        <option value="ganjil">Sem. Ganjil</option>
                        <option value="genap">Sem. Genap</option>
                      </select>
                      <input
                        type="text"
                        value={newBabTitle}
                        onChange={(e) => setNewBabTitle(e.target.value)}
                        placeholder="Judul Bab / Materi Pokok..."
                        className="sm:col-span-6 border border-slate-300 rounded-lg px-3 py-2 bg-white"
                      />
                      <div className="sm:col-span-3 flex gap-1.5">
                        <input
                          type="number"
                          min={1}
                          max={25}
                          value={newBabMeetings}
                          onChange={(e) => setNewBabMeetings(e.target.value)}
                          className="w-16 border border-slate-300 rounded-lg px-2 py-2 bg-white text-center font-bold"
                          title="Jumlah Pertemuan"
                        />
                        <button
                          type="submit"
                          className="flex-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg px-3 py-2 font-bold"
                        >
                          + Tambah
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={newBabTp}
                      onChange={(e) => setNewBabTp(e.target.value)}
                      placeholder="Rumusan Tujuan Pembelajaran (TP) awal — opsional, bisa diedit atau ditambah TP lagi setelah Bab masuk..."
                      className="w-full border border-slate-300 rounded-lg px-3 py-1.5 bg-white"
                    />
                  </form>
                )}

                {/* Ganjil & Genap Annual Roadmap Sections */}
                {renderSemesterSection(
                  'ganjil',
                  'SEMESTER GANJIL (Juli – Desember)',
                  'bg-blue-50/80 text-blue-950',
                  ganjilChapters,
                  ganjilAlloc
                )}

                {renderSemesterSection(
                  'genap',
                  'SEMESTER GENAP (Januari – Juni)',
                  'bg-emerald-50/80 text-emerald-950',
                  genapChapters,
                  genapAlloc
                )}

                {/* Save & Submit Footer */}
                {!isLocked && (
                  <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-slate-600">
                      Total 1 Tahun:{' '}
                      <strong>
                        {ganjilAlloc.totalPlannedMeetings + genapAlloc.totalPlannedMeetings} /{' '}
                        {ganjilAlloc.availableMeetings + genapAlloc.availableMeetings} Pertemuan
                      </strong>{' '}
                      ({ganjilAlloc.totalPlannedJP + genapAlloc.totalPlannedJP} JP)
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={saving || chapters.length === 0}
                        onClick={() => handleSaveProta('DRAFT')}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-800 text-xs font-bold border border-slate-300"
                      >
                        <Save className="w-4 h-4" />
                        {saving ? 'Menyimpan...' : 'Simpan Draft'}
                      </button>
                      <button
                        type="button"
                        disabled={saving || chapters.length === 0}
                        onClick={() => handleSaveProta('SUBMITTED')}
                        className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-bold shadow-xs"
                      >
                        <Send className="w-4 h-4" />
                        Ajukan Verifikasi ke Kurikulum
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* SUB-TAB 2: PROMES — AUTO-DERIVED ROADMAP + MONTH × WEEK MATRIX */
              <div className="p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => setPromesSemester('ganjil')}
                      className={`px-3 py-1.5 rounded-lg ${
                        promesSemester === 'ganjil' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Semester Ganjil ({ganjilAlloc.totalPlannedMeetings}/{ganjilAlloc.availableMeetings} Pert.)
                    </button>
                    <button
                      type="button"
                      onClick={() => setPromesSemester('genap')}
                      className={`px-3 py-1.5 rounded-lg ${
                        promesSemester === 'genap' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Semester Genap ({genapAlloc.totalPlannedMeetings}/{genapAlloc.availableMeetings} Pert.)
                    </button>
                  </div>

                  <div className="flex items-center gap-3 text-[11px] text-slate-600">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-3.5 h-3.5 rounded bg-blue-600 inline-block" /> KBM Efektif
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-3.5 h-3.5 rounded bg-amber-100 border border-amber-300 text-amber-800 font-bold text-[9px] inline-flex items-center justify-center">
                        L
                      </span>{' '}
                      Libur / Ujian Kalender
                    </span>
                  </div>
                </div>

                {activePromesAlloc.rows.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-300">
                    Belum ada Bab &amp; TP pada Semester {promesSemester === 'ganjil' ? 'Ganjil' : 'Genap'}. Buka tab{' '}
                    <strong>1. PROTA (1 Tahun)</strong> untuk menyusun materi terlebih dahulu.
                  </div>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-[11px] border-collapse">
                      <thead>
                        <tr className="bg-slate-900 text-white">
                          <th rowSpan={2} className="border border-slate-700 px-2 py-2 text-center w-8">
                            No
                          </th>
                          <th rowSpan={2} className="border border-slate-700 px-2.5 py-2 text-left min-w-[230px]">
                            Bab, Tujuan Pembelajaran (TP) &amp; Urutan Pertemuan
                          </th>
                          <th rowSpan={2} className="border border-slate-700 px-2 py-2 text-center w-12">
                            Pert.
                          </th>
                          <th rowSpan={2} className="border border-slate-700 px-2 py-2 text-center w-11">
                            JP
                          </th>
                          {activePromesAlloc.months.map((m) => (
                            <th
                              key={m.month}
                              colSpan={5}
                              className="border border-slate-700 px-1 py-1 text-center font-bold uppercase text-[10px]"
                            >
                              {m.shortLabel}
                            </th>
                          ))}
                        </tr>
                        <tr className="bg-slate-800 text-slate-200">
                          {activePromesAlloc.months.map((m) =>
                            [1, 2, 3, 4, 5].map((w) => (
                              <th key={`${m.month}-${w}`} className="border border-slate-700 px-1 py-0.5 text-center text-[9px] w-5">
                                {w}
                              </th>
                            ))
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {activePromesAlloc.rows.map((row, idx) => (
                          <tr key={row.tpId} className="hover:bg-slate-50">
                            <td className="border border-slate-200 px-2 py-2 text-center font-semibold text-slate-500">
                              {idx + 1}
                            </td>
                            <td className="border border-slate-200 px-2.5 py-2 align-top">
                              <div className="font-bold text-slate-900">{row.chapterTitle}</div>
                              <div className="text-slate-700 mt-0.5">
                                <span className="font-mono font-bold text-indigo-700">{row.tpCode}:</span>{' '}
                                {row.tpDescription}
                              </div>
                              <div className="text-[10px] font-semibold text-blue-700 mt-1">
                                Pertemuan {row.startMeeting}
                                {row.endMeeting > row.startMeeting ? `–${row.endMeeting}` : ''} • {row.dateRangeLabel}
                              </div>
                            </td>
                            <td className="border border-slate-200 px-2 py-2 text-center font-extrabold text-slate-900">
                              {row.meetings}
                            </td>
                            <td className="border border-slate-200 px-2 py-2 text-center font-bold text-blue-700">
                              {row.jp}
                            </td>
                            {activePromesAlloc.months.map((m) =>
                              [1, 2, 3, 4, 5].map((w) => {
                                const wk = `${m.month}-${w}`;
                                const cnt = row.monthWeekCounts[wk] || 0;
                                const blockedNotes = activePromesAlloc.blockedCells[wk];
                                if (cnt > 0) {
                                  return (
                                    <td
                                      key={wk}
                                      className="border border-slate-200 bg-blue-600 text-white text-center font-bold"
                                      title={`${row.tpCode} — ${cnt} pertemuan di ${m.fullLabel} Minggu ke-${w}`}
                                    >
                                      {cnt > 1 ? cnt : '✓'}
                                    </td>
                                  );
                                }
                                if (blockedNotes?.length) {
                                  return (
                                    <td
                                      key={wk}
                                      className="border border-slate-200 bg-amber-100 text-amber-800 text-center font-bold text-[9px]"
                                      title={`Libur/Ujian (${m.fullLabel} Mgg ${w}): ${blockedNotes.join(', ')}`}
                                    >
                                      L
                                    </td>
                                  );
                                }
                                return <td key={wk} className="border border-slate-200 bg-white" />;
                              })
                            )}
                          </tr>
                        ))}
                        <tr className="bg-slate-100 font-bold text-slate-900">
                          <td colSpan={2} className="border border-slate-300 px-3 py-2 text-right">
                            TOTAL SEMESTER {promesSemester === 'ganjil' ? 'GANJIL' : 'GENAP'}
                          </td>
                          <td className="border border-slate-300 px-2 py-2 text-center">
                            {activePromesAlloc.totalPlannedMeetings}
                          </td>
                          <td className="border border-slate-300 px-2 py-2 text-center text-blue-700">
                            {activePromesAlloc.totalPlannedJP}
                          </td>
                          <td colSpan={30} className="border border-slate-300 px-3 py-2 text-[11px] font-medium text-slate-600">
                            Kuota Kalender Riil: {activePromesAlloc.availableMeetings} Pertemuan ({activePromesAlloc.availableJP} JP)
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
