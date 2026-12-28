import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateExamToken,
  generateParticipantNumber,
  generateExamPassword,
  isAuthMethodAllowedForSession,
  verifyExamToken,
  assignPackageCodeForStudent,
  resolveStudentExamSubject,
  computeExamDurationMinutes,
} from './cbtFoundationUtils';

test('generateExamToken & generateExamPassword exclude ambiguous characters (0/O/1/I/L)', () => {
  for (let i = 0; i < 40; i++) {
    const tok = generateExamToken(6);
    const pwd = generateExamPassword(6);
    assert.equal(tok.length, 6);
    assert.equal(pwd.length, 6);
    assert.equal(/[01IOL]/.test(tok), false, `Ambiguous char in token: ${tok}`);
    assert.equal(/[01IOL]/.test(pwd), false, `Ambiguous char in password: ${pwd}`);
  }
});

test('generateParticipantNumber formats ANBK-style room and seat codes deterministically', () => {
  assert.equal(
    generateParticipantNumber({ academicYear: '2026/2027', roomIndex: 1, seatNumber: 1 }),
    '26-R01-001'
  );
  assert.equal(
    generateParticipantNumber({ academicYear: '2026/2027', roomIndex: 3, seatNumber: 24 }),
    '26-R03-024'
  );
});

test('isAuthMethodAllowedForSession enforces EXAM_CARD, SSO_TOKEN, and HYBRID rules', () => {
  assert.equal(isAuthMethodAllowedForSession('EXAM_CARD', 'EXAM_CARD'), true);
  assert.equal(isAuthMethodAllowedForSession('EXAM_CARD', 'SSO_TOKEN'), false);

  assert.equal(isAuthMethodAllowedForSession('SSO_TOKEN', 'SSO_TOKEN'), true);
  assert.equal(isAuthMethodAllowedForSession('SSO_TOKEN', 'EXAM_CARD'), false);

  assert.equal(isAuthMethodAllowedForSession('HYBRID', 'EXAM_CARD'), true);
  assert.equal(isAuthMethodAllowedForSession('HYBRID', 'SSO_TOKEN'), true);
});

test('verifyExamToken checks case-insensitive match and expiry timestamp', () => {
  const now = 1_700_000_000_000;
  assert.deepEqual(
    verifyExamToken({ activeToken: 'K7M4P9', inputToken: ' k7m4p9 ', tokenExpiresAt: now + 60_000, nowMs: now }),
    { valid: true }
  );
  assert.deepEqual(
    verifyExamToken({ activeToken: 'K7M4P9', inputToken: 'K7M4P9', tokenExpiresAt: now - 1000, nowMs: now }),
    { valid: false, reason: 'EXPIRED' }
  );
  assert.deepEqual(
    verifyExamToken({ activeToken: 'K7M4P9', inputToken: 'WRONG1', tokenExpiresAt: now + 60_000, nowMs: now }),
    { valid: false, reason: 'MISMATCH' }
  );
  assert.deepEqual(
    verifyExamToken({ activeToken: 'K7M4P9', inputToken: '', tokenExpiresAt: now + 60_000, nowMs: now }),
    { valid: false, reason: 'EMPTY' }
  );
});

test('assignPackageCodeForStudent alternates adjacent seats mathematically in seat_alternate mode', () => {
  const pkgs = ['A', 'B', 'C'];
  assert.equal(
    assignPackageCodeForStudent({ packageCodes: pkgs, mode: 'seat_alternate', seatNumber: 1, sessionId: 's1', studentUid: 'u1' }),
    'A'
  );
  assert.equal(
    assignPackageCodeForStudent({ packageCodes: pkgs, mode: 'seat_alternate', seatNumber: 2, sessionId: 's1', studentUid: 'u2' }),
    'B'
  );
  assert.equal(
    assignPackageCodeForStudent({ packageCodes: pkgs, mode: 'seat_alternate', seatNumber: 3, sessionId: 's1', studentUid: 'u3' }),
    'C'
  );
  assert.equal(
    assignPackageCodeForStudent({ packageCodes: pkgs, mode: 'seat_alternate', seatNumber: 4, sessionId: 's1', studentUid: 'u4' }),
    'A'
  );

  // balanced_random is deterministic per (sessionId + studentUid)
  const r1 = assignPackageCodeForStudent({ packageCodes: pkgs, mode: 'balanced_random', seatNumber: 0, sessionId: 's1', studentUid: 'student_42' });
  const r2 = assignPackageCodeForStudent({ packageCodes: pkgs, mode: 'balanced_random', seatNumber: 0, sessionId: 's1', studentUid: 'student_42' });
  assert.equal(r1, r2);
  assert.equal(pkgs.includes(r1), true);
});

test('resolveStudentExamSubject resolves exact class and grade-level multi-subject mappings', () => {
  const mapping = {
    'X': 'Matematika Wajib',
    'XI IPA 1': 'Fisika Lanjut',
    'Kelas XII': 'Bahasa Indonesia',
  };
  assert.equal(
    resolveStudentExamSubject({ defaultSubject: 'Umum', subjectsMapping: mapping, studentClassName: 'XI IPA 1' }),
    'Fisika Lanjut'
  );
  assert.equal(
    resolveStudentExamSubject({ defaultSubject: 'Umum', subjectsMapping: mapping, studentClassName: 'X-2' }),
    'Matematika Wajib'
  );
  assert.equal(
    resolveStudentExamSubject({ defaultSubject: 'Umum', subjectsMapping: mapping, studentClassName: 'XII IPS 1' }),
    'Bahasa Indonesia'
  );
  assert.equal(
    resolveStudentExamSubject({ defaultSubject: 'Pendidikan Agama', subjectsMapping: null, studentClassName: 'X' }),
    'Pendidikan Agama'
  );
});

test('computeExamDurationMinutes parses HH:MM ranges safely', () => {
  assert.equal(computeExamDurationMinutes('07:30', '09:00'), 90);
  assert.equal(computeExamDurationMinutes('09:30', '10:45'), 75);
  assert.equal(computeExamDurationMinutes('', ''), 90);
});
