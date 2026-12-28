import React, { useState, useEffect } from 'react';
import { Users, AlertCircle, Save, Calendar, CheckSquare, Search, CheckCircle, ClipboardList, ExternalLink, ShieldCheck } from 'lucide-react';
import { collection, query, where, getDocs, doc, updateDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import {
  getAllTeachersResult,
  getSchedulesByDayResult,
  getStudentsByClassResult,
  submitPiketAttendanceResult,
  submitStudentAttendanceResult,
  getCurriculumMasterResult,
} from '../../domains/teacher/services';
import { useTenant } from '../../foundation/tenant/TenantContext';

const PIKET_DAY_NAMES = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export default function PiketPanel({ profile, frozen }: any) {
  const { activeTenant } = useTenant();
  const [selectedClass, setSelectedClass] = useState('');
  const [absentTeacher, setAbsentTeacher] = useState('');
  const [absentTeacherId, setAbsentTeacherId] = useState('');
  const [subject, setSubject] = useState('');
  const [pertemuan, setPertemuan] = useState('1');
  const [materi, setMateri] = useState('');
  const [notes, setNotes] = useState('');
  const [activeAttachmentUrl, setActiveAttachmentUrl] = useState('');
  const [activeAttachmentTitle, setActiveAttachmentTitle] = useState('');
  const [shareTaskToLms, setShareTaskToLms] = useState(true);
  const [statusMessage, setStatusMessage] = useState('Laporan piket berhasil disimpan!');
  const [students, setStudents] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [status, setStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [searchClass, setSearchClass] = useState('');
  const [availableClasses, setAvailableClasses] = useState<string[]>([]);
  const [todaySchedules, setTodaySchedules] = useState<any[]>([]);
  const [teachers, setTeachers] = useState<Record<string, string>>({});
  const [piketRotation, setPiketRotation] = useState<{ dayIndex: number; teacherId: string; teacherName: string }[]>([]);
  const [todayAbsences, setTodayAbsences] = useState<any[]>([]);
  const [activeAbsenceId, setActiveAbsenceId] = useState<string | null>(null);

  const dayMap = [6, 0, 1, 2, 3, 4, 5];
  const todayIdx = dayMap[new Date().getDay()];
  const todayIso = new Date().toISOString().split('T')[0];

  const loadAbsencesQueue = async () => {
    try {
      const snap = await getDocs(query(collection(db, 'teacher_absences'), where('date', '==', todayIso)));
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as any) }))
        .filter((a) => !activeTenant?.id || !a.tenantId || a.tenantId === activeTenant.id)
        .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
      setTodayAbsences(list);
    } catch (e) {
      console.error('Error loading teacher_absences:', e);
    }
  };

  useEffect(() => {
    const fetchSchedulesAndTeachers = async () => {
      try {
        const [resTeachers, masterRes] = await Promise.all([
          getAllTeachersResult(),
          getCurriculumMasterResult(),
        ]);

        const teacherMap: Record<string, string> = {};
        if (resTeachers.isSuccess) {
          resTeachers.getValue().forEach((t: any) => {
            teacherMap[t.id] = t.name;
          });
        }
        setTeachers(teacherMap);

        const resSched = await getSchedulesByDayResult(todayIdx);
        let scheds: any[] = [];
        if (resSched.isSuccess) {
          scheds = resSched.getValue();
        }

        scheds.sort((a, b) => (a.periodIndex || 0) - (b.periodIndex || 0));
        setTodaySchedules(scheds);

        if (masterRes.isSuccess && masterRes.getValue()) {
          const master = masterRes.getValue();
          if (Array.isArray(master.piketTeachers)) {
            setPiketRotation(master.piketTeachers);
          }
        }

        const masterClasses =
          masterRes.isSuccess && Array.isArray(masterRes.getValue()?.classes)
            ? (masterRes.getValue().classes as string[])
            : [];
        const schedClasses = scheds.map((s) => s.className).filter(Boolean) as string[];
        setAvailableClasses(Array.from(new Set([...masterClasses, ...schedClasses])).sort());

        await loadAbsencesQueue();
      } catch (e) {
        console.error(e);
      }
    };
    fetchSchedulesAndTeachers();
  }, [activeTenant?.id]);

  const fetchStudents = async (classOverride?: string) => {
    const cls = (classOverride ?? searchClass).trim();
    if (!cls) return;
    setLoading(true);
    try {
      const res = await getStudentsByClassResult(cls);
      const data = res.isSuccess ? res.getValue().map((u: any) => ({ ...u, uid: u.uid || u.id, status: 'H' })) : [];
      setStudents(data);
      setSelectedClass(cls);
    } catch (error) {
      console.error('Error fetching students:', error);
    } finally {
      setLoading(false);
    }
  };

  const setStudentStatus = (id: string, newStatus: string) => {
    setStudents(
      students.map((s) =>
        s.uid === id
          ? { ...s, status: newStatus, dispNote: newStatus === 'D' ? s.dispNote || 'Tugas OSIS / Sekolah' : '' }
          : s
      )
    );
  };

  const setStudentDispNote = (id: string, dispNote: string) => {
    setStudents((prev) => prev.map((s) => (s.uid === id ? { ...s, dispNote } : s)));
  };

  const handleSubmit = async () => {
    if (frozen) {
      alert('Periode akademik sedang dikunci (Frozen).');
      return;
    }
    if (!selectedClass || students.length === 0) return;
    setIsSubmitting(true);
    setStatus('idle');
    try {
      const hadirCount = students.filter(s => s.status === 'H').length;
      const dispensasiCount = students.filter(s => s.status === 'D').length;
      const terlambatCount = students.filter(s => s.status === 'T').length;
      const sakitCount = students.filter(s => s.status === 'S').length;
      const izinCount = students.filter(s => s.status === 'I').length;
      const alfaCount = students.filter(s => s.status === 'A').length;

      const todayStr = new Date().toISOString().split('T')[0];
      const perStudentRecords = students.map(s => ({
        uid: s.uid,
        name: s.name || 'Siswa',
        status: s.status || 'H',
        ...(s.status === 'D' ? { dispNote: String(s.dispNote || 'Tugas Sekolah').trim().slice(0, 180) } : {}),
      }));

      const log = {
        tenantId: activeTenant?.id,
        piketTeacherId: profile.uid,
        piketTeacherName: profile.name,
        absentTeacherId: absentTeacherId || null,
        absentTeacherName: absentTeacher,
        className: selectedClass,
        subject,
        pertemuan,
        materi,
        notes,
        tanggal: todayStr,
        date: todayStr,
        students: perStudentRecords,
        attendance: {
          hadir: hadirCount,
          dispensasi: dispensasiCount,
          terlambat: terlambatCount,
          sakit: sakitCount,
          izin: izinCount,
          alfa: alfaCount
        }
      };

      const res = await submitPiketAttendanceResult({ log, studentsToUpdate: [] });
      if (res.isFailure) throw new Error(res.getError());
      const savedPiketLogId = String(res.getValue() || `piket_${Date.now()}`);

      // Sync deterministic discipline points via server ledger (anti-dobel)
      await fetch('/api/discipline-points/sync-attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          tenantId: activeTenant?.id,
          logId: savedPiketLogId,
          date: todayStr,
          subject: subject || 'Kelas Pengganti Piket',
          className: selectedClass,
          records: perStudentRecords,
        }),
      }).catch(() => null);

      // Also mirror into attendance_logs (without double-adding points) so Wali Kelas Heatmap & Monthly WA see it
      await submitStudentAttendanceResult({
        log: {
          tenantId: activeTenant?.id,
          teacherId: profile.uid,
          teacherName: `${profile.name} (Piket: ${absentTeacher})`,
          absentTeacherId: absentTeacherId || null,
          absentTeacherName: absentTeacher,
          className: selectedClass,
          subject,
          pertemuan: Number(pertemuan) || 1,
          materi: materi || notes || 'Pengganti Guru Piket',
          tanggal: todayStr,
          date: todayStr,
          source: 'piket',
          rppCompliance: 'PIKET',
          students: perStudentRecords,
          stats: { hadir: hadirCount, dispensasi: dispensasiCount, terlambat: terlambatCount, sakit: sakitCount, izin: izinCount, alfa: alfaCount },
        },
        studentsToUpdate: [],
      }).catch(() => null);

      // Optional: publish substitute task to student LMS room (owned by subject teacher)
      let publishedToLms = false;
      if (shareTaskToLms && materi.trim()) {
        try {
          const lmsResp = await fetch('/api/lms/piket/publish-handover-task', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              tenantId: activeTenant?.id,
              absenceId: activeAbsenceId,
              absentTeacherId: absentTeacherId || undefined,
              absentTeacherName: absentTeacher,
              className: selectedClass,
              subject,
              date: todayStr,
              taskInstructions: materi.trim(),
              notes: notes.trim(),
              attachmentUrl: activeAttachmentUrl || undefined,
              attachmentTitle: activeAttachmentTitle || undefined,
            }),
          });
          const lmsJson = await lmsResp.json().catch(() => null);
          if (lmsResp.ok && lmsJson?.success) {
            publishedToLms = true;
          }
        } catch (lmsErr) {
          console.warn('Piket LMS publish skipped:', lmsErr);
        }
      }

      // Mark linked teacher_absence as HANDLED if taken over from the queue
      if (activeAbsenceId) {
        await updateDoc(doc(db, 'teacher_absences', activeAbsenceId), {
          status: 'HANDLED',
          handledById: profile.uid,
          handledByName: profile.name || profile.email,
          handledAt: Date.now(),
          publishedToLms,
        }).catch(() => null);
        setActiveAbsenceId(null);
        await loadAbsencesQueue();
      }

      // Non-blocking WhatsApp group report (same BYOK Fonnte gateway as regular teacher attendance)
      const now = new Date();
      const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const [yy, mm, dd] = todayStr.split('-');
      const formattedDateTime = `${dd}/${mm}/${yy} ${timeStr}`;

      let rekapAbsensi = `✅ Hadir: ${hadirCount}`;
      if (terlambatCount > 0) rekapAbsensi += `\n🕒 Terlambat: ${terlambatCount}`;
      if (sakitCount > 0) rekapAbsensi += `\n🤒 Sakit: ${sakitCount}`;
      if (izinCount > 0) rekapAbsensi += `\n💌 Izin: ${izinCount}`;
      if (alfaCount > 0) rekapAbsensi += `\n❌ Alfa: ${alfaCount}`;

      const lmsLine = publishedToLms ? '\n📲 LMS: Tugas dibagikan ke Kelas Digital siswa' : '';
      const piketWaMessage = `*LAPORAN GURU PIKET (PENGAMBILALIHAN KELAS)*
👮 Guru Piket: ${profile.name || profile.email || 'Guru Piket'}
👤 Menggantikan: ${absentTeacher || '-'}
📁 Kelas: ${selectedClass} (${subject})
📅 ${formattedDateTime}
📚 Pertemuan ke: ${pertemuan}
📝 Tugas/Materi: ${materi || notes || '-'}${lmsLine}

*Rekap Absensi:*
${rekapAbsensi}

Sistem Administrasi Sekolah 🚀`;

      let waSuffix = '';
      try {
        const waResp = await fetch('/api/send-wa', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            tenantId: activeTenant?.id,
            message: piketWaMessage,
          }),
        });
        const waJson = await waResp.json().catch(() => ({ success: false }));
        if (waJson?.success) {
          waSuffix = ' & notifikasi WA grup terkirim.';
        } else if (waJson?.code === 'WA_TOKEN_NOT_CONFIGURED') {
          waSuffix = ' (WA grup dilewati: Fonnte sekolah belum diatur).';
        } else {
          waSuffix = ` (WA grup gagal: ${waJson?.error || 'cek integrasi WA'}).`;
        }
      } catch {
        waSuffix = ' (Notifikasi WA grup dilewati).';
      }

      setStatusMessage(
        publishedToLms
          ? `Laporan piket tersimpan, tugas dibagikan ke LMS siswa${waSuffix}`
          : `Laporan piket berhasil disimpan${waSuffix}`
      );
      setStatus('success');
      
      // Reset form
      setStudents([]);
      setSelectedClass('');
      setSearchClass('');
      setAbsentTeacher('');
      setAbsentTeacherId('');
      setSubject('');
      setMateri('');
      setNotes('');
      setActiveAttachmentUrl('');
      setActiveAttachmentTitle('');
    } catch (error) {
      console.error(error);
      setStatus('error');
    } finally {
      setIsSubmitting(false);
      setTimeout(() => setStatus('idle'), 5000);
    }
  };

  return (
    <div className="space-y-6">
      {/* JADWAL & ROTASI GURU PIKET RESMI DARI KURIKULUM */}
      <div className="bg-amber-50 border border-amber-200 p-5 rounded-xl shadow-sm space-y-4">
        <div className="flex items-start space-x-4">
          <div className="bg-amber-100 p-3 rounded-full text-amber-600 shrink-0">
            <AlertCircle className="w-6 h-6" />
          </div>
          <div className="flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="font-bold text-amber-900 text-lg">Mode &amp; Jadwal Guru Piket</h4>
              {piketRotation.find((p) => Number(p.dayIndex) === todayIdx && p.teacherId === profile?.uid) && (
                <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300">
                  <ShieldCheck className="w-3.5 h-3.5" /> Anda Petugas Piket Hari Ini
                </span>
              )}
            </div>
            <p className="text-amber-800 text-sm mt-1">
              Rotasi petugas piket ditetapkan oleh Waka Kurikulum. Gunakan panel ini untuk mengambil alih kelas kosong dan mencatat laporan piket harian.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 pt-2 border-t border-amber-200/70">
          {PIKET_DAY_NAMES.map((dayName, idx) => {
            const assigned = piketRotation.find((p) => Number(p.dayIndex) === idx);
            const isToday = idx === todayIdx;
            return (
              <div
                key={dayName}
                className={`p-2.5 rounded-lg border text-xs ${
                  isToday
                    ? 'bg-amber-200/70 border-amber-400 text-amber-950 font-bold'
                    : 'bg-white/80 border-amber-200/80 text-gray-700'
                }`}
              >
                <div className="text-[10px] uppercase tracking-wider opacity-75">
                  {dayName} {isToday ? '(Hari Ini)' : ''}
                </div>
                <div className="truncate mt-0.5 font-semibold">
                  {assigned?.teacherName || 'Belum diatur'}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ANTREAN TITIP TUGAS GURU BERHALANGAN HARI INI */}
      {todayAbsences.length > 0 && (
        <div className="bg-white p-5 rounded-xl border border-rose-200 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-gray-900 text-base flex items-center gap-2">
              <ClipboardList className="w-5 h-5 text-rose-600" />
              Antrean Izin &amp; Titip Tugas Hari Ini ({todayAbsences.filter((a) => a.status === 'OPEN').length} Menunggu)
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {todayAbsences.map((item) => {
              const isHandled = item.status === 'HANDLED';
              const isSelected = activeAbsenceId === item.id;
              return (
                <div
                  key={item.id}
                  className={`p-4 rounded-xl border transition-all space-y-2 ${
                    isHandled
                      ? 'bg-emerald-50/50 border-emerald-200'
                      : isSelected
                        ? 'bg-blue-50 border-blue-400 ring-2 ring-blue-100'
                        : 'bg-rose-50/40 border-rose-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-gray-900 text-sm">
                        Kelas {item.className} — {item.subject}
                      </div>
                      <div className="text-xs text-gray-600">
                        Guru: <strong>{item.teacherName}</strong> • {item.periodLabel}
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap ${
                        isHandled ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      {isHandled ? 'Sudah Ditangani' : item.reason}
                    </span>
                  </div>
                  <p className="text-xs text-gray-700 bg-white/90 p-2.5 rounded-lg border border-gray-100">
                    <strong>Instruksi Tugas:</strong> {item.taskInstructions}
                  </p>
                  {item.attachmentUrl && (
                    <a
                      href={item.attachmentUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Lampiran: {item.attachmentTitle || 'Buka Dokumen'}
                    </a>
                  )}
                  <div className="pt-1 flex justify-end">
                    {isHandled ? (
                      <span className="text-[11px] text-emerald-700 font-semibold">
                        Ditangani oleh {item.handledByName}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveAbsenceId(item.id);
                          setSearchClass(item.className);
                          setSubject(item.subject);
                          setAbsentTeacher(item.teacherName);
                          setAbsentTeacherId(item.teacherId || '');
                          setMateri(item.taskInstructions);
                          setNotes(`Titip tugas (${item.reason}) dari ${item.teacherName}`);
                          setActiveAttachmentUrl(item.attachmentUrl || '');
                          setActiveAttachmentTitle(item.attachmentTitle || '');
                          setShareTaskToLms(true);
                          fetchStudents(item.className);
                        }}
                        className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-3.5 py-1.5 rounded-lg transition-colors"
                      >
                        {isSelected ? 'Sedang Diisi di Bawah' : 'Ambil Alih Kelas Ini'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm space-y-4">
        <h3 className="font-bold text-gray-800 text-lg border-b pb-2">Informasi Kelas Pengganti</h3>
        
        <div className="mb-6 bg-blue-50 p-4 rounded-lg border border-blue-100">
          <label className="block text-sm font-medium text-blue-900 mb-2">Pilih Jadwal Hari Ini (Otomatis)</label>
          <select
            onChange={(e) => {
              const idx = e.target.value;
              if (idx !== '') {
                const s = todaySchedules[Number(idx)];
                setActiveAbsenceId(null);
                setSearchClass(s.className);
                setSubject(s.subject);
                setAbsentTeacher(teachers[s.teacherId] || '');
                setAbsentTeacherId(s.teacherId || '');
                setActiveAttachmentUrl('');
                setActiveAttachmentTitle('');
                fetchStudents(s.className);
              }
            }}
            className="w-full p-2.5 border border-blue-200 rounded-lg focus:ring-blue-500 focus:border-blue-500 bg-white"
          >
            <option value="">-- Pilih Jadwal Kelas yang Kosong --</option>
            {todaySchedules.map((s, idx) => (
              <option key={s.id} value={idx}>
                Jam ke-{s.periodIndex + 1}: {s.className} - {s.subject} (Guru: {teachers[s.teacherId] || 'Tidak diketahui'})
              </option>
            ))}
          </select>
          <p className="text-xs text-blue-600 mt-2">Memilih jadwal akan otomatis mengisi form di bawah.</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Pilih Kelas</label>
            <div className="flex space-x-2">
              {availableClasses.length > 0 ? (
                <select
                  value={searchClass}
                  onChange={(e) => {
                    setSearchClass(e.target.value);
                    if (e.target.value) fetchStudents(e.target.value);
                  }}
                  className="w-full p-2 border border-gray-300 rounded-lg focus:ring-blue-500 focus:border-blue-500 bg-white"
                >
                  <option value="">-- Pilih Kelas Sekolah --</option>
                  {availableClasses.map((cls) => (
                    <option key={cls} value={cls}>Kelas {cls}</option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={searchClass}
                  onChange={(e) => setSearchClass(e.target.value)}
                  placeholder="Contoh: XI-1"
                  className="w-full p-2 border border-gray-300 rounded-lg focus:ring-blue-500 focus:border-blue-500"
                />
              )}
              <button 
                onClick={() => fetchStudents()}
                disabled={loading || !searchClass}
                className="bg-blue-600 hover:bg-blue-700 text-white p-2 rounded-lg disabled:opacity-50 flex items-center justify-center"
                title="Muat daftar siswa"
              >
                {loading ? <span className="animate-spin text-xl">↻</span> : <Search className="w-5 h-5" />}
              </button>
            </div>
          </div>
          
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Nama Guru Berhalangan</label>
            <input
              type="text"
              value={absentTeacher}
              onChange={(e) => setAbsentTeacher(e.target.value)}
              placeholder="Contoh: Bpk. Budi Santoso"
              className="w-full p-2 border border-gray-300 rounded-lg focus:ring-blue-500 focus:border-blue-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Mata Pelajaran</label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Contoh: Fisika"
              className="w-full p-2 border border-gray-300 rounded-lg focus:ring-blue-500 focus:border-blue-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Pertemuan Ke</label>
            <input
              type="number"
              value={pertemuan}
              onChange={(e) => setPertemuan(e.target.value)}
              min="1"
              className="w-full p-2 border border-gray-300 rounded-lg focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
          
          <div className="md:col-span-2 space-y-2">
            <label className="block text-sm font-medium text-gray-700">Materi / Tugas yang Diberikan</label>
            <input
              type="text"
              value={materi}
              onChange={(e) => setMateri(e.target.value)}
              placeholder="Contoh: Mengerjakan LKS Halaman 45"
              className="w-full p-2 border border-gray-300 rounded-lg focus:ring-blue-500 focus:border-blue-500"
            />
            <label className="inline-flex items-center gap-2 text-xs text-gray-700 cursor-pointer select-none pt-1">
              <input
                type="checkbox"
                checked={shareTaskToLms}
                onChange={(e) => setShareTaskToLms(e.target.checked)}
                className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              />
              <span>
                Bagikan instruksi tugas ini ke <strong>Kelas Digital (LMS)</strong> siswa
                {activeAttachmentUrl ? ` (termasuk lampiran: ${activeAttachmentTitle || 'Dokumen'})` : ''}
              </span>
            </label>
          </div>

          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-gray-700 mb-1">Catatan Tambahan Piket</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contoh: Kelas kondusif, 2 siswa dipanggil ke BK."
              className="w-full p-2 border border-gray-300 rounded-lg focus:ring-blue-500 focus:border-blue-500"
              rows={3}
            />
          </div>
        </div>
      </div>

      {students.length > 0 && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
          <div className="p-4 bg-gray-50 border-b border-gray-200 flex justify-between items-center">
            <h3 className="font-semibold text-gray-800">Daftar Siswa - Kelas {selectedClass}</h3>
            <span className="bg-blue-100 text-blue-800 text-xs font-medium px-2.5 py-0.5 rounded-full">
              {students.length} Siswa
            </span>
          </div>
          
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-gray-700 uppercase bg-gray-50">
                <tr>
                  <th className="px-4 py-3 border-b">Nama Siswa</th>
                  <th className="px-4 py-3 border-b">NIS</th>
                  <th className="px-4 py-3 border-b">Status Kehadiran</th>
                </tr>
              </thead>
              <tbody>
                {students.map((student) => (
                  <tr key={student.uid} className="bg-white border-b hover:bg-gray-50">
                    <td className="px-4 py-3 font-medium text-gray-900">{student.name}</td>
                    <td className="px-4 py-3 text-gray-500">{student.nis || '-'}</td>
                    <td className="px-4 py-3">
                      <div className="space-y-1.5">
                        <div className="flex space-x-1">
                          {[
                            { id: 'H', label: 'H', title: 'Hadir (+4 Poin)', active: 'bg-green-100 text-green-700 border-green-300 ring-2 ring-green-400/60' },
                            { id: 'D', label: 'D', title: 'Dispensasi / Tugas Sekolah (+4 Poin)', active: 'bg-teal-100 text-teal-800 border-teal-300 ring-2 ring-teal-400/60' },
                            { id: 'T', label: 'T', title: 'Terlambat (+2 Poin)', active: 'bg-yellow-100 text-yellow-700 border-yellow-300 ring-2 ring-yellow-400/60' },
                            { id: 'I', label: 'I', title: 'Izin Pribadi (+1 Poin)', active: 'bg-blue-100 text-blue-700 border-blue-300 ring-2 ring-blue-400/60' },
                            { id: 'S', label: 'S', title: 'Sakit (+2 Poin)', active: 'bg-purple-100 text-purple-700 border-purple-300 ring-2 ring-purple-400/60' },
                            { id: 'A', label: 'A', title: 'Alfa (0 Poin)', active: 'bg-red-100 text-red-700 border-red-300 ring-2 ring-red-400/60' },
                          ].map((s) => (
                            <button
                              key={s.id}
                              type="button"
                              title={s.title}
                              onClick={() => setStudentStatus(student.uid, s.id)}
                              className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs border transition-all ${
                                student.status === s.id ? s.active : 'bg-gray-50 text-gray-400 border-gray-200 hover:bg-gray-100'
                              }`}
                            >
                              {s.label}
                            </button>
                          ))}
                        </div>
                        {student.status === 'D' && (
                          <input
                            type="text"
                            value={student.dispNote || ''}
                            onChange={(e) => setStudentDispNote(student.uid, e.target.value)}
                            placeholder="Alasan dispensasi (OSIS / Lomba / Panitia)..."
                            className="w-56 text-[11px] px-2 py-1 rounded border border-teal-300 bg-teal-50/70 text-teal-950 outline-none focus:border-teal-500"
                          />
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          
          <div className="p-4 bg-gray-50 border-t border-gray-200 flex justify-end">
            <button
              onClick={handleSubmit}
              disabled={isSubmitting || frozen || !absentTeacher || !subject}
              className={`flex items-center px-6 py-2.5 rounded-lg text-white font-medium ${
                isSubmitting || frozen || !absentTeacher || !subject ? 'bg-gray-400 cursor-not-allowed' : 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              {isSubmitting ? (
                <>
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                  Menyimpan...
                </>
              ) : (
                <>
                  <Save className="w-4 h-4 mr-2" />
                  Simpan Laporan Piket
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {status === 'success' && (
        <div className="fixed bottom-4 right-4 bg-green-600 text-white p-4 rounded-lg shadow-lg flex items-center">
          <CheckCircle className="w-5 h-5 mr-2" />
          {statusMessage}
        </div>
      )}
    </div>
  );
}
