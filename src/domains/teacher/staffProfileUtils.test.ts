import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPtkAssignmentTimeline,
  computeStaffProfileCompleteness,
  extractStaffProfileForm,
  isPtkStaffRole,
  matchesTimelineFilter,
  sanitizeStaffSelfProfilePatch,
} from './staffProfileUtils';
import type { TeacherLegalDocument } from '../legal/legalDocumentTypes';

function makeDoc(overrides: Partial<TeacherLegalDocument>): TeacherLegalDocument {
  return {
    id: 'doc_1',
    tenantId: 't1',
    academicYear: '2026/2027',
    semester: 'Genap',
    kind: 'SK_TUGAS_MENGAJAR',
    origin: 'APP_GENERATED',
    status: 'SIGNED',
    docNumber: '400.3.8.1/001/SK-KBM/SMAIDIPWA/VII/2026',
    title: 'SK Pembagian Tugas Mengajar Semester Genap',
    issuedDate: '2026-07-14',
    recipientUid: 'guru_1',
    recipientName: 'Romeo Galistra, S.Pd.',
    issuerInstitution: 'SEKOLAH',
    issuerLabel: 'SMAS Islam Diponegoro Wagir',
    createdByUid: 'ks_1',
    createdByName: 'Kepala Sekolah',
    createdAt: 1700000000000,
    updatedAt: 1700000000000,
    ...overrides,
  };
}

test('sanitizeStaffSelfProfilePatch excludes privileged role/tenant fields and keeps safe edits', () => {
  const dirtyInput: any = {
    name: 'Drs. Romeo Galistra, M.Pd.',
    nip: '198901012020011001',
    waNumber: '08123456789',
    role: 'super_admin',
    additionalRoles: ['admin'],
    tenantId: 'other_tenant',
    isPlatformAdmin: true,
  };

  const patch = sanitizeStaffSelfProfilePatch(dirtyInput);
  assert.equal(patch.name, 'Drs. Romeo Galistra, M.Pd.');
  assert.equal(patch.nip, '198901012020011001');
  assert.equal('role' in patch, false);
  assert.equal('additionalRoles' in patch, false);
  assert.equal('tenantId' in patch, false);
  assert.equal('isPlatformAdmin' in patch, false);
});

test('buildPtkAssignmentTimeline hides unpublished drafts, groups by academic year, and aggregates career KPIs', () => {
  const docs: TeacherLegalDocument[] = [
    makeDoc({
      id: 'draft_hidden',
      status: 'DRAFT',
      title: 'Draft Belum Terbit',
    }),
    makeDoc({
      id: 'sk_2026',
      academicYear: '2026/2027',
      kind: 'SK_TUGAS_MENGAJAR',
      status: 'SIGNED',
      issuedDate: '2026-07-15',
      homeroomClass: 'X',
      teachingAssignments: [
        { subject: 'Matematika', className: 'X', hours: 4 },
        { subject: 'Matematika', className: 'XI', hours: 4 },
      ],
    }),
    makeDoc({
      id: 'st_2026',
      academicYear: '2026/2027',
      kind: 'SURAT_TUGAS',
      status: 'SIGNED',
      issuedDate: '2026-09-02',
      title: 'Surat Tugas Pembina OSN Matematika',
    }),
    makeDoc({
      id: 'sk_2025',
      academicYear: '2025/2026',
      kind: 'SK_YAYASAN',
      origin: 'TU_UPLOAD',
      status: 'VERIFIED',
      issuedDate: '2025-07-01',
      title: 'SK Pengangkatan GTY Yayasan',
    }),
    makeDoc({
      id: 'cert_2025',
      academicYear: '2025/2026',
      kind: 'SERTIFIKAT_PELATIHAN',
      origin: 'TEACHER_UPLOAD',
      status: 'VERIFIED',
      issuedDate: '2025-11-10',
      trainingHours: 32,
      title: 'Diklat Pembelajaran Mendalam',
    }),
  ];

  const summary = buildPtkAssignmentTimeline(docs);
  assert.equal(summary.totalRecords, 4); // draft excluded
  assert.equal(summary.officialAssignmentsCount, 3);
  assert.equal(summary.teachingSkCount, 1);
  assert.equal(summary.dutyLettersCount, 1);
  assert.equal(summary.externalSkCount, 1);
  assert.equal(summary.verifiedCertificatesCount, 1);
  assert.equal(summary.totalTrainingHours, 32);
  assert.deepEqual(summary.uniqueSubjects, ['Matematika']);
  assert.deepEqual(summary.uniqueHomeroomClasses, ['X']);
  assert.equal(summary.yearSpanLabel, '2025 – 2026');
  assert.equal(summary.groups.length, 2);
  assert.equal(summary.groups[0].yearLabel, 'TA 2026/2027');
  assert.equal(summary.groups[0].items.length, 2);
  assert.equal(summary.groups[1].yearLabel, 'TA 2025/2026');

  assert.equal(matchesTimelineFilter(docs[2], 'surat_tugas', 'osn'), true);
  assert.equal(matchesTimelineFilter(docs[2], 'sk_akademik', ''), false);
});

test('isPtkStaffRole and completeness helper work cleanly across staff roles', () => {
  assert.equal(isPtkStaffRole('teacher'), true);
  assert.equal(isPtkStaffRole('curriculum'), true);
  assert.equal(isPtkStaffRole('tu'), true);
  assert.equal(isPtkStaffRole('bendahara'), true);
  assert.equal(isPtkStaffRole('admin'), true);
  assert.equal(isPtkStaffRole('student'), false);
  assert.equal(isPtkStaffRole('parent'), false);

  const form = extractStaffProfileForm({ name: 'Budi Santoso, S.Pd.', nip: '12345', waNumber: '0812' });
  const comp = computeStaffProfileCompleteness(form);
  assert.equal(comp.filled, 3);
  assert.equal(comp.total, 8);
});
