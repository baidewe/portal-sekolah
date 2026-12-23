export enum ApplicantStatus {
  DRAFT = 'DRAFT',
  SUBMITTED = 'SUBMITTED',
  DOCUMENT_REVIEW = 'DOCUMENT_REVIEW',
  DOCUMENT_REVISION = 'DOCUMENT_REVISION',
  VERIFIED = 'VERIFIED',
  SELECTED = 'SELECTED',
  NOT_SELECTED = 'NOT_SELECTED',
  WAITLISTED = 'WAITLISTED',
  RE_REGISTRATION = 'RE_REGISTRATION',
  ENROLLED = 'ENROLLED',
  WITHDRAWN = 'WITHDRAWN',
  EXPIRED = 'EXPIRED',
}

export interface Applicant {
  id?: string;
  tenantId?: string;
  registrationNumber?: string;
  academicYear: string;
  waveId: string;
  status: ApplicantStatus;
  applicantType: string; // e.g., 'REGULAR', 'TRANSFER', 'SCHOLARSHIP'
  fullName: string;
  nationalId: string; // NIK / NISN
  birthPlace: string;
  birthDate: string; // YYYY-MM-DD
  gender: string;
  religion?: string;
  address: string;
  phone: string;
  parentName?: string;
  email: string;

  // Direct Public PPDB Documents (verified & stored under /uploads/ppdb/<tenantId>/)
  kkUrl?: string;
  ktpUrl?: string;
  source?: 'PUBLIC_DIRECT_FORM' | 'PORTAL_ACCOUNT';
  
  // Section B: School Origin
  schoolOrigin: string;
  schoolOriginNpsn?: string;
  graduationYear?: string;
  nisn?: string;
  
  // Section C: Academic Program
  program?: string;
  
  createdAt: number;
  updatedAt: number;
  createdBy: string; // Ownership (applicant user ID)

  // System & Admin fields (protected from mass assignment)
  approvedBy?: string;
  selectedBy?: string;
  enrolledBy?: string;
  adminNotes?: string;
  internalNotes?: string;

  // Phase 6: Result & Re-registration
  publishedAt?: number;
  resultPublishedBy?: string;
  reRegistrationStatus?: 'PENDING' | 'COMPLETED' | 'EXPIRED';
  reRegistrationDeadline?: number;
  reRegistrationPaymentStatus?: string; // e.g. 'paid', 'pending', 'waived'

  // Acceptance custom message & single-use benefit voucher (1 coupon per accepted student)
  acceptanceMessage?: string;
  voucherCode?: string;
  voucherTitle?: string;
  voucherExpiresAt?: number | null;
  voucherRedeemedAt?: number | null;
  voucherRedeemedBy?: string;
  voucherVoidedAt?: number | null;

  // Conversion to active student tracking (supports both public & portal applicants)
  convertedStudentUid?: string;
  convertedAt?: number;
  convertedBy?: string;
  assignedClassName?: string;

  // Withdrawal / cancellation audit metadata
  withdrawnAt?: number;
  withdrawnBy?: string;
  withdrawnReason?: string;
}
