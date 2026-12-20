import React, { useEffect, useState, useMemo, useCallback } from 'react';
import {
  Trophy,
  Sparkles,
  MessageCircleQuestion,
  CheckCircle2,
  Plus,
  Trash2,
  Send,
  Shield,
  Users,
  Clock,
  Save,
  Award,
  ExternalLink,
  AlertCircle,
} from 'lucide-react';
import { collection, getDocs } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useTenant } from '../../foundation/tenant/TenantContext';
import {
  MAX_STUDENT_EXTRACURRICULARS,
  INTEREST_CLUSTERS,
  FASE_F_ELECTIVE_SUBJECTS,
  CAREER_GOALS,
  listExtracurricularCatalog,
  listStudentExtracurriculars,
  enrollStudentExtracurricular,
  withdrawStudentExtracurricular,
  validateExtracurricularJoin,
  getStudentTalentProfile,
  saveStudentTalentProfile,
  listStudentConsultations,
  createStudentConsultation,
  matchTenantScope,
  type ExtracurricularCatalogItem,
  type StudentExtracurricularEnrollment,
  type StudentPortfolioItem,
  type StudentConsultationItem,
} from '../../domains/student/studentEngagementService';

interface StudentEngagementHubProps {
  profile: any;
}

interface ClassSubjectTeacher {
  subject: string;
  teacherId: string;
  teacherName: string;
}

export default function StudentEngagementHub({ profile }: StudentEngagementHubProps) {
  const { activeTenant } = useTenant();
  const tenantId = activeTenant?.id || 'default';
  const studentId = profile?.uid || '';
  const studentName = profile?.name || profile?.displayName || 'Siswa';
  const className = profile?.className || '';

  const [subTab, setSubTab] = useState<'ekskul' | 'bakat' | 'konsultasi'>('ekskul');
  const [loading, setLoading] = useState(true);

  // 1. Extracurricular state
  const [catalog, setCatalog] = useState<ExtracurricularCatalogItem[]>([]);
  const [allEnrollments, setAllEnrollments] = useState<StudentExtracurricularEnrollment[]>([]);
  const [ekskulMsg, setEkskulMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busyEkskulId, setBusyEkskulId] = useState<string | null>(null);

  // 2. Talent & Portfolio state
  const [interestClusters, setInterestClusters] = useState<string[]>([]);
  const [preferredElectives, setPreferredElectives] = useState<string[]>([]);
  const [careerGoal, setCareerGoal] = useState<string>(CAREER_GOALS[0]);
  const [careerDetail, setCareerDetail] = useState('');
  const [strengthsNote, setStrengthsNote] = useState('');
  const [portfolios, setPortfolios] = useState<StudentPortfolioItem[]>([]);
  const [savingTalent, setSavingTalent] = useState(false);
  const [talentSavedMsg, setTalentSavedMsg] = useState<string | null>(null);

  // Add portfolio mini form
  const [showAddPf, setShowAddPf] = useState(false);
  const [pfTitle, setPfTitle] = useState('');
  const [pfCategory, setPfCategory] = useState('Prestasi / Lomba');
  const [pfLevel, setPfLevel] = useState<StudentPortfolioItem['level']>('Sekolah');
  const [pfYear, setPfYear] = useState(String(new Date().getFullYear()));
  const [pfDesc, setPfDesc] = useState('');
  const [pfLink, setPfLink] = useState('');

  // 3. Consultation & Aspiration state
  const [consultations, setConsultations] = useState<StudentConsultationItem[]>([]);
  const [classTeachers, setClassTeachers] = useState<ClassSubjectTeacher[]>([]);
  const [consultType, setConsultType] = useState<'subject_question' | 'aspiration'>('subject_question');
  const [selectedTeacherKey, setSelectedTeacherKey] = useState('');
  const [consultTitle, setConsultTitle] = useState('');
  const [consultMessage, setConsultMessage] = useState('');
  const [protectIdentity, setProtectIdentity] = useState(false);
  const [sendingConsult, setSendingConsult] = useState(false);
  const [consultNotice, setConsultNotice] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!studentId) return;
    setLoading(true);
    try {
      const [cats, enrs, talent, cons, schedSnap, usersSnap] = await Promise.all([
        listExtracurricularCatalog(tenantId),
        listStudentExtracurriculars(tenantId),
        getStudentTalentProfile(studentId),
        listStudentConsultations(tenantId),
        getDocs(collection(db, 'schedules')),
        getDocs(collection(db, 'users')),
      ]);

      setCatalog(cats);
      setAllEnrollments(enrs);

      if (talent) {
        setInterestClusters(Array.isArray(talent.interestClusters) ? talent.interestClusters : []);
        setPreferredElectives(Array.isArray(talent.preferredElectives) ? talent.preferredElectives : []);
        setCareerGoal(talent.careerGoal || CAREER_GOALS[0]);
        setCareerDetail(talent.careerDetail || '');
        setStrengthsNote(talent.strengthsNote || '');
        setPortfolios(Array.isArray(talent.portfolios) ? talent.portfolios : []);
      }

      setConsultations(cons.filter((c) => c.studentId === studentId));

      // Resolve subject teachers teaching student's class
      const userMap = new Map<string, string>();
      usersSnap.docs.forEach((d) => {
        const u = d.data() as any;
        if (u && matchTenantScope(u, tenantId)) {
          userMap.set(d.id, String(u.name || u.displayName || 'Guru'));
          if (u.uid) userMap.set(String(u.uid), String(u.name || u.displayName || 'Guru'));
        }
      });

      const normCls = className.trim().toLowerCase();
      const pairMap = new Map<string, ClassSubjectTeacher>();
      schedSnap.docs.forEach((d) => {
        const s = d.data() as any;
        if (!s || !matchTenantScope(s, tenantId)) return;
        const sCls = String(s.className || '').trim().toLowerCase();
        if (normCls && sCls && sCls !== normCls) return;
        const tid = String(s.teacherId || '').trim();
        const subj = String(s.subject || '').trim();
        if (!tid || !subj) return;
        const key = `${tid}__${subj}`;
        if (!pairMap.has(key)) {
          pairMap.set(key, {
            subject: subj,
            teacherId: tid,
            teacherName: s.teacherName || userMap.get(tid) || 'Guru Mapel',
          });
        }
      });
      const list = Array.from(pairMap.values()).sort((a, b) => a.subject.localeCompare(b.subject));
      setClassTeachers(list);
      if (list.length > 0 && !selectedTeacherKey) {
        setSelectedTeacherKey(`${list[0].teacherId}__${list[0].subject}`);
      }
    } catch (err) {
      console.error('Failed loading student engagement hub:', err);
    } finally {
      setLoading(false);
    }
  }, [studentId, tenantId, className, selectedTeacherKey]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const myActiveEnrollments = useMemo(
    () => allEnrollments.filter((e) => e.studentId === studentId && e.status === 'active'),
    [allEnrollments, studentId]
  );

  const enrollmentCountByCatalog = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of allEnrollments) {
      if (e.status === 'active') {
        map.set(e.extracurricularId, (map.get(e.extracurricularId) || 0) + 1);
      }
    }
    return map;
  }, [allEnrollments]);

  const handleJoinEkskul = async (item: ExtracurricularCatalogItem) => {
    setEkskulMsg(null);
    const check = validateExtracurricularJoin({
      catalogItem: item,
      currentActiveEnrollmentsForStudent: myActiveEnrollments,
      currentActiveCountInCatalogItem: enrollmentCountByCatalog.get(item.id) || 0,
    });
    if (!check.ok) {
      setEkskulMsg({ type: 'err', text: check.error || 'Tidak dapat mendaftar.' });
      return;
    }
    setBusyEkskulId(item.id);
    try {
      const enrolled = await enrollStudentExtracurricular({
        tenantId,
        catalogItem: item,
        studentId,
        studentName,
        className: className || '-',
      });
      setAllEnrollments((prev) => [...prev.filter((e) => e.id !== enrolled.id), enrolled]);
      setEkskulMsg({ type: 'ok', text: `Berhasil mendaftar ekstrakurikuler ${item.name}.` });
    } catch (err) {
      console.error(err);
      setEkskulMsg({ type: 'err', text: 'Gagal mendaftar ekstrakurikuler.' });
    } finally {
      setBusyEkskulId(null);
    }
  };

  const handleLeaveEkskul = async (enr: StudentExtracurricularEnrollment) => {
    setBusyEkskulId(enr.extracurricularId);
    setEkskulMsg(null);
    try {
      await withdrawStudentExtracurricular(enr.id);
      setAllEnrollments((prev) =>
        prev.map((e) => (e.id === enr.id ? { ...e, status: 'withdrawn' } : e))
      );
      setEkskulMsg({ type: 'ok', text: `Anda keluar dari ${enr.extracurricularName}.` });
    } catch (err) {
      console.error(err);
      setEkskulMsg({ type: 'err', text: 'Gagal membatalkan keikutsertaan.' });
    } finally {
      setBusyEkskulId(null);
    }
  };

  const toggleItem = (list: string[], setList: React.Dispatch<React.SetStateAction<string[]>>, val: string, max: number) => {
    if (list.includes(val)) {
      setList(list.filter((x) => x !== val));
    } else if (list.length < max) {
      setList([...list, val]);
    }
  };

  const handleSaveTalent = async (nextPortfolios?: StudentPortfolioItem[]) => {
    if (!studentId || savingTalent) return;
    setSavingTalent(true);
    setTalentSavedMsg(null);
    try {
      await saveStudentTalentProfile({
        tenantId,
        studentId,
        studentName,
        className: className || '-',
        interestClusters,
        strengthsNote: strengthsNote.trim(),
        preferredElectives,
        careerGoal,
        careerDetail: careerDetail.trim(),
        portfolios: nextPortfolios ?? portfolios,
      });
      setTalentSavedMsg('Profil bakat, minat & portofolio tersimpan ke data sekolah.');
      setTimeout(() => setTalentSavedMsg(null), 3000);
    } catch (err) {
      console.error(err);
      setTalentSavedMsg('Gagal menyimpan profil bakat.');
    } finally {
      setSavingTalent(false);
    }
  };

  const handleAddPortfolio = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pfTitle.trim()) return;
    const item: StudentPortfolioItem = {
      id: `pf_${Date.now()}`,
      title: pfTitle.trim(),
      category: pfCategory,
      level: pfLevel,
      year: pfYear.trim() || String(new Date().getFullYear()),
      description: pfDesc.trim(),
      linkUrl: pfLink.trim() || undefined,
      verifiedStatus: 'pending',
    };
    const next = [item, ...portfolios];
    setPortfolios(next);
    setPfTitle('');
    setPfDesc('');
    setPfLink('');
    setShowAddPf(false);
    await handleSaveTalent(next);
  };

  const handleDeletePortfolio = async (pfId: string) => {
    const next = portfolios.filter((p) => p.id !== pfId);
    setPortfolios(next);
    await handleSaveTalent(next);
  };

  const handleSendConsultation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consultTitle.trim() || !consultMessage.trim() || sendingConsult) return;
    setSendingConsult(true);
    setConsultNotice(null);
    try {
      const matched = classTeachers.find((t) => `${t.teacherId}__${t.subject}` === selectedTeacherKey);
      const id = await createStudentConsultation({
        tenantId,
        type: consultType,
        studentId,
        studentName,
        className: className || '-',
        isIdentityProtected: consultType === 'aspiration' ? protectIdentity : false,
        targetTeacherId: consultType === 'subject_question' ? matched?.teacherId : undefined,
        targetTeacherName: consultType === 'subject_question' ? matched?.teacherName : 'Wali Kelas & Sekolah',
        targetRole: consultType === 'subject_question' ? 'teacher' : 'homeroom',
        subject: consultType === 'subject_question' ? matched?.subject : undefined,
        title: consultTitle.trim(),
        message: consultMessage.trim(),
      });
      const created: StudentConsultationItem = {
        id,
        tenantId,
        type: consultType,
        studentId,
        studentName,
        className: className || '-',
        isIdentityProtected: consultType === 'aspiration' ? protectIdentity : false,
        targetTeacherId: consultType === 'subject_question' ? matched?.teacherId : undefined,
        targetTeacherName: consultType === 'subject_question' ? matched?.teacherName : 'Wali Kelas & Sekolah',
        targetRole: consultType === 'subject_question' ? 'teacher' : 'homeroom',
        subject: consultType === 'subject_question' ? matched?.subject : undefined,
        title: consultTitle.trim(),
        message: consultMessage.trim(),
        status: 'open',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      setConsultations((prev) => [created, ...prev]);
      setConsultTitle('');
      setConsultMessage('');
      setProtectIdentity(false);
      setConsultNotice('Pesan terkirim. Balasan guru/wali kelas akan muncul di riwayat bawah.');
    } catch (err) {
      console.error(err);
      setConsultNotice('Gagal mengirim pesan.');
    } finally {
      setSendingConsult(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 space-y-6">
      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-4">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSubTab('ekskul')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
              subTab === 'ekskul'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            <Trophy className="w-4 h-4" />
            <span>Ekstrakurikuler ({myActiveEnrollments.length}/{MAX_STUDENT_EXTRACURRICULARS})</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('bakat')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
              subTab === 'bakat'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            <span>Bakat, Minat &amp; Portofolio</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('konsultasi')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
              subTab === 'konsultasi'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            <MessageCircleQuestion className="w-4 h-4" />
            <span>Tanya Guru &amp; Aspirasi ({consultations.length})</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-gray-500">Memuat layanan siswa...</div>
      ) : subTab === 'ekskul' ? (
        <div className="space-y-6">
          {ekskulMsg && (
            <div
              className={`px-4 py-2.5 rounded-xl text-xs font-semibold border flex items-center gap-2 ${
                ekskulMsg.type === 'ok'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-rose-50 text-rose-700 border-rose-200'
              }`}
            >
              {ekskulMsg.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{ekskulMsg.text}</span>
            </div>
          )}

          {/* Active Enrolled Extracurriculars */}
          {myActiveEnrollments.length > 0 && (
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-gray-600 mb-3">
                Ekstrakurikuler Pilihanmu
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {myActiveEnrollments.map((enr) => (
                  <div
                    key={enr.id}
                    className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-gray-900">{enr.extracurricularName}</p>
                          <p className="text-xs text-gray-600 mt-0.5">Pembina: {enr.coachTeacherName}</p>
                        </div>
                        {enr.predicate && (
                          <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                            {enr.predicate}
                          </span>
                        )}
                      </div>
                      {enr.description && (
                        <p className="text-xs text-gray-700 mt-2 bg-white/80 rounded-lg p-2.5 border border-blue-100">
                          {enr.description}
                        </p>
                      )}
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={busyEkskulId === enr.extracurricularId}
                        onClick={() => handleLeaveEkskul(enr)}
                        className="text-xs font-semibold text-rose-600 hover:text-rose-800 disabled:opacity-50"
                      >
                        Batalkan Pilihan
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Available School Extracurricular Catalog */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-gray-600 mb-3">
              Daftar Ekstrakurikuler Sekolah (Maks. {MAX_STUDENT_EXTRACURRICULARS} Pilihan Aktif)
            </h4>
            {catalog.length === 0 ? (
              <div className="py-10 text-center bg-gray-50 rounded-xl border border-dashed border-gray-200 text-xs text-gray-500">
                Belum ada daftar ekstrakurikuler yang dibuka oleh sekolah.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {catalog.map((item) => {
                  const count = enrollmentCountByCatalog.get(item.id) || 0;
                  const isJoined = myActiveEnrollments.some((e) => e.extracurricularId === item.id);
                  const isFull = item.maxQuota > 0 && count >= item.maxQuota;
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-gray-200 bg-white p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-700 text-[10px] font-bold">
                            {item.category}
                          </span>
                          <span
                            className={`text-[11px] font-semibold inline-flex items-center gap-1 ${
                              isFull ? 'text-rose-600' : 'text-gray-500'
                            }`}
                          >
                            <Users className="w-3 h-3" />
                            {count}/{item.maxQuota || '∞'}
                          </span>
                        </div>
                        <h5 className="text-sm font-bold text-gray-900">{item.name}</h5>
                        <p className="text-xs text-gray-600">Pembina: {item.coachTeacherName}</p>
                        <p className="text-xs text-gray-500 flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          {item.scheduleDay}, {item.scheduleTime}
                          {item.location ? ` · ${item.location}` : ''}
                        </p>
                        {item.description && (
                          <p className="text-xs text-gray-500 pt-1 line-clamp-2">{item.description}</p>
                        )}
                      </div>

                      <div>
                        {isJoined ? (
                          <span className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Terdaftar
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={!item.isOpen || isFull || busyEkskulId === item.id}
                            onClick={() => handleJoinEkskul(item)}
                            className="w-full py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors disabled:opacity-40"
                          >
                            {!item.isOpen
                              ? 'Pendaftaran Ditutup'
                              : isFull
                                ? 'Kuota Penuh'
                                : busyEkskulId === item.id
                                  ? 'Memproses...'
                                  : 'Daftar Ekskul Ini'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : subTab === 'bakat' ? (
        <div className="space-y-6">
          {talentSavedMsg && (
            <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>{talentSavedMsg}</span>
            </div>
          )}

          {/* Interest Clusters */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-gray-600 mb-2">
              Klaster Bakat &amp; Minat Utama (Pilih maks. 3)
            </label>
            <div className="flex flex-wrap gap-2">
              {INTEREST_CLUSTERS.map((cluster) => {
                const active = interestClusters.includes(cluster);
                return (
                  <button
                    key={cluster}
                    type="button"
                    onClick={() => toggleItem(interestClusters, setInterestClusters, cluster, 3)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                      active
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                    }`}
                  >
                    {cluster}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Fase F Elective Subjects */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-gray-600 mb-2">
              Preferensi Mata Pelajaran Pilihan / Peminatan (Pilih maks. 4)
            </label>
            <div className="flex flex-wrap gap-2">
              {FASE_F_ELECTIVE_SUBJECTS.map((subj) => {
                const active = preferredElectives.includes(subj);
                return (
                  <button
                    key={subj}
                    type="button"
                    onClick={() => toggleItem(preferredElectives, setPreferredElectives, subj, 4)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                      active
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                    }`}
                  >
                    {subj}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Career Plan & Strengths */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">
                Rencana Setelah Lulus
              </label>
              <select
                value={careerGoal}
                onChange={(e) => setCareerGoal(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-xs bg-white outline-none focus:border-blue-500"
              >
                {CAREER_GOALS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">
                Target Jurusan / Bidang Impian
              </label>
              <input
                type="text"
                value={careerDetail}
                onChange={(e) => setCareerDetail(e.target.value)}
                placeholder="Contoh: Teknik Informatika / Kedokteran / Desain Produk"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-xs bg-white outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">
              Potensi Diri / Hal yang Ingin Dikembangkan di Sekolah
            </label>
            <textarea
              value={strengthsNote}
              onChange={(e) => setStrengthsNote(e.target.value)}
              rows={2}
              placeholder="Ceritakan bakat khusus, target lomba/olimpiade, atau dukungan yang kamu harapkan dari sekolah..."
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-xs bg-white outline-none focus:border-blue-500 resize-none"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={savingTalent}
              onClick={() => handleSaveTalent()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingTalent ? 'Menyimpan...' : 'Simpan Profil Bakat & Minat'}</span>
            </button>
          </div>

          {/* Portfolios & Achievements */}
          <div className="pt-4 border-t border-gray-100 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-gray-600 flex items-center gap-1.5">
                <Award className="w-4 h-4 text-amber-500" />
                <span>Etalase Karya &amp; Prestasi ({portfolios.length})</span>
              </h4>
              <button
                type="button"
                onClick={() => setShowAddPf((v) => !v)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{showAddPf ? 'Batal' : 'Tambah Karya / Prestasi'}</span>
              </button>
            </div>

            {showAddPf && (
              <form
                onSubmit={handleAddPortfolio}
                className="rounded-xl bg-gray-50 border border-gray-200 p-4 space-y-3"
              >
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <input
                    type="text"
                    required
                    value={pfTitle}
                    onChange={(e) => setPfTitle(e.target.value)}
                    placeholder="Judul karya / prestasi (mis: Juara 2 OSN Fisika)"
                    className="md:col-span-2 border border-gray-300 rounded-lg px-3 py-1.5 text-xs bg-white outline-none focus:border-indigo-500"
                  />
                  <select
                    value={pfLevel}
                    onChange={(e) => setPfLevel(e.target.value as any)}
                    className="border border-gray-300 rounded-lg px-3 py-1.5 text-xs bg-white outline-none focus:border-indigo-500"
                  >
                    {['Sekolah', 'Kabupaten/Kota', 'Provinsi', 'Nasional', 'Mandiri'].map((lv) => (
                      <option key={lv} value={lv}>
                        Tingkat {lv}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <input
                    type="text"
                    value={pfCategory}
                    onChange={(e) => setPfCategory(e.target.value)}
                    placeholder="Kategori (Lomba / Proyek / Karya Tulis)"
                    className="border border-gray-300 rounded-lg px-3 py-1.5 text-xs bg-white outline-none focus:border-indigo-500"
                  />
                  <input
                    type="text"
                    value={pfYear}
                    onChange={(e) => setPfYear(e.target.value)}
                    placeholder="Tahun"
                    className="border border-gray-300 rounded-lg px-3 py-1.5 text-xs bg-white outline-none focus:border-indigo-500"
                  />
                  <input
                    type="url"
                    value={pfLink}
                    onChange={(e) => setPfLink(e.target.value)}
                    placeholder="Tautan karya / bukti (opsional)"
                    className="border border-gray-300 rounded-lg px-3 py-1.5 text-xs bg-white outline-none focus:border-indigo-500"
                  />
                </div>
                <textarea
                  value={pfDesc}
                  onChange={(e) => setPfDesc(e.target.value)}
                  rows={2}
                  placeholder="Ringkasan singkat karya atau pencapaian..."
                  className="w-full border border-gray-300 rounded-lg px-3 py-1.5 text-xs bg-white outline-none focus:border-indigo-500 resize-none"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                  >
                    Simpan Karya
                  </button>
                </div>
              </form>
            )}

            {portfolios.length === 0 ? (
              <p className="text-xs text-gray-500 py-4 text-center bg-gray-50 rounded-xl border border-dashed border-gray-200">
                Belum ada karya atau prestasi tercatat.
              </p>
            ) : (
              <div className="space-y-2.5">
                {portfolios.map((pf) => (
                  <div
                    key={pf.id}
                    className="rounded-xl border border-gray-200 bg-white p-3.5 flex items-start justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-gray-900">{pf.title}</span>
                        <span className="px-2 py-0.5 rounded bg-gray-100 text-gray-600 text-[10px] font-semibold">
                          {pf.category} · {pf.level} ({pf.year})
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            pf.verifiedStatus === 'verified'
                              ? 'bg-emerald-100 text-emerald-800'
                              : pf.verifiedStatus === 'rejected'
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {pf.verifiedStatus === 'verified'
                            ? 'Terverifikasi Sekolah'
                            : pf.verifiedStatus === 'rejected'
                              ? 'Perlu Perbaikan'
                              : 'Menunggu Verifikasi'}
                        </span>
                      </div>
                      {pf.description && <p className="text-xs text-gray-600">{pf.description}</p>}
                      {pf.linkUrl && (
                        <a
                          href={pf.linkUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Lihat Tautan Karya</span>
                        </a>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeletePortfolio(pf.id)}
                      className="p-1 text-gray-400 hover:text-rose-600 shrink-0"
                      title="Hapus"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Consultation / Aspiration Form */}
          <form
            onSubmit={handleSendConsultation}
            className="rounded-xl border border-gray-200 bg-gray-50/60 p-4 space-y-3"
          >
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setConsultType('subject_question')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                  consultType === 'subject_question'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-gray-700 border-gray-200'
                }`}
              >
                Tanya Guru Mapel
              </button>
              <button
                type="button"
                onClick={() => setConsultType('aspiration')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                  consultType === 'aspiration'
                    ? 'bg-violet-600 text-white border-violet-600'
                    : 'bg-white text-gray-700 border-gray-200'
                }`}
              >
                Aspirasi / Curhat ke Wali Kelas
              </button>
            </div>

            {consultType === 'subject_question' && (
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Pilih Mata Pelajaran &amp; Guru
                </label>
                <select
                  value={selectedTeacherKey}
                  onChange={(e) => setSelectedTeacherKey(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-1.5 text-xs bg-white outline-none focus:border-blue-500"
                >
                  {classTeachers.length === 0 ? (
                    <option value="">Belum ada jadwal guru di kelas ini</option>
                  ) : (
                    classTeachers.map((t) => (
                      <option key={`${t.teacherId}__${t.subject}`} value={`${t.teacherId}__${t.subject}`}>
                        {t.subject} — {t.teacherName}
                      </option>
                    ))
                  )}
                </select>
              </div>
            )}

            <input
              type="text"
              required
              value={consultTitle}
              onChange={(e) => setConsultTitle(e.target.value)}
              placeholder={
                consultType === 'subject_question'
                  ? 'Topik pertanyaan (mis: Cara menyelesaikan soal latihan no 4)'
                  : 'Judul aspirasi / masukan (mis: Usulan kegiatan kelas atau kendala belajar)'
              }
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-xs bg-white outline-none focus:border-blue-500"
            />

            <textarea
              required
              rows={3}
              value={consultMessage}
              onChange={(e) => setConsultMessage(e.target.value)}
              placeholder="Tulis pertanyaan atau aspirasi dengan jelas dan sopan..."
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-xs bg-white outline-none focus:border-blue-500 resize-none"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              {consultType === 'aspiration' ? (
                <label className="inline-flex items-center gap-2 text-xs text-gray-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={protectIdentity}
                    onChange={(e) => setProtectIdentity(e.target.checked)}
                    className="rounded border-gray-300 text-violet-600 focus:ring-violet-500"
                  />
                  <Shield className="w-3.5 h-3.5 text-violet-500" />
                  <span>Tandai sebagai rahasia (khusus Wali Kelas / Kepala Sekolah)</span>
                </label>
              ) : (
                <span />
              )}

              <button
                type="submit"
                disabled={sendingConsult}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{sendingConsult ? 'Mengirim...' : 'Kirim Pesan'}</span>
              </button>
            </div>

            {consultNotice && (
              <p className="text-xs font-semibold text-emerald-700">{consultNotice}</p>
            )}
          </form>

          {/* Consultation History */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-gray-600">
              Riwayat Konsultasi &amp; Balasan ({consultations.length})
            </h4>
            {consultations.length === 0 ? (
              <p className="text-xs text-gray-500 py-6 text-center bg-gray-50 rounded-xl border border-dashed border-gray-200">
                Belum ada riwayat pertanyaan atau aspirasi.
              </p>
            ) : (
              consultations.map((c) => (
                <div key={c.id} className="rounded-xl border border-gray-200 bg-white p-4 text-xs space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          c.type === 'aspiration'
                            ? 'bg-violet-100 text-violet-800'
                            : 'bg-blue-100 text-blue-800'
                        }`}
                      >
                        {c.type === 'aspiration' ? 'Aspirasi' : c.subject || 'Tanya Guru'}
                      </span>
                      <span className="font-bold text-gray-900">{c.title}</span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        c.status === 'open'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-100 text-emerald-700'
                      }`}
                    >
                      {c.status === 'open' ? 'Menunggu Balasan' : 'Dibalas'}
                    </span>
                  </div>
                  <p className="text-gray-700">{c.message}</p>
                  {c.replyText && (
                    <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-2.5 text-emerald-950">
                      <span className="font-bold text-emerald-800">
                        Balasan {c.repliedByName || c.targetTeacherName}:{' '}
                      </span>
                      {c.replyText}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
