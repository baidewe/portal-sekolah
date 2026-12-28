import { computeLegalDocumentSha256 } from '../legal/legalDocumentService';

export type ProtaSemesterKey = 'ganjil' | 'genap';

export function resolveSemesterKeyFromMaster(
  semester?: { type?: string; name?: string } | null
): ProtaSemesterKey {
  const raw = String(semester?.type || semester?.name || '')
    .trim()
    .toLowerCase();
  return raw.includes('genap') ? 'genap' : 'ganjil';
}

export function formatSemesterDisplayName(
  semester?: { type?: string; name?: string } | null
): string {
  const raw = String(semester?.type || semester?.name || '').trim();
  if (!raw) return '';
  if (raw.toLowerCase().includes('genap')) return 'Genap';
  if (raw.toLowerCase().includes('ganjil')) return 'Ganjil';
  return raw;
}

export interface ProtaChapterTpRange {
  id: string;
  code: string;
  description: string;
  meetings: number;
  startMeeting: number;
  endMeeting: number;
}

export interface ProtaChapterOption {
  id: string;
  title: string;
  semester: ProtaSemesterKey | '';
  targetJP: number;
  meetings: number;
  startMeeting?: number;
  endMeeting?: number;
  jpPerMeeting?: number;
  cpElement?: string;
  tpSummaries?: string[];
  tps?: ProtaChapterTpRange[];
}

/**
 * Extracts all Prota/Promes chapters (Ganjil + Genap) from structured `chapters[]`
 * with fallback to legacy `materials[]`, ordering the active Mesin Waktu semester first.
 */
export function extractProtaChapterOptions(
  protaDocs: Array<Record<string, any>>,
  activeSemesterKey: ProtaSemesterKey = 'ganjil'
): ProtaChapterOption[] {
  const collected: ProtaChapterOption[] = [];
  const seen = new Set<string>();

  for (const doc of protaDocs || []) {
    if (!doc || typeof doc !== 'object') continue;
    const legacyList = Array.isArray(doc.materials) ? doc.materials : [];
    const legacyById = new Map<string, any>();
    const legacyByTitle = new Map<string, any>();
    for (const m of legacyList) {
      if (m?.id) legacyById.set(String(m.id), m);
      if (m?.title) legacyByTitle.set(String(m.title).trim().toLowerCase(), m);
    }

    const ganjilJpPerMeeting =
      Number(doc.ganjilAvailableMeetings) > 0 && Number(doc.ganjilAvailableJP) > 0
        ? Number(doc.ganjilAvailableJP) / Number(doc.ganjilAvailableMeetings)
        : Math.max(1, Number(doc.jpPerWeek) || 2);
    const genapJpPerMeeting =
      Number(doc.genapAvailableMeetings) > 0 && Number(doc.genapAvailableJP) > 0
        ? Number(doc.genapAvailableJP) / Number(doc.genapAvailableMeetings)
        : Math.max(1, Number(doc.jpPerWeek) || 2);

    if (Array.isArray(doc.chapters) && doc.chapters.length > 0) {
      const semMeetingCursor: Record<ProtaSemesterKey, number> = { ganjil: 1, genap: 1 };
      for (const ch of doc.chapters) {
        const title = String(ch?.title || '').trim();
        if (!title) continue;
        const sem: ProtaSemesterKey =
          String(ch?.semester || '').toLowerCase() === 'genap' ? 'genap' : 'ganjil';
        const dedupKey = `${sem}::${title.toLowerCase()}`;
        if (seen.has(dedupKey)) continue;
        seen.add(dedupKey);

        const tps = Array.isArray(ch?.tps) ? ch.tps : [];
        let tpCursor = semMeetingCursor[sem];
        const tpRanges: ProtaChapterTpRange[] = [];
        for (let tIdx = 0; tIdx < tps.length; tIdx++) {
          const tp = tps[tIdx];
          const tpMeetings = Math.max(1, Number(tp?.meetings || 1));
          const tpStart = tpCursor;
          const tpEnd = tpStart + tpMeetings - 1;
          tpCursor = tpEnd + 1;
          const desc = String(tp?.description || tp?.tp || '').trim();
          if (!desc) continue;
          tpRanges.push({
            id: String(tp?.id || `${ch?.id || title}_tp_${tIdx + 1}`),
            code: String(tp?.code || '').trim(),
            description: desc,
            meetings: tpMeetings,
            startMeeting: tpStart,
            endMeeting: tpEnd,
          });
        }
        const meetings = Math.max(
          1,
          tps.reduce((sum: number, tp: any) => sum + Math.max(1, Number(tp?.meetings || 1)), 0)
        );
        const startMeeting = semMeetingCursor[sem];
        const endMeeting = startMeeting + meetings - 1;
        semMeetingCursor[sem] = endMeeting + 1;

        const matchedLegacy = legacyById.get(String(ch?.id || '')) || legacyByTitle.get(title.toLowerCase());
        const jpPerMeeting = Math.max(1, Math.round(sem === 'genap' ? genapJpPerMeeting : ganjilJpPerMeeting));
        const targetJP =
          matchedLegacy && Number(matchedLegacy.targetJP) > 0
            ? Number(matchedLegacy.targetJP)
            : Math.max(1, Math.round(meetings * jpPerMeeting));

        collected.push({
          id: String(ch?.id || `${doc.id}_${sem}_${title}`),
          title,
          semester: sem,
          targetJP,
          meetings,
          startMeeting,
          endMeeting,
          jpPerMeeting,
          cpElement: ch?.cpElement ? String(ch.cpElement) : undefined,
          tpSummaries: tpRanges.map((t) => (t.code ? `${t.code}: ${t.description}` : t.description)),
          tps: tpRanges,
        });
      }
    } else if (legacyList.length > 0) {
      const inferredSem: ProtaSemesterKey | '' = String(doc.semesterName || doc.semesterId || '')
        .toLowerCase()
        .includes('genap')
        ? 'genap'
        : String(doc.semesterName || doc.semesterId || '')
            .toLowerCase()
            .includes('ganjil')
          ? 'ganjil'
          : '';
      for (const m of legacyList) {
        const title = String(m?.title || '').trim();
        if (!title) continue;
        const dedupKey = `${inferredSem}::${title.toLowerCase()}`;
        if (seen.has(dedupKey)) continue;
        seen.add(dedupKey);

        collected.push({
          id: String(m?.id || `${doc.id}_${title}`),
          title,
          semester: inferredSem,
          targetJP: Number(m?.targetJP || 0),
          meetings: Number(m?.meetings || 0),
          cpElement: m?.cpElement ? String(m.cpElement) : undefined,
        });
      }
    }
  }

  const semRank = (s: ProtaSemesterKey | '') => {
    if (s === activeSemesterKey) return 0;
    if (s === 'ganjil' || s === 'genap') return 1;
    return 2;
  };

  return collected
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => {
      const rankDiff = semRank(a.item.semester) - semRank(b.item.semester);
      if (rankDiff !== 0) return rankDiff;
      return a.idx - b.idx;
    })
    .map((x) => x.item);
}

export type ProtaApprovalStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'CURRICULUM_VERIFIED'
  | 'APPROVED'
  | 'VERIFIED'; // Legacy compatibility (treated as curriculum-verified)

export interface MeetingSlotItem {
  meetingNumber: number;
  date: string; // YYYY-MM-DD
  month: number; // 1..12
  year: number;
  weekOfMonth: number; // 1..5
  dayIndex: number;
  dayName: string;
  jp: number;
}

export interface BlockedSlotItem {
  date: string;
  month: number;
  year: number;
  weekOfMonth: number;
  description: string;
  jp: number;
}

export interface SemesterCalcSummary {
  jpPerWeek: number;
  teachingDays: number[];
  schedulePatternLabel: string;
  effectiveWeeks: number;
  effectiveMeetings: number;
  holidayMeetingsCut: number;
  holidayDatesCut: { date: string; description: string }[];
  holidayDeductedJP: number;
  availableJP: number;
  meetingSlots: MeetingSlotItem[];
  blockedSlots: BlockedSlotItem[];
  semesterRange: { start: string; end: string; semesterName: string };
  source: 'calendar_precision' | 'teaching_load_fallback';
}

export interface AnnualCalcSummary {
  academicYearName: string;
  activeSemesterKey: ProtaSemesterKey;
  jpPerWeek: number;
  teachingDays: number[];
  schedulePatternLabel: string;
  source: 'calendar_precision' | 'teaching_load_fallback';
  ganjil: SemesterCalcSummary;
  genap: SemesterCalcSummary;
  totalMeetings: number;
  totalJP: number;
}

export interface ProtaTpItem {
  id: string;
  code: string; // e.g. "TP 1.1"
  description: string;
  meetings: number; // Always positive integer >= 1
}

export interface ProtaChapterItem {
  id: string;
  semester: ProtaSemesterKey;
  title: string;
  cpElement?: string;
  tps: ProtaTpItem[];
}

export interface LegacyProtaMaterial {
  id: string;
  title: string;
  targetJP: number;
  meetings?: number;
  cpElement?: string;
  tp?: string;
}

export interface ProtaPromesDocument {
  id: string;
  tenantId: string;
  teacherId: string;
  teacherName: string;
  subject: string;
  className: string;
  phase?: string;
  academicYearId?: string;
  academicYearName: string;
  semesterId?: string;
  semesterName?: string;
  jpPerWeek: number;
  schedulePatternLabel?: string;

  // Annual structured chapters (Source of Truth for Prota 1 Tahun + Promes Ganjil/Genap)
  chapters?: ProtaChapterItem[];

  // Calendar quota snapshot
  ganjilAvailableMeetings?: number;
  ganjilAvailableJP?: number;
  genapAvailableMeetings?: number;
  genapAvailableJP?: number;
  effectiveWeeks?: number;
  availableJP?: number;
  totalPlannedJP?: number;
  totalPlannedMeetings?: number;

  // Backward-compatible flat materials array for RPP/LKPD & Supervision consumers
  materials?: LegacyProtaMaterial[];

  // 3-Stage Corporate Approval & Archival Workflow
  status: ProtaApprovalStatus;
  submittedAt?: number;
  reviewNote?: string;
  reviewedBy?: string;
  reviewedAt?: number;

  // Stage 2: Waka Kurikulum verification
  curriculumVerifiedBy?: string;
  curriculumVerifiedUid?: string;
  curriculumVerifiedAt?: number;
  verifiedBy?: string; // legacy mirror
  verifiedAt?: number; // legacy mirror

  // Stage 3: Kepala Sekolah E-Sign Approval (Archived)
  principalApprovedBy?: string;
  principalApprovedUid?: string;
  principalApprovedAt?: number;
  principalNip?: string;
  principalSignatureUrl?: string;
  principalSignatureHash?: string;

  updatedAt?: number;
}

export const PROTA_STATUS_META: Record<
  ProtaApprovalStatus,
  { label: string; shortLabel: string; badgeClass: string; stepIndex: number }
> = {
  DRAFT: {
    label: 'Draft (Sedang Disusun Guru)',
    shortLabel: 'Draft',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
    stepIndex: 0,
  },
  SUBMITTED: {
    label: 'Menunggu Verifikasi Waka Kurikulum',
    shortLabel: 'Diajukan ke Kurikulum',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-300',
    stepIndex: 1,
  },
  CURRICULUM_VERIFIED: {
    label: 'Lolos Kurikulum • Menunggu Pengesahan Kepala Sekolah',
    shortLabel: 'Menunggu E-Sign KS',
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-300',
    stepIndex: 2,
  },
  VERIFIED: {
    label: 'Terverifikasi Kurikulum • Menunggu Pengesahan KS',
    shortLabel: 'Terverifikasi Kurikulum',
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-300',
    stepIndex: 2,
  },
  APPROVED: {
    label: 'Sah & Terarsip Resmi (Kurikulum ✓ • Kepala Sekolah ✓)',
    shortLabel: 'Sah & Terarsip',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-300',
    stepIndex: 3,
  },
};

export const SEMESTER_MONTHS: Record<ProtaSemesterKey, { month: number; shortLabel: string; fullLabel: string }[]> = {
  ganjil: [
    { month: 7, shortLabel: 'Jul', fullLabel: 'Juli' },
    { month: 8, shortLabel: 'Agu', fullLabel: 'Agustus' },
    { month: 9, shortLabel: 'Sep', fullLabel: 'September' },
    { month: 10, shortLabel: 'Okt', fullLabel: 'Oktober' },
    { month: 11, shortLabel: 'Nov', fullLabel: 'November' },
    { month: 12, shortLabel: 'Des', fullLabel: 'Desember' },
  ],
  genap: [
    { month: 1, shortLabel: 'Jan', fullLabel: 'Januari' },
    { month: 2, shortLabel: 'Feb', fullLabel: 'Februari' },
    { month: 3, shortLabel: 'Mar', fullLabel: 'Maret' },
    { month: 4, shortLabel: 'Apr', fullLabel: 'April' },
    { month: 5, shortLabel: 'Mei', fullLabel: 'Mei' },
    { month: 6, shortLabel: 'Jun', fullLabel: 'Juni' },
  ],
};

export interface AllocatedPromesRow {
  chapterId: string;
  chapterTitle: string;
  cpElement: string;
  tpId: string;
  tpCode: string;
  tpDescription: string;
  meetings: number;
  jp: number;
  startMeeting: number;
  endMeeting: number;
  startDate: string;
  endDate: string;
  dateRangeLabel: string;
  monthWeekCounts: Record<string, number>; // key: `${month}-${weekOfMonth}` -> meeting count in that week
  overflowMeetings: number;
}

export interface PromesMatrixAllocation {
  semester: ProtaSemesterKey;
  months: { month: number; shortLabel: string; fullLabel: string }[];
  rows: AllocatedPromesRow[];
  blockedCells: Record<string, string[]>; // key: `${month}-${weekOfMonth}` -> descriptions
  availableMeetings: number;
  availableJP: number;
  totalPlannedMeetings: number;
  totalPlannedJP: number;
  remainingMeetings: number;
  remainingJP: number;
}

function formatShortIdDate(iso: string): string {
  if (!iso) return '';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  const monthNames = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const m = Number(parts[1]);
  return `${Number(parts[2])} ${monthNames[m] || parts[1]}`;
}

/**
 * Deterministically maps all TP meeting allocations in a semester sequentially onto
 * real Calendar × Schedule meeting slots, computing exact JP, meeting numbers (Pertemuan ke-X..Y),
 * calendar dates, and Month × Week(1..5) matrix cells.
 */
export function buildPromesAllocation(params: {
  semester: ProtaSemesterKey;
  chapters: ProtaChapterItem[];
  meetingSlots: MeetingSlotItem[];
  blockedSlots?: BlockedSlotItem[];
  fallbackJpPerMeeting?: number;
  fallbackAvailableMeetings?: number;
  fallbackAvailableJP?: number;
}): PromesMatrixAllocation {
  const { semester, meetingSlots, blockedSlots = [] } = params;
  const semChapters = (params.chapters || []).filter((c) => c.semester === semester);
  const months = SEMESTER_MONTHS[semester];

  const avgJp =
    meetingSlots.length > 0
      ? meetingSlots.reduce((s, m) => s + Number(m.jp || 0), 0) / meetingSlots.length
      : Math.max(1, Number(params.fallbackJpPerMeeting || 2));

  const availableMeetings =
    meetingSlots.length > 0 ? meetingSlots.length : Math.max(1, Number(params.fallbackAvailableMeetings || 18));
  const availableJP =
    meetingSlots.length > 0
      ? meetingSlots.reduce((s, m) => s + Number(m.jp || 0), 0)
      : Math.max(availableMeetings, Number(params.fallbackAvailableJP || Math.round(availableMeetings * avgJp)));

  const blockedCells: Record<string, string[]> = {};
  for (const blk of blockedSlots) {
    const key = `${blk.month}-${blk.weekOfMonth}`;
    if (!blockedCells[key]) blockedCells[key] = [];
    if (blk.description && !blockedCells[key].includes(blk.description)) {
      blockedCells[key].push(blk.description);
    }
  }

  let cursor = 0; // 0-based index into meetingSlots
  const rows: AllocatedPromesRow[] = [];
  let totalPlannedMeetings = 0;
  let totalPlannedJP = 0;

  for (const chap of semChapters) {
    for (const tp of chap.tps || []) {
      const mCount = Math.max(1, Math.round(Number(tp.meetings || 1)));
      const startMeeting = cursor + 1;
      const endMeeting = cursor + mCount;

      const assignedSlots = meetingSlots.slice(cursor, cursor + mCount);
      const overflowMeetings = Math.max(0, mCount - assignedSlots.length);

      let jp = assignedSlots.reduce((s, sl) => s + Number(sl.jp || 0), 0);
      if (overflowMeetings > 0) {
        jp += Math.round(overflowMeetings * avgJp);
      }

      const monthWeekCounts: Record<string, number> = {};
      for (const sl of assignedSlots) {
        const key = `${sl.month}-${sl.weekOfMonth}`;
        monthWeekCounts[key] = (monthWeekCounts[key] || 0) + 1;
      }

      const startDate = assignedSlots[0]?.date || '';
      const endDate = assignedSlots[assignedSlots.length - 1]?.date || '';
      const dateRangeLabel =
        startDate && endDate
          ? startDate === endDate
            ? formatShortIdDate(startDate)
            : `${formatShortIdDate(startDate)} – ${formatShortIdDate(endDate)}`
          : `Pertemuan ${startMeeting}–${endMeeting}`;

      rows.push({
        chapterId: chap.id,
        chapterTitle: chap.title,
        cpElement: chap.cpElement || '',
        tpId: tp.id,
        tpCode: tp.code,
        tpDescription: tp.description,
        meetings: mCount,
        jp,
        startMeeting,
        endMeeting,
        startDate,
        endDate,
        dateRangeLabel,
        monthWeekCounts,
        overflowMeetings,
      });

      cursor += mCount;
      totalPlannedMeetings += mCount;
      totalPlannedJP += jp;
    }
  }

  return {
    semester,
    months,
    rows,
    blockedCells,
    availableMeetings,
    availableJP,
    totalPlannedMeetings,
    totalPlannedJP,
    remainingMeetings: availableMeetings - totalPlannedMeetings,
    remainingJP: availableJP - totalPlannedJP,
  };
}

/**
 * Migrates legacy flat `materials[]` into structured `ProtaChapterItem[]` with integer meetings.
 */
export function migrateLegacyMaterialsToChapters(
  materials: LegacyProtaMaterial[],
  semester: ProtaSemesterKey,
  jpPerMeeting: number
): ProtaChapterItem[] {
  const safeJpPerMeeting = Math.max(1, Number(jpPerMeeting || 2));
  return (materials || []).map((m, idx) => ({
    id: m.id || `bab_mig_${semester}_${idx}`,
    semester,
    title: m.title,
    cpElement: m.cpElement || '',
    tps: [
      {
        id: `tp_mig_${semester}_${idx}_1`,
        code: `TP ${idx + 1}.1`,
        description: m.tp || `Peserta didik mampu memahami dan mengaplikasikan materi ${m.title}.`,
        meetings: Math.max(1, Math.round(Number(m.meetings || Math.max(1, Math.round(Number(m.targetJP || safeJpPerMeeting) / safeJpPerMeeting))))),
      },
    ],
  }));
}

/**
 * Flattens structured chapters of the active semester into legacy `materials[]`
 * so RPP/LKPD dropdowns and existing supervision checks keep working seamlessly.
 */
export function flattenChaptersToLegacyMaterials(
  chapters: ProtaChapterItem[],
  semester: ProtaSemesterKey,
  meetingSlots: MeetingSlotItem[],
  fallbackJpPerMeeting: number
): LegacyProtaMaterial[] {
  const alloc = buildPromesAllocation({
    semester,
    chapters,
    meetingSlots,
    fallbackJpPerMeeting,
  });

  const byChapter = new Map<
    string,
    { id: string; title: string; cpElement: string; targetJP: number; meetings: number; tpParts: string[] }
  >();

  for (const row of alloc.rows) {
    if (!byChapter.has(row.chapterId)) {
      byChapter.set(row.chapterId, {
        id: row.chapterId,
        title: row.chapterTitle,
        cpElement: row.cpElement,
        targetJP: 0,
        meetings: 0,
        tpParts: [],
      });
    }
    const entry = byChapter.get(row.chapterId)!;
    entry.targetJP += row.jp;
    entry.meetings += row.meetings;
    entry.tpParts.push(`${row.tpCode} (${row.meetings} Pertemuan / ${row.jp} JP): ${row.tpDescription}`);
  }

  return Array.from(byChapter.values()).map((c) => ({
    id: c.id,
    title: c.title,
    targetJP: c.targetJP,
    meetings: c.meetings,
    cpElement: c.cpElement || undefined,
    tp: c.tpParts.join(' | '),
  }));
}

export async function computeProtaApprovalHash(docItem: {
  id: string;
  tenantId: string;
  teacherId: string;
  subject: string;
  className: string;
  academicYearName: string;
  principalApprovedUid: string;
  principalApprovedBy: string;
  totalPlannedMeetings: number;
  totalPlannedJP: number;
}): Promise<string> {
  const payload = [
    'PROTA_PROMES_V2',
    docItem.tenantId,
    docItem.id,
    docItem.teacherId,
    docItem.subject,
    docItem.className,
    docItem.academicYearName,
    docItem.principalApprovedUid,
    docItem.principalApprovedBy,
    String(docItem.totalPlannedMeetings),
    String(docItem.totalPlannedJP),
  ].join('|');
  return computeLegalDocumentSha256(payload);
}

export function buildAnnualProtaDocId(
  tenantId: string,
  teacherId: string,
  subject: string,
  className: string,
  academicYearKey: string
): string {
  const slug = (s: string) =>
    String(s || 'default')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40);
  return `prota_yr_${slug(tenantId)}_${slug(teacherId)}_${slug(subject)}_${slug(className)}_${slug(academicYearKey)}`;
}
