import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  Grid,
  Lock,
  Maximize2,
  Minimize2,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import ScienceRichText from '../shared/ScienceRichText';
import {
  CBT_QUESTION_TYPE_META,
  type CbtActiveAttemptPayload,
  type CbtCandidateMe,
  type CbtRunnerQuestion,
  type CbtStudentAnswerValue,
} from '../../domains/cbt/cbtTypes';
import {
  clearOfflineAttemptAnswers,
  computeRemainingTimeState,
  formatCountdownClock,
  isStudentAnswerNonEmpty,
  readOfflineAttemptAnswers,
  writeOfflineAttemptAnswers,
  type CbtOfflineAnswerEntry,
} from '../../domains/cbt/cbtRuntimeUtils';

interface CbtStudentExamRunnerProps {
  schoolName: string;
  candidate: CbtCandidateMe;
  initialAttempt: CbtActiveAttemptPayload;
  onExitToPortal: () => void;
  onReloadAttempt: (sessionId: string, deviceSessionToken: string) => Promise<CbtActiveAttemptPayload | null>;
}

const OPTION_DISPLAY_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

export default function CbtStudentExamRunner({
  schoolName,
  candidate,
  initialAttempt,
  onExitToPortal,
  onReloadAttempt,
}: CbtStudentExamRunnerProps) {
  const [attempt, setAttempt] = useState<CbtActiveAttemptPayload>(initialAttempt);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [fontScale, setFontScale] = useState<'sm' | 'md' | 'lg'>('md');
  const [showNavDrawer, setShowNavDrawer] = useState(false);
  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Merge server saved answers with any newer local offline draft (0ms recovery!)
  const [answersMap, setAnswersMap] = useState<Record<string, CbtOfflineAnswerEntry>>(() => {
    const merged: Record<string, CbtOfflineAnswerEntry> = {};
    for (const [qId, saved] of Object.entries(initialAttempt.savedAnswers || {})) {
      merged[qId] = {
        answer: saved.answer || {},
        isDoubtful: Boolean(saved.isDoubtful),
        updatedAt: saved.updatedAt || 0,
        dirty: false,
      };
    }
    const localDrafts = readOfflineAttemptAnswers(initialAttempt.attemptId);
    for (const [qId, loc] of Object.entries(localDrafts)) {
      if (!merged[qId] || (loc.updatedAt || 0) >= (merged[qId].updatedAt || 0)) {
        merged[qId] = { ...loc, dirty: true };
      }
    }
    return merged;
  });

  const answersRef = useRef<Record<string, CbtOfflineAnswerEntry>>(answersMap);
  answersRef.current = answersMap;

  const attemptRef = useRef(attempt);
  attemptRef.current = attempt;

  // Clock skew adjustment so timer is anchored to server clock
  const clockOffsetRef = useRef<number>((initialAttempt.serverNow || Date.now()) - Date.now());
  const [nowMs, setNowMs] = useState<number>(() => Date.now() + clockOffsetRef.current);

  // Connection & sync status
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [syncState, setSyncState] = useState<'idle' | 'syncing' | 'saved' | 'offline' | 'error'>('saved');
  const [lastSavedAt, setLastSavedAt] = useState<number>(Date.now());
  const [deviceKickedMsg, setDeviceKickedMsg] = useState<string | null>(null);

  // Submit modal & state
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [autoSubmittingExpired, setAutoSubmittingExpired] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [finishedInfo, setFinishedInfo] = useState<{
    status: 'SUBMITTED' | 'FORCE_SUBMITTED';
    finalScore: number | null;
    answeredCount: number;
    totalQuestions: number;
    hasPendingEssay?: boolean;
  } | null>(() => {
    if (initialAttempt.status === 'SUBMITTED' || initialAttempt.status === 'FORCE_SUBMITTED') {
      return {
        status: initialAttempt.status,
        finalScore: initialAttempt.finalScore,
        answeredCount: initialAttempt.answeredCount,
        totalQuestions: initialAttempt.totalQuestions,
      };
    }
    return null;
  });

  const lastViolationTsRef = useRef<number>(0);
  // Spread periodic sync across 20-30s per student so 150+ devices do not burst MySQL simultaneously
  const activeSyncIntervalRef = useRef<number>(20000 + Math.floor(Math.random() * 10000));
  const autoSubmitTimerRef = useRef<number | null>(null);

  const isActiveRunning = !finishedInfo && !attempt.isLocked && attempt.status === 'IN_PROGRESS';

  // Persist localStorage instantly on every answer change (0ms local safety net)
  const updateQuestionAnswer = (
    questionId: string,
    updater: (prev: CbtOfflineAnswerEntry) => CbtOfflineAnswerEntry
  ) => {
    if (!isActiveRunning || autoSubmittingExpired || expiredTriggeredRef.current || submitting) return;
    setAnswersMap((prev) => {
      const existing: CbtOfflineAnswerEntry = prev[questionId] || {
        answer: {},
        isDoubtful: false,
        updatedAt: Date.now(),
        dirty: true,
      };
      const nextEntry = { ...updater(existing), updatedAt: Date.now(), dirty: true };
      const nextMap = { ...prev, [questionId]: nextEntry };
      writeOfflineAttemptAnswers(attempt.attemptId, nextMap);
      return nextMap;
    });
  };

  // Batch sync dirty answers + heartbeat to server
  const syncWithServer = useCallback(
    async (forceAll = false) => {
      const cur = attemptRef.current;
      if (!cur || finishedInfo) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setIsOnline(false);
        setSyncState('offline');
        return;
      }

      const currentAnswers: Record<string, CbtOfflineAnswerEntry> = answersRef.current;
      const dirtyEntries = (Object.entries(currentAnswers) as Array<[string, CbtOfflineAnswerEntry]>)
        .filter(([, v]) => forceAll || v.dirty)
        .map(([questionId, v]) => ({
          questionId,
          answer: v.answer,
          isDoubtful: v.isDoubtful,
          updatedAt: v.updatedAt,
        }));

      setSyncState('syncing');
      try {
        const res = await fetch('/api/cbt/runtime/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            attemptId: cur.attemptId,
            deviceSessionToken: cur.deviceSessionToken,
            answers: dirtyEntries,
          }),
        });
        const json = await res.json().catch(() => null);

        if (res.status === 409 && json?.code === 'DEVICE_LOCKED') {
          setDeviceKickedMsg(json.error || 'Sesi perangkat Anda telah digantikan atau di-reset.');
          return;
        }

        if (!res.ok || !json?.success) {
          setSyncState('error');
          return;
        }

        setIsOnline(true);
        if (json.serverNow) {
          clockOffsetRef.current = Number(json.serverNow) - Date.now();
        }

        // Clear dirty flags for synced items
        if (dirtyEntries.length > 0 && !json.isLocked) {
          const syncedTimestamps = new Map(dirtyEntries.map((d) => [d.questionId, d.updatedAt]));
          setAnswersMap((prev) => {
            const next = { ...prev };
            for (const [qId, ts] of syncedTimestamps.entries()) {
              if (next[qId] && next[qId].updatedAt <= ts) {
                next[qId] = { ...next[qId], dirty: false };
              }
            }
            writeOfflineAttemptAnswers(cur.attemptId, next);
            return next;
          });
        }

        setLastSavedAt(Date.now());
        setSyncState('saved');

        // Did server auto-submit or proctor force-submit?
        if (json.autoSubmitted || json.submitted || json.status === 'SUBMITTED' || json.status === 'FORCE_SUBMITTED') {
          clearOfflineAttemptAnswers(cur.attemptId);
          setFinishedInfo({
            status: json.status === 'FORCE_SUBMITTED' ? 'FORCE_SUBMITTED' : 'SUBMITTED',
            finalScore: json.finalScore ?? null,
            answeredCount: Number(json.answeredCount ?? cur.answeredCount),
            totalQuestions: cur.totalQuestions,
          });
          return;
        }

        // If previously LOCKED and Proctor just clicked UNLOCK -> reload full questions immediately!
        if (cur.isLocked && !json.isLocked && json.status === 'IN_PROGRESS') {
          const fresh = await onReloadAttempt(cur.sessionId, cur.deviceSessionToken);
          if (fresh) {
            setAttempt(fresh);
            return;
          }
        }

        setAttempt((prev) => ({
          ...prev,
          status: json.status || prev.status,
          isLocked: Boolean(json.isLocked),
          lockReason: json.lockReason ?? prev.lockReason,
          extraMinutes: Number(json.extraMinutes ?? prev.extraMinutes),
          tabViolations: Number(json.tabViolations ?? prev.tabViolations),
          unlockCount: Number(json.unlockCount ?? prev.unlockCount),
          answeredCount: Number(json.answeredCount ?? prev.answeredCount),
        }));
      } catch {
        setSyncState('offline');
      }
    },
    [finishedInfo, onReloadAttempt]
  );

  // 1-second timer tick
  useEffect(() => {
    if (finishedInfo) return;
    const t = window.setInterval(() => {
      setNowMs(Date.now() + clockOffsetRef.current);
    }, 1000);
    return () => window.clearInterval(t);
  }, [finishedInfo]);

  // Periodic batch auto-save (jittered 20-30s while active; fast 4s while locked to detect Proctor unlock instantly!)
  useEffect(() => {
    if (finishedInfo || deviceKickedMsg || autoSubmittingExpired) return;
    const intervalMs = attempt.isLocked ? 4000 : activeSyncIntervalRef.current;
    const t = window.setInterval(() => {
      void syncWithServer(false);
    }, intervalMs);
    return () => window.clearInterval(t);
  }, [attempt.isLocked, autoSubmittingExpired, finishedInfo, deviceKickedMsg, syncWithServer]);

  // Online / Offline listeners for instant flush when Wi-Fi recovers
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void syncWithServer(false);
    };
    const handleOffline = () => {
      setIsOnline(false);
      setSyncState('offline');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [syncWithServer]);

  // Hard Proctoring: Tab Switch / Window Blur / Anti-Copy listeners
  const reportViolation = useCallback(async (reason: string) => {
    const cur = attemptRef.current;
    if (!cur || cur.isLocked || cur.status !== 'IN_PROGRESS') return;
    const now = Date.now();
    // Debounce 2.5s so simultaneous blur + visibilitychange counts as 1 event
    if (now - lastViolationTsRef.current < 2500) return;
    lastViolationTsRef.current = now;

    try {
      const res = await fetch('/api/cbt/runtime/violation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          attemptId: cur.attemptId,
          deviceSessionToken: cur.deviceSessionToken,
          reason,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) return;

      if (json.status === 'FORCE_SUBMITTED' || json.decision === 'FORCE_SUBMIT') {
        clearOfflineAttemptAnswers(cur.attemptId);
        setFinishedInfo({
          status: 'FORCE_SUBMITTED',
          finalScore: json.finalScore ?? null,
          answeredCount: cur.answeredCount,
          totalQuestions: cur.totalQuestions,
        });
        return;
      }

      setAttempt((prev) => ({
        ...prev,
        status: json.status || prev.status,
        isLocked: Boolean(json.isLocked),
        lockReason: json.lockReason || reason,
        tabViolations: Number(json.tabViolations ?? prev.tabViolations + 1),
        // Hide questions immediately when locked!
        questions: json.isLocked ? [] : prev.questions,
      }));
    } catch {
      // ignore if offline during blur
    }
  }, []);

  useEffect(() => {
    if (!isActiveRunning) return;

    const onVisibility = () => {
      if (document.hidden) {
        void reportViolation('Berpindah tab atau meminimalkan jendela browser ujian');
      }
    };
    const onBlur = () => {
      void reportViolation('Jendela ujian kehilangan fokus (membuka aplikasi lain / split-screen)');
    };
    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && ['c', 'x', 'u', 'p', 's'].includes(k)) {
        const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
        // Allow copy/paste only inside essay/short textboxes if needed? No — block copy/print globally!
        if (k === 'p' || k === 'u' || k === 's' || (tag !== 'textarea' && tag !== 'input')) {
          e.preventDefault();
        }
      }
    };
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    document.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('fullscreenchange', onFsChange);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, [isActiveRunning, reportViolation]);

  const timeState = useMemo(
    () =>
      computeRemainingTimeState({
        startedAt: attempt.startedAt,
        durationMinutes: attempt.durationMinutes,
        extraMinutes: attempt.extraMinutes,
        minMinutesBeforeFinish: attempt.minMinutesBeforeFinish,
        scheduleEndAt: attempt.scheduleEndAt ?? null,
        nowMs,
      }),
    [
      attempt.startedAt,
      attempt.durationMinutes,
      attempt.extraMinutes,
      attempt.minMinutesBeforeFinish,
      attempt.scheduleEndAt,
      nowMs,
    ]
  );

  // Trigger automatic server submit when countdown hits 00:00 (freeze inputs immediately + 0-4s random jitter to avoid submit thundering herd)
  const expiredTriggeredRef = useRef(false);
  useEffect(() => {
    return () => {
      if (autoSubmitTimerRef.current !== null) {
        window.clearTimeout(autoSubmitTimerRef.current);
        autoSubmitTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (isActiveRunning && timeState.isExpired && !expiredTriggeredRef.current) {
      expiredTriggeredRef.current = true;
      setAutoSubmittingExpired(true);
      const jitterMs = Math.floor(Math.random() * 4000);
      autoSubmitTimerRef.current = window.setTimeout(() => {
        autoSubmitTimerRef.current = null;
        void handleConfirmSubmit();
      }, jitterMs);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActiveRunning, timeState.isExpired]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // ignore on browsers without fullscreen API
    }
  };

  const handleConfirmSubmit = async () => {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const allAnswers = (Object.entries(answersRef.current) as Array<[string, CbtOfflineAnswerEntry]>).map(
        ([questionId, v]) => ({
          questionId,
          answer: v.answer,
          isDoubtful: v.isDoubtful,
          updatedAt: v.updatedAt,
        })
      );
      const res = await fetch('/api/cbt/runtime/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          attemptId: attempt.attemptId,
          deviceSessionToken: attempt.deviceSessionToken,
          answers: allAnswers,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setSubmitError(json?.error || 'Gagal mengumpulkan ujian. Pastikan koneksi internet aktif.');
        return;
      }
      clearOfflineAttemptAnswers(attempt.attemptId);
      setShowSubmitModal(false);
      setFinishedInfo({
        status: json.status === 'FORCE_SUBMITTED' ? 'FORCE_SUBMITTED' : 'SUBMITTED',
        finalScore: json.finalScore ?? null,
        answeredCount: Number(json.answeredCount ?? 0),
        totalQuestions: Number(json.totalQuestions ?? attempt.totalQuestions),
        hasPendingEssay: Boolean(json.hasPendingEssay),
      });
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      }
    } catch {
      setSubmitError('Koneksi terputus saat mengumpulkan ujian. Jawaban tetap aman di HP Anda — coba klik Kumpulkan lagi saat sinyal kembali.');
    } finally {
      setSubmitting(false);
    }
  };

  const questionStats = useMemo(() => {
    let answered = 0;
    let doubtful = 0;
    let dirtyCount = 0;
    for (const q of attempt.questions) {
      const entry = answersMap[q.questionId];
      if (entry?.dirty) dirtyCount += 1;
      if (entry?.isDoubtful) doubtful += 1;
      if (isStudentAnswerNonEmpty(q.questionType, entry?.answer)) answered += 1;
    }
    return {
      total: attempt.questions.length,
      answered,
      doubtful,
      unanswered: Math.max(0, attempt.questions.length - answered),
      dirtyCount,
    };
  }, [attempt.questions, answersMap]);

  // =========================================================================
  // SCREEN A: SINGLE-DEVICE LOCK KICKED SCREEN
  // =========================================================================
  if (deviceKickedMsg) {
    return (
      <div className="min-h-screen bg-[#141415] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl p-7 shadow-[0_8px_24px_rgba(0,0,0,0.2)] border border-neutral-900/[0.08] text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-amber-50 border border-amber-200/80 text-amber-700 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" strokeWidth={1.5} />
          </div>
          <h2 className="text-lg font-semibold text-neutral-900">Sesi perangkat terputus</h2>
          <p className="text-xs sm:text-sm text-neutral-600 leading-relaxed">{deviceKickedMsg}</p>
          <button
            type="button"
            onClick={onExitToPortal}
            className="w-full py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium transition-colors duration-150"
          >
            Kembali ke portal ujian
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // SCREEN B: FINISHED / SUBMITTED RECEIPT
  // =========================================================================
  if (finishedInfo) {
    return (
      <div className="min-h-screen bg-[#141415] flex items-center justify-center p-4">
        <div className="max-w-lg w-full bg-white rounded-2xl shadow-[0_8px_24px_rgba(0,0,0,0.2)] overflow-hidden border border-neutral-900/[0.08]">
          <div
            className={`p-6 text-white text-center ${
              finishedInfo.status === 'FORCE_SUBMITTED'
                ? 'bg-red-700'
                : 'bg-emerald-700'
            }`}
          >
            <CheckCircle2 className="w-10 h-10 mx-auto mb-2 opacity-95" strokeWidth={1.5} />
            <h2 className="text-lg sm:text-xl font-semibold">
              {finishedInfo.status === 'FORCE_SUBMITTED'
                ? 'Ujian diakhiri otomatis / proktor'
                : 'Ujian selesai dan jawaban terkumpul'}
            </h2>
            <p className="text-xs opacity-90 mt-1">
              {schoolName} · {attempt.sessionTitle}
            </p>
          </div>
          <div className="p-6 space-y-4">
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-900/[0.08]">
                <div className="text-xs text-neutral-500">Peserta</div>
                <div className="font-semibold text-neutral-900 mt-0.5">{candidate.studentName}</div>
                <div className="font-mono tabular-nums text-neutral-500 mt-0.5">{candidate.participantNumber}</div>
              </div>
              <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-900/[0.08]">
                <div className="text-xs text-neutral-500">Paket dan terjawab</div>
                <div className="font-semibold text-blue-700 mt-0.5">{attempt.packageTitle}</div>
                <div className="font-mono tabular-nums text-neutral-600 mt-0.5">
                  {finishedInfo.answeredCount} / {finishedInfo.totalQuestions} soal dijawab
                </div>
              </div>
            </div>

            {attempt.showScoreAfterSubmit && finishedInfo.finalScore !== null ? (
              <div className="p-5 rounded-xl bg-emerald-50/70 border border-emerald-200/80 text-center">
                <div className="text-xs font-medium text-emerald-800">
                  Skor sementara (otomatis)
                </div>
                <div className="font-mono tabular-nums text-4xl font-medium text-emerald-900 mt-1">
                  {finishedInfo.finalScore.toFixed(2)}
                </div>
                {finishedInfo.hasPendingEssay && (
                  <p className="text-xs text-emerald-800 mt-1.5">
                    Soal esai/uraian menunggu koreksi guru mata pelajaran.
                  </p>
                )}
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-900/[0.08] text-xs text-neutral-700 text-center leading-relaxed">
                Seluruh jawaban Anda telah tersimpan aman di server sekolah. Nilai resmi akan diumumkan sesuai jadwal Kurikulum.
              </div>
            )}

            <button
              type="button"
              onClick={onExitToPortal}
              className="w-full py-2.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white text-sm font-medium transition-colors duration-150"
            >
              Kembali ke portal ujian
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // SCREEN C: HARD PROCTORING AUTO-LOCK SCREEN (QUESTIONS HIDDEN!)
  // High-contrast operational safety screen preserved intentionally.
  // =========================================================================
  if (attempt.isLocked || attempt.status === 'LOCKED') {
    return (
      <div className="min-h-screen bg-[#141415] flex items-center justify-center p-4">
        <div className="max-w-lg w-full bg-white rounded-2xl shadow-[0_8px_24px_rgba(0,0,0,0.25)] border-2 border-red-600 overflow-hidden">
          <div className="bg-red-700 text-white p-6 text-center space-y-2">
            <div className="w-12 h-12 rounded-xl bg-white/15 flex items-center justify-center mx-auto">
              <Lock className="w-6 h-6" strokeWidth={1.5} />
            </div>
            <h2 className="text-lg sm:text-xl font-semibold">Lembar ujian terkunci otomatis</h2>
            <p className="text-xs text-red-100">
              Pelanggaran tercatat:{' '}
              <strong className="font-mono tabular-nums">{attempt.tabViolations}</strong> dari batas maksimal{' '}
              <strong className="font-mono tabular-nums">{attempt.maxTotalViolations}</strong>
            </p>
          </div>
          <div className="p-6 space-y-4 text-center">
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200/90 text-xs text-red-900 font-medium">
              Alasan: {attempt.lockReason || 'Terdeteksi berpindah tab atau keluar dari layar ujian.'}
            </div>
            <p className="text-xs text-neutral-600 leading-relaxed">
              Tetap duduk tenang di meja Anda. Angkat tangan dan minta <strong className="font-medium text-neutral-900">Pengawas Ruang</strong> menekan
              tombol <strong className="font-medium text-neutral-900">Buka Kunci</strong> untuk peserta{' '}
              <strong className="font-mono tabular-nums text-neutral-900">{candidate.participantNumber}</strong> ({candidate.studentName}).
              Layar ini akan terbuka kembali secara otomatis begitu Pengawas membuka kunci.
            </p>
            <div className="flex items-center justify-center gap-2 text-xs font-medium text-blue-800 bg-blue-50 border border-blue-200/80 rounded-lg py-2.5 px-4">
              <RefreshCw className="w-4 h-4 animate-spin" strokeWidth={1.5} />
              <span>Menunggu pembukaan kunci dari Ruang Proktor...</span>
            </div>
            <button
              type="button"
              onClick={() => void syncWithServer(false)}
              className="px-4 py-2 rounded-lg border border-neutral-300 hover:bg-neutral-50 text-xs font-medium text-neutral-700 transition-colors duration-150"
            >
              Periksa status kunci sekarang
            </button>
          </div>
        </div>
      </div>
    );
  }

  const currentQuestion: CbtRunnerQuestion | undefined = attempt.questions[currentIdx];
  const currentEntry = currentQuestion ? answersMap[currentQuestion.questionId] : undefined;
  const currentAnswer: CbtStudentAnswerValue = currentEntry?.answer || {};
  const textSizeClass =
    fontScale === 'sm' ? 'text-xs' : fontScale === 'lg' ? 'text-base leading-relaxed' : 'text-sm leading-relaxed';

  const renderOrderedOptions = (q: CbtRunnerQuestion) => {
    const rawOpts = q.content.options || [];
    const order = q.optionOrder && q.optionOrder.length > 0 ? q.optionOrder : rawOpts.map((o) => o.id);
    const byId = new Map(rawOpts.map((o) => [o.id, o]));
    return order.map((id) => byId.get(id)).filter(Boolean) as NonNullable<CbtRunnerQuestion['content']['options']>;
  };

  const renderOrderedStatements = (q: CbtRunnerQuestion) => {
    const rawSt = q.content.statements || [];
    const order = q.statementOrder && q.statementOrder.length > 0 ? q.statementOrder : rawSt.map((s) => s.id);
    const byId = new Map(rawSt.map((s) => [s.id, s]));
    return order.map((id) => byId.get(id)).filter(Boolean) as NonNullable<CbtRunnerQuestion['content']['statements']>;
  };

  const renderOrderedResponses = (q: CbtRunnerQuestion) => {
    const rawResp = q.content.responses || [];
    const order = q.responseOrder && q.responseOrder.length > 0 ? q.responseOrder : rawResp.map((r) => r.id);
    const byId = new Map(rawResp.map((r) => [r.id, r]));
    return order.map((id) => byId.get(id)).filter(Boolean) as NonNullable<CbtRunnerQuestion['content']['responses']>;
  };

  return (
    <div className="min-h-screen bg-[#fafafa] flex flex-col select-none">
      {/* =================================================================
          TOP STICKY ANBK HEADER BAR
         ================================================================= */}
      <header className="sticky top-0 z-30 bg-[#141415] text-[#ededed] border-b border-white/[0.08]">
        <div className="max-w-7xl mx-auto px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-blue-700 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-[18px] h-[18px] text-white" strokeWidth={1.5} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs sm:text-sm font-semibold truncate text-[#ededed]">{attempt.sessionTitle}</span>
                <span className="px-2 py-0.5 rounded-md bg-white/[0.08] border border-white/[0.12] text-xs font-mono font-medium shrink-0 text-[#ededed]">
                  {attempt.packageTitle}
                </span>
              </div>
              <div className="text-xs text-[#a1a1a6] truncate">
                {candidate.studentName} · <span className="font-mono tabular-nums">{candidate.participantNumber}</span>
              </div>
            </div>
          </div>

          {/* Center Countdown Clock */}
          <div
            title={
              attempt.startTime && attempt.endTime
                ? `Jadwal Resmi: ${attempt.startTime}–${attempt.endTime} WIB`
                : 'Sisa Waktu Ujian'
            }
            className={`px-3.5 py-1.5 rounded-lg border font-mono tabular-nums font-medium text-sm sm:text-base flex items-center gap-2 ${
              timeState.remainingSeconds <= 180
                ? 'bg-red-950/80 border-red-500/80 text-red-200'
                : timeState.remainingSeconds <= 600
                  ? 'bg-amber-950/70 border-amber-500/60 text-amber-200'
                  : 'bg-[#19191b] border-white/[0.12] text-[#4cc38a]'
            }`}
          >
            <Clock className="w-4 h-4 shrink-0" strokeWidth={1.5} />
            <span>{formatCountdownClock(timeState.remainingSeconds)}</span>
            {attempt.extraMinutes > 0 && (
              <span className="text-xs bg-emerald-500/20 text-emerald-200 px-1.5 py-0.5 rounded">
                +{attempt.extraMinutes}m
              </span>
            )}
          </div>

          {/* Right Controls: Sync Pill, Font Size, Fullscreen, Mobile Nav */}
          <div className="flex items-center gap-1.5">
            <div
              className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border ${
                !isOnline || syncState === 'offline'
                  ? 'bg-amber-500/15 border-amber-400/50 text-amber-200'
                  : syncState === 'syncing'
                    ? 'bg-blue-500/15 border-blue-400/50 text-blue-200'
                    : 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
              }`}
              title={`Terakhir tersinkron: ${new Date(lastSavedAt).toLocaleTimeString('id-ID')}`}
            >
              {!isOnline || syncState === 'offline' ? (
                <>
                  <WifiOff className="w-3.5 h-3.5" strokeWidth={1.5} />
                  <span>Offline ({questionStats.dirtyCount} lokal)</span>
                </>
              ) : syncState === 'syncing' ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} />
                  <span>Menyimpan...</span>
                </>
              ) : (
                <>
                  <Wifi className="w-3.5 h-3.5" strokeWidth={1.5} />
                  <span>Tersimpan</span>
                </>
              )}
            </div>

            <div className="hidden md:flex items-center bg-[#19191b] rounded-lg border border-white/[0.1] p-0.5 text-xs font-medium">
              {(['sm', 'md', 'lg'] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setFontScale(sz)}
                  className={`px-2 py-1 rounded-md transition-colors duration-150 ${
                    fontScale === sz ? 'bg-blue-700 text-white' : 'text-[#a1a1a6] hover:text-white'
                  }`}
                >
                  {sz === 'sm' ? 'A-' : sz === 'md' ? 'A' : 'A+'}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              className="p-2 rounded-lg bg-[#19191b] hover:bg-[#232325] border border-white/[0.1] text-[#ededed] transition-colors duration-150"
              title="Layar Penuh"
              aria-label="Layar penuh"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" strokeWidth={1.5} /> : <Maximize2 className="w-4 h-4" strokeWidth={1.5} />}
            </button>

            <button
              type="button"
              onClick={() => setShowNavDrawer(true)}
              className="lg:hidden inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-xs font-mono tabular-nums font-medium"
            >
              <Grid className="w-4 h-4" strokeWidth={1.5} />
              <span>
                {questionStats.answered}/{questionStats.total}
              </span>
            </button>
          </div>
        </div>
      </header>

      {autoSubmittingExpired && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2.5">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
            <div className="flex items-center gap-2 font-medium">
              <RefreshCw className={`w-4 h-4 shrink-0 text-amber-700 ${submitError ? '' : 'animate-spin'}`} strokeWidth={1.5} />
              <span>
                {submitError
                  ? submitError
                  : 'Waktu ujian telah habis. Jawaban dikunci dan sedang dikirim ke server secara otomatis...'}
              </span>
            </div>
            {submitError && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleConfirmSubmit()}
                className="px-3 py-1 rounded-md bg-amber-700 hover:bg-amber-800 disabled:opacity-60 text-white font-medium transition-colors"
              >
                {submitting ? 'Mengirim...' : 'Kirim Ulang Sekarang'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* =================================================================
          MAIN 2-COLUMN EXAM WORKSPACE
         ================================================================= */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-5 py-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT: QUESTION CANVAS (8 cols) */}
        <section className="lg:col-span-8 xl:col-span-9 bg-white rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.04)] border border-neutral-900/[0.08] overflow-hidden flex flex-col">
          {currentQuestion ? (
            <>
              {/* Question Header */}
              <div className="px-5 py-3.5 bg-neutral-50/80 border-b border-neutral-900/[0.06] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono tabular-nums px-2.5 py-1 rounded-md bg-blue-700 text-white text-xs font-medium">
                    Soal {currentQuestion.displayNumber}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md text-xs font-medium border ${
                      CBT_QUESTION_TYPE_META[currentQuestion.questionType].badgeClass
                    }`}
                  >
                    {CBT_QUESTION_TYPE_META[currentQuestion.questionType].label}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-xs text-neutral-500 font-mono tabular-nums">
                  <span>Bobot {currentQuestion.weight} pt</span>
                  {attempt.tabViolations > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-red-50 text-red-700 border border-red-200/80 font-medium">
                      Peringatan {attempt.tabViolations}/{attempt.maxTotalViolations}
                    </span>
                  )}
                </div>
              </div>

              {/* Question Body */}
              <div className={`p-5 sm:p-6 space-y-5 ${textSizeClass}`}>
                {/* Optional AKM Stimulus Box */}
                {(currentQuestion.content.stimulusText ||
                  (currentQuestion.content.stimulusImages && currentQuestion.content.stimulusImages.length > 0) ||
                  currentQuestion.content.stimulusTable) && (
                  <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-900/[0.08] space-y-3">
                    {currentQuestion.content.stimulusTitle && (
                      <div className="font-semibold text-neutral-900">
                        {currentQuestion.content.stimulusTitle}
                      </div>
                    )}
                    {currentQuestion.content.stimulusText && (
                      <div className="text-slate-800 whitespace-pre-line">
                        <ScienceRichText text={currentQuestion.content.stimulusText} />
                      </div>
                    )}
                    {currentQuestion.content.stimulusImages &&
                      currentQuestion.content.stimulusImages.length > 0 && (
                        <div className="flex flex-wrap gap-3">
                          {currentQuestion.content.stimulusImages.map((src, i) => (
                            <img
                              key={i}
                              src={src}
                              alt={`Stimulus ${i + 1}`}
                              onClick={() => setZoomImageUrl(src)}
                              className="max-h-64 rounded-xl border border-slate-200 bg-white cursor-zoom-in shadow-2xs"
                            />
                          ))}
                        </div>
                      )}
                    {currentQuestion.content.stimulusTable && (
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs border-collapse bg-white rounded-lg overflow-hidden border border-slate-300">
                          <thead className="bg-slate-100">
                            <tr>
                              {currentQuestion.content.stimulusTable.headers.map((h, i) => (
                                <th key={i} className="p-2 border border-slate-300 text-left font-bold">
                                  {h}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {currentQuestion.content.stimulusTable.rows.map((row, ri) => (
                              <tr key={ri}>
                                {row.map((cell, ci) => (
                                  <td key={ci} className="p-2 border border-slate-300">
                                    <ScienceRichText text={cell} />
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                    {currentQuestion.content.stimulusSource && (
                      <div className="text-[11px] italic text-slate-500">
                        Sumber: {currentQuestion.content.stimulusSource}
                      </div>
                    )}
                  </div>
                )}

                {/* Question Prompt & Images */}
                <div className="text-slate-900 font-medium whitespace-pre-line">
                  <ScienceRichText text={currentQuestion.content.questionText} />
                </div>

                {currentQuestion.content.questionImages &&
                  currentQuestion.content.questionImages.length > 0 && (
                    <div className="flex flex-wrap gap-3">
                      {currentQuestion.content.questionImages.map((src, i) => (
                        <img
                          key={i}
                          src={src}
                          alt={`Gambar Soal ${i + 1}`}
                          onClick={() => setZoomImageUrl(src)}
                          className="max-h-72 rounded-xl border border-slate-200 bg-white cursor-zoom-in shadow-2xs"
                        />
                      ))}
                    </div>
                  )}

                {/* Interactive Answer Controls (6 AKM Types) */}
                {currentQuestion.questionType === 'pg' && (
                  <div className="space-y-2.5 pt-1">
                    {renderOrderedOptions(currentQuestion).map((opt, idx) => {
                      const selected = currentAnswer.selectedOptionId === opt.id;
                      const displayLetter = OPTION_DISPLAY_LETTERS[idx] || opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            updateQuestionAnswer(currentQuestion.questionId, (prev) => ({
                              ...prev,
                              answer: { selectedOptionId: opt.id },
                            }))
                          }
                          className={`w-full text-left p-3.5 rounded-xl border-2 flex items-start gap-3 transition-all ${
                            selected
                              ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-200'
                              : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          <span
                            className={`w-8 h-8 rounded-full font-black text-xs flex items-center justify-center shrink-0 border ${
                              selected
                                ? 'bg-blue-600 text-white border-blue-700'
                                : 'bg-slate-100 text-slate-700 border-slate-300'
                            }`}
                          >
                            {displayLetter}
                          </span>
                          <div className="flex-1 pt-1 text-slate-900">
                            <ScienceRichText text={opt.text} />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {currentQuestion.questionType === 'pgk' && (
                  <div className="space-y-2.5 pt-1">
                    <div className="text-xs font-bold text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-xl px-3 py-2">
                      Pilih SEMUA pernyataan/jawaban yang benar (boleh lebih dari satu).
                    </div>
                    {renderOrderedOptions(currentQuestion).map((opt, idx) => {
                      const list = currentAnswer.selectedOptionIds || [];
                      const checked = list.includes(opt.id);
                      const displayLetter = OPTION_DISPLAY_LETTERS[idx] || opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            updateQuestionAnswer(currentQuestion.questionId, (prev) => {
                              const prevList = prev.answer.selectedOptionIds || [];
                              const nextList = prevList.includes(opt.id)
                                ? prevList.filter((x) => x !== opt.id)
                                : [...prevList, opt.id];
                              return { ...prev, answer: { selectedOptionIds: nextList } };
                            })
                          }
                          className={`w-full text-left p-3.5 rounded-xl border-2 flex items-start gap-3 transition-all ${
                            checked
                              ? 'border-indigo-600 bg-indigo-50/70'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <span
                            className={`w-7 h-7 rounded-lg font-black text-xs flex items-center justify-center shrink-0 border ${
                              checked
                                ? 'bg-indigo-600 text-white border-indigo-700'
                                : 'bg-white text-slate-500 border-slate-300'
                            }`}
                          >
                            {checked ? '✓' : displayLetter}
                          </span>
                          <div className="flex-1 pt-0.5 text-slate-900">
                            <ScienceRichText text={opt.text} />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {currentQuestion.questionType === 'bs' && (
                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                        <tr>
                          <th className="p-3">Pernyataan</th>
                          <th className="p-3 text-center w-24">
                            {currentQuestion.content.trueLabel || 'Benar'}
                          </th>
                          <th className="p-3 text-center w-24">
                            {currentQuestion.content.falseLabel || 'Salah'}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {renderOrderedStatements(currentQuestion).map((st) => {
                          const val = currentAnswer.statementAnswers?.[st.id];
                          return (
                            <tr key={st.id} className="hover:bg-slate-50/60">
                              <td className="p-3 text-slate-900">
                                <ScienceRichText text={st.statement} />
                              </td>
                              <td className="p-3 text-center">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateQuestionAnswer(currentQuestion.questionId, (prev) => ({
                                      ...prev,
                                      answer: {
                                        statementAnswers: {
                                          ...(prev.answer.statementAnswers || {}),
                                          [st.id]: 'Benar',
                                        },
                                      },
                                    }))
                                  }
                                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                                    val === 'Benar'
                                      ? 'bg-emerald-600 text-white border-emerald-700'
                                      : 'bg-white text-slate-600 border-slate-300 hover:bg-emerald-50'
                                  }`}
                                >
                                  {currentQuestion.content.trueLabel || 'Benar'}
                                </button>
                              </td>
                              <td className="p-3 text-center">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateQuestionAnswer(currentQuestion.questionId, (prev) => ({
                                      ...prev,
                                      answer: {
                                        statementAnswers: {
                                          ...(prev.answer.statementAnswers || {}),
                                          [st.id]: 'Salah',
                                        },
                                      },
                                    }))
                                  }
                                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                                    val === 'Salah'
                                      ? 'bg-rose-600 text-white border-rose-700'
                                      : 'bg-white text-slate-600 border-slate-300 hover:bg-rose-50'
                                  }`}
                                >
                                  {currentQuestion.content.falseLabel || 'Salah'}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                {currentQuestion.questionType === 'matching' && (
                  <div className="space-y-3">
                    {(currentQuestion.content.premises || []).map((prem, idx) => {
                      const matchedId = currentAnswer.matchedPairs?.[prem.id] || '';
                      const orderedResp = renderOrderedResponses(currentQuestion);
                      return (
                        <div
                          key={prem.id}
                          className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 grid grid-cols-1 md:grid-cols-2 gap-3 items-center"
                        >
                          <div className="flex items-start gap-2">
                            <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-800 text-xs font-black shrink-0">
                              {idx + 1}
                            </span>
                            <div className="text-slate-900">
                              <ScienceRichText text={prem.text} />
                            </div>
                          </div>
                          <select
                            value={matchedId}
                            onChange={(e) =>
                              updateQuestionAnswer(currentQuestion.questionId, (prev) => ({
                                ...prev,
                                answer: {
                                  matchedPairs: {
                                    ...(prev.answer.matchedPairs || {}),
                                    [prem.id]: e.target.value,
                                  },
                                },
                              }))
                            }
                            className="w-full border border-purple-300 rounded-xl px-3 py-2.5 text-xs font-semibold bg-white text-slate-900"
                          >
                            <option value="">-- Pilih Pasangan Jawaban --</option>
                            {orderedResp.map((resp, rIdx) => (
                              <option key={resp.id} value={resp.id}>
                                {OPTION_DISPLAY_LETTERS[rIdx] || rIdx + 1}. {resp.text}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                )}

                {currentQuestion.questionType === 'short' && (
                  <div className="select-text">
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Jawaban Singkat / Numerik Anda:
                    </label>
                    <input
                      type="text"
                      value={currentAnswer.shortAnswer || ''}
                      onChange={(e) =>
                        updateQuestionAnswer(currentQuestion.questionId, (prev) => ({
                          ...prev,
                          answer: { shortAnswer: e.target.value },
                        }))
                      }
                      placeholder={currentQuestion.content.placeholder || 'Ketik jawaban singkat Anda di sini...'}
                      className="w-full border-2 border-slate-300 focus:border-blue-600 rounded-xl px-4 py-3 text-sm font-semibold text-slate-900 focus:outline-none"
                    />
                  </div>
                )}

                {currentQuestion.questionType === 'essay' && (
                  <div className="select-text space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      Jawaban Uraian / Esai Anda:
                    </label>
                    <textarea
                      rows={6}
                      value={currentAnswer.essayAnswer || ''}
                      onChange={(e) =>
                        updateQuestionAnswer(currentQuestion.questionId, (prev) => ({
                          ...prev,
                          answer: { essayAnswer: e.target.value },
                        }))
                      }
                      placeholder="Tuliskan langkah penyelesaian dan penjelasan Anda secara runtut..."
                      className="w-full border-2 border-slate-300 focus:border-blue-600 rounded-xl px-4 py-3 text-sm text-slate-900 focus:outline-none"
                    />
                    <div className="text-[11px] text-slate-500 text-right">
                      {(currentAnswer.essayAnswer || '').trim().split(/\s+/).filter(Boolean).length} kata
                    </div>
                  </div>
                )}
              </div>

              {/* Bottom ANBK 3-Button Action Bar */}
              <div className="px-5 py-4 bg-neutral-50/80 border-t border-neutral-900/[0.06] flex flex-wrap items-center justify-between gap-2.5 mt-auto">
                <button
                  type="button"
                  disabled={currentIdx === 0}
                  onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white border border-neutral-300 hover:bg-neutral-50 disabled:opacity-40 text-xs font-medium text-neutral-800 transition-colors duration-150"
                >
                  <ChevronLeft className="w-4 h-4" strokeWidth={1.5} />
                  <span>Sebelumnya</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    updateQuestionAnswer(currentQuestion.questionId, (prev) => ({
                      ...prev,
                      isDoubtful: !prev.isDoubtful,
                    }))
                  }
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border text-xs font-medium transition-colors duration-150 ${
                    currentEntry?.isDoubtful
                      ? 'bg-amber-500 border-amber-600 text-white'
                      : 'bg-amber-50 border-amber-300/80 text-amber-900 hover:bg-amber-100/80'
                  }`}
                >
                  <Flag className="w-3.5 h-3.5" strokeWidth={1.5} />
                  <span>{currentEntry?.isDoubtful ? 'Ditandai ragu-ragu' : 'Ragu-ragu'}</span>
                </button>

                {currentIdx < attempt.questions.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => setCurrentIdx((i) => Math.min(attempt.questions.length - 1, i + 1))}
                    className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium transition-colors duration-150"
                  >
                    <span>Soal berikutnya</span>
                    <ChevronRight className="w-4 h-4" strokeWidth={1.5} />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowSubmitModal(true)}
                    className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium transition-colors duration-150"
                  >
                    <Send className="w-3.5 h-3.5" strokeWidth={1.5} />
                    <span>Selesai dan kumpulkan</span>
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="p-10 text-center text-sm text-neutral-500">Memuat butir soal...</div>
          )}
        </section>

        {/* RIGHT: DESKTOP NUMBER NAVIGATION SIDEBAR (4/3 cols) */}
        <aside className="hidden lg:block lg:col-span-4 xl:col-span-3 bg-white rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.04)] border border-neutral-900/[0.08] p-4 space-y-4 sticky top-20">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-neutral-700">
              Navigasi nomor soal
            </h3>
            <span className="font-mono tabular-nums text-xs font-medium text-blue-700">
              {questionStats.answered}/{questionStats.total}
            </span>
          </div>

          <div className="grid grid-cols-5 gap-1.5 max-h-[340px] overflow-y-auto pr-1">
            {attempt.questions.map((q, idx) => {
              const entry = answersMap[q.questionId];
              const answered = isStudentAnswerNonEmpty(q.questionType, entry?.answer);
              const doubtful = Boolean(entry?.isDoubtful);
              const isCur = idx === currentIdx;
              return (
                <button
                  key={q.questionId}
                  type="button"
                  onClick={() => setCurrentIdx(idx)}
                  className={`h-9 rounded-lg font-mono tabular-nums text-xs font-medium border transition-colors duration-150 ${
                    doubtful
                      ? 'bg-amber-400 text-amber-950 border-amber-500'
                      : answered
                        ? 'bg-blue-700 text-white border-blue-800'
                        : 'bg-white text-neutral-700 border-neutral-300 hover:bg-neutral-50'
                  } ${isCur ? 'ring-2 ring-offset-1 ring-neutral-900' : ''}`}
                >
                  {q.displayNumber}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-3 gap-1.5 text-xs font-mono tabular-nums text-center pt-2 border-t border-neutral-900/[0.06]">
            <div className="p-1.5 rounded-lg bg-blue-50 text-blue-800">
              {questionStats.answered} isi
            </div>
            <div className="p-1.5 rounded-lg bg-amber-50 text-amber-800">
              {questionStats.doubtful} ragu
            </div>
            <div className="p-1.5 rounded-lg bg-neutral-100 text-neutral-600">
              {questionStats.unanswered} kosong
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowSubmitModal(true)}
            className="w-full py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium flex items-center justify-center gap-1.5 transition-colors duration-150"
          >
            <Send className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Kumpulkan ujian</span>
          </button>
        </aside>
      </main>

      {/* MOBILE NUMBER NAV DRAWER */}
      {showNavDrawer && (
        <div className="fixed inset-0 z-50 bg-black/55 flex justify-end lg:hidden">
          <div className="w-80 max-w-full bg-white h-full p-5 flex flex-col gap-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-neutral-900">
                Daftar soal <span className="font-mono tabular-nums text-neutral-500">({questionStats.answered}/{questionStats.total})</span>
              </h3>
              <button type="button" onClick={() => setShowNavDrawer(false)} className="p-1.5 rounded-lg hover:bg-neutral-100" aria-label="Tutup daftar soal">
                <X className="w-4 h-4" strokeWidth={1.5} />
              </button>
            </div>
            <div className="grid grid-cols-5 gap-2 overflow-y-auto flex-1 content-start">
              {attempt.questions.map((q, idx) => {
                const entry = answersMap[q.questionId];
                const answered = isStudentAnswerNonEmpty(q.questionType, entry?.answer);
                const doubtful = Boolean(entry?.isDoubtful);
                return (
                  <button
                    key={q.questionId}
                    type="button"
                    onClick={() => {
                      setCurrentIdx(idx);
                      setShowNavDrawer(false);
                    }}
                    className={`h-10 rounded-lg font-mono tabular-nums text-xs font-medium border ${
                      doubtful
                        ? 'bg-amber-400 text-amber-950 border-amber-500'
                        : answered
                          ? 'bg-blue-700 text-white border-blue-800'
                          : 'bg-white text-neutral-700 border-neutral-300'
                    } ${idx === currentIdx ? 'ring-2 ring-neutral-900' : ''}`}
                  >
                    {q.displayNumber}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => {
                setShowNavDrawer(false);
                setShowSubmitModal(true);
              }}
              className="w-full py-2.5 rounded-lg bg-emerald-700 text-white text-xs font-medium"
            >
              Selesai dan kumpulkan ujian
            </button>
          </div>
        </div>
      )}

      {/* CONFIRM SUBMIT MODAL */}
      {showSubmitModal && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white rounded-2xl shadow-[0_8px_24px_rgba(0,0,0,0.16)] border border-neutral-900/[0.08] p-6 space-y-4">
            <h3 className="text-base font-semibold text-neutral-900">Konfirmasi kumpulkan ujian</h3>
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200/80">
                <div className="font-mono tabular-nums font-semibold text-lg text-blue-800">{questionStats.answered}</div>
                <div className="text-xs text-blue-800">Dijawab</div>
              </div>
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200/80">
                <div className="font-mono tabular-nums font-semibold text-lg text-amber-800">{questionStats.doubtful}</div>
                <div className="text-xs text-amber-800">Ragu-ragu</div>
              </div>
              <div className="p-2.5 rounded-xl bg-neutral-100 border border-neutral-900/[0.08]">
                <div className="font-mono tabular-nums font-semibold text-lg text-neutral-800">{questionStats.unanswered}</div>
                <div className="text-xs text-neutral-600">Kosong</div>
              </div>
            </div>

            {(questionStats.unanswered > 0 || questionStats.doubtful > 0) && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200/80 text-xs text-amber-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" strokeWidth={1.5} />
                <span>
                  Masih ada {questionStats.unanswered} soal belum dijawab dan {questionStats.doubtful} soal ditandai
                  ragu-ragu. Setelah dikumpulkan, jawaban tidak dapat diubah lagi.
                </span>
              </div>
            )}

            {!timeState.canSubmitEarly && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200/80 text-xs text-red-800 font-medium">
                Waktu minimal pengerjaan ({attempt.minMinutesBeforeFinish} menit) belum tercapai. Anda masih harus menunggu{' '}
                {Math.max(1, Math.ceil(attempt.minMinutesBeforeFinish - timeState.elapsedMinutes))} menit lagi.
              </div>
            )}

            {submitError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200/80 text-xs text-red-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.5} />
                <span>{submitError}</span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowSubmitModal(false)}
                className="px-4 py-2 rounded-lg border border-neutral-300 text-xs font-medium text-neutral-700 hover:bg-neutral-50 transition-colors duration-150"
              >
                Periksa lagi
              </button>
              <button
                type="button"
                disabled={submitting || !timeState.canSubmitEarly}
                onClick={() => void handleConfirmSubmit()}
                className="px-5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white text-xs font-medium transition-colors duration-150"
              >
                {submitting ? 'Mengumpulkan...' : 'Ya, kumpulkan sekarang'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* IMAGE ZOOM LIGHTBOX */}
      {zoomImageUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4 cursor-zoom-out"
          onClick={() => setZoomImageUrl(null)}
        >
          <img
            src={zoomImageUrl}
            alt="Zoom"
            className="max-w-full max-h-[90vh] rounded-xl bg-white shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
