export type CbtAuthMode = 'EXAM_CARD' | 'SSO_TOKEN' | 'HYBRID';

export type CbtSessionStatus = 'DRAFT' | 'READY' | 'ACTIVE' | 'CLOSED';

export type CbtDistributionMode = 'seat_alternate' | 'balanced_random';

export type CbtQuestionType = 'pg' | 'pgk' | 'bs' | 'matching' | 'short' | 'essay';

export type CbtCognitiveLevel = 'LOTS' | 'MOTS' | 'HOTS';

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
