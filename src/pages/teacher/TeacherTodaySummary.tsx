import React, { useEffect, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  ShieldAlert,
  Bell,
  Send,
  X,
  FileText,
  ArrowRight,
  Moon,
} from 'lucide-react';
import { collection, query, where, getDocs, addDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import {
  getTeacherSchedulesResult,
  getCurriculumMasterResult,
  getTeacherDocumentsResult,
  getTeacherExamSchedulesResult,
} from '../../domains/teacher/services';
import { getAcademicCalendar } from '../../domains/academic/services';
import { useTenant } from '../../foundation/tenant/TenantContext';
import {
  groupConsecutiveScheduleSessions,
  isSessionAlreadyLogged,
  GroupedTeachingSession,
} from '../../lib/scheduleSessionUtils';
import {
  getEventsOnDate,
  getUpcomingExamAlerts,
  doesEventAffectClass,
  formatAffectedGradesLabel,
  UpcomingExamAlert,
  NormalizedCalendarEvent,
} from '../../lib/academicCalendarUtils';
import {
  computeTeacherSopAudit,
  MissedSopSession,
} from '../../domains/academic/teacherComplianceUtils';
import {
  resolveEffectiveBellConfig,
  getPeriodClockRange,
  type MasterBellConfigInput,
} from '../../lib/bellScheduleUtils';

interface TeacherTodaySummaryProps {
  profile: any;
  frozen: boolean;
  onNavigateTab: (tabId: string) => void;
}

const DAY_NAMES = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];

export default function TeacherTodaySummary({ profile, frozen, onNavigateTab }: TeacherTodaySummaryProps) {
  const { activeTenant } = useTenant();
  const tenantId = activeTenant?.id || '';

  const [todaySchedules, setTodaySchedules] = useState<GroupedTeachingSession[]>([]);
  const [todayExamsCount, setTodayExamsCount] = useState(0);
  const [todayCalEvents, setTodayCalEvents] = useState<NormalizedCalendarEvent[]>([]);
  const [upcomingExamAlerts, setUpcomingExamAlerts] = useState<UpcomingExamAlert[]>([]);
  const [completedCount, setCompletedCount] = useState(0);
  const [piketToday, setPiketToday] = useState<{ teacherId: string; teacherName: string } | null>(null);
  const [openAbsencesCount, setOpenAbsencesCount] = useState(0);
  const [latestAnnouncement, setLatestAnnouncement] = useState<{ title: string; content: string; date?: string } | null>(null);
  const [schoolClasses, setSchoolClasses] = useState<string[]>([]);
  const [masterBellConfig, setMasterBellConfig] = useState<MasterBellConfigInput | null>(null);
  const [teacherDocs, setTeacherDocs] = useState<any[]>([]);
  const [missedSopSessions, setMissedSopSessions] = useState<MissedSopSession[]>([]);
  const [showAllMissedSop, setShowAllMissedSop] = useState(false);
  const [loading, setLoading] = useState(true);

  // Leave / Task Handover Modal state
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [leaveClass, setLeaveClass] = useState('');
  const [leaveSubject, setLeaveSubject] = useState('');
  const [leavePeriod, setLeavePeriod] = useState('');
  const [leaveReason, setLeaveReason] = useState('Sakit');
  const [leaveTask, setLeaveTask] = useState('');
  const [leaveDocId, setLeaveDocId] = useState('');
  const [submittingLeave, setSubmittingLeave] = useState(false);
  const [leaveSuccess, setLeaveSuccess] = useState('');

  const today = new Date();
  const dayMap = [6, 0, 1, 2, 3, 4, 5]; // JS 0=Sun -> 6, 1=Mon -> 0
  const todayIdx = dayMap[today.getDay()];
  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const todayLabel = today.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  const loadSummary = async () => {
    if (!profile?.uid) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      // Run in small batches (max 3-4 concurrent HTTP requests) to stay well within cPanel Entry Process limits
      const [schedRes, masterRes, calRes] = await Promise.all([
        getTeacherSchedulesResult(profile.uid),
        getCurriculumMasterResult(tenantId || undefined),
        getAcademicCalendar(tenantId || undefined),
      ]);

      const [docsRes, attSnap, absSnap, myAbsSnap] = await Promise.all([
        getTeacherDocumentsResult(profile.uid),
        getDocs(query(collection(db, 'attendance_logs'), where('teacherId', '==', profile.uid))).catch(() => null),
        getDocs(query(collection(db, 'teacher_absences'), where('date', '==', todayIso))).catch(() => null),
        getDocs(query(collection(db, 'teacher_absences'), where('teacherId', '==', profile.uid))).catch(() => null),
      ]);

      const [piketSnap, annSnap, examRes] = await Promise.all([
        getDocs(collection(db, 'piket_logs')).catch(() => null),
        getDocs(collection(db, 'school_announcements')).catch(() => null),
        getTeacherExamSchedulesResult(profile.uid),
      ]);

      const allScheds = schedRes.isSuccess ? schedRes.getValue() || [] : [];
      const teacherClasses = Array.from(new Set(allScheds.map((s: any) => String(s.className || '')).filter(Boolean))) as string[];

      const calEventsRaw = calRes.isSuccess && Array.isArray(calRes.getValue()?.academic_calendar)
        ? calRes.getValue()!.academic_calendar
        : [];
      const activeTodayCal = getEventsOnDate(calEventsRaw, todayIso);
      setTodayCalEvents(activeTodayCal);
      setUpcomingExamAlerts(getUpcomingExamAlerts(calEventsRaw, todayIso, 14, teacherClasses));

      const todayPublishedExams = examRes.isSuccess
        ? (examRes.getValue() || []).filter((e: any) => e.date === todayIso && e.status === 'published')
        : [];
      setTodayExamsCount(todayPublishedExams.length);

      const isOfficialHoliday = activeTodayCal.some((ev) => ev.eventType === 'HOLIDAY');
      const suspendingBlocks = activeTodayCal.filter((ev) => ev.suspendKbm);
      const rawTodayScheds = isOfficialHoliday
        ? []
        : allScheds.filter((s: any) => {
            if (s.dayIndex !== todayIdx) return false;
            return !suspendingBlocks.some((ev) => doesEventAffectClass(ev, s.className));
          });
      const groupedToday = groupConsecutiveScheduleSessions(rawTodayScheds);
      setTodaySchedules(groupedToday);

      // Count how many of today's grouped sessions have already been logged
      const allMyLogs = attSnap ? attSnap.docs.map((d) => d.data() as any) : [];
      const todayLogs = allMyLogs.filter((a) => String(a.tanggal || a.date || '') === todayIso);

      // Compute SOP Attendance reminder list (last 14 days + today, excluding holidays/exams & Piket/Izin)
      const lookbackStart = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 14);
      const lookbackIso = `${lookbackStart.getFullYear()}-${String(lookbackStart.getMonth() + 1).padStart(2, '0')}-${String(lookbackStart.getDate()).padStart(2, '0')}`;
      const myAbsencesAll = myAbsSnap ? myAbsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) : [];
      const piketAll = piketSnap ? piketSnap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) : [];
      const teacherNameMap = new Map<string, string>([
        [String(profile.uid), String(profile.name || profile.displayName || '').trim().toLowerCase()],
      ]);
      const sopAudit = computeTeacherSopAudit({
        schedules: allScheds,
        attendanceLogs: allMyLogs,
        teacherAbsences: myAbsencesAll,
        piketLogs: piketAll,
        calendarEvents: calEventsRaw,
        startIso: lookbackIso,
        endIso: todayIso,
        todayIso,
        includeTodayInMissed: true,
        teacherIdFilter: String(profile.uid),
        teacherNameMap,
        tenantId: tenantId || undefined,
      });
      setMissedSopSessions(sopAudit.missedSessions);

      const done = groupedToday.filter((session) => {
        const samePairCount = groupedToday.filter(
          (other) =>
            other.className.toLowerCase() === session.className.toLowerCase() &&
            other.subject.toLowerCase() === session.subject.toLowerCase()
        ).length;
        return Boolean(isSessionAlreadyLogged(session, samePairCount, todayLogs));
      }).length;
      setCompletedCount(done);

      if (masterRes.isSuccess && masterRes.getValue()) {
        const master = masterRes.getValue();
        setMasterBellConfig(master);
        if (Array.isArray(master.classes)) setSchoolClasses(master.classes);
        if (Array.isArray(master.piketTeachers)) {
          const matchedPiket = master.piketTeachers.find((p: any) => Number(p.dayIndex) === todayIdx && p.teacherId);
          setPiketToday(matchedPiket || null);
        }
      }

      if (docsRes.isSuccess) {
        setTeacherDocs(docsRes.getValue() || []);
      }

      const openAbsences = absSnap
        ? absSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as any) }))
            .filter((a) => (!tenantId || !a.tenantId || a.tenantId === tenantId) && a.status === 'OPEN')
        : [];
      setOpenAbsencesCount(openAbsences.length);

      const announcements = annSnap
        ? annSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as any) }))
            .filter((a) => !tenantId || !a.tenantId || a.tenantId === tenantId)
            .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
        : [];
      if (announcements.length > 0) {
        setLatestAnnouncement({
          title: announcements[0].title || 'Pengumuman Sekolah',
          content: announcements[0].content || announcements[0].message || '',
          date: announcements[0].date,
        });
      }
    } catch (err) {
      console.error('Error loading TeacherTodaySummary:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSummary();
  }, [profile?.uid, tenantId]);

  const isMePiketToday = Boolean(piketToday && piketToday.teacherId === profile?.uid);

  const totalTodayJp = todaySchedules.reduce((sum, s) => sum + (s.jpCount || 1), 0);

  const openLeaveForm = () => {
    setLeaveSuccess('');
    if (todaySchedules.length > 0) {
      setLeaveClass(todaySchedules[0].className || '');
      setLeaveSubject(todaySchedules[0].subject || '');
      setLeavePeriod(`${todaySchedules[0].periodRangeLabel} (${todaySchedules[0].jpCount} JP)`);
    } else if (schoolClasses.length > 0) {
      setLeaveClass(schoolClasses[0]);
    }
    setShowLeaveModal(true);
  };

  const handleSubmitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveClass.trim() || !leaveSubject.trim() || !leaveTask.trim()) {
      alert('Lengkapi kelas, mata pelajaran, dan instruksi tugas untuk Guru Piket.');
      return;
    }

    setSubmittingLeave(true);
    try {
      const selectedDoc = teacherDocs.find((d) => d.id === leaveDocId);
      await addDoc(collection(db, 'teacher_absences'), {
        tenantId: tenantId || null,
        date: todayIso,
        dayIndex: todayIdx,
        teacherId: profile.uid,
        teacherName: profile.name || profile.displayName || profile.email,
        className: leaveClass.trim(),
        subject: leaveSubject.trim(),
        periodLabel: leavePeriod.trim() || 'Jadwal Hari Ini',
        reason: leaveReason,
        taskInstructions: leaveTask.trim(),
        attachmentUrl: selectedDoc?.link || null,
        attachmentTitle: selectedDoc ? `${selectedDoc.jenis}: ${selectedDoc.judul}` : null,
        status: 'OPEN',
        createdAt: Date.now(),
      });

      setLeaveTask('');
      setLeaveDocId('');
      setShowLeaveModal(false);
      setLeaveSuccess(`Titip tugas untuk Kelas ${leaveClass} (${leaveSubject}) berhasil dikirim ke Antrean Guru Piket hari ini.`);
      await loadSummary();
    } catch (err) {
      console.error('Error submitting leave handover:', err);
      alert('Gagal mengirim laporan izin & titip tugas.');
    } finally {
      setSubmittingLeave(false);
    }
  };

  return (
    <div className="space-y-3">
      {leaveSuccess && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs sm:text-sm font-medium flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{leaveSuccess}</span>
          </div>
          <button onClick={() => setLeaveSuccess('')} className="text-emerald-700 hover:text-emerald-900">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {upcomingExamAlerts.length > 0 && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs sm:text-sm flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Calendar className="w-4 h-4 text-amber-700 shrink-0" />
            <div>
              {upcomingExamAlerts[0].isOngoing ? (
                <span>
                  <strong>Pekan Ujian Sedang Berlangsung:</strong> {upcomingExamAlerts[0].description} (
                  {upcomingExamAlerts[0].displayRangeId} • {formatAffectedGradesLabel(upcomingExamAlerts[0].affectedGrades)})
                  {todayExamsCount > 0 ? ` — Anda terjadwal mengawas ${todayExamsCount} sesi hari ini.` : ''}
                </span>
              ) : (
                <span>
                  <strong>Radar Ujian (H-{upcomingExamAlerts[0].daysUntil}):</strong> {upcomingExamAlerts[0].description}{' '}
                  mulai <span className="font-mono font-bold">{upcomingExamAlerts[0].displayStartId}</span> (
                  {formatAffectedGradesLabel(upcomingExamAlerts[0].affectedGrades)}) — pastikan materi &amp; asesmen formatif kelas Anda siap.
                </span>
              )}
            </div>
          </div>
          {upcomingExamAlerts[0].isOngoing && todayExamsCount > 0 && (
            <button
              type="button"
              onClick={() => onNavigateTab('absensi')}
              className="text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white px-3 py-1 rounded-lg transition-colors"
            >
              Buka Mode Pengawas →
            </button>
          )}
        </div>
      )}

      {!loading && missedSopSessions.length > 0 && (() => {
        const pastMissedCount = missedSopSessions.filter((s) => !s.isToday).length;
        const isUrgent = pastMissedCount > 0;
        const visibleItems = showAllMissedSop ? missedSopSessions : missedSopSessions.slice(0, 4);
        return (
          <div
            className={`p-4 sm:p-5 rounded-xl border space-y-3 ${
              isUrgent
                ? 'bg-rose-50/70 border-rose-200 text-rose-800'
                : 'bg-amber-50/60 border-amber-200 text-amber-800'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-bold">
                <ShieldAlert className={`w-4 h-4 shrink-0 ${isUrgent ? 'text-rose-600' : 'text-amber-700'}`} />
                <span>
                  {isUrgent
                    ? `Pengingat SOP Absen: ${missedSopSessions.length} Sesi Belum Diabsen (${pastMissedCount} Terlewat)`
                    : `Pengingat SOP Absen Hari Ini: ${missedSopSessions.length} Sesi Belum Diabsen`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('absensi')}
                className={`min-h-[38px] text-xs font-semibold px-3.5 py-2 rounded-lg text-white transition-colors ${
                  isUrgent ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-700 hover:bg-emerald-800'
                }`}
              >
                Isi Absen Sekarang →
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {visibleItems.map((item, idx) => (
                <div
                  key={`${item.dateIso}-${item.className}-${item.subject}-${item.pertemuanKe}-${idx}`}
                  className={`inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border bg-white ${
                    item.isToday ? 'border-amber-200 text-slate-800' : 'border-rose-200 text-slate-800'
                  }`}
                >
                  <span
                    className={`font-semibold px-1.5 py-0.5 rounded text-[11px] ${
                      item.isToday ? 'bg-amber-100 text-amber-900' : 'bg-rose-50 text-rose-800'
                    }`}
                  >
                    Pertemuan ke-{item.pertemuanKe}
                  </span>
                  <span className="font-semibold text-slate-800">
                    {item.className} • {item.subject}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    ({item.isToday ? 'Hari Ini' : item.dateLabelId}, {item.periodRangeLabel})
                  </span>
                </div>
              ))}
            </div>
            {missedSopSessions.length > 4 && (
              <button
                type="button"
                onClick={() => setShowAllMissedSop((v) => !v)}
                className={`text-xs font-semibold underline ${
                  isUrgent ? 'text-rose-700' : 'text-amber-800'
                }`}
              >
                {showAllMissedSop
                  ? 'Tampilkan lebih sedikit'
                  : `Lihat semua (${missedSopSessions.length} sesi belum diabsen)`}
              </button>
            )}
          </div>
        );
      })()}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* CARD 1: AGENDA MENGAJAR HARI INI */}
        <div className="h-full bg-white rounded-xl border border-slate-200/80 p-4 sm:p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-100 shrink-0">
                <Calendar className="w-5 h-5" />
              </div>
              <div>
                <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">{todayLabel}</div>
                <h4 className="font-bold text-slate-800 text-sm mt-0.5 leading-snug">
                  {loading
                    ? 'Memuat jadwal...'
                    : todayExamsCount > 0 && todaySchedules.length === 0
                      ? `${todayExamsCount} Sesi Mengawas Ujian Hari Ini`
                      : todaySchedules.length > 0
                        ? `${todaySchedules.length} Sesi Mengajar (${totalTodayJp} JP) Hari Ini${todayExamsCount > 0 ? ` + ${todayExamsCount} Ujian` : ''}`
                        : todayCalEvents.find((ev) => ev.eventType === 'HOLIDAY')
                          ? `Libur: ${todayCalEvents.find((ev) => ev.eventType === 'HOLIDAY')!.description}`
                          : todayCalEvents.find((ev) => ev.eventType === 'EXAM' && ev.suspendKbm)
                            ? `Pekan Ujian: ${todayCalEvents.find((ev) => ev.eventType === 'EXAM' && ev.suspendKbm)!.description}`
                            : todayCalEvents.find((ev) => ev.eventType === 'ACTIVITY' && ev.suspendKbm)
                              ? `Agenda: ${todayCalEvents.find((ev) => ev.eventType === 'ACTIVITY' && ev.suspendKbm)!.description}`
                              : 'Tidak Ada Jadwal KBM Hari Ini'}
                </h4>
              </div>
            </div>
            {todaySchedules.length > 0 && (
              <span
                className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full whitespace-nowrap border ${
                  completedCount >= todaySchedules.length
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                {completedCount}/{todaySchedules.length} Absen
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
            {(() => {
              const todayBell = resolveEffectiveBellConfig(masterBellConfig, { dateIso: todayIso });
              if (!todayBell.isSpecialActive) return null;
              const isFridayToday = todayIdx === 4;
              const jpMins = isFridayToday ? todayBell.bell.fridayPeriodDuration : todayBell.bell.periodDuration;
              const startClock = isFridayToday ? todayBell.bell.fridayStartTime : todayBell.bell.startTime;
              return (
                <div className="w-full text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
                  <Moon className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>
                    {todayBell.activeLabel} Aktif: Masuk {startClock} • 1 JP = {jpMins} menit
                  </span>
                </div>
              );
            })()}
            <button
              type="button"
              onClick={() => onNavigateTab('absensi')}
              className="min-h-[40px] text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 px-3.5 py-2 rounded-lg inline-flex items-center gap-1.5 transition-colors"
            >
              Buka Absensi <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={openLeaveForm}
              disabled={frozen}
              className="min-h-[40px] text-xs font-semibold text-amber-800 bg-amber-50/80 hover:bg-amber-100 border border-amber-200 px-3.5 py-2 rounded-lg inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" /> Izin / Titip Tugas
            </button>
          </div>
        </div>

        {/* CARD 2: STATUS GURU PIKET HARI INI (DARI KURIKULUM) */}
        <div
          className={`h-full rounded-xl border p-4 sm:p-5 flex flex-col justify-between gap-4 ${
            isMePiketToday
              ? 'bg-amber-50/60 border-amber-200'
              : 'bg-white border-slate-200/80'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-3">
              <div className={`p-2.5 rounded-xl border shrink-0 ${isMePiketToday ? 'bg-amber-100 text-amber-800 border-amber-200' : 'bg-amber-50 text-amber-700 border-amber-100'}`}>
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  Jadwal Piket ({DAY_NAMES[todayIdx]})
                </div>
                <h4 className="font-bold text-slate-800 text-sm mt-0.5 leading-snug">
                  {isMePiketToday
                    ? 'Anda Bertugas Piket Hari Ini'
                    : piketToday?.teacherName
                      ? piketToday.teacherName
                      : 'Belum Diatur Kurikulum'}
                </h4>
              </div>
            </div>
            {openAbsencesCount > 0 && (
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-800 border border-rose-200 whitespace-nowrap">
                {openAbsencesCount} Titip Tugas
              </span>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <span className="text-xs text-slate-600">
              {openAbsencesCount > 0
                ? `${openAbsencesCount} kelas kosong menunggu diambil alih.`
                : 'Belum ada laporan kelas kosong hari ini.'}
            </span>
            <button
              type="button"
              onClick={() => onNavigateTab('piket')}
              className="min-h-[40px] text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-3 py-2 rounded-lg inline-flex items-center gap-1 whitespace-nowrap transition-colors"
            >
              Panel Piket <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* CARD 3: PENGUMUMAN TERBARU SEKOLAH */}
        <div className="h-full bg-white rounded-xl border border-slate-200/80 p-4 sm:p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2.5">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-100 shrink-0">
                <Bell className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Info Sekolah</div>
                <h4 className="font-bold text-slate-800 text-sm mt-0.5 truncate">
                  {latestAnnouncement ? latestAnnouncement.title : 'Belum Ada Pengumuman Terbaru'}
                </h4>
              </div>
            </div>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed line-clamp-2">
              {latestAnnouncement
                ? latestAnnouncement.content
                : 'Pengumuman resmi dari Kepala Sekolah atau Admin akan muncul otomatis di sini.'}
            </p>
          </div>
          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
            <span>Papan Informasi Resmi</span>
            {latestAnnouncement?.date && <span>{latestAnnouncement.date}</span>}
          </div>
        </div>
      </div>

      {/* MODAL: LAPOR BERHALANGAN & TITIP TUGAS KE GURU PIKET */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden">
            <div className="px-6 py-4 bg-amber-50 border-b border-amber-200 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-amber-950 text-base">Lapor Berhalangan &amp; Titip Tugas</h3>
                <p className="text-xs text-amber-800 mt-0.5">
                  Otomatis masuk ke Antrean Guru Piket hari ini ({piketToday?.teacherName || 'Petugas Piket'}).
                </p>
              </div>
              <button onClick={() => setShowLeaveModal(false)} className="text-amber-700 hover:text-amber-950 p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitLeave} className="p-6 space-y-4">
              {todaySchedules.length > 0 && (
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Pilih Cepat dari Jadwal Anda Hari Ini</label>
                  <select
                    onChange={(e) => {
                      const idx = e.target.value;
                      if (idx === '') return;
                      const sc = todaySchedules[Number(idx)];
                      setLeaveClass(sc.className || '');
                      setLeaveSubject(sc.subject || '');
                      setLeavePeriod(`Jam ke-${(sc.periodIndex ?? 0) + 1}`);
                    }}
                    className="w-full border border-blue-200 bg-blue-50/50 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500"
                  >
                    <option value="">-- Pilih Sesi Jadwal --</option>
                    {todaySchedules.map((sc, i) => {
                      const todayBell = resolveEffectiveBellConfig(masterBellConfig, { dateIso: todayIso });
                      const startIdx = Number(sc.periodIndex ?? 0);
                      const endIdx = startIdx + Math.max(0, Number(sc.jpCount || 1) - 1);
                      const clockRange = getPeriodClockRange(todayBell.bell, {
                        isFriday: todayIdx === 4,
                        startPeriodIndex: startIdx,
                        endPeriodIndex: endIdx,
                      });
                      return (
                        <option key={sc.id || i} value={i}>
                          {sc.periodRangeLabel || `Jam ke-${startIdx + 1}`}{clockRange ? ` (${clockRange})` : ''}: Kelas {sc.className} — {sc.subject}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Kelas</label>
                  {schoolClasses.length > 0 ? (
                    <select
                      required
                      value={leaveClass}
                      onChange={(e) => setLeaveClass(e.target.value)}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white"
                    >
                      <option value="">-- Pilih Kelas --</option>
                      {schoolClasses.map((cls) => (
                        <option key={cls} value={cls}>{cls}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      required
                      value={leaveClass}
                      onChange={(e) => setLeaveClass(e.target.value)}
                      placeholder="Contoh: XI-1"
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Mata Pelajaran</label>
                  <input
                    type="text"
                    required
                    value={leaveSubject}
                    onChange={(e) => setLeaveSubject(e.target.value)}
                    placeholder="Contoh: Fisika"
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Alasan Berhalangan</label>
                  <select
                    value={leaveReason}
                    onChange={(e) => setLeaveReason(e.target.value)}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white"
                  >
                    <option value="Sakit">Sakit</option>
                    <option value="Dinas Luar / Pelatihan">Dinas Luar / Pelatihan</option>
                    <option value="Izin Pribadi / Keluarga">Izin Pribadi / Keluarga</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Jam Pelajaran</label>
                  <input
                    type="text"
                    value={leavePeriod}
                    onChange={(e) => setLeavePeriod(e.target.value)}
                    placeholder="Contoh: Jam ke-1 s/d 2"
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Instruksi Materi / Tugas untuk Siswa</label>
                <textarea
                  required
                  rows={3}
                  value={leaveTask}
                  onChange={(e) => setLeaveTask(e.target.value)}
                  placeholder="Contoh: Mengerjakan latihan soal halaman 45 no. 1–5 di buku tulis, dikumpulkan ke ketua kelas sebelum jam berakhir."
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm resize-none focus:ring-2 focus:ring-amber-500 outline-none"
                />
              </div>

              {teacherDocs.length > 0 && (
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1 flex items-center gap-1">
                    <FileText className="w-3.5 h-3.5 text-blue-600" /> Lampirkan Dokumen RPP / LKPD Anda (Opsional)
                  </label>
                  <select
                    value={leaveDocId}
                    onChange={(e) => setLeaveDocId(e.target.value)}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white"
                  >
                    <option value="">-- Tanpa Lampiran Dokumen --</option>
                    {teacherDocs.map((d) => (
                      <option key={d.id} value={d.id}>
                        [{d.jenis}] {d.judul} ({d.className || '-'})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setShowLeaveModal(false)}
                  className="px-4 py-2 rounded-lg text-sm font-medium text-gray-700 bg-gray-100 hover:bg-gray-200"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submittingLeave}
                  className="px-5 py-2 rounded-lg text-sm font-bold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  <Clock className="w-4 h-4" />
                  {submittingLeave ? 'Mengirim...' : 'Kirim ke Guru Piket'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
