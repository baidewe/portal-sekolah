import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { RowDataPacket } from 'mysql2';
import { getDbPool } from './db';
import {
  getCachedPackageById,
  getCachedPackageItems,
  getCachedQuestionsByIds,
  getCachedSessionPackages,
  type CbtCachedPackageItemRow,
  type CbtCachedQuestionRow,
} from './cbtCache';
import { resolveAuthenticatedTenant } from './aiGateway';
import {
  assignPackageCodeForStudent,
  isAuthMethodAllowedForSession,
  verifyExamToken,
} from '../src/domains/cbt/cbtFoundationUtils';
import {
  buildLockedQuestionOrder,
  computeAttemptFinalScore,
  computeRemainingTimeState,
  evaluateViolationAction,
  gradeCbtAnswer,
  isStudentAnswerNonEmpty,
  parseExamScheduleEndMs,
  type CbtLockedQuestionOrderEntry,
} from '../src/domains/cbt/cbtRuntimeUtils';
import { normalizeDifficultyLevel } from '../src/domains/cbt/cbtQuestionBankUtils';
import type {
  CbtActiveAttemptPayload,
  CbtAnswerKey,
  CbtAttemptStatus,
  CbtAuthMode,
  CbtCapabilities,
  CbtCognitiveLevel,
  CbtDistributionMode,
  CbtProctorAttemptRow,
  CbtQuestionContent,
  CbtQuestionType,
  CbtRunnerQuestion,
  CbtStudentAnswerValue,
} from '../src/domains/cbt/cbtTypes';

export interface CbtRuntimeCookieSession {
  tenantId: string;
  studentUid: string;
  participantNumber: string;
  roomId: string;
  seatNumber: number;
  authMethod: 'EXAM_CARD' | 'SSO_TOKEN';
}

export interface CbtRuntimeRouterDeps {
  getCbtSessionPayload: (req: Request) => CbtRuntimeCookieSession | null;
  resolveCallerCbtCapabilities: (
    uid: string,
    email: string,
    tenantId: string
  ) => Promise<{ roles: Set<string>; capabilities: CbtCapabilities }>;
  writeCbtAuditLog: (params: {
    tenantId: string;
    actorUid: string;
    actorName: string;
    action: string;
    detail: string;
  }) => Promise<void>;
}

function safeJsonParse<T>(raw: any, fallback: T): T {
  if (!raw) return fallback;
  if (typeof raw === 'object') return raw as T;
  try {
    return JSON.parse(String(raw)) as T;
  } catch {
    return fallback;
  }
}

/**
 * Strips explanation & ensures NO answerKey ever leaks to the student client!
 */
function sanitizeContentForStudent(content: CbtQuestionContent): Omit<CbtQuestionContent, 'explanation'> {
  const { explanation: _omit, ...safeContent } = content || { questionText: '' };
  return safeContent;
}

/**
 * Shared DB fetcher behind the 60s RAM cache for static CBT question bank rows.
 * NOTE: Student responses always pass through sanitizeContentForStudent and never expose answer_key_json.
 */
async function loadCbtQuestionsMapCached(
  tenantId: string,
  questionIds: string[]
): Promise<Map<string, CbtCachedQuestionRow>> {
  if (questionIds.length === 0) return new Map();
  return getCachedQuestionsByIds(tenantId, questionIds, async (missingIds) => {
    const pool = getDbPool();
    const placeholders = missingIds.map(() => '?').join(',');
    const [qRows] = await pool.query<RowDataPacket[]>(
      `SELECT id, item_code, question_type, cognitive_level, difficulty_level,
              stimulus_group_id, content_json, answer_key_json, default_weight
       FROM cbt_question_bank
       WHERE tenant_id = ? AND id IN (${placeholders})`,
      [tenantId, ...missingIds]
    );
    return qRows.map((r) => ({
      id: String(r.id),
      item_code: String(r.item_code || ''),
      question_type: String(r.question_type || 'pg'),
      cognitive_level: String(r.cognitive_level || 'MOTS'),
      difficulty_level: r.difficulty_level ? String(r.difficulty_level) : null,
      stimulus_group_id: r.stimulus_group_id ? String(r.stimulus_group_id) : null,
      content_json: r.content_json,
      answer_key_json: r.answer_key_json,
      default_weight: Number(r.default_weight || 1),
    }));
  });
}

/**
 * Computes and persists deterministic grades for every question in an attempt,
 * then finalizes `cbt_attempts` with `final_score` and `submitted_at`.
 */
async function gradeAndFinalizeAttempt(params: {
  tenantId: string;
  attemptRow: RowDataPacket;
  finalStatus: 'SUBMITTED' | 'FORCE_SUBMITTED';
  nowMs?: number;
}): Promise<{
  finalScore: number;
  answeredCount: number;
  totalQuestions: number;
  hasPendingEssay: boolean;
}> {
  const pool = getDbPool();
  const now = params.nowMs ?? Date.now();
  const attemptId = String(params.attemptRow.id);
  const lockedOrder = safeJsonParse<CbtLockedQuestionOrderEntry[]>(
    params.attemptRow.question_order_json,
    []
  );

  const qIds = lockedOrder.map((e) => e.questionId);
  const qMap = await loadCbtQuestionsMapCached(params.tenantId, qIds);

  const [ansRows] = await pool.query<RowDataPacket[]>(
    `SELECT id, question_id, answer_json, is_doubtful FROM cbt_answers WHERE tenant_id = ? AND attempt_id = ?`,
    [params.tenantId, attemptId]
  );
  const ansMap = new Map<string, { answer: CbtStudentAnswerValue; isDoubtful: boolean }>();
  for (const r of ansRows) {
    ansMap.set(String(r.question_id), {
      answer: safeJsonParse<CbtStudentAnswerValue>(r.answer_json, {}),
      isDoubtful: Boolean(r.is_doubtful),
    });
  }

  let answeredCount = 0;
  const scoreItems: Array<{ weight: number; pointsEarned: number | null; requiresManualGrading: boolean }> = [];

  for (const entry of lockedOrder) {
    const qRow = qMap.get(entry.questionId);
    const qType = (qRow ? String(qRow.question_type || 'pg') : 'pg') as CbtQuestionType;
    const answerKey = qRow ? safeJsonParse<CbtAnswerKey>(qRow.answer_key_json, {}) : {};
    const weight = Number(entry.weight || (qRow ? Number(qRow.default_weight || 1) : 1));
    const saved = ansMap.get(entry.questionId);

    const grade = gradeCbtAnswer({
      questionType: qType,
      weight,
      answerKey,
      studentAnswer: saved?.answer || null,
    });
    if (grade.isAnswered) answeredCount += 1;

    scoreItems.push({
      weight,
      pointsEarned: grade.pointsEarned,
      requiresManualGrading: grade.requiresManualGrading,
    });

    const ansId = `cbtans_${attemptId.slice(0, 60)}_${entry.questionId.slice(0, 60)}`;
    await pool.query(
      `INSERT INTO cbt_answers (
        id, tenant_id, attempt_id, question_id, answer_json, is_doubtful,
        is_correct, points_earned, graded_by, graded_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        is_correct = VALUES(is_correct),
        points_earned = VALUES(points_earned),
        graded_by = VALUES(graded_by),
        graded_at = VALUES(graded_at),
        updated_at = VALUES(updated_at)`,
      [
        ansId,
        params.tenantId,
        attemptId,
        entry.questionId,
        JSON.stringify(saved?.answer || {}),
        saved?.isDoubtful ? 1 : 0,
        grade.isCorrect === null ? null : grade.isCorrect ? 1 : 0,
        grade.pointsEarned,
        grade.requiresManualGrading ? null : 'system_auto',
        grade.requiresManualGrading ? null : now,
        now,
      ]
    );
  }

  const summary = computeAttemptFinalScore(scoreItems);
  await pool.query(
    `UPDATE cbt_attempts
     SET status = ?, is_locked = 0, final_score = ?, answered_count = ?, total_questions = ?,
         submitted_at = ?, last_heartbeat_at = ?, updated_at = ?
     WHERE tenant_id = ? AND id = ?`,
    [
      params.finalStatus,
      summary.finalScore,
      answeredCount,
      lockedOrder.length,
      now,
      now,
      now,
      params.tenantId,
      attemptId,
    ]
  );

  return {
    finalScore: summary.finalScore,
    answeredCount,
    totalQuestions: lockedOrder.length,
    hasPendingEssay: summary.hasPendingEssay,
  };
}

/**
 * Builds the sanitized ActiveAttemptPayload for a student's exam runner screen.
 */
async function buildActiveAttemptPayload(params: {
  tenantId: string;
  sessionRow: RowDataPacket;
  attemptRow: RowDataPacket;
  packageRow: RowDataPacket | null;
}): Promise<CbtActiveAttemptPayload> {
  const pool = getDbPool();
  const attemptId = String(params.attemptRow.id);
  const lockedOrder = safeJsonParse<CbtLockedQuestionOrderEntry[]>(
    params.attemptRow.question_order_json,
    []
  );

  const qIds = lockedOrder.map((e) => e.questionId);
  const qMap = await loadCbtQuestionsMapCached(params.tenantId, qIds);

  const [ansRows] = await pool.query<RowDataPacket[]>(
    `SELECT question_id, answer_json, is_doubtful, updated_at
     FROM cbt_answers
     WHERE tenant_id = ? AND attempt_id = ?`,
    [params.tenantId, attemptId]
  );

  const savedAnswers: CbtActiveAttemptPayload['savedAnswers'] = {};
  for (const r of ansRows) {
    savedAnswers[String(r.question_id)] = {
      answer: safeJsonParse<CbtStudentAnswerValue>(r.answer_json, {}),
      isDoubtful: Boolean(r.is_doubtful),
      updatedAt: Number(r.updated_at || 0),
    };
  }

  const questions: CbtRunnerQuestion[] = [];
  lockedOrder.forEach((entry, idx) => {
    const qRow = qMap.get(entry.questionId);
    if (!qRow) return;
    const rawContent = safeJsonParse<CbtQuestionContent>(qRow.content_json, { questionText: '' });
    questions.push({
      questionId: entry.questionId,
      itemCode: String(qRow.item_code || ''),
      displayNumber: idx + 1,
      questionType: String(qRow.question_type || 'pg') as CbtQuestionType,
      cognitiveLevel: String(qRow.cognitive_level || 'MOTS') as CbtCognitiveLevel,
      difficultyLevel: normalizeDifficultyLevel(qRow.difficulty_level),
      weight: Number(entry.weight || qRow.default_weight || 1),
      stimulusGroupId: qRow.stimulus_group_id ? String(qRow.stimulus_group_id) : null,
      content: sanitizeContentForStudent(rawContent),
      optionOrder: entry.optionOrder,
      statementOrder: entry.statementOrder,
      responseOrder: entry.responseOrder,
    });
  });

  const showScore = Boolean(params.sessionRow.show_score_after_submit);
  const status = String(params.attemptRow.status || 'IN_PROGRESS') as CbtAttemptStatus;
  const isFinished = status === 'SUBMITTED' || status === 'FORCE_SUBMITTED';

  return {
    attemptId,
    sessionId: String(params.sessionRow.id),
    sessionTitle: String(params.sessionRow.title || ''),
    subject: String(params.sessionRow.subject || ''),
    packageId: String(params.attemptRow.package_id || ''),
    packageCode: params.packageRow ? String(params.packageRow.package_code || 'A') : 'A',
    packageTitle: params.packageRow ? String(params.packageRow.title || 'Paket A') : 'Paket A',
    status,
    isLocked: Boolean(params.attemptRow.is_locked),
    lockReason: params.attemptRow.lock_reason ? String(params.attemptRow.lock_reason) : null,
    tabViolations: Number(params.attemptRow.tab_violations || 0),
    unlockCount: Number(params.attemptRow.unlock_count || 0),
    lockAfterViolations: Number(params.sessionRow.lock_after_violations ?? 1),
    maxTotalViolations: Number(params.sessionRow.max_total_violations ?? 3),
    startedAt: Number(params.attemptRow.started_at || Date.now()),
    serverNow: Date.now(),
    examDate: String(params.sessionRow.exam_date || ''),
    startTime: String(params.sessionRow.start_time || ''),
    endTime: String(params.sessionRow.end_time || ''),
    scheduleEndAt: parseExamScheduleEndMs(
      params.sessionRow.exam_date ? String(params.sessionRow.exam_date) : null,
      params.sessionRow.end_time ? String(params.sessionRow.end_time) : null
    ),
    durationMinutes: Number(params.sessionRow.duration_minutes || 90),
    extraMinutes: Number(params.attemptRow.extra_minutes || 0),
    minMinutesBeforeFinish: Number(params.sessionRow.min_minutes_before_finish ?? 15),
    showScoreAfterSubmit: showScore,
    requireExambro: Boolean(params.sessionRow.require_exambro),
    deviceSessionToken: String(params.attemptRow.device_session_token || ''),
    totalQuestions: questions.length,
    answeredCount: Number(params.attemptRow.answered_count || 0),
    finalScore:
      isFinished && showScore && params.attemptRow.final_score !== null
        ? Number(params.attemptRow.final_score)
        : null,
    submittedAt: params.attemptRow.submitted_at ? Number(params.attemptRow.submitted_at) : null,
    questions: isFinished || Boolean(params.attemptRow.is_locked) ? [] : questions,
    savedAnswers: isFinished ? {} : savedAnswers,
  };
}

export function createCbtRuntimeRouter(deps: CbtRuntimeRouterDeps): Router {
  const router = Router();

  // =========================================================================
  // 1. STUDENT: START OR RESUME EXAM ATTEMPT
  // =========================================================================
  router.post('/runtime/start', async (req: Request, res: Response) => {
    try {
      const cbtUser = deps.getCbtSessionPayload(req);
      if (!cbtUser) {
        return res.status(401).json({
          success: false,
          error: 'Sesi login Portal Ujian telah berakhir. Silakan login kembali.',
        });
      }

      const { sessionId, token, deviceSessionToken } = req.body || {};
      const cleanSessionId = String(sessionId || '').trim();
      if (!cleanSessionId) {
        return res.status(400).json({ success: false, error: 'ID sesi ujian wajib diisi.' });
      }

      const pool = getDbPool();
      const [sessRows] = await pool.query<RowDataPacket[]>(
        `SELECT * FROM cbt_exam_sessions WHERE tenant_id = ? AND id = ? LIMIT 1`,
        [cbtUser.tenantId, cleanSessionId]
      );
      if (sessRows.length === 0) {
        return res.status(404).json({ success: false, error: 'Sesi ujian tidak ditemukan.' });
      }
      const sess = sessRows[0];
      const authMode = String(sess.auth_mode || 'EXAM_CARD') as CbtAuthMode;
      if (!isAuthMethodAllowedForSession(authMode, cbtUser.authMethod)) {
        return res.status(403).json({
          success: false,
          error: 'Metode login Anda tidak diizinkan untuk sesi ujian ini.',
        });
      }

      // Check existing attempt first
      const [existingAttempts] = await pool.query<RowDataPacket[]>(
        `SELECT * FROM cbt_attempts WHERE tenant_id = ? AND session_id = ? AND student_uid = ? LIMIT 1`,
        [cbtUser.tenantId, cleanSessionId, cbtUser.studentUid]
      );

      const now = Date.now();

      if (existingAttempts.length > 0) {
        let attempt = existingAttempts[0];
        const status = String(attempt.status || 'IN_PROGRESS') as CbtAttemptStatus;

        if (status !== 'SUBMITTED' && status !== 'FORCE_SUBMITTED') {
          // Single-Device Lock verification
          const storedDev = attempt.device_session_token ? String(attempt.device_session_token) : '';
          const incomingDev = deviceSessionToken ? String(deviceSessionToken).trim() : '';

          if (storedDev && incomingDev !== storedDev) {
            return res.status(409).json({
              success: false,
              code: 'DEVICE_LOCKED',
              error:
                'Akun ujian ini sedang aktif di perangkat lain. Minta Pengawas Ruang menekan tombol "Reset Login" bila Anda berganti perangkat.',
            });
          }

          // If proctor reset device_session_token to NULL, bind new token
          if (!storedDev) {
            const freshDevToken = incomingDev || crypto.randomBytes(16).toString('hex');
            await pool.query(
              `UPDATE cbt_attempts SET device_session_token = ?, last_heartbeat_at = ?, updated_at = ?
               WHERE tenant_id = ? AND id = ?`,
              [freshDevToken, now, now, cbtUser.tenantId, attempt.id]
            );
            attempt = { ...attempt, device_session_token: freshDevToken };
          } else {
            await pool.query(
              `UPDATE cbt_attempts SET last_heartbeat_at = ?, updated_at = ? WHERE tenant_id = ? AND id = ?`,
              [now, now, cbtUser.tenantId, attempt.id]
            );
          }

          // Auto-finalize if timer already expired
          const timeState = computeRemainingTimeState({
            startedAt: Number(attempt.started_at || now),
            durationMinutes: Number(sess.duration_minutes || 90),
            extraMinutes: Number(attempt.extra_minutes || 0),
            minMinutesBeforeFinish: Number(sess.min_minutes_before_finish ?? 15),
            scheduleEndAt: parseExamScheduleEndMs(sess.exam_date, sess.end_time),
            nowMs: now,
          });
          if (timeState.isExpired) {
            await gradeAndFinalizeAttempt({
              tenantId: cbtUser.tenantId,
              attemptRow: attempt,
              finalStatus: 'SUBMITTED',
              nowMs: now,
            });
            const [reloaded] = await pool.query<RowDataPacket[]>(
              `SELECT * FROM cbt_attempts WHERE tenant_id = ? AND id = ? LIMIT 1`,
              [cbtUser.tenantId, attempt.id]
            );
            if (reloaded.length > 0) attempt = reloaded[0];
          }
        }

        const pkgRow = await getCachedPackageById(
          cbtUser.tenantId,
          String(attempt.package_id || ''),
          async () => {
            const [rows] = await pool.query<RowDataPacket[]>(
              `SELECT * FROM cbt_exam_packages WHERE tenant_id = ? AND id = ? LIMIT 1`,
              [cbtUser.tenantId, String(attempt.package_id || '')]
            );
            return rows[0] || null;
          }
        );
        const payload = await buildActiveAttemptPayload({
          tenantId: cbtUser.tenantId,
          sessionRow: sess,
          attemptRow: attempt,
          packageRow: pkgRow,
        });
        return res.json({ success: true, resumed: true, attempt: payload });
      }

      // NEW ATTEMPT: Must be ACTIVE & pass Token verification!
      if (String(sess.status) !== 'ACTIVE') {
        return res.status(403).json({
          success: false,
          error:
            String(sess.status) === 'CLOSED'
              ? 'Sesi ujian ini sudah ditutup oleh Panitia/Pengawas.'
              : 'Sesi ujian belum dibuka oleh Pengawas Ruang. Tunggu hingga status Aktif.',
        });
      }

      const tokenCheck = verifyExamToken({
        inputToken: String(token || ''),
        activeToken: String(sess.active_token || ''),
        tokenExpiresAt: sess.token_expires_at ? Number(sess.token_expires_at) : undefined,
        nowMs: now,
      });
      if (!tokenCheck.valid) {
        return res.status(400).json({
          success: false,
          error:
            tokenCheck.reason === 'EXPIRED'
              ? 'Token ujian sudah kedaluwarsa. Minta token terbaru dari Pengawas Ruang.'
              : 'Token ujian tidak cocok. Periksa kembali 6 karakter token dari Pengawas Ruang.',
        });
      }

      // Pick student's assigned package (Paket A/B/C) deterministically (cached 60s in RAM)
      const pkgRows = await getCachedSessionPackages(
        cbtUser.tenantId,
        cleanSessionId,
        async () => {
          const [rows] = await pool.query<RowDataPacket[]>(
            `SELECT * FROM cbt_exam_packages WHERE tenant_id = ? AND session_id = ? ORDER BY package_code ASC`,
            [cbtUser.tenantId, cleanSessionId]
          );
          return rows;
        }
      );
      if (pkgRows.length === 0) {
        return res.status(400).json({
          success: false,
          error: 'Sesi ujian belum memiliki paket soal. Hubungi Waka Kurikulum / Panitia Ujian.',
        });
      }

      const nonEmptyPkgs = pkgRows.filter((p) => Number(p.question_count || 0) > 0);
      const candidatePkgs = nonEmptyPkgs.length > 0 ? nonEmptyPkgs : pkgRows;
      const pkgCodes = candidatePkgs.map((p) => String(p.package_code || 'A'));
      const assignedCode = assignPackageCodeForStudent({
        sessionId: cleanSessionId,
        seatNumber: cbtUser.seatNumber,
        studentUid: cbtUser.studentUid,
        packageCodes: pkgCodes,
        mode: String(sess.package_distribution_mode || 'seat_alternate') as CbtDistributionMode,
      });
      const selectedPkg =
        candidatePkgs.find((p) => String(p.package_code) === assignedCode) || candidatePkgs[0];

      const piRows = await getCachedPackageItems(
        cbtUser.tenantId,
        String(selectedPkg.id),
        async (): Promise<CbtCachedPackageItemRow[]> => {
          const [rows] = await pool.query<RowDataPacket[]>(
            `SELECT pi.question_id, pi.weight_override, pi.order_index,
                    qb.question_type, qb.stimulus_group_id, qb.content_json, qb.default_weight
             FROM cbt_package_items pi
             JOIN cbt_question_bank qb ON qb.id = pi.question_id AND qb.tenant_id = pi.tenant_id
             WHERE pi.tenant_id = ? AND pi.package_id = ?
             ORDER BY pi.order_index ASC`,
            [cbtUser.tenantId, String(selectedPkg.id)]
          );
          return rows.map((r) => ({
            question_id: String(r.question_id),
            weight_override: r.weight_override !== null ? Number(r.weight_override) : null,
            order_index: Number(r.order_index || 0),
            question_type: String(r.question_type || 'pg'),
            stimulus_group_id: r.stimulus_group_id ? String(r.stimulus_group_id) : null,
            content_json: r.content_json,
            default_weight: Number(r.default_weight || 1),
          }));
        }
      );

      if (piRows.length === 0) {
        return res.status(400).json({
          success: false,
          error: `Paket ${selectedPkg.package_code} pada sesi ini belum memiliki butir soal. Hubungi Panitia Ujian.`,
        });
      }

      const lockedOrder = buildLockedQuestionOrder(
        piRows.map((r) => ({
          questionId: String(r.question_id),
          questionType: String(r.question_type || 'pg') as CbtQuestionType,
          weight: r.weight_override !== null ? Number(r.weight_override) : Number(r.default_weight || 1),
          stimulusGroupId: r.stimulus_group_id ? String(r.stimulus_group_id) : null,
          content: safeJsonParse<CbtQuestionContent>(r.content_json, { questionText: '' }),
        })),
        {
          seed: `${cleanSessionId}:${cbtUser.studentUid}`,
          shuffleQuestions: Boolean(sess.shuffle_questions),
          shuffleOptions: Boolean(sess.shuffle_options),
          pinEssayLast: Boolean(sess.pin_essay_last),
        }
      );

      const attemptId = `cbtatt_${now}_${crypto.randomBytes(4).toString('hex')}`;
      const freshDevToken = crypto.randomBytes(16).toString('hex');

      // Resolve studentName, className, roomName from cbt_participant_credentials (fallback app_documents users)
      let studentName = cbtUser.participantNumber || cbtUser.studentUid;
      let className = '';
      let roomName = '';
      const [credRows] = await pool.query<RowDataPacket[]>(
        `SELECT student_name, class_name, room_name FROM cbt_participant_credentials
         WHERE tenant_id = ? AND student_uid = ? LIMIT 1`,
        [cbtUser.tenantId, cbtUser.studentUid]
      );
      if (credRows.length > 0) {
        studentName = String(credRows[0].student_name || studentName);
        className = String(credRows[0].class_name || '');
        roomName = String(credRows[0].room_name || '');
      } else {
        const [uRows] = await pool.query<RowDataPacket[]>(
          `SELECT data FROM app_documents WHERE collection_path = 'users' AND doc_id = ? LIMIT 1`,
          [cbtUser.studentUid]
        );
        if (uRows.length > 0) {
          const u = safeJsonParse<Record<string, any>>(uRows[0].data, {});
          studentName = String(u.name || u.displayName || studentName);
          className = String(u.className || u.kelas || '');
        }
      }

      await pool.query(
        `INSERT INTO cbt_attempts (
          id, tenant_id, session_id, package_id, student_uid, student_name, class_name,
          participant_number, auth_method_used, room_id, room_name, seat_number,
          device_session_token, question_order_json, tab_violations, unlock_count,
          is_locked, lock_reason, extra_minutes, final_score, answered_count, total_questions,
          status, started_at, last_heartbeat_at, submitted_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, NULL, 0, NULL, 0, ?, 'IN_PROGRESS', ?, ?, NULL, ?)`,
        [
          attemptId,
          cbtUser.tenantId,
          cleanSessionId,
          String(selectedPkg.id),
          cbtUser.studentUid,
          studentName,
          className,
          cbtUser.participantNumber,
          cbtUser.authMethod,
          cbtUser.roomId || null,
          roomName || null,
          cbtUser.seatNumber || 0,
          freshDevToken,
          JSON.stringify(lockedOrder),
          lockedOrder.length,
          now,
          now,
          now,
        ]
      );

      // Update Living Item Bank usage lineage (`last_used_at` & `usage_count`)
      const qIds = lockedOrder.map((e) => e.questionId);
      if (qIds.length > 0) {
        const placeholders = qIds.map(() => '?').join(',');
        await pool.query(
          `UPDATE cbt_question_bank
           SET usage_count = usage_count + 1, last_used_at = ?
           WHERE tenant_id = ? AND id IN (${placeholders})`,
          [now, cbtUser.tenantId, ...qIds]
        );
      }

      const [createdRows] = await pool.query<RowDataPacket[]>(
        `SELECT * FROM cbt_attempts WHERE tenant_id = ? AND id = ? LIMIT 1`,
        [cbtUser.tenantId, attemptId]
      );

      const payload = await buildActiveAttemptPayload({
        tenantId: cbtUser.tenantId,
        sessionRow: sess,
        attemptRow: createdRows[0],
        packageRow: selectedPkg,
      });

      return res.json({ success: true, resumed: false, attempt: payload });
    } catch (err) {
      console.error('[cbt/runtime/start] Error:', err);
      return res.status(500).json({ success: false, error: 'Gagal memulai sesi ujian CBT.' });
    }
  });

  // =========================================================================
  // 2. STUDENT: BATCH AUTO-SAVE ANSWERS & HEARTBEAT (OFFLINE-RESILIENT)
  // =========================================================================
  router.post('/runtime/sync', async (req: Request, res: Response) => {
    try {
      const cbtUser = deps.getCbtSessionPayload(req);
      if (!cbtUser) {
        return res.status(401).json({ success: false, error: 'Sesi login CBT berakhir.' });
      }

      const { attemptId, deviceSessionToken, answers = [] } = req.body || {};
      const cleanId = String(attemptId || '').trim();
      if (!cleanId) {
        return res.status(400).json({ success: false, error: 'attemptId wajib diisi.' });
      }

      const pool = getDbPool();
      const [attRows] = await pool.query<RowDataPacket[]>(
        `SELECT * FROM cbt_attempts WHERE tenant_id = ? AND id = ? AND student_uid = ? LIMIT 1`,
        [cbtUser.tenantId, cleanId, cbtUser.studentUid]
      );
      if (attRows.length === 0) {
        return res.status(404).json({ success: false, error: 'Lembar ujian tidak ditemukan.' });
      }
      const attempt = attRows[0];
      const status = String(attempt.status || 'IN_PROGRESS') as CbtAttemptStatus;

      const [sessRows] = await pool.query<RowDataPacket[]>(
        `SELECT * FROM cbt_exam_sessions WHERE tenant_id = ? AND id = ? LIMIT 1`,
        [cbtUser.tenantId, String(attempt.session_id)]
      );
      if (sessRows.length === 0) {
        return res.status(404).json({ success: false, error: 'Sesi ujian tidak ditemukan.' });
      }
      const sess = sessRows[0];

      // If already submitted / force-submitted, inform client immediately
      if (status === 'SUBMITTED' || status === 'FORCE_SUBMITTED') {
        const showScore = Boolean(sess.show_score_after_submit);
        return res.json({
          success: true,
          status,
          isLocked: false,
          submitted: true,
          finalScore: showScore && attempt.final_score !== null ? Number(attempt.final_score) : null,
          serverNow: Date.now(),
        });
      }

      // Single-device verification
      const storedDev = attempt.device_session_token ? String(attempt.device_session_token) : '';
      if (storedDev && String(deviceSessionToken || '') !== storedDev) {
        return res.status(409).json({
          success: false,
          code: 'DEVICE_LOCKED',
          error: 'Sesi perangkat Anda telah digantikan atau di-reset oleh Pengawas Ruang.',
        });
      }

      const now = Date.now();
      const isLocked = Boolean(attempt.is_locked);

      // Persist answers only while NOT locked
      if (!isLocked && Array.isArray(answers) && answers.length > 0) {
        for (const item of answers.slice(0, 100)) {
          const qId = String(item?.questionId || '').trim();
          if (!qId) continue;
          const ansId = `cbtans_${cleanId.slice(0, 60)}_${qId.slice(0, 60)}`;
          const ansObj = item?.answer && typeof item.answer === 'object' ? item.answer : {};
          const isDoubtful = Boolean(item?.isDoubtful);
          await pool.query(
            `INSERT INTO cbt_answers (
              id, tenant_id, attempt_id, question_id, answer_json, is_doubtful, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
              answer_json = VALUES(answer_json),
              is_doubtful = VALUES(is_doubtful),
              updated_at = VALUES(updated_at)`,
            [ansId, cbtUser.tenantId, cleanId, qId, JSON.stringify(ansObj), isDoubtful ? 1 : 0, now]
          );
        }
      }

      // Recalculate answered_count accurately (question types served from 60s RAM cache)
      const lockedOrder = safeJsonParse<CbtLockedQuestionOrderEntry[]>(attempt.question_order_json, []);
      const qIds = lockedOrder.map((e) => e.questionId);
      const cachedQuestions = await loadCbtQuestionsMapCached(cbtUser.tenantId, qIds);
      const qTypeMap = new Map<string, CbtQuestionType>();
      for (const [id, q] of cachedQuestions.entries()) {
        qTypeMap.set(id, String(q.question_type || 'pg') as CbtQuestionType);
      }

      const [allAnsRows] = await pool.query<RowDataPacket[]>(
        `SELECT question_id, answer_json FROM cbt_answers WHERE tenant_id = ? AND attempt_id = ?`,
        [cbtUser.tenantId, cleanId]
      );
      let answeredCount = 0;
      for (const r of allAnsRows) {
        const qt = qTypeMap.get(String(r.question_id)) || 'pg';
        const val = safeJsonParse<CbtStudentAnswerValue>(r.answer_json, {});
        if (isStudentAnswerNonEmpty(qt, val)) answeredCount += 1;
      }

      await pool.query(
        `UPDATE cbt_attempts SET answered_count = ?, last_heartbeat_at = ?, updated_at = ?
         WHERE tenant_id = ? AND id = ?`,
        [answeredCount, now, now, cbtUser.tenantId, cleanId]
      );

      // Check expiration (auto-submit cleanly when clock reaches 00:00)
      const timeState = computeRemainingTimeState({
        startedAt: Number(attempt.started_at || now),
        durationMinutes: Number(sess.duration_minutes || 90),
        extraMinutes: Number(attempt.extra_minutes || 0),
        minMinutesBeforeFinish: Number(sess.min_minutes_before_finish ?? 15),
        scheduleEndAt: parseExamScheduleEndMs(sess.exam_date, sess.end_time),
        nowMs: now,
      });

      if (timeState.isExpired || String(sess.status) === 'CLOSED') {
        const graded = await gradeAndFinalizeAttempt({
          tenantId: cbtUser.tenantId,
          attemptRow: attempt,
          finalStatus: 'SUBMITTED',
          nowMs: now,
        });
        const showScore = Boolean(sess.show_score_after_submit);
        return res.json({
          success: true,
          autoSubmitted: true,
          status: 'SUBMITTED',
          isLocked: false,
          answeredCount: graded.answeredCount,
          finalScore: showScore ? graded.finalScore : null,
          serverNow: now,
        });
      }

      return res.json({
        success: true,
        status: isLocked ? 'LOCKED' : 'IN_PROGRESS',
        isLocked,
        lockReason: attempt.lock_reason ? String(attempt.lock_reason) : null,
        extraMinutes: Number(attempt.extra_minutes || 0),
        tabViolations: Number(attempt.tab_violations || 0),
        unlockCount: Number(attempt.unlock_count || 0),
        answeredCount,
        serverNow: now,
      });
    } catch (err) {
      console.error('[cbt/runtime/sync] Error:', err);
      return res.status(500).json({ success: false, error: 'Gagal menyinkronkan jawaban.' });
    }
  });

  // =========================================================================
  // 3. STUDENT: HARD PROCTORING VIOLATION EVENT (AUTO-LOCK / FORCE SUBMIT)
  // =========================================================================
  router.post('/runtime/violation', async (req: Request, res: Response) => {
    try {
      const cbtUser = deps.getCbtSessionPayload(req);
      if (!cbtUser) {
        return res.status(401).json({ success: false, error: 'Sesi login CBT berakhir.' });
      }

      const { attemptId, deviceSessionToken, reason = 'Pindah tab / keluar dari layar ujian' } = req.body || {};
      const cleanId = String(attemptId || '').trim();
      const pool = getDbPool();

      const [attRows] = await pool.query<RowDataPacket[]>(
        `SELECT * FROM cbt_attempts WHERE tenant_id = ? AND id = ? AND student_uid = ? LIMIT 1`,
        [cbtUser.tenantId, cleanId, cbtUser.studentUid]
      );
      if (attRows.length === 0) {
        return res.status(404).json({ success: false, error: 'Lembar ujian tidak ditemukan.' });
      }
      const attempt = attRows[0];
      const status = String(attempt.status || 'IN_PROGRESS') as CbtAttemptStatus;
      if (status === 'SUBMITTED' || status === 'FORCE_SUBMITTED') {
        return res.json({ success: true, status, isLocked: false });
      }
      const storedDev = attempt.device_session_token ? String(attempt.device_session_token) : '';
      if (storedDev && String(deviceSessionToken || '') !== storedDev) {
        return res.status(409).json({ success: false, code: 'DEVICE_LOCKED', error: 'Sesi perangkat tidak cocok.' });
      }

      // Already locked — don't increment again while waiting for proctor unlock
      if (Boolean(attempt.is_locked)) {
        return res.json({
          success: true,
          status: 'LOCKED',
          isLocked: true,
          lockReason: attempt.lock_reason ? String(attempt.lock_reason) : String(reason),
          tabViolations: Number(attempt.tab_violations || 0),
          decision: 'LOCK',
        });
      }

      const [sessRows] = await pool.query<RowDataPacket[]>(
        `SELECT * FROM cbt_exam_sessions WHERE tenant_id = ? AND id = ? LIMIT 1`,
        [cbtUser.tenantId, String(attempt.session_id)]
      );
      const sess = sessRows[0];
      const lockAfter = Number(sess?.lock_after_violations ?? 1);
      const maxTotal = Number(sess?.max_total_violations ?? 3);

      const evalRes = evaluateViolationAction({
        currentViolations: Number(attempt.tab_violations || 0),
        lockAfterViolations: lockAfter,
        maxTotalViolations: maxTotal,
      });

      const now = Date.now();
      const cleanReason = String(reason || 'Pindah tab / kehilangan fokus').slice(0, 240);

      if (evalRes.decision === 'FORCE_SUBMIT') {
        await pool.query(
          `UPDATE cbt_attempts SET tab_violations = ?, lock_reason = ?, updated_at = ?
           WHERE tenant_id = ? AND id = ?`,
          [evalRes.nextViolations, `Batas maksimal pelanggaran tercapai (${evalRes.nextViolations}/${maxTotal}): ${cleanReason}`, now, cbtUser.tenantId, cleanId]
        );
        const graded = await gradeAndFinalizeAttempt({
          tenantId: cbtUser.tenantId,
          attemptRow: attempt,
          finalStatus: 'FORCE_SUBMITTED',
          nowMs: now,
        });
        await deps.writeCbtAuditLog({
          tenantId: cbtUser.tenantId,
          actorUid: cbtUser.studentUid,
          actorName: String(attempt.student_name || cbtUser.participantNumber || cbtUser.studentUid),
          action: 'CBT_AUTO_FORCE_SUBMIT',
          detail: `${attempt.student_name || cbtUser.studentUid} (${cbtUser.participantNumber}) diakhiri otomatis karena mencapai batas maksimal pelanggaran (${evalRes.nextViolations}/${maxTotal}): ${cleanReason}`,
        });
        const showScore = Boolean(sess?.show_score_after_submit);
        return res.json({
          success: true,
          status: 'FORCE_SUBMITTED',
          isLocked: false,
          tabViolations: evalRes.nextViolations,
          maxTotalViolations: maxTotal,
          decision: 'FORCE_SUBMIT',
          finalScore: showScore ? graded.finalScore : null,
        });
      }

      const shouldLock = evalRes.decision === 'LOCK';
      await pool.query(
        `UPDATE cbt_attempts
         SET tab_violations = ?, is_locked = ?, status = ?, lock_reason = ?, last_heartbeat_at = ?, updated_at = ?
         WHERE tenant_id = ? AND id = ?`,
        [
          evalRes.nextViolations,
          shouldLock ? 1 : 0,
          shouldLock ? 'LOCKED' : 'IN_PROGRESS',
          cleanReason,
          now,
          now,
          cbtUser.tenantId,
          cleanId,
        ]
      );

      return res.json({
        success: true,
        status: shouldLock ? 'LOCKED' : 'IN_PROGRESS',
        isLocked: shouldLock,
        lockReason: cleanReason,
        tabViolations: evalRes.nextViolations,
        maxTotalViolations: maxTotal,
        decision: evalRes.decision,
      });
    } catch (err) {
      console.error('[cbt/runtime/violation] Error:', err);
      return res.status(500).json({ success: false, error: 'Gagal mencatat kejadian proctoring.' });
    }
  });

  // =========================================================================
  // 4. STUDENT: FINAL SUBMIT & SERVER-SIDE DETERMINISTIC AUTO-GRADING
  // =========================================================================
  router.post('/runtime/submit', async (req: Request, res: Response) => {
    try {
      const cbtUser = deps.getCbtSessionPayload(req);
      if (!cbtUser) {
        return res.status(401).json({ success: false, error: 'Sesi login CBT berakhir.' });
      }

      const { attemptId, deviceSessionToken, answers = [] } = req.body || {};
      const cleanId = String(attemptId || '').trim();
      const pool = getDbPool();

      const [attRows] = await pool.query<RowDataPacket[]>(
        `SELECT * FROM cbt_attempts WHERE tenant_id = ? AND id = ? AND student_uid = ? LIMIT 1`,
        [cbtUser.tenantId, cleanId, cbtUser.studentUid]
      );
      if (attRows.length === 0) {
        return res.status(404).json({ success: false, error: 'Lembar ujian tidak ditemukan.' });
      }
      const attempt = attRows[0];
      const [sessRows] = await pool.query<RowDataPacket[]>(
        `SELECT * FROM cbt_exam_sessions WHERE tenant_id = ? AND id = ? LIMIT 1`,
        [cbtUser.tenantId, String(attempt.session_id)]
      );
      const sess = sessRows[0];
      const showScore = Boolean(sess?.show_score_after_submit);

      if (String(attempt.status) === 'SUBMITTED' || String(attempt.status) === 'FORCE_SUBMITTED') {
        return res.json({
          success: true,
          status: attempt.status,
          finalScore: showScore && attempt.final_score !== null ? Number(attempt.final_score) : null,
          showScoreAfterSubmit: showScore,
          answeredCount: Number(attempt.answered_count || 0),
          totalQuestions: Number(attempt.total_questions || 0),
        });
      }

      if (Boolean(attempt.is_locked)) {
        return res.status(423).json({
          success: false,
          error: 'Lembar ujian sedang terkunci. Hubungi Pengawas Ruang terlebih dahulu.',
        });
      }

      const storedDev = attempt.device_session_token ? String(attempt.device_session_token) : '';
      if (storedDev && String(deviceSessionToken || '') !== storedDev) {
        return res.status(409).json({
          success: false,
          code: 'DEVICE_LOCKED',
          error: 'Sesi perangkat tidak cocok.',
        });
      }

      const now = Date.now();
      const timeState = computeRemainingTimeState({
        startedAt: Number(attempt.started_at || now),
        durationMinutes: Number(sess?.duration_minutes || 90),
        extraMinutes: Number(attempt.extra_minutes || 0),
        minMinutesBeforeFinish: Number(sess?.min_minutes_before_finish ?? 15),
        scheduleEndAt: parseExamScheduleEndMs(sess?.exam_date, sess?.end_time),
        nowMs: now,
      });

      if (!timeState.canSubmitEarly && String(sess?.status) === 'ACTIVE') {
        const waitMin = Math.max(1, Math.ceil(Number(sess?.min_minutes_before_finish || 15) - timeState.elapsedMinutes));
        return res.status(400).json({
          success: false,
          error: `Belum bisa mengumpulkan ujian. Tunggu minimal ${waitMin} menit lagi sesuai tata tertib ujian.`,
        });
      }

      // Flush final dirty answers before grading
      if (Array.isArray(answers) && answers.length > 0) {
        for (const item of answers.slice(0, 200)) {
          const qId = String(item?.questionId || '').trim();
          if (!qId) continue;
          const ansId = `cbtans_${cleanId.slice(0, 60)}_${qId.slice(0, 60)}`;
          const ansObj = item?.answer && typeof item.answer === 'object' ? item.answer : {};
          const isDoubtful = Boolean(item?.isDoubtful);
          await pool.query(
            `INSERT INTO cbt_answers (
              id, tenant_id, attempt_id, question_id, answer_json, is_doubtful, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
              answer_json = VALUES(answer_json),
              is_doubtful = VALUES(is_doubtful),
              updated_at = VALUES(updated_at)`,
            [ansId, cbtUser.tenantId, cleanId, qId, JSON.stringify(ansObj), isDoubtful ? 1 : 0, now]
          );
        }
      }

      const graded = await gradeAndFinalizeAttempt({
        tenantId: cbtUser.tenantId,
        attemptRow: attempt,
        finalStatus: 'SUBMITTED',
        nowMs: now,
      });

      return res.json({
        success: true,
        status: 'SUBMITTED',
        finalScore: showScore ? graded.finalScore : null,
        showScoreAfterSubmit: showScore,
        answeredCount: graded.answeredCount,
        totalQuestions: graded.totalQuestions,
        hasPendingEssay: graded.hasPendingEssay,
      });
    } catch (err) {
      console.error('[cbt/runtime/submit] Error:', err);
      return res.status(500).json({ success: false, error: 'Gagal mengumpulkan jawaban ujian.' });
    }
  });

  // =========================================================================
  // 5. PROCTOR: LIVE SESSION MONITOR (ALL STUDENTS IN SESSION)
  // =========================================================================
  router.get('/proctor/sessions/:sessionId/live', async (req: Request, res: Response) => {
    try {
      const sessionId = String(req.params.sessionId || '').trim();
      const ctx = await resolveAuthenticatedTenant(req, req.query.tenantId);
      if (!ctx.ok || !ctx.tenantId || !ctx.user) {
        return res.status(ctx.status || 401).json({ success: false, error: ctx.error || 'Autentikasi diperlukan.' });
      }
      const { capabilities } = await deps.resolveCallerCbtCapabilities(
        ctx.user.uid,
        ctx.user.email || '',
        ctx.tenantId
      );

      const pool = getDbPool();
      const [sessRows] = await pool.query<RowDataPacket[]>(
        `SELECT * FROM cbt_exam_sessions WHERE tenant_id = ? AND id = ? LIMIT 1`,
        [ctx.tenantId, sessionId]
      );
      if (sessRows.length === 0) {
        return res.status(404).json({ success: false, error: 'Sesi CBT tidak ditemukan.' });
      }
      const sess = sessRows[0];
      const isSupervisor = sess.supervisor_uid && String(sess.supervisor_uid) === ctx.user.uid;
      if (!capabilities.canProctorAllRooms && !isSupervisor) {
        return res.status(403).json({
          success: false,
          error: 'Akses ditolak (RBAC): Hanya Waka Kurikulum, Panitia Ujian, Operator CBT, atau Pengawas Ruang sesi ini yang dapat membuka Ruang Proktor.',
        });
      }

      const [attRows] = await pool.query<RowDataPacket[]>(
        `SELECT a.*, p.package_code
         FROM cbt_attempts a
         LEFT JOIN cbt_exam_packages p ON p.id = a.package_id AND p.tenant_id = a.tenant_id
         WHERE a.tenant_id = ? AND a.session_id = ?
         ORDER BY a.is_locked DESC, a.seat_number ASC, a.student_name ASC`,
        [ctx.tenantId, sessionId]
      );

      const now = Date.now();
      const attempts: CbtProctorAttemptRow[] = attRows.map((r) => {
        const lastHb = r.last_heartbeat_at ? Number(r.last_heartbeat_at) : null;
        const st = String(r.status || 'IN_PROGRESS') as CbtAttemptStatus;
        return {
          attemptId: String(r.id),
          sessionId: String(r.session_id),
          packageId: String(r.package_id || ''),
          packageCode: String(r.package_code || 'A'),
          studentUid: String(r.student_uid),
          studentName: String(r.student_name || ''),
          className: String(r.class_name || ''),
          participantNumber: String(r.participant_number || ''),
          roomId: String(r.room_id || ''),
          roomName: String(r.room_name || ''),
          seatNumber: Number(r.seat_number || 0),
          authMethodUsed: String(r.auth_method_used || 'EXAM_CARD'),
          status: st,
          isLocked: Boolean(r.is_locked),
          lockReason: r.lock_reason ? String(r.lock_reason) : null,
          tabViolations: Number(r.tab_violations || 0),
          unlockCount: Number(r.unlock_count || 0),
          maxTotalViolations: Number(sess.max_total_violations ?? 3),
          extraMinutes: Number(r.extra_minutes || 0),
          answeredCount: Number(r.answered_count || 0),
          totalQuestions: Number(r.total_questions || 0),
          finalScore: r.final_score !== null ? Number(r.final_score) : null,
          startedAt: Number(r.started_at || 0),
          lastHeartbeatAt: lastHb,
          submittedAt: r.submitted_at ? Number(r.submitted_at) : null,
          isOnline:
            (st === 'IN_PROGRESS' || st === 'LOCKED') &&
            lastHb !== null &&
            now - lastHb <= 45_000,
        };
      });

      const stats = {
        totalParticipants: attempts.length,
        inProgress: attempts.filter((a) => a.status === 'IN_PROGRESS' && !a.isLocked).length,
        locked: attempts.filter((a) => a.isLocked || a.status === 'LOCKED').length,
        submitted: attempts.filter((a) => a.status === 'SUBMITTED' || a.status === 'FORCE_SUBMITTED').length,
        online: attempts.filter((a) => a.isOnline).length,
        totalViolations: attempts.reduce((sum, a) => sum + a.tabViolations, 0),
      };

      return res.json({
        success: true,
        serverNow: now,
        canResetAttempt: capabilities.canConfigureSessions,
        session: {
          id: String(sess.id),
          title: String(sess.title || ''),
          subject: String(sess.subject || ''),
          status: String(sess.status || 'DRAFT'),
          activeToken: String(sess.active_token || ''),
          tokenExpiresAt: sess.token_expires_at ? Number(sess.token_expires_at) : undefined,
          durationMinutes: Number(sess.duration_minutes || 90),
          maxTotalViolations: Number(sess.max_total_violations ?? 3),
        },
        stats,
        attempts,
      });
    } catch (err) {
      console.error('[cbt/proctor/live] Error:', err);
      return res.status(500).json({ success: false, error: 'Gagal memuat data Ruang Proktor.' });
    }
  });

  // =========================================================================
  // 6. PROCTOR: LIVE INTERVENTION ACTIONS (UNLOCK, RESET LOGIN, +TIME, FORCE SUBMIT)
  // =========================================================================
  router.post('/proctor/attempts/:attemptId/action', async (req: Request, res: Response) => {
    try {
      const attemptId = String(req.params.attemptId || '').trim();
      const { tenantId: rawTid, action, minutes = 15, note = '' } = req.body || {};

      const ctx = await resolveAuthenticatedTenant(req, rawTid);
      if (!ctx.ok || !ctx.tenantId || !ctx.user) {
        return res.status(ctx.status || 401).json({ success: false, error: ctx.error || 'Autentikasi diperlukan.' });
      }
      const { capabilities } = await deps.resolveCallerCbtCapabilities(
        ctx.user.uid,
        ctx.user.email || '',
        ctx.tenantId
      );

      const pool = getDbPool();
      const [attRows] = await pool.query<RowDataPacket[]>(
        `SELECT * FROM cbt_attempts WHERE tenant_id = ? AND id = ? LIMIT 1`,
        [ctx.tenantId, attemptId]
      );
      if (attRows.length === 0) {
        return res.status(404).json({ success: false, error: 'Data peserta ujian tidak ditemukan.' });
      }
      const attempt = attRows[0];

      const [sessRows] = await pool.query<RowDataPacket[]>(
        `SELECT * FROM cbt_exam_sessions WHERE tenant_id = ? AND id = ? LIMIT 1`,
        [ctx.tenantId, String(attempt.session_id)]
      );
      const sess = sessRows[0];
      const isSupervisor = sess?.supervisor_uid && String(sess.supervisor_uid) === ctx.user.uid;
      if (!capabilities.canProctorAllRooms && !isSupervisor) {
        return res.status(403).json({ success: false, error: 'Akses ditolak (RBAC).' });
      }

      const now = Date.now();
      const actorName = ctx.user.displayName || ctx.user.email || ctx.user.uid;
      const studentDesc = `${attempt.student_name} (${attempt.participant_number || attempt.class_name})`;

      if (action === 'unlock') {
        const maxViol = Number(sess?.max_total_violations ?? 3);
        const curViol = Number(attempt.tab_violations || 0);
        if (curViol >= maxViol && !capabilities.canConfigureSessions) {
          return res.status(403).json({
            success: false,
            error: `Peserta sudah mencapai batas maksimal pelanggaran (${curViol}/${maxViol}). Hanya Waka Kurikulum / Panitia Ujian yang dapat membuka eskalasi.`,
          });
        }
        await pool.query(
          `UPDATE cbt_attempts
           SET is_locked = 0, status = 'IN_PROGRESS', lock_reason = NULL,
               unlock_count = unlock_count + 1, updated_at = ?
           WHERE tenant_id = ? AND id = ?`,
          [now, ctx.tenantId, attemptId]
        );
        await deps.writeCbtAuditLog({
          tenantId: ctx.tenantId,
          actorUid: ctx.user.uid,
          actorName,
          action: 'CBT_PROCTOR_UNLOCK',
          detail: `Pengawas membuka kunci ujian ${studentDesc} (pelanggaran ke-${curViol})${note ? ` • ${note}` : ''}.`,
        });
        return res.json({ success: true, message: `Kunci ujian ${attempt.student_name} berhasil dibuka.` });
      }

      if (action === 'reset_device') {
        await pool.query(
          `UPDATE cbt_attempts SET device_session_token = NULL, updated_at = ? WHERE tenant_id = ? AND id = ?`,
          [now, ctx.tenantId, attemptId]
        );
        await deps.writeCbtAuditLog({
          tenantId: ctx.tenantId,
          actorUid: ctx.user.uid,
          actorName,
          action: 'CBT_PROCTOR_RESET_DEVICE',
          detail: `Reset Login Perangkat untuk ${studentDesc} agar dapat pindah perangkat tanpa kehilangan jawaban.`,
        });
        return res.json({
          success: true,
          message: `Login perangkat ${attempt.student_name} berhasil di-reset. Siswa dapat langsung masuk lagi dari perangkat baru.`,
        });
      }

      if (action === 'add_time') {
        const addMin = Math.max(1, Math.min(120, Math.floor(Number(minutes) || 15)));
        await pool.query(
          `UPDATE cbt_attempts SET extra_minutes = extra_minutes + ?, updated_at = ? WHERE tenant_id = ? AND id = ?`,
          [addMin, now, ctx.tenantId, attemptId]
        );
        await deps.writeCbtAuditLog({
          tenantId: ctx.tenantId,
          actorUid: ctx.user.uid,
          actorName,
          action: 'CBT_PROCTOR_ADD_TIME',
          detail: `Penambahan waktu +${addMin} menit untuk ${studentDesc}${note ? ` • ${note}` : ''}.`,
        });
        return res.json({
          success: true,
          message: `Waktu ujian ${attempt.student_name} ditambah +${addMin} menit.`,
        });
      }

      if (action === 'force_submit') {
        const graded = await gradeAndFinalizeAttempt({
          tenantId: ctx.tenantId,
          attemptRow: attempt,
          finalStatus: 'FORCE_SUBMITTED',
          nowMs: now,
        });
        await deps.writeCbtAuditLog({
          tenantId: ctx.tenantId,
          actorUid: ctx.user.uid,
          actorName,
          action: 'CBT_PROCTOR_FORCE_SUBMIT',
          detail: `Pengawas mengakhiri paksa ujian ${studentDesc} (skor sementara: ${graded.finalScore}).`,
        });
        return res.json({
          success: true,
          finalScore: graded.finalScore,
          message: `Ujian ${attempt.student_name} berhasil diakhiri & dinilai otomatis.`,
        });
      }

      if (action === 'reset_attempt') {
        if (!capabilities.canConfigureSessions) {
          return res.status(403).json({
            success: false,
            error:
              'Hanya Waka Kurikulum, Panitia Ujian (COMMITTEE), Kepala Sekolah, atau Admin yang berwenang menetapkan Ujian Ulang (Reset Total).',
          });
        }
        await pool.query(`DELETE FROM cbt_answers WHERE tenant_id = ? AND attempt_id = ?`, [
          ctx.tenantId,
          attemptId,
        ]);
        await pool.query(`DELETE FROM cbt_attempts WHERE tenant_id = ? AND id = ?`, [
          ctx.tenantId,
          attemptId,
        ]);
        await deps.writeCbtAuditLog({
          tenantId: ctx.tenantId,
          actorUid: ctx.user.uid,
          actorName,
          action: 'CBT_PROCTOR_RESET_ATTEMPT',
          detail: `Keputusan Ujian Ulang (Reset Total): lembar & jawaban lama ${studentDesc} dihapus agar peserta dapat mengulang ujian dari awal${note ? ` • Alasan: ${note}` : ''}.`,
        });
        return res.json({
          success: true,
          message: `Ujian Ulang disetujui untuk ${attempt.student_name}. Peserta kini dapat memasukkan Token dan mengulang ujian dari awal.`,
        });
      }

      return res.status(400).json({ success: false, error: 'Aksi proktor tidak dikenal.' });
    } catch (err) {
      console.error('[cbt/proctor/action] Error:', err);
      return res.status(500).json({ success: false, error: 'Gagal menjalankan aksi Ruang Proktor.' });
    }
  });

  return router;
}
