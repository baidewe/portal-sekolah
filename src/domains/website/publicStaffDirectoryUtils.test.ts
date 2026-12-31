import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPublicStaffDirectory } from './publicStaffDirectoryUtils';

test('buildPublicStaffDirectory enforces double consent, tenant isolation, role sorting, and Zero-PII scrubbing', () => {
  const rawUsers = [
    {
      uid: 'u_guru1',
      tenantId: 't1',
      name: 'Budi Santoso, S.Pd.',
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
      name: 'ROMEO GALISTRA',
      role: 'teacher',
      additionalRoles: ['admin'],
      specialization: 'Manajemen Pendidikan',
      showOnPublicWebsite: true,
    },
    {
      uid: 'u_waka',
      tenantId: 't1',
      name: 'RIRIN INDRAWATI',
      role: 'teacher',
      additionalRoles: ['curriculum'],
      showOnPublicWebsite: true,
    },
    {
      uid: 'u_platform',
      tenantId: 't1',
      name: 'Romeo AiLab',
      role: 'platform_admin',
      additionalRoles: ['admin'], // legacy additionalRole must NOT leak platform account onto school site!
      isPlatformAdmin: true,
      showOnPublicWebsite: true,
    },
    {
      uid: 'u_offc_admin',
      tenantId: 't1',
      name: 'OFFC DIPOWAGIR',
      role: 'super_admin',
      additionalRoles: ['curriculum', 'tu'], // school operator account must NOT appear as Waka Kurikulum!
      showOnPublicWebsite: true,
    },
    {
      uid: 'u_optout',
      tenantId: 't1',
      name: 'Guru Privat',
      role: 'teacher',
      showOnPublicWebsite: false,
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

  // Only genuine school PTK: Principal (ROMEO GALISTRA), Waka Kurikulum (RIRIN INDRAWATI), Teacher (Budi)
  assert.equal(list.length, 3);
  assert.equal(list[0].id, 'u_ks');
  assert.equal(list[0].roleLabel, 'Kepala Sekolah');
  assert.equal(list[1].id, 'u_waka');
  assert.equal(list[1].roleLabel, 'Waka Kurikulum');
  assert.equal(list[2].id, 'u_guru1');
  assert.equal(list[2].specialization, 'Matematika');

  // Platform admin & super_admin operator accounts must NEVER appear!
  assert.equal(list.some((x) => x.id === 'u_platform'), false);
  assert.equal(list.some((x) => x.id === 'u_offc_admin'), false);

  // Strict Zero-PII verification: NO private fields exist on output objects
  const keys = Object.keys(list[2]);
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
