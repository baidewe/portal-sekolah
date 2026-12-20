import {
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  addDoc,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import type { RaportExtracurricularItem } from '../academic/raportUtils';

/**
 * 2-Way Student Engagement & Talent Domain Service
 *
 * Collections in `app_documents` (strictly multi-tenant via `tenantId`, full Virtual & /demo parity):
 * 1. `lesson_reflections`      — Student Exit-Ticket feedback per attendance session (Siswa -> Guru -> KS)
 * 2. `extracurricular_catalog` — School extracurricular catalog (Kurikulum/Admin -> Siswa -> Pembina)
 * 3. `student_extracurriculars`— Student enrollment & coach grading (auto-flows into Wali Kelas E-Raport)
 * 4. `student_talent_profiles` — Interest clusters, Fase F elective preferences, career & verified portfolios
 * 5. `student_consultations`   — Structured subject Q&A + protected aspiration channel (Siswa <-> Guru/Wali Kelas)
 */

export const MAX_STUDENT_EXTRACURRICULARS = 2;

export type UnderstandingLevel = 1 | 2 | 3 | 4;
export type LessonPaceMood = 'menyenangkan' | 'pas' | 'terlalu_cepat' | 'butuh_contoh';

export const UNDERSTANDING_OPTIONS: Array<{
  value: UnderstandingLevel;
  label: string;
  shortLabel: string;
  scorePercent: number;
  badgeClass: string;
}> = [
  {
    value: 4,
    label: 'Sangat Paham',
    shortLabel: 'Sangat Paham',
    scorePercent: 100,
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  {
    value: 3,
    label: 'Paham',
    shortLabel: 'Paham',
    scorePercent: 80,
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  {
    value: 2,
    label: 'Masih Bingung Sebagian',
    shortLabel: 'Masih Bingung',
    scorePercent: 50,
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  {
    value: 1,
    label: 'Butuh Bimbingan Ulang',
    shortLabel: 'Butuh Bimbingan',
    scorePercent: 25,
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
];

export const PACE_OPTIONS: Array<{ value: LessonPaceMood; label: string }> = [
  { value: 'menyenangkan', label: 'Menyenangkan & Jelas' },
  { value: 'pas', label: 'Ritme Pas' },
  { value: 'terlalu_cepat', label: 'Agak Terlalu Cepat' },
  { value: 'butuh_contoh', label: 'Butuh Contoh Nyata' },
];

export const EXTRACURRICULAR_CATEGORIES = [
  'Wajib',
  'Olahraga',
  'Seni & Budaya',
  'Sains & Teknologi',
  'Keagamaan',
  'Kepemimpinan',
] as const;

export type ExtracurricularCategory = (typeof EXTRACURRICULAR_CATEGORIES)[number];

export const EXTRACURRICULAR_PREDICATES = ['Sangat Baik', 'Baik', 'Cukup'] as const;

export const INTEREST_CLUSTERS = [
  'Sains & Olimpiade',
  'Teknologi, Coding & Robotika',
  'Seni, Musik & Desain Visual',
  'Olahraga & Bela Diri',
  'Bahasa, Jurnalistik & Debat',
  'Organisasi & Kepemimpinan',
  'Kewirausahaan & Bisnis',
  'Sosial, Lingkungan & Relawan',
] as const;

export const FASE_F_ELECTIVE_SUBJECTS = [
  'Matematika Tingkat Lanjut',
  'Fisika',
  'Kimia',
  'Biologi',
  'Informatika',
  'Ekonomi',
  'Sosiologi',
  'Geografi',
  'Antropologi',
  'Bahasa Inggris Tingkat Lanjut',
  'Bahasa Arab / Asing Lainnya',
  'Prakarya & Kewirausahaan',
] as const;

export const CAREER_GOALS = [
  'Melanjutkan Kuliah (PTN / PTS)',
  'Sekolah Kedinasan / TNI-Polri',
  'Bekerja / Vokasi Profesional',
  'Wirausaha / Industri Kreatif',
  'Masih Eksplorasi Minat',
] as const;

export interface LessonReflection {
  id: string;
  tenantId: string;
  attendanceLogId: string;
  date: string; // YYYY-MM-DD
  className: string;
  subject: string;
  pertemuan?: string;
  materi?: string;
  teacherId: string;
  teacherName: string;
  studentId: string;
  studentName: string;
  isAnonymous: boolean;
  understanding: UnderstandingLevel;
  pace: LessonPaceMood;
  confusionNote?: string;
  questionToTeacher?: string;
  teacherReply?: string;
  teacherRepliedAt?: number;
  createdAt: number;
  updatedAt: number;
}

export interface ExtracurricularCatalogItem {
  id: string;
  tenantId: string;
  name: string;
  category: ExtracurricularCategory;
  coachTeacherId: string;
  coachTeacherName: string;
  scheduleDay: string;
  scheduleTime: string;
  location?: string;
  maxQuota: number;
  description?: string;
  isOpen: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface StudentExtracurricularEnrollment {
  id: string;
  tenantId: string;
  extracurricularId: string;
  extracurricularName: string;
  coachTeacherId: string;
  coachTeacherName: string;
  userId: string; // legacy compatibility with exportUtils/services
  studentId: string;
  studentName: string;
  className: string;
  status: 'active' | 'withdrawn';
  predicate: 'Sangat Baik' | 'Baik' | 'Cukup' | '';
  description: string;
  attendanceCount?: number;
  joinedAt: number;
  evaluatedAt?: number;
  updatedAt: number;
}

export interface StudentPortfolioItem {
  id: string;
  title: string;
  category: string;
  level: 'Sekolah' | 'Kabupaten/Kota' | 'Provinsi' | 'Nasional' | 'Mandiri';
  year: string;
  description: string;
  linkUrl?: string;
  verifiedStatus: 'pending' | 'verified' | 'rejected';
  verifiedBy?: string;
  verifiedAt?: number;
}

export interface StudentTalentProfile {
  id: string; // studentId
  tenantId: string;
  studentId: string;
  studentName: string;
  className: string;
  interestClusters: string[];
  strengthsNote: string;
  preferredElectives: string[];
  careerGoal: string;
  careerDetail: string;
  portfolios: StudentPortfolioItem[];
  updatedAt: number;
}

export interface StudentConsultationItem {
  id: string;
  tenantId: string;
  type: 'subject_question' | 'aspiration';
  studentId: string;
  studentName: string;
  className: string;
  isIdentityProtected: boolean;
  targetTeacherId?: string;
  targetTeacherName?: string;
  targetRole: 'teacher' | 'homeroom' | 'school';
  subject?: string;
  title: string;
  message: string;
  status: 'open' | 'replied' | 'resolved';
  replyText?: string;
  repliedByName?: string;
  repliedAt?: number;
  createdAt: number;
  updatedAt: number;
}

// ============================================================================
// Pure Aggregation & Mapping Utilities (Testable, Zero Side-Effects)
// ============================================================================

export function matchTenantScope(item: any, tenantId?: string): boolean {
  const tid = String(tenantId || '').trim();
  if (!tid || tid === 'default') return true;
  if (!item?.tenantId) return true;
  return String(item.tenantId) === tid;
}

export function understandingToPercent(level: number): number {
  if (level >= 4) return 100;
  if (level === 3) return 80;
  if (level === 2) return 50;
  return 25;
}

export interface SessionReflectionSummary {
  attendanceLogId: string;
  date: string;
  className: string;
  subject: string;
  pertemuan?: string;
  materi?: string;
  responseCount: number;
  avgUnderstandingPercent: number;
  needsHelpCount: number; // understanding <= 2
  unansweredQuestionsCount: number;
  topPace: LessonPaceMood | null;
  items: LessonReflection[];
}

export function summarizeReflectionsBySession(
  reflections: LessonReflection[]
): SessionReflectionSummary[] {
  const map = new Map<string, LessonReflection[]>();
  for (const r of reflections) {
    if (!r?.attendanceLogId) continue;
    const key = String(r.attendanceLogId);
    const list = map.get(key) || [];
    list.push(r);
    map.set(key, list);
  }

  const out: SessionReflectionSummary[] = [];
  for (const [logId, items] of map.entries()) {
    const first = items[0];
    const sumPct = items.reduce((s, r) => s + understandingToPercent(Number(r.understanding || 3)), 0);
    const avgUnderstandingPercent = Math.round(sumPct / items.length);
    const needsHelpCount = items.filter((r) => Number(r.understanding || 3) <= 2).length;
    const unansweredQuestionsCount = items.filter(
      (r) => Boolean(String(r.questionToTeacher || '').trim()) && !String(r.teacherReply || '').trim()
    ).length;

    const paceCounts = new Map<LessonPaceMood, number>();
    for (const r of items) {
      if (r.pace) paceCounts.set(r.pace, (paceCounts.get(r.pace) || 0) + 1);
    }
    let topPace: LessonPaceMood | null = null;
    let bestCount = 0;
    for (const [p, c] of paceCounts.entries()) {
      if (c > bestCount) {
        bestCount = c;
        topPace = p;
      }
    }

    out.push({
      attendanceLogId: logId,
      date: first.date || '',
      className: first.className || '',
      subject: first.subject || '',
      pertemuan: first.pertemuan,
      materi: first.materi,
      responseCount: items.length,
      avgUnderstandingPercent,
      needsHelpCount,
      unansweredQuestionsCount,
      topPace,
      items: [...items].sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0)),
    });
  }

  return out.sort((a, b) => b.date.localeCompare(a.date));
}

export function mapEnrollmentsToRaportExtracurriculars(
  enrollments: StudentExtracurricularEnrollment[]
): RaportExtracurricularItem[] {
  return enrollments
    .filter((e) => e && e.status !== 'withdrawn' && String(e.extracurricularName || '').trim())
    .map((e, idx) => ({
      id: String(e.id || e.extracurricularId || `ek_${idx}`),
      name: String(e.extracurricularName).trim(),
      predicate: e.predicate || 'Baik',
      description:
        String(e.description || '').trim() ||
        `Aktif mengikuti kegiatan ekstrakurikuler ${e.extracurricularName} dengan baik.`,
    }));
}

export function validateExtracurricularJoin(params: {
  catalogItem: ExtracurricularCatalogItem;
  currentActiveEnrollmentsForStudent: StudentExtracurricularEnrollment[];
  currentActiveCountInCatalogItem: number;
}): { ok: boolean; error?: string } {
  const { catalogItem, currentActiveEnrollmentsForStudent, currentActiveCountInCatalogItem } = params;
  if (!catalogItem.isOpen) {
    return { ok: false, error: 'Pendaftaran ekstrakurikuler ini sedang ditutup oleh sekolah.' };
  }
  const alreadyJoined = currentActiveEnrollmentsForStudent.some(
    (e) => e.extracurricularId === catalogItem.id && e.status === 'active'
  );
  if (alreadyJoined) {
    return { ok: false, error: 'Anda sudah terdaftar di ekstrakurikuler ini.' };
  }
  if (currentActiveEnrollmentsForStudent.length >= MAX_STUDENT_EXTRACURRICULARS) {
    return {
      ok: false,
      error: `Maksimal memilih ${MAX_STUDENT_EXTRACURRICULARS} ekstrakurikuler aktif. Keluar dari salah satu jika ingin mengganti.`,
    };
  }
  if (catalogItem.maxQuota > 0 && currentActiveCountInCatalogItem >= catalogItem.maxQuota) {
    return { ok: false, error: 'Kuota peserta ekstrakurikuler ini sudah penuh.' };
  }
  return { ok: true };
}

export interface TalentSchoolAnalytics {
  totalProfiles: number;
  clusterCounts: Array<{ name: string; count: number }>;
  electiveCounts: Array<{ name: string; count: number }>;
  careerCounts: Array<{ name: string; count: number }>;
  pendingPortfoliosCount: number;
  verifiedPortfoliosCount: number;
}

export function aggregateSchoolTalentAnalytics(
  profiles: StudentTalentProfile[]
): TalentSchoolAnalytics {
  const clusterMap = new Map<string, number>();
  const electiveMap = new Map<string, number>();
  const careerMap = new Map<string, number>();
  let pendingPortfoliosCount = 0;
  let verifiedPortfoliosCount = 0;

  for (const p of profiles) {
    for (const c of p.interestClusters || []) {
      const k = String(c || '').trim();
      if (k) clusterMap.set(k, (clusterMap.get(k) || 0) + 1);
    }
    for (const el of p.preferredElectives || []) {
      const k = String(el || '').trim();
      if (k) electiveMap.set(k, (electiveMap.get(k) || 0) + 1);
    }
    if (p.careerGoal) {
      careerMap.set(p.careerGoal, (careerMap.get(p.careerGoal) || 0) + 1);
    }
    for (const pf of p.portfolios || []) {
      if (pf.verifiedStatus === 'verified') verifiedPortfoliosCount += 1;
      else if (pf.verifiedStatus === 'pending') pendingPortfoliosCount += 1;
    }
  }

  const toSorted = (m: Map<string, number>) =>
    Array.from(m.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);

  return {
    totalProfiles: profiles.length,
    clusterCounts: toSorted(clusterMap),
    electiveCounts: toSorted(electiveMap),
    careerCounts: toSorted(careerMap),
    pendingPortfoliosCount,
    verifiedPortfoliosCount,
  };
}

// ============================================================================
// Multi-Tenant Firestore / MySQL Document Operations
// ============================================================================

export async function listLessonReflections(tenantId?: string): Promise<LessonReflection[]> {
  const snap = await getDocs(collection(db, 'lesson_reflections'));
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as any) }) as LessonReflection)
    .filter((r) => matchTenantScope(r, tenantId))
    .sort((a, b) => Number(b.updatedAt || b.createdAt || 0) - Number(a.updatedAt || a.createdAt || 0));
}

export async function saveLessonReflection(
  payload: Omit<LessonReflection, 'id' | 'createdAt' | 'updatedAt'> & { createdAt?: number }
): Promise<LessonReflection> {
  const id = `${payload.attendanceLogId}_${payload.studentId}`;
  const now = Date.now();
  const docData: LessonReflection = {
    ...payload,
    id,
    createdAt: payload.createdAt || now,
    updatedAt: now,
  };
  await setDoc(doc(db, 'lesson_reflections', id), docData, { merge: true });
  return docData;
}

export async function replyLessonReflection(reflectionId: string, replyText: string): Promise<void> {
  const now = Date.now();
  await updateDoc(doc(db, 'lesson_reflections', reflectionId), {
    teacherReply: replyText.trim(),
    teacherRepliedAt: now,
    updatedAt: now,
  });
}

export async function listExtracurricularCatalog(
  tenantId?: string
): Promise<ExtracurricularCatalogItem[]> {
  const snap = await getDocs(collection(db, 'extracurricular_catalog'));
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as any) }) as ExtracurricularCatalogItem)
    .filter((item) => matchTenantScope(item, tenantId))
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
}

export async function saveExtracurricularCatalogItem(
  item: Omit<ExtracurricularCatalogItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<string> {
  const now = Date.now();
  if (item.id) {
    await setDoc(
      doc(db, 'extracurricular_catalog', item.id),
      { ...item, updatedAt: now },
      { merge: true }
    );
    return item.id;
  }
  const ref = await addDoc(collection(db, 'extracurricular_catalog'), {
    ...item,
    createdAt: now,
    updatedAt: now,
  });
  return ref.id;
}

export async function deleteExtracurricularCatalogItem(id: string): Promise<void> {
  await deleteDoc(doc(db, 'extracurricular_catalog', id));
}

export async function listStudentExtracurriculars(
  tenantId?: string
): Promise<StudentExtracurricularEnrollment[]> {
  const snap = await getDocs(collection(db, 'student_extracurriculars'));
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as any) }) as StudentExtracurricularEnrollment)
    .filter((e) => matchTenantScope(e, tenantId));
}

export async function enrollStudentExtracurricular(params: {
  tenantId: string;
  catalogItem: ExtracurricularCatalogItem;
  studentId: string;
  studentName: string;
  className: string;
}): Promise<StudentExtracurricularEnrollment> {
  const id = `${params.catalogItem.id}_${params.studentId}`;
  const now = Date.now();
  const enrollment: StudentExtracurricularEnrollment = {
    id,
    tenantId: params.tenantId,
    extracurricularId: params.catalogItem.id,
    extracurricularName: params.catalogItem.name,
    coachTeacherId: params.catalogItem.coachTeacherId,
    coachTeacherName: params.catalogItem.coachTeacherName,
    userId: params.studentId,
    studentId: params.studentId,
    studentName: params.studentName,
    className: params.className,
    status: 'active',
    predicate: '',
    description: '',
    attendanceCount: 0,
    joinedAt: now,
    updatedAt: now,
  };
  await setDoc(doc(db, 'student_extracurriculars', id), enrollment, { merge: true });
  return enrollment;
}

export async function withdrawStudentExtracurricular(enrollmentId: string): Promise<void> {
  await updateDoc(doc(db, 'student_extracurriculars', enrollmentId), {
    status: 'withdrawn',
    updatedAt: Date.now(),
  });
}

export async function gradeStudentExtracurricular(
  enrollmentId: string,
  data: { predicate: 'Sangat Baik' | 'Baik' | 'Cukup'; description: string; attendanceCount?: number }
): Promise<void> {
  const now = Date.now();
  await updateDoc(doc(db, 'student_extracurriculars', enrollmentId), {
    predicate: data.predicate,
    description: data.description.trim(),
    ...(data.attendanceCount !== undefined ? { attendanceCount: data.attendanceCount } : {}),
    evaluatedAt: now,
    updatedAt: now,
  });
}

export async function getStudentTalentProfile(
  studentId: string
): Promise<StudentTalentProfile | null> {
  const snap = await getDoc(doc(db, 'student_talent_profiles', studentId));
  if (!snap.exists()) return null;
  return { id: snap.id, ...(snap.data() as any) } as StudentTalentProfile;
}

export async function listStudentTalentProfiles(
  tenantId?: string
): Promise<StudentTalentProfile[]> {
  const snap = await getDocs(collection(db, 'student_talent_profiles'));
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as any) }) as StudentTalentProfile)
    .filter((p) => matchTenantScope(p, tenantId));
}

export async function saveStudentTalentProfile(
  profile: Omit<StudentTalentProfile, 'id' | 'updatedAt'>
): Promise<StudentTalentProfile> {
  const now = Date.now();
  const full: StudentTalentProfile = {
    ...profile,
    id: profile.studentId,
    updatedAt: now,
  };
  await setDoc(doc(db, 'student_talent_profiles', profile.studentId), full, { merge: true });
  return full;
}

export async function verifyStudentPortfolioItem(params: {
  studentId: string;
  portfolioId: string;
  verifiedStatus: 'verified' | 'rejected';
  verifiedBy: string;
}): Promise<void> {
  const existing = await getStudentTalentProfile(params.studentId);
  if (!existing) return;
  const now = Date.now();
  const updatedPortfolios = (existing.portfolios || []).map((pf) =>
    pf.id === params.portfolioId
      ? {
          ...pf,
          verifiedStatus: params.verifiedStatus,
          verifiedBy: params.verifiedBy,
          verifiedAt: now,
        }
      : pf
  );
  await updateDoc(doc(db, 'student_talent_profiles', params.studentId), {
    portfolios: updatedPortfolios,
    updatedAt: now,
  });
}

export async function listStudentConsultations(
  tenantId?: string
): Promise<StudentConsultationItem[]> {
  const snap = await getDocs(collection(db, 'student_consultations'));
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as any) }) as StudentConsultationItem)
    .filter((c) => matchTenantScope(c, tenantId))
    .sort((a, b) => Number(b.updatedAt || b.createdAt || 0) - Number(a.updatedAt || a.createdAt || 0));
}

export async function createStudentConsultation(
  payload: Omit<StudentConsultationItem, 'id' | 'status' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const now = Date.now();
  const ref = await addDoc(collection(db, 'student_consultations'), {
    ...payload,
    status: 'open',
    createdAt: now,
    updatedAt: now,
  });
  return ref.id;
}

export async function replyStudentConsultation(
  consultationId: string,
  params: { replyText: string; repliedByName: string; status?: 'replied' | 'resolved' }
): Promise<void> {
  const now = Date.now();
  await updateDoc(doc(db, 'student_consultations', consultationId), {
    replyText: params.replyText.trim(),
    repliedByName: params.repliedByName,
    repliedAt: now,
    status: params.status || 'replied',
    updatedAt: now,
  });
}
