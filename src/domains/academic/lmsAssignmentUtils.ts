/**
 * Shared LMS Assignment, PjBL Rubric & Google Drive Link Enforcement Utilities
 *
 * Server-storage protection guarantee:
 * Student image/file/video submissions MUST use external Google Drive links
 * (or YouTube Unlisted for project demo videos) — zero student media stored on app server disk.
 */

export type LmsAssignmentType = 'quiz' | 'mixed' | 'task' | 'project';
export type LmsSubmissionMode = 'drive_link' | 'text_or_drive' | 'offline_class';
export type LmsWorkMode = 'individual' | 'group';

export interface LmsRubricCriterion {
  id: string;
  label: string;
  maxPoints: number;
}

export interface LmsAssignmentMetadata {
  submissionMode?: LmsSubmissionMode;
  workMode?: LmsWorkMode;
  lksReference?: string;
  promptAttachmentUrl?: string;
  promptAttachmentType?: 'drive' | 'image' | 'link';
  rubricCriteria?: LmsRubricCriterion[];
  tpId?: string;
  tpText?: string;
  tpBab?: string;
  jpWeight?: number;
}

export interface LmsSubmissionMetadata {
  videoLinkUrl?: string;
  groupMembers?: string;
  reflectionNote?: string;
  rubricScores?: Record<string, number>;
  promotedToPortfolio?: boolean;
  physicalVerification?: 'pending_teacher_check' | 'confirmed' | 'rejected';
  verifiedBy?: string;
  verifiedAt?: number;
  disciplinePointsAwarded?: number;
  disciplineTimeliness?: 'on_time' | 'late';
}

export const DEFAULT_PROJECT_RUBRIC: LmsRubricCriterion[] = [
  { id: 'design', label: 'Perencanaan & Desain', maxPoints: 25 },
  { id: 'concept', label: 'Ketepatan Konsep Materi', maxPoints: 30 },
  { id: 'product', label: 'Kualitas Karya & Uji Coba', maxPoints: 30 },
  { id: 'reflection', label: 'Presentasi & Refleksi', maxPoints: 15 },
];

export const ASSIGNMENT_TYPE_LABELS: Record<LmsAssignmentType, string> = {
  quiz: 'Kuis Soal (Auto-Nilai PG)',
  mixed: 'Campuran (PG + Esai)',
  task: 'Tugas Cepat / LKS / Foto Soal',
  project: 'Tugas Proyek / Praktik (PjBL)',
};

export function isGoogleDriveUrl(rawUrl: string): boolean {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return false;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const host = u.hostname.toLowerCase();
    return host === 'drive.google.com' || host === 'docs.google.com' || host.endsWith('.drive.google.com');
  } catch {
    return false;
  }
}

export function isAllowedProjectVideoUrl(rawUrl: string): boolean {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return false;
  if (isGoogleDriveUrl(trimmed)) return true;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const host = u.hostname.toLowerCase();
    return host === 'youtu.be' || host === 'youtube.com' || host === 'www.youtube.com' || host === 'm.youtube.com';
  } catch {
    return false;
  }
}

export function validateStudentSubmissionLinks(params: {
  assignmentType: string;
  metadata?: LmsAssignmentMetadata | null;
  attachmentUrl?: string;
  videoLinkUrl?: string;
  textResponse?: string;
  hasQuestions?: boolean;
}): { ok: boolean; error?: string } {
  const { assignmentType, metadata, attachmentUrl, videoLinkUrl, textResponse, hasQuestions } = params;
  const cleanAttach = String(attachmentUrl || '').trim();
  const cleanVideo = String(videoLinkUrl || '').trim();
  const cleanText = String(textResponse || '').trim();
  const subMode: LmsSubmissionMode =
    metadata?.submissionMode || (assignmentType === 'project' ? 'drive_link' : 'text_or_drive');

  if (cleanAttach && !isGoogleDriveUrl(cleanAttach)) {
    return {
      ok: false,
      error:
        'Tautan lampiran siswa wajib berupa link Google Drive (https://drive.google.com/... atau docs.google.com/...) agar penyimpanan server tetap hemat.',
    };
  }

  if (cleanVideo && !isAllowedProjectVideoUrl(cleanVideo)) {
    return {
      ok: false,
      error:
        'Tautan video uji coba proyek wajib berupa link Google Drive atau YouTube (Unlisted) agar server tetap ringan.',
    };
  }

  if (!hasQuestions && (assignmentType === 'task' || assignmentType === 'project')) {
    if (subMode === 'drive_link' && !cleanAttach && !cleanVideo) {
      return {
        ok: false,
        error:
          'Tugas ini mewajibkan tautan Google Drive berisi foto/file/video hasil pekerjaan Anda.',
      };
    }
    if (subMode === 'text_or_drive' && !cleanAttach && !cleanText) {
      return {
        ok: false,
        error: 'Tuliskan jawaban singkat atau tempelkan tautan Google Drive pekerjaan Anda.',
      };
    }
  }

  return { ok: true };
}

export function safeParseMetadata<T = Record<string, any>>(raw: unknown): T {
  if (!raw) return {} as T;
  if (typeof raw === 'object') return raw as T;
  try {
    const parsed = JSON.parse(String(raw));
    return parsed && typeof parsed === 'object' ? (parsed as T) : ({} as T);
  } catch {
    return {} as T;
  }
}

export function normalizeAssignmentMetadata(raw: any): LmsAssignmentMetadata {
  if (!raw || typeof raw !== 'object') return {};
  const out: LmsAssignmentMetadata = {};

  if (raw.submissionMode === 'drive_link' || raw.submissionMode === 'text_or_drive' || raw.submissionMode === 'offline_class') {
    out.submissionMode = raw.submissionMode;
  }
  if (raw.workMode === 'individual' || raw.workMode === 'group') {
    out.workMode = raw.workMode;
  }
  if (typeof raw.lksReference === 'string' && raw.lksReference.trim()) {
    out.lksReference = raw.lksReference.trim().slice(0, 240);
  }
  if (typeof raw.promptAttachmentUrl === 'string' && raw.promptAttachmentUrl.trim()) {
    out.promptAttachmentUrl = raw.promptAttachmentUrl.trim().slice(0, 1000);
    if (raw.promptAttachmentType === 'drive' || raw.promptAttachmentType === 'image' || raw.promptAttachmentType === 'link') {
      out.promptAttachmentType = raw.promptAttachmentType;
    } else {
      out.promptAttachmentType = isGoogleDriveUrl(out.promptAttachmentUrl) ? 'drive' : 'image';
    }
  }
  if (Array.isArray(raw.rubricCriteria)) {
    const clean = raw.rubricCriteria
      .filter((c: any) => c && String(c.label || '').trim())
      .slice(0, 10)
      .map((c: any, idx: number) => ({
        id: String(c.id || `crit_${idx + 1}`).trim(),
        label: String(c.label).trim().slice(0, 120),
        maxPoints: Math.max(1, Math.min(100, Math.round(Number(c.maxPoints || 20)))),
      }));
    if (clean.length > 0) out.rubricCriteria = clean;
  }
  if (typeof raw.tpId === 'string' && raw.tpId.trim()) out.tpId = raw.tpId.trim().slice(0, 120);
  if (typeof raw.tpText === 'string' && raw.tpText.trim()) out.tpText = raw.tpText.trim().slice(0, 500);
  if (typeof raw.tpBab === 'string' && raw.tpBab.trim()) out.tpBab = raw.tpBab.trim().slice(0, 200);
  if (Number.isFinite(Number(raw.jpWeight)) && Number(raw.jpWeight) > 0) {
    out.jpWeight = Math.round(Number(raw.jpWeight));
  }

  return out;
}

export function computeRubricTotal(
  criteria: LmsRubricCriterion[],
  scores: Record<string, number>
): { earned: number; max: number } {
  let earned = 0;
  let max = 0;
  for (const c of criteria || []) {
    const cap = Math.max(1, Number(c.maxPoints || 0));
    max += cap;
    const raw = Number(scores?.[c.id] ?? 0);
    if (Number.isFinite(raw)) {
      earned += Math.max(0, Math.min(cap, raw));
    }
  }
  return { earned: Math.round(earned), max };
}
