/**
 * Kurikulum Merdeka E-Raport Engine (Fase E & Fase F)
 *
 * Deterministic competency narrative generator & report-card compiler:
 * - Aggregates per-assessment / per-TP scores into 1 authoritative Final Score per subject per semester
 * - Identifies highest & lowest Tujuan Pembelajaran (TP) from linked Prota/Promes assessments
 * - Composes official 2-sentence Capaian Kompetensi narrative (zero AI token cost, editable by teacher)
 * - Classifies Fase (A-F) and Fase F Subject Groups (Kelompok Umum vs Kelompok Pilihan)
 * - Compiles semester absence summary (Sakit / Izin / Tanpa Keterangan) from dailyAttendanceUtils
 */

import {
  extractLogDateIso,
  normalizeAttendanceCode,
  resolveDailyStudentStatus,
} from './dailyAttendanceUtils';

export type RaportSubjectGroup = 'UMUM' | 'PILIHAN';
export type RaportCoverTheme = 'navy' | 'emerald' | 'maroon';
export type RaportPrintScope = 'grades_only' | 'front_matter' | 'full_bundle';

export interface StudentRaportBiodata {
  birthPlace?: string;
  birthDate?: string; // ISO YYYY-MM-DD
  gender?: 'Laki-Laki' | 'Perempuan' | '';
  religion?: string;
  previousEducation?: string;
  address?: string;
  fatherName?: string;
  motherName?: string;
  fatherJob?: string;
  motherJob?: string;
  parentAddressStreet?: string;
  parentAddressVillage?: string;
  parentAddressDistrict?: string;
  parentAddressCity?: string;
  parentAddressProvince?: string;
  guardianName?: string;
  guardianJob?: string;
  guardianAddress?: string;
  biodataStatus?: 'INCOMPLETE' | 'PENDING_VERIFICATION' | 'VERIFIED';
  biodataLocked?: boolean;
  biodataVerifiedBy?: string;
  biodataVerifiedAt?: number;
}

export interface RaportExtracurricularItem {
  id: string;
  name: string;
  predicate: 'Sangat Baik' | 'Baik' | 'Cukup';
  description: string;
}

export interface StudentRaportRecord {
  id?: string;
  tenantId: string;
  studentId: string;
  studentName: string;
  nisn?: string;
  className: string;
  academicYear: string;
  semester: string;
  phase: string;
  status: 'DRAFT' | 'PUBLISHED';
  extracurriculars: RaportExtracurricularItem[];
  homeroomNote: string;
  promotionStatus?: string; // Khusus Semester Genap: e.g. 'NAIK KE KELAS XII (DUA BELAS)'
  absenceOverride?: {
    sakit?: number;
    izin?: number;
    alpa?: number;
  } | null;
  // Snapshot of compiled rows when published (so Student & Parent views load fast & consistently)
  publishedSnapshot?: {
    subjects: StudentSubjectRaportRow[];
    overallAvg: number | null;
    absences: { sakit: number; izin: number; alpa: number };
    principalName?: string;
    principalNip?: string;
    homeroomTeacherName?: string;
    homeroomTeacherNip?: string;
    cityDateLabel?: string;
    studentBiodata?: StudentRaportBiodata;
    studentPhotoUrl?: string;
    nis?: string;
    coverTheme?: RaportCoverTheme;
  };
  publishedAt?: number | null;
  updatedAt: number;
  updatedBy?: string;
}

export interface TpScoreItem {
  tpId: string;
  tpText: string;
  babTitle?: string;
  avgScore: number;
  count: number;
  jpWeight: number;
}

export interface StudentSubjectRaportRow {
  subject: string;
  group: RaportSubjectGroup;
  finalScore: number;
  assessmentCount: number;
  highestTp: TpScoreItem | null;
  lowestTp: TpScoreItem | null;
  autoDescription: string;
  description: string; // teacher override if present, otherwise autoDescription
  hasTeacherOverride: boolean;
  tpBreakdown: TpScoreItem[];
}

const FASE_F_UMUM_PATTERNS = [
  /agama|pai|pabp|akidah|fiqih|quran|hadits|ski|aswaja/i,
  /pancasila|ppkn|pkn/i,
  /bahasa\s*indonesia|b\.\s*indo/i,
  /^matematika(\s*wajib|\s*umum)?$/i,
  /bahasa\s*inggris|b\.\s*ing/i,
  /pjok|penjas|olahraga|jasmani/i,
  /^sejarah(\s*indonesia|\s*wajib)?$/i,
  /seni|prakarya|sbk|budaya/i,
  /muatan\s*lokal|mulok|bahasa\s*(jawa|sunda|daerah)/i,
];

const FASE_F_PILIHAN_PATTERNS = [
  /matematika\s*(tingkat\s*lanjut|lanjutan|peminatan)/i,
  /fisika/i,
  /kimia/i,
  /biologi/i,
  /ekonomi/i,
  /geografi/i,
  /sosiologi/i,
  /antropologi/i,
  /informatika|\btik\b|komputer|pemrograman/i,
  /bahasa\s*(arab|jepang|jerman|mandarin|prancis|korea)/i,
  /pilihan|peminatan|lintas\s*minat/i,
];

/**
 * Strips raw TP codes ("TP 1.1:", "Bab 2 -") and standard leading clauses
 * ("Peserta didik mampu ...") so the phrase slots cleanly after
 * "Menunjukkan penguasaan yang baik dalam ..." / "Perlu peningkatan dalam ...".
 */
export function cleanTpForNarrative(rawText: string): string {
  let text = String(rawText || '').trim();
  if (!text) return '';

  // Remove leading codes like "TP 1.1:", "TP.2 -", "Bab 1:", "1."
  text = text.replace(/^(?:tp|bab|kd|materi)\s*\d+(?:\.\d+)*\s*[:.\-–—]\s*/i, '');
  text = text.replace(/^\d+(?:\.\d+)*\s*[:.\-–—)\]]\s*/, '');

  // Remove standard CP/TP subject lead-ins ("Peserta didik mampu ...", "Peserta didik memahami ...")
  text = text.replace(
    /^(?:peserta\s+didik|siswa|murid)\s+(?:diharapkan\s+)?(?:mampu\s+|dapat\s+|bisa\s+)?/i,
    ''
  );
  text = text.replace(/^(?:mampu|dapat)\s+/i, '');

  // Remove trailing punctuation and parenthetical JP/meeting annotations
  text = text.replace(/\(\s*\d+\s*(?:jp|pert(?:emuan)?\.?)\s*\)/gi, '').trim();
  text = text.replace(/[.。;:\s]+$/, '').trim();

  // Lowercase first letter unless it starts with an acronym (e.g. "AI", "P5", "UUD", "HOTS", "NKRI")
  if (text.length > 1 && !/^[A-Z0-9]{2,}\b/.test(text)) {
    text = text.charAt(0).toLowerCase() + text.slice(1);
  }
  return text;
}

export function buildCompetencyDescription(params: {
  highestTp?: string | null;
  lowestTp?: string | null;
  highestScore?: number | null;
  lowestScore?: number | null;
  finalScore: number;
  subject: string;
  kktp?: number;
}): string {
  const kktp = Number(params.kktp) || 75;
  const hiScore = params.highestScore ?? params.finalScore;
  const loScore = params.lowestScore ?? params.finalScore;

  const cleanHi = cleanTpForNarrative(params.highestTp || '');
  const cleanLo = cleanTpForNarrative(params.lowestTp || '');

  const strengthLevel =
    hiScore >= 90 ? 'sangat baik' : hiScore >= kktp ? 'baik' : 'cukup baik';

  const improvementPhrase =
    loScore < kktp ? 'Perlu bimbingan lebih lanjut dalam' : 'Perlu peningkatan dalam';

  if (!cleanHi && !cleanLo) {
    const subjLower = String(params.subject || 'mata pelajaran ini').trim();
    if (params.finalScore >= 90) {
      return `Menunjukkan penguasaan yang sangat baik terhadap seluruh tujuan pembelajaran ${subjLower} pada semester ini.`;
    }
    if (params.finalScore >= kktp) {
      return `Menunjukkan penguasaan yang baik terhadap tujuan pembelajaran ${subjLower} pada semester ini. Terus tingkatkan ketelitian dan pendalaman materi.`;
    }
    return `Menunjukkan penguasaan yang cukup pada sebagian materi ${subjLower}. Perlu bimbingan lebih lanjut agar seluruh tujuan pembelajaran tercapai optimal.`;
  }

  const parts: string[] = [];
  if (cleanHi) {
    parts.push(`Menunjukkan penguasaan yang ${strengthLevel} dalam ${cleanHi}.`);
  }

  // Only add a second sentence for lowest TP if it is distinct from highest TP OR score is below KKTP
  if (cleanLo && (cleanLo.toLowerCase() !== cleanHi.toLowerCase() || loScore < kktp)) {
    parts.push(`${improvementPhrase} ${cleanLo}.`);
  } else if (cleanHi && loScore < 90) {
    parts.push(`Terus tingkatkan konsistensi latihan dan penerapan konsep ${String(params.subject || '').trim()}.`);
  }

  return parts.join(' ');
}

export function inferPhaseFromClassName(className: string, schoolLevel?: string): string {
  const cls = String(className || '').trim().toUpperCase();
  if (/^(XII|XI|11|12)\b/.test(cls)) return 'F';
  if (/^(X|10)\b/.test(cls)) return 'E';
  if (/^(IX|VIII|VII|7|8|9)\b/.test(cls)) return 'D';
  if (/^(VI|V|5|6)\b/.test(cls)) return 'C';
  if (/^(IV|III|3|4)\b/.test(cls)) return 'B';
  if (/^(II|I|1|2)\b/.test(cls)) return 'A';
  const lvl = String(schoolLevel || '').toUpperCase();
  if (lvl === 'SMA' || lvl === 'MA' || lvl === 'SMK') return 'E';
  if (lvl === 'SMP' || lvl === 'MTS') return 'D';
  return 'E';
}

export function classifySubjectGroup(
  subject: string,
  configuredGroups?: Record<string, RaportSubjectGroup> | null
): RaportSubjectGroup {
  const raw = String(subject || '').trim();
  if (!raw) return 'UMUM';

  if (configuredGroups) {
    const exact = configuredGroups[raw];
    if (exact === 'UMUM' || exact === 'PILIHAN') return exact;
    const lowerKey = raw.toLowerCase();
    for (const [k, v] of Object.entries(configuredGroups)) {
      if (k.trim().toLowerCase() === lowerKey && (v === 'UMUM' || v === 'PILIHAN')) {
        return v;
      }
    }
  }

  if (FASE_F_PILIHAN_PATTERNS.some((rx) => rx.test(raw))) return 'PILIHAN';
  if (FASE_F_UMUM_PATTERNS.some((rx) => rx.test(raw))) return 'UMUM';
  return 'UMUM';
}

export function extractProtaTpOptions(protaDoc: any, semesterFilter?: string): Array<{
  id: string;
  bab: string;
  tp: string;
  semester: string;
  jp: number;
  label: string;
}> {
  if (!protaDoc) return [];
  const docs = Array.isArray(protaDoc) ? protaDoc : [protaDoc];
  const normSem = String(semesterFilter || '').trim().toLowerCase();

  const matchesSemester = (rawSem: string) => {
    if (!normSem) return true;
    const s = rawSem.trim().toLowerCase();
    if (!s) return true;
    return s.includes(normSem) || normSem.includes(s);
  };

  const formatSemLabel = (rawSem: string): string => {
    const lower = String(rawSem || '').trim().toLowerCase();
    if (lower.includes('genap')) return 'Genap';
    if (lower.includes('ganjil')) return 'Ganjil';
    return String(rawSem || '').trim();
  };

  const results: Array<{
    id: string;
    bab: string;
    tp: string;
    semester: string;
    jp: number;
    label: string;
  }> = [];
  const seen = new Set<string>();

  const pushUnique = (entry: {
    id: string;
    bab: string;
    tp: string;
    semester: string;
    jp: number;
  }) => {
    const cleanBab = entry.bab.trim();
    const cleanTp = entry.tp.trim();
    if (!cleanBab && !cleanTp) return;
    if (!matchesSemester(entry.semester)) return;
    const semLabel = formatSemLabel(entry.semester);
    const dedupKey = `${semLabel.toLowerCase()}::${(cleanTp || cleanBab).toLowerCase()}`;
    if (seen.has(dedupKey)) return;
    seen.add(dedupKey);
    results.push({
      id: entry.id,
      bab: cleanBab || cleanTp,
      tp: cleanTp || cleanBab,
      semester: semLabel,
      jp: Math.max(1, Number(entry.jp) || 2),
      label: cleanBab && cleanTp && cleanTp !== cleanBab ? `${cleanBab} — ${cleanTp}` : cleanTp || cleanBab,
    });
  };

  for (const doc of docs) {
    if (!doc || typeof doc !== 'object') continue;
    const docSem = formatSemLabel(String(doc.semesterName || doc.semester || doc.semesterId || ''));
    const ganjilJpPerMeeting =
      Number(doc.ganjilAvailableMeetings) > 0 && Number(doc.ganjilAvailableJP) > 0
        ? Math.max(1, Math.round(Number(doc.ganjilAvailableJP) / Number(doc.ganjilAvailableMeetings)))
        : Math.max(1, Number(doc.jpPerWeek) || 2);
    const genapJpPerMeeting =
      Number(doc.genapAvailableMeetings) > 0 && Number(doc.genapAvailableJP) > 0
        ? Math.max(1, Math.round(Number(doc.genapAvailableJP) / Number(doc.genapAvailableMeetings)))
        : Math.max(1, Number(doc.jpPerWeek) || 2);

    // 1. Modern Prota/Promes structured `chapters[].tps[]`
    if (Array.isArray(doc.chapters) && doc.chapters.length > 0) {
      doc.chapters.forEach((ch: any, chIdx: number) => {
        if (!ch) return;
        const bab = String(ch.title || ch.bab || `Bab ${chIdx + 1}`).trim();
        const chSem = formatSemLabel(String(ch.semester || docSem || ''));
        const jpPerMeeting = chSem.toLowerCase() === 'genap' ? genapJpPerMeeting : ganjilJpPerMeeting;
        const tps = Array.isArray(ch.tps) ? ch.tps : [];

        if (tps.length > 0) {
          tps.forEach((tpItem: any, tpIdx: number) => {
            if (!tpItem) return;
            const tpText = String(tpItem.description || tpItem.tp || tpItem.tujuanPembelajaran || '').trim();
            if (!tpText) return;
            const meetings = Math.max(1, Number(tpItem.meetings || 1));
            pushUnique({
              id: String(tpItem.id || `${ch.id || `ch_${chIdx + 1}`}_tp_${tpIdx + 1}`),
              bab,
              tp: tpText,
              semester: chSem,
              jp: Math.max(1, Number(tpItem.jp || tpItem.alokasiJp) || meetings * jpPerMeeting),
            });
          });
        } else if (bab) {
          pushUnique({
            id: String(ch.id || `ch_${chIdx + 1}`),
            bab,
            tp: bab,
            semester: chSem,
            jp: Math.max(1, Number(ch.targetJP || ch.jp) || jpPerMeeting * 2),
          });
        }
      });
    }

    // 2. Legacy `items[]` or `topics[]`
    const rawItems = Array.isArray(doc.items)
      ? doc.items
      : Array.isArray(doc.topics)
        ? doc.topics
        : [];
    rawItems.forEach((item: any, idx: number) => {
      if (!item) return;
      const bab = String(item.bab || item.title || item.materi || `Bab ${idx + 1}`).trim();
      const tp = String(item.tp || item.tujuanPembelajaran || item.description || bab).trim();
      pushUnique({
        id: String(item.id || `tp_${idx + 1}`),
        bab,
        tp,
        semester: String(item.semester || docSem || ''),
        jp: Math.max(1, Number(item.jp || item.alokasiJp || 2)),
      });
    });

    // 3. Legacy `materials[]` (fallback when chapters is empty)
    if ((!Array.isArray(doc.chapters) || doc.chapters.length === 0) && Array.isArray(doc.materials)) {
      doc.materials.forEach((mat: any, idx: number) => {
        if (!mat) return;
        const bab = String(mat.title || mat.bab || `Bab ${idx + 1}`).trim();
        const tp = String(mat.tp || mat.description || bab).trim();
        pushUnique({
          id: String(mat.id || `mat_${idx + 1}`),
          bab,
          tp,
          semester: String(mat.semester || docSem || ''),
          jp: Math.max(1, Number(mat.targetJP || mat.jp || 2)),
        });
      });
    }
  }

  return results;
}

export function computeStudentSubjectRaport(params: {
  studentId: string;
  subject: string;
  assessments: any[];
  grades: any[];
  protaDoc?: any;
  semesterName?: string;
  kktp?: number;
  subjectGroups?: Record<string, RaportSubjectGroup> | null;
  teacherDescriptionOverride?: string | null;
}): StudentSubjectRaportRow | null {
  const {
    studentId,
    subject,
    assessments,
    grades,
    protaDoc,
    semesterName,
    kktp = 75,
    subjectGroups,
    teacherDescriptionOverride,
  } = params;

  const normSubj = String(subject || '').trim().toLowerCase();
  const assById = new Map<string, any>();
  for (const a of assessments || []) {
    if (a?.id) assById.set(a.id, a);
  }

  const protaOptions = extractProtaTpOptions(protaDoc, semesterName);
  const protaById = new Map(protaOptions.map((o) => [o.id, o]));

  const studentGrades = (grades || []).filter((g) => {
    if (g?.studentId !== studentId || typeof g?.score !== 'number') return false;
    const ass = assById.get(g.assessmentId);
    const gSubj = String(g.subject || ass?.subject || '').trim().toLowerCase();
    return gSubj === normSubj;
  });

  if (studentGrades.length === 0) return null;

  // Group scores by TP (if linked on assessment) to find strongest & weakest TP
  const tpMap = new Map<string, { tpId: string; tpText: string; babTitle?: string; scores: number[]; jpWeight: number }>();

  for (const g of studentGrades) {
    const ass = assById.get(g.assessmentId);
    const tpId = String(ass?.tpId || '').trim();
    const protaItem = tpId ? protaById.get(tpId) : undefined;
    const tpText = String(ass?.tpText || protaItem?.tp || ass?.tpLabel || '').trim();
    const babTitle = String(ass?.tpBab || protaItem?.bab || '').trim();
    const jpWeight = protaItem?.jp || Number(ass?.jpWeight || 1) || 1;

    if (tpText) {
      const bucketKey = tpId || tpText.toLowerCase();
      const existing = tpMap.get(bucketKey) || {
        tpId: tpId || bucketKey,
        tpText,
        babTitle,
        scores: [],
        jpWeight,
      };
      existing.scores.push(Number(g.score));
      tpMap.set(bucketKey, existing);
    }
  }

  const tpBreakdown: TpScoreItem[] = Array.from(tpMap.values()).map((entry) => ({
    tpId: entry.tpId,
    tpText: entry.tpText,
    babTitle: entry.babTitle,
    avgScore: Math.round(entry.scores.reduce((s, v) => s + v, 0) / entry.scores.length),
    count: entry.scores.length,
    jpWeight: entry.jpWeight,
  }));

  // Compute 1 authoritative Final Score for the semester
  let finalScore: number;
  if (tpBreakdown.length >= 2) {
    // Average across TPs (weighted slightly if JP weights differ; equal when jpWeight identical)
    const totalWeight = tpBreakdown.reduce((s, t) => s + Math.max(1, t.jpWeight), 0);
    const weightedSum = tpBreakdown.reduce((s, t) => s + t.avgScore * Math.max(1, t.jpWeight), 0);
    finalScore = Math.round(weightedSum / Math.max(1, totalWeight));
  } else {
    finalScore = Math.round(
      studentGrades.reduce((s, g) => s + Number(g.score), 0) / studentGrades.length
    );
  }

  // Pick highest & lowest TP
  let highestTp: TpScoreItem | null = null;
  let lowestTp: TpScoreItem | null = null;
  if (tpBreakdown.length > 0) {
    const sorted = [...tpBreakdown].sort((a, b) => b.avgScore - a.avgScore);
    highestTp = sorted[0];
    lowestTp = sorted[sorted.length - 1];
  } else if (protaOptions.length > 0) {
    // Graceful bridge when teacher has Prota/Promes ready but hasn't tagged assessments yet:
    // Use first & last TP of semester as gentle suggestion, clearly editable by teacher.
    highestTp = {
      tpId: protaOptions[0].id,
      tpText: protaOptions[0].tp,
      babTitle: protaOptions[0].bab,
      avgScore: finalScore,
      count: studentGrades.length,
      jpWeight: protaOptions[0].jp,
    };
    if (protaOptions.length > 1) {
      const last = protaOptions[protaOptions.length - 1];
      lowestTp = {
        tpId: last.id,
        tpText: last.tp,
        babTitle: last.bab,
        avgScore: finalScore,
        count: studentGrades.length,
        jpWeight: last.jp,
      };
    }
  }

  const autoDescription = buildCompetencyDescription({
    highestTp: highestTp?.tpText,
    lowestTp: lowestTp?.tpText,
    highestScore: highestTp?.avgScore,
    lowestScore: lowestTp?.avgScore,
    finalScore,
    subject,
    kktp,
  });

  const cleanOverride = String(teacherDescriptionOverride || '').trim();
  return {
    subject,
    group: classifySubjectGroup(subject, subjectGroups),
    finalScore,
    assessmentCount: studentGrades.length,
    highestTp,
    lowestTp,
    autoDescription,
    description: cleanOverride || autoDescription,
    hasTeacherOverride: Boolean(cleanOverride),
    tpBreakdown,
  };
}

export function computeSemesterAbsenceSummary(params: {
  studentUid: string;
  attendanceLogs: any[];
  tenantId?: string;
  startDate?: string;
  endDate?: string;
}): { sakit: number; izin: number; alpa: number; hadir: number; bolosParsial: number } {
  const { studentUid, attendanceLogs, tenantId, startDate, endDate } = params;
  const matchTenant = (item: any) => !tenantId || !item?.tenantId || item.tenantId === tenantId;

  const byDate = new Map<string, Array<{ status: string }>>();
  for (const log of attendanceLogs || []) {
    if (!matchTenant(log)) continue;
    if (!Array.isArray(log.students)) continue;
    const dateIso = extractLogDateIso(log);
    if (!dateIso) continue;
    if (startDate && dateIso < startDate) continue;
    if (endDate && dateIso > endDate) continue;

    const st = log.students.find((s: any) => (s.uid || s.id) === studentUid);
    if (!st) continue;
    const code = normalizeAttendanceCode(st.status) || 'H';
    const list = byDate.get(dateIso) || [];
    list.push({ status: code });
    byDate.set(dateIso, list);
  }

  let sakit = 0;
  let izin = 0;
  let alpa = 0;
  let hadir = 0;
  let bolosParsial = 0;

  for (const recs of byDate.values()) {
    const res = resolveDailyStudentStatus(recs);
    if (res.detailKind === 'H') hadir += 1;
    else if (res.detailKind === 'P') bolosParsial += 1;
    else if (res.detailKind === 'S') sakit += 1;
    else if (res.detailKind === 'I') izin += 1;
    else if (res.detailKind === 'A') alpa += 1;
  }

  return { sakit, izin, alpa, hadir, bolosParsial };
}

export function formatIndonesianDateLong(d = new Date()): string {
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function formatBirthPlaceDate(place?: string, isoDate?: string): string {
  const cleanPlace = String(place || '').trim();
  const rawDate = String(isoDate || '').trim();
  let datePart = '';
  if (rawDate) {
    const parsed = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
      ? new Date(`${rawDate}T00:00:00`)
      : new Date(rawDate);
    if (!Number.isNaN(parsed.getTime())) {
      datePart = formatIndonesianDateLong(parsed);
    } else {
      datePart = rawDate;
    }
  }
  if (cleanPlace && datePart) return `${cleanPlace}, ${datePart}`;
  return cleanPlace || datePart || '-';
}

export function extractStudentBiodataFromUser(user: any): StudentRaportBiodata {
  if (!user) return {};
  return {
    birthPlace: String(user.birthPlace || user.tempatLahir || '').trim(),
    birthDate: String(user.birthDate || user.tanggalLahir || '').trim(),
    gender:
      user.gender === 'Laki-Laki' || user.gender === 'L' || user.jenisKelamin === 'Laki-Laki'
        ? 'Laki-Laki'
        : user.gender === 'Perempuan' || user.gender === 'P' || user.jenisKelamin === 'Perempuan'
          ? 'Perempuan'
          : '',
    religion: String(user.religion || user.agama || '').trim(),
    previousEducation: String(user.previousEducation || user.asalSekolah || '').trim(),
    address: String(user.address || user.alamat || '').trim(),
    fatherName: String(user.fatherName || user.namaAyah || '').trim(),
    motherName: String(user.motherName || user.namaIbu || '').trim(),
    fatherJob: String(user.fatherJob || user.pekerjaanAyah || '').trim(),
    motherJob: String(user.motherJob || user.pekerjaanIbu || '').trim(),
    parentAddressStreet: String(user.parentAddressStreet || user.address || '').trim(),
    parentAddressVillage: String(user.parentAddressVillage || '').trim(),
    parentAddressDistrict: String(user.parentAddressDistrict || '').trim(),
    parentAddressCity: String(user.parentAddressCity || '').trim(),
    parentAddressProvince: String(user.parentAddressProvince || '').trim(),
    guardianName: String(user.guardianName || '').trim(),
    guardianJob: String(user.guardianJob || '').trim(),
    guardianAddress: String(user.guardianAddress || '').trim(),
    biodataStatus: user.biodataStatus,
    biodataLocked: Boolean(user.biodataLocked),
    biodataVerifiedBy: user.biodataVerifiedBy,
    biodataVerifiedAt: user.biodataVerifiedAt,
  };
}

export function computeStudentBiodataCompleteness(user: any): {
  filled: number;
  total: number;
  percent: number;
  status: 'VERIFIED' | 'PENDING_VERIFICATION' | 'INCOMPLETE';
} {
  const b = extractStudentBiodataFromUser(user);
  const coreFields = [
    b.birthPlace,
    b.birthDate,
    b.gender,
    b.religion,
    b.previousEducation,
    b.address,
    b.fatherName,
    b.motherName,
    b.fatherJob,
    b.motherJob,
  ];
  const filled = coreFields.filter((v) => String(v || '').trim().length > 0).length;
  const total = coreFields.length;
  const percent = Math.round((filled / total) * 100);

  if (b.biodataLocked || b.biodataStatus === 'VERIFIED') {
    return { filled, total, percent, status: 'VERIFIED' };
  }
  if (b.biodataStatus === 'PENDING_VERIFICATION' || filled >= 6) {
    return { filled, total, percent, status: 'PENDING_VERIFICATION' };
  }
  return { filled, total, percent, status: 'INCOMPLETE' };
}

export function getOfficialLevelAndMinistry(jenjang?: string, schoolName?: string): {
  levelHeading: string;
  ministryLine: string;
} {
  const combined = `${String(jenjang || '')} ${String(schoolName || '')}`.toUpperCase();
  if (/\bMA\b|MADRASAH ALIYAH/.test(combined)) {
    return {
      levelHeading: 'MADRASAH ALIYAH (MA)',
      ministryLine: 'KEMENTERIAN AGAMA REPUBLIK INDONESIA',
    };
  }
  if (/\bMTS\b|MADRASAH TSANAWIYAH/.test(combined)) {
    return {
      levelHeading: 'MADRASAH TSANAWIYAH (MTs)',
      ministryLine: 'KEMENTERIAN AGAMA REPUBLIK INDONESIA',
    };
  }
  if (/\bMI\b|MADRASAH IBTIDAIYAH/.test(combined)) {
    return {
      levelHeading: 'MADRASAH IBTIDAIYAH (MI)',
      ministryLine: 'KEMENTERIAN AGAMA REPUBLIK INDONESIA',
    };
  }
  if (/\bSMK\b|KEJURUAN/.test(combined)) {
    return {
      levelHeading: 'SEKOLAH MENENGAH KEJURUAN (SMK)',
      ministryLine: 'KEMENTERIAN PENDIDIKAN DASAR DAN MENENGAH REPUBLIK INDONESIA',
    };
  }
  if (/\bSMP\b|PERTAMA/.test(combined)) {
    return {
      levelHeading: 'SEKOLAH MENENGAH PERTAMA (SMP)',
      ministryLine: 'KEMENTERIAN PENDIDIKAN DASAR DAN MENENGAH REPUBLIK INDONESIA',
    };
  }
  if (/\bSD\b|SEKOLAH DASAR/.test(combined)) {
    return {
      levelHeading: 'SEKOLAH DASAR (SD)',
      ministryLine: 'KEMENTERIAN PENDIDIKAN DASAR DAN MENENGAH REPUBLIK INDONESIA',
    };
  }
  return {
    levelHeading: 'SEKOLAH MENENGAH ATAS (SMA)',
    ministryLine: 'KEMENTERIAN PENDIDIKAN DASAR DAN MENENGAH REPUBLIK INDONESIA',
  };
}
