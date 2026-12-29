import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPublicStaffDirectory } from './publicStaffDirectoryUtils';

test('buildPublicStaffDirectory enforces double consent, tenant isolation, role sorting, and Zero-PII scrubbing', () => {
  const rawUsers = [
    {
      uid: 'u_guru1',
      tenantId: 't1',
      name: 'Romeo Galistra, S.Pd.',
      role: 'teacher',
      specialization: 'Matematika',
      education: 'S1 Pendidikan Matematika',
      bio: 'Pengampu Matematika SMA',
      photoUrl: '/uploads/photo1.jpg',
      email: 'secret@school.id',
      waNumber: '081234567890',
      nip: '198901012020011001',
      address: 'Jl. Rahasia No. 1',
      signatureUrl: '/uploads/sig.png',
      showOnPublicWebsite: true,
    },
    {
      uid: 'u_ks',
      tenantId: 't1',
      name: 'Drs. Kepala Sekolah, M.Pd.',
      role: 'admin',
      specialization: 'Manajemen Pendidikan',
      showOnPublicWebsite: true,
    },
    {
      uid: 'u_optout',
      tenantId: 't1',
      name: 'Guru Privat',
      role: 'teacher',
      showOnPublicWebsite: false, // teacher opted out!
    },
    {
      uid: 'u_hidden_cms',
      tenantId: 't1',
      name: 'Guru Disembunyikan CMS',
      role: 'teacher',
      showOnPublicWebsite: true,
    },
    {
      uid: 'u_student',
      tenantId: 't1',
      name: 'Siswa Kelas X',
      role: 'student',
      showOnPublicWebsite: true,
    },
    {
      uid: 'u_other_tenant',
      tenantId: 't2',
      name: 'Guru Sekolah Lain',
      role: 'teacher',
      showOnPublicWebsite: true,
    },
  ];

  const list = buildPublicStaffDirectory({
    rawUsers,
    tenantId: 't1',
    hiddenStaffUids: ['u_hidden_cms'],
    sectionEnabled: true,
  });

  assert.equal(list.length, 2);
  // Principal sorted before teacher
  assert.equal(list[0].id, 'u_ks');
  assert.equal(list[0].roleLabel, 'Kepala Sekolah');
  assert.equal(list[1].id, 'u_guru1');
  assert.equal(list[1].specialization, 'Matematika');

  // Strict Zero-PII verification: NO private fields exist on output objects
  const keys = Object.keys(list[1]);
  assert.equal(keys.includes('email'), false);
  assert.equal(keys.includes('waNumber'), false);
  assert.equal(keys.includes('nip'), false);
  assert.equal(keys.includes('address'), false);
  assert.equal(keys.includes('signatureUrl'), false);

  // When sectionEnabled is false, returns empty array
  const disabled = buildPublicStaffDirectory({
    rawUsers,
    tenantId: 't1',
    sectionEnabled: false,
  });
  assert.equal(disabled.length, 0);
});
