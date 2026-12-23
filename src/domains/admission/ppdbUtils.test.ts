import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeNextPpdbAcademicYear,
  getPpdbTargetStartYear,
  generatePpdbVoucherCode,
  normalizeWaPhoneToIntl,
  buildWhatsAppFallbackUrl,
  buildPpdbStatusCheckUrl,
  formatPpdbStudentRegistrationWa,
  formatPpdbCommitteeNewApplicantWa,
  formatPpdbCommitteeRevisionWa,
  formatPpdbStatusUpdateWa,
  collectAdmissionStaffWaRecipients,
  buildPpdbCommitteeWaTargets,
  syncWaveNameAcademicYear,
  resolveEffectivePpdbWaveDisplay,
} from './ppdbUtils';

test('computeNextPpdbAcademicYear increments activeAcademicYear when provided', () => {
  assert.equal(computeNextPpdbAcademicYear('2026/2027'), '2027/2028');
  assert.equal(computeNextPpdbAcademicYear('2025/2026'), '2026/2027');
});

test('computeNextPpdbAcademicYear follows Indonesian Jul-Jun academic calendar when activeAcademicYear is absent', () => {
  assert.equal(computeNextPpdbAcademicYear(null, new Date('2026-12-22T09:00:00+07:00')), '2027/2028');
  assert.equal(computeNextPpdbAcademicYear(undefined, new Date('2027-02-15T09:00:00+07:00')), '2027/2028');
  assert.equal(computeNextPpdbAcademicYear('', new Date('2027-06-30T09:00:00+07:00')), '2027/2028');
  assert.equal(computeNextPpdbAcademicYear('', new Date('2027-07-01T09:00:00+07:00')), '2028/2029');
});

test('getPpdbTargetStartYear extracts start year safely', () => {
  assert.equal(getPpdbTargetStartYear('2027/2028'), 2027);
  assert.equal(getPpdbTargetStartYear('invalid', new Date('2026-12-22T09:00:00+07:00')), 2027);
});

test('generatePpdbVoucherCode produces expected KPN-YY-XXXXXX format', () => {
  assert.equal(generatePpdbVoucherCode('2027/2028', 'A7F3K9'), 'KPN-27-A7F3K9');
  const randomCode = generatePpdbVoucherCode('2027/2028');
  assert.match(randomCode, /^KPN-27-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/);
});

test('normalizeWaPhoneToIntl and buildWhatsAppFallbackUrl format Indonesian WA numbers safely', () => {
  assert.equal(normalizeWaPhoneToIntl('0812-3456-7890'), '6281234567890');
  assert.equal(normalizeWaPhoneToIntl('+62 812 3456 7890'), '6281234567890');
  assert.equal(normalizeWaPhoneToIntl('81234567890'), '6281234567890');
  assert.equal(
    buildWhatsAppFallbackUrl('0812-3456-7890', 'Halo Panitia'),
    'https://wa.me/6281234567890?text=Halo%20Panitia'
  );
  assert.equal(buildWhatsAppFallbackUrl('123', 'Halo'), '');
});

test('buildPpdbStatusCheckUrl handles custom domains and SaaS tenant basePaths', () => {
  assert.equal(
    buildPpdbStatusCheckUrl('https://dipowagir.sch.id/', '', 'PPDB-2027-ABC123'),
    'https://dipowagir.sch.id/ppdb?reg=PPDB-2027-ABC123'
  );
  assert.equal(
    buildPpdbStatusCheckUrl('https://eduos.id', '/s/dipowagir', 'PPDB-2027-ABC123'),
    'https://eduos.id/s/dipowagir/ppdb?reg=PPDB-2027-ABC123'
  );
});

test('WhatsApp message formatters include registration number, committee alerts, and optional acceptance coupon', () => {
  const studentMsg = formatPpdbStudentRegistrationWa({
    schoolName: 'SMA Islam Diponegoro Wagir',
    fullName: 'Budi Santoso',
    registrationNumber: 'PPDB-2027-ABC123',
    academicYear: '2027/2028',
    statusCheckUrl: 'https://dipowagir.sch.id/ppdb?reg=PPDB-2027-ABC123',
  });
  assert.match(studentMsg, /PPDB-2027-ABC123/);
  assert.match(studentMsg, /2027\/2028/);
  assert.match(studentMsg, /https:\/\/dipowagir\.sch\.id\/ppdb\?reg=PPDB-2027-ABC123/);

  const committeeMsg = formatPpdbCommitteeNewApplicantWa({
    schoolName: 'SMA Islam Diponegoro Wagir',
    fullName: 'Budi Santoso',
    schoolOrigin: 'SMPN 1 Wagir',
    applicantType: 'Reguler',
    phone: '081234567890',
    registrationNumber: 'PPDB-2027-ABC123',
    academicYear: '2027/2028',
  });
  assert.match(committeeMsg, /PENDAFTAR PPDB BARU/i);
  assert.match(committeeMsg, /Budi Santoso/);
  assert.match(committeeMsg, /SMPN 1 Wagir/);

  const revisionCommitteeMsg = formatPpdbCommitteeRevisionWa({
    schoolName: 'SMA Islam Diponegoro Wagir',
    fullName: 'Budi Santoso',
    registrationNumber: 'PPDB-2027-ABC123',
    updatedDocs: ['KK', 'KTP'],
  });
  assert.match(revisionCommitteeMsg, /REVISI BERKAS/i);
  assert.match(revisionCommitteeMsg, /KK, KTP/);

  const acceptedWithCoupon = formatPpdbStatusUpdateWa({
    schoolName: 'SMA Islam Diponegoro Wagir',
    fullName: 'Budi Santoso',
    registrationNumber: 'PPDB-2027-ABC123',
    status: 'SELECTED',
    statusCheckUrl: 'https://dipowagir.sch.id/ppdb?reg=PPDB-2027-ABC123',
    acceptanceMessage: 'Selamat! Anda berhak mendapatkan GRATIS 1 Stel Seragam. Tunjukkan kupon ini ke TU.',
    voucherCode: 'KPN-27-A7F3K9',
    voucherTitle: 'Gratis 1 Stel Seragam',
    voucherExpiresAt: new Date('2027-03-25T12:00:00+07:00').getTime(),
  });
  assert.match(acceptedWithCoupon, /DITERIMA/);
  assert.match(acceptedWithCoupon, /KPN-27-A7F3K9/);
  assert.match(acceptedWithCoupon, /Gratis 1 Stel Seragam/);
  assert.match(acceptedWithCoupon, /25\/03\/2027/);

  const acceptedNoCoupon = formatPpdbStatusUpdateWa({
    schoolName: 'SMA Islam Diponegoro Wagir',
    fullName: 'Budi Santoso',
    registrationNumber: 'PPDB-2027-ABC123',
    status: 'SELECTED',
    statusCheckUrl: 'https://dipowagir.sch.id/ppdb?reg=PPDB-2027-ABC123',
  });
  assert.match(acceptedNoCoupon, /DITERIMA/);
  assert.doesNotMatch(acceptedNoCoupon, /KODE KUPON/i);
});

test('collectAdmissionStaffWaRecipients collects active tenant admission_staff from users and memberships while blocking cross-tenant and suspended accounts', () => {
  const recipients = collectAdmissionStaffWaRecipients({
    targetTenantId: 'school-a',
    users: [
      {
        uid: 'u1',
        name: 'Ibu Rina',
        email: 'rina@school-a.id',
        tenantId: 'school-a',
        role: 'teacher',
        additionalRoles: ['admission_staff'],
        waNumber: '0812-3456-7890',
        status: 'active',
      },
      {
        uid: 'u2',
        name: 'Pak Budi',
        email: 'budi@school-a.id',
        tenantId: 'school-a',
        role: 'admission_staff',
        phone: '+62 813 2222 3333',
        status: 'active',
      },
      {
        uid: 'u3',
        name: 'Bu Siti (Tanpa WA)',
        email: 'siti@school-a.id',
        tenantId: 'school-a',
        role: 'admission_staff',
        waNumber: '',
        status: 'active',
      },
      {
        uid: 'u4',
        name: 'Pak Suspended',
        email: 'susp@school-a.id',
        tenantId: 'school-a',
        role: 'admission_staff',
        waNumber: '081299990000',
        status: 'suspended',
      },
      {
        uid: 'u5',
        name: 'Staff Sekolah Lain',
        email: 'other@school-b.id',
        tenantId: 'school-b',
        role: 'admission_staff',
        waNumber: '081288887777',
        status: 'active',
      },
      {
        uid: 'u6',
        name: 'Guru Multi Sekolah',
        email: 'multi@edu.id',
        tenantId: 'school-b',
        role: 'teacher',
        waNumber: '085611112222',
        status: 'active',
      },
      {
        uid: 'u7',
        name: 'Membership Revoked',
        email: 'revoked@school-a.id',
        tenantId: 'school-a',
        role: 'admission_staff',
        waNumber: '081277776666',
        status: 'active',
      },
    ],
    memberships: [
      {
        userId: 'u6',
        tenantId: 'school-a',
        roles: ['teacher', 'admission_staff'],
        status: 'ACTIVE',
      },
      {
        userId: 'u7',
        tenantId: 'school-a',
        roles: ['admission_staff'],
        status: 'SUSPENDED',
      },
      {
        userId: 'u5',
        tenantId: 'school-b',
        roles: ['admission_staff'],
        status: 'ACTIVE',
      },
    ],
  });

  assert.equal(recipients.length, 4);
  assert.deepEqual(
    recipients.map((r) => ({ uid: r.uid, normalizedWa: r.normalizedWa, hasValidWa: r.hasValidWa })),
    [
      { uid: 'u3', normalizedWa: '', hasValidWa: false },
      { uid: 'u6', normalizedWa: '6285611112222', hasValidWa: true },
      { uid: 'u1', normalizedWa: '6281234567890', hasValidWa: true },
      { uid: 'u2', normalizedWa: '6281322223333', hasValidWa: true },
    ]
  );
});

test('buildPpdbCommitteeWaTargets deduplicates all staff WA + optional hotline, caps fan-out, and falls back to group only when empty', () => {
  const recipients = collectAdmissionStaffWaRecipients({
    targetTenantId: 'school-a',
    users: [
      { uid: 'u1', name: 'A Staff', tenantId: 'school-a', role: 'admission_staff', waNumber: '081234567890' },
      { uid: 'u2', name: 'B Staff', tenantId: 'school-a', role: 'admission_staff', waNumber: '+62 812 3456 7890' }, // duplicate
      { uid: 'u3', name: 'C Staff', tenantId: 'school-a', role: 'admission_staff', waNumber: '081399998888' },
    ],
    memberships: [],
  });

  const withHotline = buildPpdbCommitteeWaTargets({
    recipients,
    hotlineWaPhone: '0855-0000-1111',
    defaultGroupId: '120363000@g.us',
  });
  assert.deepEqual(withHotline.targets, ['6281234567890', '6281399998888', '6285500001111']);
  assert.equal(withHotline.primaryFallbackPhone, '0855-0000-1111');

  const staffOnly = buildPpdbCommitteeWaTargets({
    recipients,
    hotlineWaPhone: '',
    defaultGroupId: '120363000@g.us',
  });
  assert.deepEqual(staffOnly.targets, ['6281234567890', '6281399998888']);
  assert.equal(staffOnly.primaryFallbackPhone, '081234567890');

  const groupFallback = buildPpdbCommitteeWaTargets({
    recipients: [],
    hotlineWaPhone: '',
    defaultGroupId: '120363000@g.us',
  });
  assert.deepEqual(groupFallback.targets, ['120363000@g.us']);
  assert.equal(groupFallback.primaryFallbackPhone, '');

  const capped = buildPpdbCommitteeWaTargets({
    recipients: Array.from({ length: 15 }, (_, idx) => ({
      uid: `u${idx}`,
      name: `Staff ${idx}`,
      email: '',
      waNumber: `0812000000${String(idx).padStart(2, '0')}`,
      normalizedWa: `62812000000${String(idx).padStart(2, '0')}`,
      hasValidWa: true,
    })),
    maxRecipients: 10,
  });
  assert.equal(capped.targets.length, 10);
});

test('collectAdmissionStaffWaRecipients enforces authoritative ACTIVE membership roles and rejects DISABLED/INACTIVE/PENDING statuses', () => {
  const recipients = collectAdmissionStaffWaRecipients({
    targetTenantId: 'school-a',
    users: [
      {
        uid: 'u-stale',
        name: 'Ex Panitia (Stale User Role)',
        email: 'expanitia@school-a.id',
        tenantId: 'school-a',
        role: 'teacher',
        additionalRoles: ['admission_staff'],
        waNumber: '081211110001',
        status: 'active',
      },
      {
        uid: 'u-disabled-mem',
        name: 'Disabled Membership Staff',
        email: 'dis@school-a.id',
        tenantId: 'school-a',
        role: 'admission_staff',
        waNumber: '081211110002',
        status: 'active',
      },
      {
        uid: 'u-inactive-user',
        name: 'Inactive User Staff',
        email: 'inact@school-a.id',
        tenantId: 'school-a',
        role: 'admission_staff',
        waNumber: '081211110003',
        status: 'inactive',
      },
      {
        uid: 'u-pending-user',
        name: 'Pending User Staff',
        email: 'pend@school-a.id',
        tenantId: 'school-a',
        role: 'admission_staff',
        waNumber: '081211110004',
        status: 'PENDING',
      },
      {
        uid: 'u-valid',
        name: 'Active Panitia',
        email: 'valid@school-a.id',
        tenantId: 'school-a',
        role: 'teacher',
        waNumber: '081211110005',
        status: 'active',
      },
    ],
    memberships: [
      {
        userId: 'u-stale',
        tenantId: 'school-a',
        roles: ['teacher'], // admission_staff removed in membership
        status: 'ACTIVE',
      },
      {
        userId: 'u-disabled-mem',
        tenantId: 'school-a',
        roles: ['admission_staff'],
        status: 'DISABLED',
      },
      {
        userId: 'u-valid',
        tenantId: 'school-a',
        roles: ['teacher', 'admission_staff'],
        status: 'ACTIVE',
      },
    ],
  });

  assert.deepEqual(
    recipients.map((r) => r.uid),
    ['u-valid']
  );
});

test('buildPpdbCommitteeWaTargets always preserves configured hotlineWaPhone even when >= 10 staff have valid WA', () => {
  const fifteenStaff = Array.from({ length: 15 }, (_, idx) => ({
    uid: `u${idx}`,
    name: `Staff ${String(idx).padStart(2, '0')}`,
    email: '',
    waNumber: `0812000000${String(idx).padStart(2, '0')}`,
    normalizedWa: `62812000000${String(idx).padStart(2, '0')}`,
    hasValidWa: true,
  }));

  const res = buildPpdbCommitteeWaTargets({
    recipients: fifteenStaff,
    hotlineWaPhone: '0855-9999-8888',
    maxRecipients: 10,
  });

  assert.equal(res.targets.length, 10);
  assert.ok(res.targets.includes('6285599998888'), 'hotlineWaPhone must be included in Fonnte targets under cap');
  assert.equal(res.primaryFallbackPhone, '0855-9999-8888');
});

test('syncWaveNameAcademicYear replaces stale embedded year in wave name without altering year-less names', () => {
  assert.equal(
    syncWaveNameAcademicYear('Gelombang 1 PPDB 2026/2027', '2027/2028'),
    'Gelombang 1 PPDB 2027/2028'
  );
  assert.equal(
    syncWaveNameAcademicYear('Gelombang 2 Jalur Prestasi', '2027/2028'),
    'Gelombang 2 Jalur Prestasi'
  );
  assert.equal(
    syncWaveNameAcademicYear('', '2027/2028'),
    'Gelombang 1 PPDB 2027/2028'
  );
});

test('resolveEffectivePpdbWaveDisplay forces PPDB to next academic year and reconciles stale wave name year', () => {
  // Case 1: wave academicYear already 2027/2028, but wave name still says 2026/2027
  const staleNameOnly = resolveEffectivePpdbWaveDisplay({
    waveName: 'Gelombang 1 PPDB 2026/2027',
    waveAcademicYear: '2027/2028',
    activeAcademicYear: '2026/2027',
  });
  assert.equal(staleNameOnly.effectiveAcademicYear, '2027/2028');
  assert.equal(staleNameOnly.effectiveWaveName, 'Gelombang 1 PPDB 2027/2028');
  assert.equal(staleNameOnly.wasAdjusted, true);

  // Case 2: wave still stuck on current active year 2026/2027 -> auto-advance to 2027/2028
  const stuckOnCurrentYear = resolveEffectivePpdbWaveDisplay({
    waveName: 'Gelombang 1 PPDB 2026/2027',
    waveAcademicYear: '2026/2027',
    activeAcademicYear: '2026/2027',
  });
  assert.equal(stuckOnCurrentYear.effectiveAcademicYear, '2027/2028');
  assert.equal(stuckOnCurrentYear.effectiveWaveName, 'Gelombang 1 PPDB 2027/2028');
  assert.equal(stuckOnCurrentYear.wasAdjusted, true);

  // Case 3: intentionally configured further ahead (2028/2029) -> preserve
  const futureYear = resolveEffectivePpdbWaveDisplay({
    waveName: 'Gelombang Inden 2028/2029',
    waveAcademicYear: '2028/2029',
    activeAcademicYear: '2026/2027',
  });
  assert.equal(futureYear.effectiveAcademicYear, '2028/2029');
  assert.equal(futureYear.effectiveWaveName, 'Gelombang Inden 2028/2029');
  assert.equal(futureYear.wasAdjusted, false);
});
