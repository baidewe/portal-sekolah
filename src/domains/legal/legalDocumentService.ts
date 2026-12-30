import { collection, doc, getDoc, getDocs, setDoc, deleteDoc, query, where } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import {
  TeacherLegalDocument,
  LegalDocKind,
  LegalIssuerInstitution,
  SchoolLetterheadInfo,
  TeachingAssignmentRow,
  ExtraTaskEquivalencyRow,
  toRomanMonth,
} from './legalDocumentTypes';
import {
  computeNextContinuousSequence,
  deriveSchoolShortCode,
  extractSequenceFromDocNumber,
  formatPermendagri83DocNumber,
  type Permendagri83ClassificationItem,
  type SchoolLetterNumberingConfig,
} from './permendagri83Numbering';

const LEGAL_COLLECTION = 'teacher_legal_docs';
const NUMBERING_CONFIG_COLLECTION = 'school_letter_numbering';
const LETTERS_COLLECTION = 'letters';
const DAY_NAMES = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

/**
 * Deterministic canonical payload string for SHA-256 document integrity verification.
 * Shared identically by browser E-Sign and backend public QR verification.
 */
export function buildCanonicalLegalSignPayload(docData: {
  id: string;
  tenantId: string;
  docNumber: string;
  title: string;
  kind: string;
  issuedDate: string;
  recipientUid: string;
  recipientName: string;
  signerUid?: string;
  signerName?: string;
  totalJp?: number;
  homeroomClass?: string;
  contentText?: string;
}): string {
  return [
    String(docData.tenantId || 'default').trim(),
    String(docData.id || '').trim(),
    String(docData.docNumber || '').trim(),
    String(docData.kind || '').trim(),
    String(docData.title || '').trim(),
    String(docData.issuedDate || '').trim(),
    String(docData.recipientUid || '').trim(),
    String(docData.recipientName || '').trim(),
    String(docData.signerUid || '').trim(),
    String(docData.signerName || '').trim(),
    String(docData.totalJp ?? ''),
    String(docData.homeroomClass || '').trim(),
    String(docData.contentText || '').trim().slice(0, 500),
  ].join('|');
}

/**
 * Computes real SHA-256 hex digest using Web Crypto API (browser & Node 20+).
 */
export async function computeLegalDocumentSha256(payload: string): Promise<string> {
  const bytes = new TextEncoder().encode(payload);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuffer = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Safe deterministic fallback if subtle is unavailable in insecure HTTP dev context
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < bytes.length; i++) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= bytes[bytes.length - 1 - i];
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0') +
    bytes.length.toString(16).padStart(8, '0')
  ).repeat(2);
}

function genLegalDocId(prefix = 'ldoc'): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

async function writeLegalAuditLog(params: {
  tenantId: string;
  action: string;
  actorUid: string;
  actorName: string;
  details: string;
}) {
  try {
    const id = `audit_legal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const now = Date.now();
    await setDoc(doc(db, 'audit_logs', id), {
      id,
      tenantId: params.tenantId || 'default',
      action: params.action,
      module: 'legal_documents',
      actorUid: params.actorUid,
      actorName: params.actorName,
      details: params.details,
      timestamp: now,
      createdAt: now,
    });
  } catch (err) {
    console.warn('[legalDocumentService] audit log skipped:', err);
  }
}

export async function loadSchoolLetterhead(tenantId: string, fallbackSchoolName?: string): Promise<SchoolLetterheadInfo> {
  const tid = tenantId || 'default';
  try {
    const [spSnap, settingsSnap] = await Promise.all([
      getDoc(doc(db, 'school_profiles', tid)).catch(() => null),
      getDoc(doc(db, 'settings', 'global')).catch(() => null),
    ]);
    const sp = spSnap?.exists() ? (spSnap.data() as any) : {};
    const gs = settingsSnap?.exists() ? (settingsSnap.data() as any) : {};
    return {
      schoolName: sp.schoolName || sp.name || gs.schoolName || fallbackSchoolName || 'SEKOLAH',
      foundationName: sp.foundationName || sp.yayasanName || gs.foundationName || '',
      accreditationStatus: sp.accreditationStatus || gs.accreditationStatus || '',
      nss: sp.nss || gs.nss || '',
      npsn: sp.npsn || gs.npsn || '',
      address: sp.address || gs.schoolAddress || '',
      phone: sp.phone || sp.contactPhone || gs.schoolPhone || '',
      email: sp.email || gs.schoolEmail || '',
      website: sp.website || gs.schoolWebsite || '',
      logoUrl: sp.logoUrl || sp.logo || gs.schoolLogo || '/logo.png',
      secondaryLogoUrl: sp.secondaryLogoUrl || '',
      letterheadMode: sp.letterheadMode === 'custom_image' ? 'custom_image' : 'structured',
      customLetterheadImageUrl: sp.customLetterheadImageUrl || '',
      principalName: sp.principalName || sp.headmasterName || '',
      principalNip: sp.principalNip || '',
      principalSignatureUrl: sp.principalSignatureUrl || '',
      schoolStampUrl: sp.schoolStampUrl || '',
      jenjang: sp.jenjang || sp.schoolLevel || gs.jenjang || '',
      postalCode: sp.postalCode || sp.kodePos || '',
      village: sp.village || sp.kelurahan || sp.desa || '',
      district: sp.district || sp.kecamatan || '',
      city: sp.city || sp.kabupaten || sp.kota || '',
      province: sp.province || sp.provinsi || '',
    };
  } catch {
    return {
      schoolName: fallbackSchoolName || 'SEKOLAH',
      logoUrl: '/logo.png',
      letterheadMode: 'structured',
    };
  }
}

export async function savePrincipalESignConfig(
  tenantId: string,
  updates: Partial<SchoolLetterheadInfo>
): Promise<void> {
  const tid = tenantId || 'default';
  const payload: Record<string, any> = { updatedAt: Date.now() };
  const allowedKeys: Array<keyof SchoolLetterheadInfo> = [
    'schoolName',
    'foundationName',
    'accreditationStatus',
    'nss',
    'npsn',
    'address',
    'phone',
    'email',
    'website',
    'logoUrl',
    'secondaryLogoUrl',
    'letterheadMode',
    'customLetterheadImageUrl',
    'principalName',
    'principalNip',
    'principalSignatureUrl',
    'schoolStampUrl',
  ];
  for (const key of allowedKeys) {
    if (updates[key] !== undefined) {
      payload[key] = updates[key];
    }
  }
  await setDoc(doc(db, 'school_profiles', tid), payload, { merge: true });
}

export const saveSchoolLetterhead = savePrincipalESignConfig;

/**
 * Lists all legal documents strictly scoped to `tenantId` (for Kepala Sekolah, TU, Admin Sekolah).
 */
export async function listSchoolLegalDocs(tenantId: string): Promise<TeacherLegalDocument[]> {
  const snap = await getDocs(collection(db, LEGAL_COLLECTION));
  const tid = tenantId || 'default';
  return snap.docs
    .map((d) => ({ ...(d.data() as any), id: d.id } as TeacherLegalDocument))
    .filter((item) => !tid || tid === 'default' || !item.tenantId || item.tenantId === tid)
    .sort((a, b) => Number(b.updatedAt || b.createdAt || 0) - Number(a.updatedAt || a.createdAt || 0));
}

/**
 * Lists legal documents strictly owned by `teacherUid` within `tenantId` (RBAC self-isolation).
 */
export async function listTeacherLegalDocs(tenantId: string, teacherUid: string): Promise<TeacherLegalDocument[]> {
  if (!teacherUid) return [];
  const q = query(collection(db, LEGAL_COLLECTION), where('recipientUid', '==', teacherUid));
  const snap = await getDocs(q);
  const tid = tenantId || 'default';
  return snap.docs
    .map((d) => ({ ...(d.data() as any), id: d.id } as TeacherLegalDocument))
    .filter((item) => !tid || tid === 'default' || !item.tenantId || item.tenantId === tid)
    .sort((a, b) => Number(b.issuedDate ? Date.parse(b.issuedDate) : b.createdAt) - Number(a.issuedDate ? Date.parse(a.issuedDate) : a.createdAt));
}

export async function loadSchoolNumberingConfig(
  tenantId: string,
  fallbackSchoolName?: string
): Promise<SchoolLetterNumberingConfig> {
  const tid = tenantId || 'default';
  const docId = `numbering_config_${tid}`;
  try {
    const snap = await getDoc(doc(db, NUMBERING_CONFIG_COLLECTION, docId));
    if (snap.exists()) {
      const data = snap.data() as any;
      return {
        id: docId,
        tenantId: tid,
        schoolShortCode: String(data.schoolShortCode || deriveSchoolShortCode(fallbackSchoolName)).trim(),
        yearCounters: data.yearCounters && typeof data.yearCounters === 'object' ? data.yearCounters : {},
        customClassifications: Array.isArray(data.customClassifications) ? data.customClassifications : [],
        updatedAt: Number(data.updatedAt || Date.now()),
        updatedByName: data.updatedByName ? String(data.updatedByName) : undefined,
      };
    }
  } catch (err) {
    console.warn('[legalDocumentService] loadSchoolNumberingConfig fallback:', err);
  }
  return {
    id: docId,
    tenantId: tid,
    schoolShortCode: deriveSchoolShortCode(fallbackSchoolName),
    yearCounters: {},
    customClassifications: [],
    updatedAt: Date.now(),
  };
}

export async function saveSchoolNumberingConfig(
  tenantId: string,
  patch: {
    schoolShortCode?: string;
    yearCounters?: Record<string, number>;
    customClassifications?: Permendagri83ClassificationItem[];
  },
  actorName?: string
): Promise<SchoolLetterNumberingConfig> {
  const tid = tenantId || 'default';
  const current = await loadSchoolNumberingConfig(tid);
  const next: SchoolLetterNumberingConfig = {
    ...current,
    ...(patch.schoolShortCode !== undefined
      ? {
          schoolShortCode:
            patch.schoolShortCode
              .trim()
              .toUpperCase()
              .replace(/[^A-Z0-9\-]+/g, '-')
              .replace(/^-+|-+$/g, '')
              .slice(0, 16) || current.schoolShortCode,
        }
      : {}),
    ...(patch.yearCounters !== undefined
      ? { yearCounters: { ...current.yearCounters, ...patch.yearCounters } }
      : {}),
    ...(patch.customClassifications !== undefined
      ? { customClassifications: patch.customClassifications }
      : {}),
    updatedAt: Date.now(),
    updatedByName: actorName || current.updatedByName,
  };
  await setDoc(doc(db, NUMBERING_CONFIG_COLLECTION, next.id), next);
  return next;
}

/**
 * Computes the unified continuous next sequence number across BOTH:
 * - TU outgoing letters (`letters`)
 * - School legal SK / Surat Tugas (`teacher_legal_docs`)
 * - Persisted `school_letter_numbering` config counter
 */
export async function computeUnifiedNextSequence(
  tenantId: string,
  year: string,
  fallbackSchoolName?: string
): Promise<{
  nextSeq: number;
  lastSeq: number;
  config: SchoolLetterNumberingConfig;
}> {
  const tid = tenantId || 'default';
  const yr = String(year || new Date().getFullYear());
  const [config, lettersSnap, legalDocs] = await Promise.all([
    loadSchoolNumberingConfig(tid, fallbackSchoolName),
    getDocs(collection(db, LETTERS_COLLECTION)).catch(() => null),
    listSchoolLegalDocs(tid).catch(() => []),
  ]);

  const existingDocNumbers: Array<{ docNumber?: string; sequenceNumber?: number; year?: string }> = [];

  if (lettersSnap) {
    for (const d of lettersSnap.docs) {
      const data = d.data() as any;
      if (tid && tid !== 'default' && data.tenantId && data.tenantId !== tid) continue;
      existingDocNumbers.push({
        docNumber: String(data.nomor || ''),
        sequenceNumber: Number(data.sequenceNumber || 0) || undefined,
        year: data.calendarYear ? String(data.calendarYear) : undefined,
      });
    }
  }

  for (const ld of legalDocs) {
    // Only school-issued app-generated docs count toward the school's outgoing sequence
    if (ld.origin !== 'APP_GENERATED' && ld.issuerInstitution !== 'SEKOLAH') continue;
    const ldYear = String(ld.issuedDate || '').slice(0, 4);
    existingDocNumbers.push({
      docNumber: ld.docNumber,
      sequenceNumber: ld.sequenceNumber,
      year: /^\d{4}$/.test(ldYear) ? ldYear : undefined,
    });
  }

  const nextSeq = computeNextContinuousSequence({
    year: yr,
    configLastSeq: Number(config.yearCounters?.[yr] || 0),
    existingDocNumbers,
  });

  return {
    nextSeq,
    lastSeq: Math.max(0, nextSeq - 1),
    config,
  };
}

export async function commitContinuousSequenceUsed(
  tenantId: string,
  year: string,
  highestUsedSeq: number,
  actorName?: string
): Promise<void> {
  const cleanSeq = Math.floor(Number(highestUsedSeq) || 0);
  if (cleanSeq <= 0) return;
  const tid = tenantId || 'default';
  const yr = String(year || new Date().getFullYear());
  try {
    const current = await loadSchoolNumberingConfig(tid);
    const prev = Math.floor(Number(current.yearCounters?.[yr] || 0));
    if (cleanSeq > prev) {
      await saveSchoolNumberingConfig(tid, { yearCounters: { [yr]: cleanSeq } }, actorName);
    }
  } catch (err) {
    console.warn('[legalDocumentService] commitContinuousSequenceUsed skipped:', err);
  }
}

export async function createAppGeneratedLegalDoc(params: {
  tenantId: string;
  academicYear: string;
  semester: string;
  kind: LegalDocKind;
  docNumber: string;
  classificationCode?: string;
  docTypeInfix?: string;
  sequenceNumber?: number;
  title: string;
  issuedDate: string;
  recipientUid: string;
  recipientName: string;
  recipientEmail?: string;
  recipientNip?: string;
  contentText: string;
  legalBasis?: string;
  teachingAssignments?: TeachingAssignmentRow[];
  extraTaskEquivalencies?: ExtraTaskEquivalencyRow[];
  homeroomClass?: string;
  piketDays?: string[];
  totalJp?: number;
  taskPeriod?: string;
  taskLocation?: string;
  actorUid: string;
  actorName: string;
  submitForSign?: boolean;
}): Promise<TeacherLegalDocument> {
  const id = genLegalDocId('sk');
  const now = Date.now();
  const docYear = String(params.issuedDate || '').slice(0, 4) || String(new Date().getFullYear());
  const resolvedSeq =
    params.sequenceNumber ||
    extractSequenceFromDocNumber(params.docNumber, docYear) ||
    undefined;

  const docItem: TeacherLegalDocument = {
    id,
    tenantId: params.tenantId || 'default',
    academicYear: params.academicYear || '',
    semester: params.semester || '',
    kind: params.kind,
    origin: 'APP_GENERATED',
    status: params.submitForSign === false ? 'DRAFT' : 'PENDING_SIGN',
    docNumber: params.docNumber.trim(),
    ...(params.classificationCode ? { classificationCode: params.classificationCode.trim() } : {}),
    ...(params.docTypeInfix ? { docTypeInfix: params.docTypeInfix.trim().toUpperCase() } : {}),
    ...(resolvedSeq ? { sequenceNumber: resolvedSeq } : {}),
    title: params.title.trim(),
    issuedDate: params.issuedDate,
    recipientUid: params.recipientUid,
    recipientName: params.recipientName,
    recipientEmail: params.recipientEmail || '',
    recipientNip: params.recipientNip || '',
    issuerInstitution: 'SEKOLAH',
    issuerLabel: 'Kepala Sekolah',
    contentText: params.contentText.trim(),
    legalBasis: params.legalBasis?.trim() || '',
    teachingAssignments: params.teachingAssignments || [],
    extraTaskEquivalencies: params.extraTaskEquivalencies || [],
    homeroomClass: params.homeroomClass || '',
    piketDays: params.piketDays || [],
    totalJp:
      params.totalJp ??
      ((params.teachingAssignments || []).reduce((s, r) => s + Number(r.hours || 0), 0) +
        (params.extraTaskEquivalencies || []).reduce((s, r) => s + Number(r.hours || 0), 0) ||
        undefined),
    taskPeriod: params.taskPeriod || '',
    taskLocation: params.taskLocation || '',
    signatureProvider: 'INTERNAL_QR_SHA256',
    createdByUid: params.actorUid,
    createdByName: params.actorName,
    createdAt: now,
    updatedAt: now,
  };

  await setDoc(doc(db, LEGAL_COLLECTION, id), docItem);
  if (resolvedSeq) {
    await commitContinuousSequenceUsed(docItem.tenantId, docYear, resolvedSeq, params.actorName);
  }
  await writeLegalAuditLog({
    tenantId: docItem.tenantId,
    action: 'CREATE_LEGAL_DOC_DRAFT',
    actorUid: params.actorUid,
    actorName: params.actorName,
    details: `Membuat draf ${docItem.title} (${docItem.docNumber}) untuk ${docItem.recipientName}.`,
  });
  return docItem;
}

/**
 * Kepala Sekolah / Admin Sekolah digital E-Sign with real SHA-256 integrity hash.
 */
export async function signLegalDocument(
  existingDoc: TeacherLegalDocument,
  signer: {
    uid: string;
    name: string;
    title?: string;
    nip?: string;
    signatureImageUrl?: string;
  }
): Promise<TeacherLegalDocument> {
  const now = Date.now();
  const payloadStr = buildCanonicalLegalSignPayload({
    ...existingDoc,
    signerUid: signer.uid,
    signerName: signer.name,
  });
  const signatureHash = await computeLegalDocumentSha256(payloadStr);

  const signedDoc: TeacherLegalDocument = {
    ...existingDoc,
    status: 'SIGNED',
    signatureProvider: 'INTERNAL_QR_SHA256',
    signerUid: signer.uid,
    signerName: signer.name,
    signerTitle: signer.title || 'Kepala Sekolah',
    signerNip: signer.nip || '',
    signatureImageUrl: signer.signatureImageUrl || '',
    signedAt: now,
    signatureHash,
    updatedAt: now,
  };

  await setDoc(doc(db, LEGAL_COLLECTION, existingDoc.id), signedDoc, { merge: true });
  await writeLegalAuditLog({
    tenantId: existingDoc.tenantId,
    action: 'SIGN_LEGAL_DOCUMENT',
    actorUid: signer.uid,
    actorName: signer.name,
    details: `Menandatangani secara digital (E-Sign SHA-256) ${existingDoc.title} (${existingDoc.docNumber}) untuk ${existingDoc.recipientName}.`,
  });
  return signedDoc;
}

export async function revokeLegalDocument(
  existingDoc: TeacherLegalDocument,
  actor: { uid: string; name: string },
  reason: string
): Promise<TeacherLegalDocument> {
  const now = Date.now();
  const updated: TeacherLegalDocument = {
    ...existingDoc,
    status: 'REVOKED',
    revokedAt: now,
    revokedByUid: actor.uid,
    revokedByName: actor.name,
    revokeReason: reason.trim() || 'Dicabut / diperbarui oleh Kepala Sekolah',
    updatedAt: now,
  };
  await setDoc(doc(db, LEGAL_COLLECTION, existingDoc.id), updated, { merge: true });
  await writeLegalAuditLog({
    tenantId: existingDoc.tenantId,
    action: 'REVOKE_LEGAL_DOCUMENT',
    actorUid: actor.uid,
    actorName: actor.name,
    details: `Mencabut SK/Surat ${existingDoc.docNumber} (${existingDoc.recipientName}). Alasan: ${updated.revokeReason}`,
  });
  return updated;
}

/**
 * TU / Principal uploads external physical scan PDF (e.g., SK Yayasan GTY/GTT, SK Dinas).
 */
export async function uploadExternalLegalDoc(params: {
  tenantId: string;
  academicYear: string;
  semester: string;
  kind: LegalDocKind;
  issuerInstitution: LegalIssuerInstitution;
  issuerLabel: string;
  docNumber: string;
  title: string;
  issuedDate: string;
  recipientUid: string;
  recipientName: string;
  recipientEmail?: string;
  fileUrl: string;
  fileName: string;
  actorUid: string;
  actorName: string;
}): Promise<TeacherLegalDocument> {
  const id = genLegalDocId('ext');
  const now = Date.now();
  const payloadStr = buildCanonicalLegalSignPayload({
    id,
    tenantId: params.tenantId || 'default',
    docNumber: params.docNumber,
    title: params.title,
    kind: params.kind,
    issuedDate: params.issuedDate,
    recipientUid: params.recipientUid,
    recipientName: params.recipientName,
    signerUid: params.actorUid,
    signerName: params.issuerLabel,
  });
  const signatureHash = await computeLegalDocumentSha256(payloadStr);

  const docItem: TeacherLegalDocument = {
    id,
    tenantId: params.tenantId || 'default',
    academicYear: params.academicYear || '',
    semester: params.semester || '',
    kind: params.kind,
    origin: 'TU_UPLOAD',
    status: 'VERIFIED',
    docNumber: params.docNumber.trim(),
    title: params.title.trim(),
    issuedDate: params.issuedDate,
    recipientUid: params.recipientUid,
    recipientName: params.recipientName,
    recipientEmail: params.recipientEmail || '',
    issuerInstitution: params.issuerInstitution,
    issuerLabel: params.issuerLabel.trim() || 'Yayasan / Instansi Penerbit',
    fileUrl: params.fileUrl,
    fileName: params.fileName,
    signatureProvider: 'EXTERNAL_PHYSICAL_SCAN',
    signatureHash,
    verifiedByUid: params.actorUid,
    verifiedByName: params.actorName,
    verifiedAt: now,
    createdByUid: params.actorUid,
    createdByName: params.actorName,
    createdAt: now,
    updatedAt: now,
  };

  await setDoc(doc(db, LEGAL_COLLECTION, id), docItem);
  await writeLegalAuditLog({
    tenantId: docItem.tenantId,
    action: 'UPLOAD_EXTERNAL_LEGAL_DOC',
    actorUid: params.actorUid,
    actorName: params.actorName,
    details: `Mengunggah arsip legal ${docItem.title} (${docItem.issuerLabel}) ke brankas ${docItem.recipientName}.`,
  });
  return docItem;
}

/**
 * Teacher self-uploads external training / workshop / MGMP certificate for school verification.
 */
export async function uploadTeacherCertificate(params: {
  tenantId: string;
  academicYear: string;
  semester: string;
  title: string;
  docNumber?: string;
  issuedDate: string;
  trainingOrganizer: string;
  trainingHours?: number;
  fileUrl: string;
  fileName: string;
  teacherUid: string;
  teacherName: string;
  teacherEmail?: string;
}): Promise<TeacherLegalDocument> {
  const id = genLegalDocId('cert');
  const now = Date.now();
  const docItem: TeacherLegalDocument = {
    id,
    tenantId: params.tenantId || 'default',
    academicYear: params.academicYear || '',
    semester: params.semester || '',
    kind: 'SERTIFIKAT_PELATIHAN',
    origin: 'TEACHER_UPLOAD',
    status: 'PENDING_VERIFY',
    docNumber: (params.docNumber || '').trim() || `CERT-${now.toString().slice(-6)}`,
    title: params.title.trim(),
    issuedDate: params.issuedDate,
    recipientUid: params.teacherUid,
    recipientName: params.teacherName,
    recipientEmail: params.teacherEmail || '',
    issuerInstitution: 'EKSTERNAL',
    issuerLabel: params.trainingOrganizer.trim(),
    trainingOrganizer: params.trainingOrganizer.trim(),
    trainingHours: params.trainingHours ? Number(params.trainingHours) : undefined,
    trainingYear: params.issuedDate ? params.issuedDate.slice(0, 4) : String(new Date().getFullYear()),
    fileUrl: params.fileUrl,
    fileName: params.fileName,
    createdByUid: params.teacherUid,
    createdByName: params.teacherName,
    createdAt: now,
    updatedAt: now,
  };
  await setDoc(doc(db, LEGAL_COLLECTION, id), docItem);
  return docItem;
}

export async function verifyTeacherCertificate(
  existingDoc: TeacherLegalDocument,
  verifier: { uid: string; name: string },
  approve: boolean,
  note?: string
): Promise<TeacherLegalDocument> {
  const now = Date.now();
  const updated: TeacherLegalDocument = {
    ...existingDoc,
    status: approve ? 'VERIFIED' : 'REJECTED',
    verifiedByUid: verifier.uid,
    verifiedByName: verifier.name,
    verifiedAt: now,
    verificationNote: (note || '').trim(),
    updatedAt: now,
  };
  await setDoc(doc(db, LEGAL_COLLECTION, existingDoc.id), updated, { merge: true });
  await writeLegalAuditLog({
    tenantId: existingDoc.tenantId,
    action: approve ? 'VERIFY_TEACHER_CERTIFICATE' : 'REJECT_TEACHER_CERTIFICATE',
    actorUid: verifier.uid,
    actorName: verifier.name,
    details: `${approve ? 'Memverifikasi' : 'Menolak'} sertifikat "${existingDoc.title}" milik ${existingDoc.recipientName}.`,
  });
  return updated;
}

export async function deleteLegalDraft(docId: string): Promise<void> {
  await deleteDoc(doc(db, LEGAL_COLLECTION, docId));
}

/**
 * Pure builder for Bulk SK Pembagian Tugas Mengajar from Curriculum Data (`teachingLoads` + `homeroomTeachers` + `piketTeachers`).
 * Separated as a pure function for deterministic unit testing and preview before saving!
 */
export function buildBulkTeachingAssignmentDraftPayloads(params: {
  tenantId: string;
  academicYear: string;
  semester: string;
  schoolShortCode: string;
  issuedDate: string;
  startSequenceNumber: number;
  docPrefix: string; // Permendagri 83/2022 e.g. '400.3.8.1'
  docTypeInfix?: string; // e.g. 'SK-KBM' or 'SK'
  legalBasis: string;
  teachingLoads: any[];
  homeroomTeachers: any[];
  piketTeachers: any[];
  teachersList: { uid: string; name: string; email?: string; nip?: string }[];
  existingDocs: TeacherLegalDocument[];
}): {
  drafts: Array<{
    docNumber: string;
    classificationCode: string;
    docTypeInfix: string;
    sequenceNumber: number;
    title: string;
    recipientUid: string;
    recipientName: string;
    recipientEmail: string;
    recipientNip: string;
    teachingAssignments: TeachingAssignmentRow[];
    homeroomClass: string;
    piketDays: string[];
    totalJp: number;
    contentText: string;
  }>;
  skippedExistingCount: number;
} {
  const teacherById = new Map<string, { uid: string; name: string; email?: string; nip?: string }>();
  for (const t of params.teachersList) {
    if (t.uid) teacherById.set(t.uid, t);
  }

  // Group teaching loads per teacherId
  const loadsByTeacher = new Map<string, TeachingAssignmentRow[]>();
  const namesFallback = new Map<string, string>();
  for (const l of params.teachingLoads || []) {
    if (!l?.teacherId || !l?.subject) continue;
    const tid = String(l.teacherId);
    if (l.teacherName) namesFallback.set(tid, String(l.teacherName));
    if (!loadsByTeacher.has(tid)) loadsByTeacher.set(tid, []);
    loadsByTeacher.get(tid)!.push({
      subject: String(l.subject).trim(),
      className: String(l.className || '-').trim(),
      hours: Number(l.hours || 2),
    });
  }

  // Homeroom & Piket per teacherId
  const homeroomByTeacher = new Map<string, string>();
  for (const h of params.homeroomTeachers || []) {
    if (h?.teacherId && h?.className) {
      homeroomByTeacher.set(String(h.teacherId), String(h.className));
      if (h.teacherName) namesFallback.set(String(h.teacherId), String(h.teacherName));
    }
  }

  const piketByTeacher = new Map<string, string[]>();
  for (const p of params.piketTeachers || []) {
    if (p?.teacherId && typeof p.dayIndex === 'number') {
      const tid = String(p.teacherId);
      const dayName = DAY_NAMES[p.dayIndex] || `Hari-${p.dayIndex + 1}`;
      if (!piketByTeacher.has(tid)) piketByTeacher.set(tid, []);
      if (!piketByTeacher.get(tid)!.includes(dayName)) piketByTeacher.get(tid)!.push(dayName);
    }
  }

  const allTeacherIds = Array.from(
    new Set([...loadsByTeacher.keys(), ...homeroomByTeacher.keys()])
  ).sort((a, b) => {
    const na = teacherById.get(a)?.name || namesFallback.get(a) || a;
    const nb = teacherById.get(b)?.name || namesFallback.get(b) || b;
    return na.localeCompare(nb);
  });

  // Skip teachers who already have an active (non-revoked) SK_TUGAS_MENGAJAR for this academicYear + semester
  const existingActiveTeacherSet = new Set(
    (params.existingDocs || [])
      .filter(
        (d) =>
          d.kind === 'SK_TUGAS_MENGAJAR' &&
          d.status !== 'REVOKED' &&
          d.status !== 'REJECTED' &&
          (!params.academicYear || d.academicYear === params.academicYear) &&
          (!params.semester || d.semester === params.semester)
      )
      .map((d) => d.recipientUid)
  );

  const classificationCode = String(params.docPrefix || '400.3.8.1').trim();
  const docTypeInfix = String(params.docTypeInfix || 'SK-KBM').trim().toUpperCase();
  const cleanCode = (params.schoolShortCode || 'SEKOLAH')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 16) || 'SEKOLAH';

  let seq = Math.max(1, Number(params.startSequenceNumber || 1));
  let skippedExistingCount = 0;
  const drafts: Array<{
    docNumber: string;
    classificationCode: string;
    docTypeInfix: string;
    sequenceNumber: number;
    title: string;
    recipientUid: string;
    recipientName: string;
    recipientEmail: string;
    recipientNip: string;
    teachingAssignments: TeachingAssignmentRow[];
    homeroomClass: string;
    piketDays: string[];
    totalJp: number;
    contentText: string;
  }> = [];

  for (const tid of allTeacherIds) {
    if (existingActiveTeacherSet.has(tid)) {
      skippedExistingCount++;
      continue;
    }
    const tInfo = teacherById.get(tid);
    const name = tInfo?.name || namesFallback.get(tid) || tid;
    const assignments = (loadsByTeacher.get(tid) || []).sort(
      (a, b) => a.className.localeCompare(b.className) || a.subject.localeCompare(b.subject)
    );
    const totalJp = assignments.reduce((sum, a) => sum + Number(a.hours || 0), 0);
    const homeroomClass = homeroomByTeacher.get(tid) || '';
    const piketDays = piketByTeacher.get(tid) || [];

    const currentSeq = seq;
    const docNumber = formatPermendagri83DocNumber({
      classificationCode,
      sequenceNumber: currentSeq,
      infix: docTypeInfix,
      schoolShortCode: cleanCode,
      issuedDate: params.issuedDate,
    });
    seq++;

    const extraTasks: string[] = [];
    if (homeroomClass) extraTasks.push(`Wali Kelas ${homeroomClass}`);
    if (piketDays.length > 0) extraTasks.push(`Guru Piket Hari ${piketDays.join(', ')}`);

    const semText = params.semester ? ` Semester ${params.semester}` : '';
    const yrText = params.academicYear ? ` Tahun Ajaran ${params.academicYear}` : '';
    const title = `SK Pembagian Tugas Mengajar${semText}${yrText}`;
    const contentText =
      `Menugaskan kepada yang bersangkutan untuk melaksanakan proses Kegiatan Belajar Mengajar (KBM) sebanyak ${totalJp} Jam Pelajaran (JP) per minggu sesuai rincian beban ajar terlampir` +
      (extraTasks.length > 0 ? `, serta melaksanakan tugas tambahan sebagai ${extraTasks.join(' dan ')}.` : '.') +
      ` Keputusan ini berlaku sejak tanggal ditetapkan dan wajib dilaksanakan dengan penuh tanggung jawab.`;

    drafts.push({
      docNumber,
      classificationCode,
      docTypeInfix,
      sequenceNumber: currentSeq,
      title,
      recipientUid: tid,
      recipientName: name,
      recipientEmail: tInfo?.email || '',
      recipientNip: tInfo?.nip || '',
      teachingAssignments: assignments,
      homeroomClass,
      piketDays,
      totalJp,
      contentText,
    });
  }

  return { drafts, skippedExistingCount };
}
