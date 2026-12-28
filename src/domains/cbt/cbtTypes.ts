export type CbtAuthMode = 'EXAM_CARD' | 'SSO_TOKEN' | 'HYBRID';

export type CbtSessionStatus = 'DRAFT' | 'READY' | 'ACTIVE' | 'CLOSED';

export type CbtDistributionMode = 'seat_alternate' | 'balanced_random';

export type CbtQuestionType = 'pg' | 'pgk' | 'bs' | 'matching' | 'short' | 'essay';

export type CbtCognitiveLevel = 'LOTS' | 'MOTS' | 'HOTS';

export type CbtDifficultyLevel = 'EASY' | 'MEDIUM' | 'HARD';

export const CBT_DIFFICULTY_LEVEL_META: Record<
  CbtDifficultyLevel,
  { label: string; shortLabel: string; badgeClass: string; pRangeHint: string }
> = {
  EASY: {
    label: 'Mudah',
    shortLabel: 'Mudah',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    pRangeHint: 'Estimasi P > 0,70',
  },
  MEDIUM: {
    label: 'Sedang',
    shortLabel: 'Sedang',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    pRangeHint: 'Estimasi P 0,30–0,70',
  },
  HARD: {
    label: 'Sukar',
    shortLabel: 'Sukar',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    pRangeHint: 'Estimasi P < 0,30',
  },
};

export type CbtCurationStatus =
  | 'DRAFT'
  | 'SIAP_UJI'
  | 'SOAL_EMAS'
  | 'PERLU_REVISI'
  | 'GUGUR'
  | 'COOLDOWN';

export type CbtDelegationLevel = 'COMMITTEE' | 'OPERATOR';

export interface CbtDelegationRecord {
  id: string;
  tenantId: string;
  userUid: string;
  userName: string;
  userEmail: string;
  baseRole: string;
  delegationLevel: CbtDelegationLevel;
  note?: string | null;
  expiresAt?: number | null;
  isActive: boolean;
  grantedByUid: string;
  grantedByName: string;
  createdAt: number;
  updatedAt: number;
}

export interface CbtCapabilities {
  canManageDelegations: boolean;
  canManageRoomsAndSchedules: boolean;
  canSyncAndPrintCredentials: boolean;
  canConfigureSessions: boolean;
  canControlTokensAndStatus: boolean;
  canProctorAllRooms: boolean;
  canReviewAllQuestionBanks: boolean;
  hasActiveDelegation: boolean;
  delegationLevel: CbtDelegationLevel | null;
  delegationExpiresAt: number | null;
  effectiveExamRoleLabel: string;
}

export interface CbtOptionItem {
  id: string; // 'A', 'B', 'C', 'D', 'E'
  text: string;
  images?: string[];
}

export interface CbtStatementItem {
  id: string;
  statement: string;
  images?: string[];
}

export interface CbtMatchingItem {
  id: string;
  text: string;
  images?: string[];
}

export interface CbtQuestionTableData {
  title?: string;
  headers: string[];
  rows: string[][];
  caption?: string;
}

export interface CbtQuestionContent {
  stimulusTitle?: string;
  stimulusText?: string;
  stimulusImages?: string[];
  stimulusSource?: string;
  stimulusTable?: CbtQuestionTableData;
  stimulusHighlightBox?: string;
  questionText: string;
  questionImages?: string[];
  instructionText?: string;
  options?: CbtOptionItem[];
  statements?: CbtStatementItem[];
  trueLabel?: string;
  falseLabel?: string;
  premises?: CbtMatchingItem[];
  responses?: CbtMatchingItem[];
  placeholder?: string;
  explanation?: string;
}

export interface CbtAnswerKey {
  correctOptionId?: string; // pg
  correctOptionIds?: string[]; // pgk (All-or-Nothing)
  statementAnswers?: Record<string, 'Benar' | 'Salah'>; // bs
  correctPairs?: Record<string, string>; // matching: premiseId -> responseId
  acceptedShortAnswers?: string[]; // short (case-insensitive)
  essayRubric?: string; // essay
  essaySampleAnswer?: string; // essay
}

export interface CbtQuestionBankItem {
  id: string;
  tenantId: string;
  itemCode: string;
  version: number;
  parentItemId?: string | null;
  subject: string;
  phase: string;
  classLevel: string;
  tpId?: string | null;
  tpText?: string | null;
  questionType: CbtQuestionType;
  cognitiveLevel: CbtCognitiveLevel;
  difficultyLevel: CbtDifficultyLevel;
  stimulusGroupId?: string | null;
  content: CbtQuestionContent;
  answerKey: CbtAnswerKey;
  defaultWeight: number;
  curationStatus: CbtCurationStatus;
  usageCount: number;
  lastUsedAt?: number | null;
  createdBy: string;
  createdByName?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface CbtPackageItemDetail {
  packageItemId: string;
  packageId: string;
  questionId: string;
  orderIndex: number;
  weightOverride?: number | null;
  effectiveWeight: number;
  question: CbtQuestionBankItem;
}

export interface CbtPackageEquivalenceReport {
  overallStatus: 'VALID' | 'MISMATCH';
  referenceWeight: number;
  warnings: string[];
  packages: Array<{
    packageId: string;
    packageCode: string;
    title: string;
    questionCount: number;
    totalWeight: number;
    weightMatchesReference: boolean;
    lotsCount: number;
    motsCount: number;
    hotsCount: number;
    easyCount: number;
    mediumCount: number;
    hardCount: number;
    tpCount: number;
    cooldownItemCount: number;
  }>;
}

export const CBT_QUESTION_TYPE_META: Record<
  CbtQuestionType,
  { code: string; label: string; shortLabel: string; badgeClass: string }
> = {
  pg: {
    code: '[PG]',
    label: 'Pilihan Ganda Tunggal',
    shortLabel: 'PG',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  pgk: {
    code: '[PGK]',
    label: 'Pilihan Ganda Kompleks (All-or-Nothing)',
    shortLabel: 'PGK',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  bs: {
    code: '[BS]',
    label: 'Benar / Salah Majemuk',
    shortLabel: 'Benar/Salah',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  matching: {
    code: '[JODOH]',
    label: 'Menjodohkan',
    shortLabel: 'Menjodohkan',
    badgeClass: 'bg-purple-50 text-purple-700 border-purple-200',
  },
  short: {
    code: '[ISIAN]',
    label: 'Isian Singkat / Numerik',
    shortLabel: 'Isian Singkat',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  essay: {
    code: '[ESAI]',
    label: 'Uraian / Esai',
    shortLabel: 'Esai',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
};

export const CBT_CURATION_STATUS_META: Record<
  CbtCurationStatus,
  { label: string; badgeClass: string }
> = {
  DRAFT: { label: 'Draft', badgeClass: 'bg-gray-100 text-gray-700 border-gray-200' },
  SIAP_UJI: { label: 'Siap Uji', badgeClass: 'bg-blue-50 text-blue-700 border-blue-200' },
  SOAL_EMAS: { label: 'Soal Emas', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-300' },
  PERLU_REVISI: { label: 'Perlu Revisi', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' },
  GUGUR: { label: 'Anomali / Gugur', badgeClass: 'bg-rose-50 text-rose-700 border-rose-200' },
  COOLDOWN: { label: 'Cooldown', badgeClass: 'bg-slate-100 text-slate-600 border-slate-300' },
};

export interface CbtParticipantCredential {
  id: string;
  tenantId: string;
  studentUid: string;
  studentName: string;
  nisn: string;
  className: string;
  photoUrl?: string;
  roomId: string;
  roomName: string;
  seatNumber: number;
  participantNumber: string;
  examPassword: string;
  academicYear: string;
  semester: string;
  isActive: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface CbtExamPackageSummary {
  id: string;
  tenantId: string;
  sessionId: string;
  packageCode: string; // 'A', 'B', 'C', ...
  title: string;
  subject: string;
  targetClass: string;
  totalWeight: number;
  questionCount: number;
  equivalenceStatus: 'VALID' | 'MISMATCH';
}

export interface CbtExamSession {
  id: string;
  tenantId: string;
  examScheduleId?: string | null;
  title: string;
  subject: string;
  subjectsMapping?: Record<string, string> | null;
  classScope: string;
  roomId?: string | null;
  roomName?: string | null;
  supervisorUid?: string | null;
  supervisorName?: string | null;
  examDate: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  authMode: CbtAuthMode;
  activeToken: string;
  tokenIntervalMinutes: number;
  tokenUpdatedAt?: number | null;
  tokenExpiresAt?: number | null;
  packageDistributionMode: CbtDistributionMode;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  pinEssayLast: boolean;
  requireExambro: boolean;
  showScoreAfterSubmit: boolean;
  minMinutesBeforeFinish: number;
  lockAfterViolations: number;
  maxTotalViolations: number;
  academicYear: string;
  semester: string;
  status: CbtSessionStatus;
  packages?: CbtExamPackageSummary[];
  createdBy?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface CbtCandidateMe {
  tenantId: string;
  schoolName: string;
  schoolLogoUrl?: string;
  studentUid: string;
  studentName: string;
  nisn: string;
  className: string;
  photoUrl?: string;
  participantNumber: string;
  roomId: string;
  roomName: string;
  seatNumber: number;
  authMethod: 'EXAM_CARD' | 'SSO_TOKEN';
  availableSessions: CbtStudentVisibleSession[];
}

export interface CbtStudentVisibleSession {
  id: string;
  title: string;
  subject: string;
  resolvedSubjectForStudent: string;
  examDate: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  authMode: CbtAuthMode;
  authMethodAllowed: boolean;
  requireExambro: boolean;
  showScoreAfterSubmit: boolean;
  lockAfterViolations: number;
  maxTotalViolations: number;
  roomName?: string | null;
  supervisorName?: string | null;
  status: CbtSessionStatus;
  packageCount: number;
  totalQuestionsReady: number;
  assignedPackageCode?: string;
}

export const CBT_AUTH_MODE_META: Record<
  CbtAuthMode,
  { label: string; shortLabel: string; description: string; badgeClass: string }
> = {
  EXAM_CARD: {
    label: 'Kartu Ujian (Nomor Peserta + Password + Token)',
    shortLabel: 'Kartu Ujian',
    description:
      'Default untuk Ujian Resmi (STS/SAS/US/Lab). Aman untuk perangkat bersama tanpa risiko lupa logout akun pribadi.',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  HYBRID: {
    label: 'Hybrid (Kartu Ujian ATAU Akun Portal + Token)',
    shortLabel: 'Hybrid',
    description:
      'Fleksibel: siswa boleh masuk memakai Nomor Peserta Kartu Ujian atau SSO akun Portal Siswa (keduanya wajib Token).',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  SSO_TOKEN: {
    label: 'SSO Portal Siswa + Token',
    shortLabel: 'SSO + Token',
    description:
      'Praktis untuk Ulangan Harian, Remidi, atau Tryout Mandiri langsung dari akun Portal Siswa tanpa cetak kartu.',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
};

export const CBT_SESSION_STATUS_META: Record<
  CbtSessionStatus,
  { label: string; badgeClass: string }
> = {
  DRAFT: { label: 'Draft', badgeClass: 'bg-gray-100 text-gray-700 border-gray-200' },
  READY: { label: 'Siap Ujian', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' },
  ACTIVE: { label: 'Berlangsung (Aktif)', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  CLOSED: { label: 'Ditutup', badgeClass: 'bg-slate-100 text-slate-600 border-slate-200' },
};

// =========================================================================
// Phase 3 Runtime Types: Student Exam Runner & Live Proctor Dashboard
// =========================================================================

export type CbtAttemptStatus = 'IN_PROGRESS' | 'LOCKED' | 'SUBMITTED' | 'FORCE_SUBMITTED';

export interface CbtStudentAnswerValue {
  selectedOptionId?: string; // pg (always stored as canonical option ID)
  selectedOptionIds?: string[]; // pgk
  statementAnswers?: Record<string, 'Benar' | 'Salah'>; // bs
  matchedPairs?: Record<string, string>; // matching: premiseId -> responseId
  shortAnswer?: string; // short
  essayAnswer?: string; // essay
}

/**
 * Sanitized question sent to student browser — NEVER contains answerKey!
 */
export interface CbtRunnerQuestion {
  questionId: string;
  itemCode: string;
  displayNumber: number;
  questionType: CbtQuestionType;
  cognitiveLevel: CbtCognitiveLevel;
  difficultyLevel: CbtDifficultyLevel;
  weight: number;
  stimulusGroupId?: string | null;
  content: Omit<CbtQuestionContent, 'explanation'>;
  /** Option order locked for this student attempt (canonical option IDs) */
  optionOrder?: string[];
  /** Statement order locked for BS */
  statementOrder?: string[];
  /** Right-column response order locked for Matching */
  responseOrder?: string[];
}

export interface CbtActiveAttemptPayload {
  attemptId: string;
  sessionId: string;
  sessionTitle: string;
  subject: string;
  packageId: string;
  packageCode: string;
  packageTitle: string;
  status: CbtAttemptStatus;
  isLocked: boolean;
  lockReason?: string | null;
  tabViolations: number;
  unlockCount: number;
  lockAfterViolations: number;
  maxTotalViolations: number;
  startedAt: number;
  serverNow: number;
  examDate?: string;
  startTime?: string;
  endTime?: string;
  scheduleEndAt?: number | null;
  durationMinutes: number;
  extraMinutes: number;
  minMinutesBeforeFinish: number;
  showScoreAfterSubmit: boolean;
  requireExambro: boolean;
  deviceSessionToken: string;
  totalQuestions: number;
  answeredCount: number;
  finalScore: number | null;
  submittedAt: number | null;
  questions: CbtRunnerQuestion[];
  savedAnswers: Record<
    string,
    {
      answer: CbtStudentAnswerValue;
      isDoubtful: boolean;
      updatedAt: number;
    }
  >;
}

export interface CbtProctorAttemptRow {
  attemptId: string;
  sessionId: string;
  packageId: string;
  packageCode: string;
  studentUid: string;
  studentName: string;
  className: string;
  participantNumber: string;
  roomId: string;
  roomName: string;
  seatNumber: number;
  authMethodUsed: string;
  status: CbtAttemptStatus;
  isLocked: boolean;
  lockReason?: string | null;
  tabViolations: number;
  unlockCount: number;
  maxTotalViolations: number;
  extraMinutes: number;
  answeredCount: number;
  totalQuestions: number;
  finalScore: number | null;
  startedAt: number;
  lastHeartbeatAt: number | null;
  submittedAt: number | null;
  isOnline: boolean;
}
