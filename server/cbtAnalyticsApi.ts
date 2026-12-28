import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { RowDataPacket } from 'mysql2';
import { getDbPool } from './db';
import { callTenantAI, resolveAuthenticatedTenant } from './aiGateway';
import { deepSanitizeScienceObject } from './scienceTextSanitizer';
import { isScienceFormulaSubject } from './rppSkillEngine';
import { resolveStudentExamSubject } from '../src/domains/cbt/cbtFoundationUtils';
import { normalizeDifficultyLevel } from '../src/domains/cbt/cbtQuestionBankUtils';
import {
  computeAttemptFinalScore,
  type CbtLockedQuestionOrderEntry,
} from '../src/domains/cbt/cbtRuntimeUtils';
import {
  computeSessionPsychometrics,
  type PsychometricAnswerInput,
  type PsychometricAttemptInput,
  type PsychometricQuestionInput,
} from '../src/domains/cbt/cbtPsychometricsUtils';
import type {
  CbtAnswerKey,
  CbtCapabilities,
  CbtCognitiveLevel,
  CbtCurationStatus,
  CbtQuestionContent,
  CbtQuestionType,
  CbtStudentAnswerValue,
} from '../src/domains/cbt/cbtTypes';

export interface CbtAnalyticsRouterDeps {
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

function extractJsonObjectLenient(rawText: string): Record<string, any> | null {
  const cleaned = String(rawText || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const tryParse = (s: string) => {
    try {
      const p = JSON.parse(s);
      return p && typeof p === 'object' && !Array.isArray(p) ? p : null;
    } catch {
      return null;
    }
  };
  const direct = tryParse(cleaned);
  if (direct) return direct;
  const first = cleaned.indexOf('{');
  const last = cleaned.lastIndexOf('}');
  if (first >= 0 && last > first) {
    const slice = cleaned.slice(first, last + 1);
    return tryParse(slice) || tryParse(slice.replace(/\\(?![\\"\/bfnrtu])/g, '\\\\'));
  }
  return null;
}

function slugPart(raw: string): string {
  return String(raw || 'all')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32) || 'all';
}

async function loadSessionPsychometricsData(tenantId: string, sessionId: string, kktp: number) {
  const pool = getDbPool();
  const [sessRows] = await pool.query<RowDataPacket[]>(
    `SELECT * FROM cbt_exam_sessions WHERE tenant_id = ? AND id = ? LIMIT 1`,
    [tenantId, sessionId]
  );
  if (sessRows.length === 0) return null;
  const sess = sessRows[0];

  const [attRows] = await pool.query<RowDataPacket[]>(
    `SELECT a.*, p.package_code
     FROM cbt_attempts a
     LEFT JOIN cbt_exam_packages p ON p.id = a.package_id AND p.tenant_id = a.tenant_id
     WHERE a.tenant_id = ? AND a.session_id = ? AND a.status IN ('SUBMITTED', 'FORCE_SUBMITTED')
     ORDER BY a.final_score DESC, a.student_name ASC`,
    [tenantId, sessionId]
  );

  // Collect all question IDs used across packages AND attempts
  const [pkgItemRows] = await pool.query<RowDataPacket[]>(
    `SELECT pi.question_id, pi.weight_override, p.id AS pkg_id
     FROM cbt_package_items pi
     JOIN cbt_exam_packages p ON p.id = pi.package_id AND p.tenant_id = pi.tenant_id
     WHERE p.tenant_id = ? AND p.session_id = ?`,
    [tenantId, sessionId]
  );

  const qIdSet = new Set<string>();
  const weightByAttemptQ = new Map<string, number>();

  for (const r of pkgItemRows) qIdSet.add(String(r.question_id));
  for (const a of attRows) {
    const order = safeJsonParse<CbtLockedQuestionOrderEntry[]>(a.question_order_json, []);
    for (const entry of order) {
      qIdSet.add(entry.questionId);
      weightByAttemptQ.set(`${a.id}::${entry.questionId}`, Number(entry.weight || 1));
    }
  }

  const qIds = Array.from(qIdSet);
  const questions: PsychometricQuestionInput[] = [];
  if (qIds.length > 0) {
    const placeholders = qIds.map(() => '?').join(',');
    const [qRows] = await pool.query<RowDataPacket[]>(
      `SELECT * FROM cbt_question_bank WHERE tenant_id = ? AND id IN (${placeholders}) ORDER BY item_code ASC`,
      [tenantId, ...qIds]
    );
    for (const r of qRows) {
      questions.push({
        id: String(r.id),
        itemCode: String(r.item_code || ''),
        version: Number(r.version || 1),
        subject: String(r.subject || ''),
        classLevel: String(r.class_level || ''),
        phase: String(r.phase || 'E'),
        questionType: String(r.question_type || 'pg') as CbtQuestionType,
        cognitiveLevel: String(r.cognitive_level || 'MOTS') as CbtCognitiveLevel,
        difficultyLevel: normalizeDifficultyLevel(r.difficulty_level),
        defaultWeight: Number(r.default_weight || 1),
        tpId: r.tp_id ? String(r.tp_id) : null,
        tpText: r.tp_text ? String(r.tp_text) : null,
        curationStatus: String(r.curation_status || 'SIAP_UJI') as CbtCurationStatus,
        content: safeJsonParse<CbtQuestionContent>(r.content_json, { questionText: '' }),
        answerKey: safeJsonParse<CbtAnswerKey>(r.answer_key_json, {}),
      });
    }
  }
  const qById = new Map(questions.map((q) => [q.id, q]));

  const attIds = attRows.map((a) => String(a.id));
  const answers: PsychometricAnswerInput[] = [];
  if (attIds.length > 0) {
    const placeholders = attIds.map(() => '?').join(',');
    const [ansRows] = await pool.query<RowDataPacket[]>(
      `SELECT attempt_id, question_id, answer_json, is_correct, points_earned
       FROM cbt_answers
       WHERE tenant_id = ? AND attempt_id IN (${placeholders})`,
      [tenantId, ...attIds]
    );
    for (const r of ansRows) {
      const aId = String(r.attempt_id);
      const qId = String(r.question_id);
      const q = qById.get(qId);
      const weight = weightByAttemptQ.get(`${aId}::${qId}`) ?? q?.defaultWeight ?? 1;
      answers.push({
        attemptId: aId,
        questionId: qId,
        answer: safeJsonParse<CbtStudentAnswerValue>(r.answer_json, {}),
        isCorrect: r.is_correct === null ? null : Boolean(r.is_correct),
        pointsEarned: r.points_earned === null ? null : Number(r.points_earned),
        weight,
      });
    }
  }

  const attempts: PsychometricAttemptInput[] = attRows.map((a) => ({
    attemptId: String(a.id),
    studentUid: String(a.student_uid),
    studentName: String(a.student_name || ''),
    className: String(a.class_name || ''),
    participantNumber: String(a.participant_number || ''),
    packageId: String(a.package_id || ''),
    packageCode: String(a.package_code || 'A'),
    finalScore: Number(a.final_score ?? 0),
    answeredCount: Number(a.answered_count || 0),
    totalQuestions: Number(a.total_questions || 0),
    status: String(a.status || 'SUBMITTED'),
    submittedAt: a.submitted_at ? Number(a.submitted_at) : null,
    tabViolations: Number(a.tab_violations || 0),
  }));

  const report = computeSessionPsychometrics({ attempts, answers, questions, kktp });

  // Build Essay Grading Queue (grouped by Essay Question for fast per-number grading)
  const attById = new Map(attempts.map((a) => [a.attemptId, a]));
  const essayQuestions = questions.filter((q) => q.questionType === 'essay');
  const essayQueue = essayQuestions.map((eq) => {
    const submissions = answers
      .filter((a) => a.questionId === eq.id)
      .map((a) => {
        const att = attById.get(a.attemptId);
        return {
          attemptId: a.attemptId,
          studentUid: att?.studentUid || '',
          studentName: att?.studentName || '',
          className: att?.className || '',
          participantNumber: att?.participantNumber || '',
          packageCode: att?.packageCode || 'A',
          essayAnswer: String(a.answer?.essayAnswer || ''),
          maxWeight: a.weight,
          pointsEarned: a.pointsEarned,
        };
      })
      .sort((x, y) => {
        // Show ungraded essays first!
        if ((x.pointsEarned === null) !== (y.pointsEarned === null)) {
          return x.pointsEarned === null ? -1 : 1;
        }
        return x.studentName.localeCompare(y.studentName, 'id');
      });

    return {
      questionId: eq.id,
      itemCode: eq.itemCode,
      subject: eq.subject,
      tpText: eq.tpText || null,
      questionText: eq.content.questionText,
      stimulusText: eq.content.stimulusText || null,
      defaultWeight: eq.defaultWeight,
      essaySampleAnswer: eq.answerKey.essaySampleAnswer || '',
      essayRubric: eq.answerKey.essayRubric || '',
      ungradedCount: submissions.filter((s) => s.pointsEarned === null).length,
      submissions,
    };
  });

  return { sess, report, questions, essayQueue };
}

export function createCbtAnalyticsRouter(deps: CbtAnalyticsRouterDeps): Router {
  const router = Router();

  // =========================================================================
  // 1. LIST SESSIONS WITH SUBMISSION & PENDING ESSAY COUNTS
  // =========================================================================
  router.get('/sessions', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveAuthenticatedTenant(req, req.query.tenantId);
      if (!ctx.ok || !ctx.tenantId || !ctx.user) {
        return res.status(ctx.status || 401).json({ success: false, error: ctx.error || 'Autentikasi diperlukan.' });
      }
      const { roles, capabilities } = await deps.resolveCallerCbtCapabilities(
        ctx.user.uid,
        ctx.user.email || '',
        ctx.tenantId
      );
      const isTeacher = roles.has('teacher');
      if (!isTeacher && !capabilities.canReviewAllQuestionBanks) {
        return res.status(403).json({
          success: false,
          error: 'Akses ditolak (RBAC): Analisis & Penilaian CBT khusus Guru Mapel, Waka Kurikulum, Panitia Ujian, Kepala Sekolah, atau Admin.',
        });
      }

      const pool = getDbPool();
      const [sessRows] = await pool.query<RowDataPacket[]>(
        `SELECT s.*,
                (SELECT COUNT(*) FROM cbt_attempts a
                 WHERE a.tenant_id = s.tenant_id AND a.session_id = s.id AND a.status IN ('SUBMITTED','FORCE_SUBMITTED')) AS submitted_count,
                (SELECT COUNT(*) FROM cbt_attempts a
                 WHERE a.tenant_id = s.tenant_id AND a.session_id = s.id) AS total_attempts
         FROM cbt_exam_sessions s
         WHERE s.tenant_id = ?
         ORDER BY s.exam_date DESC, s.updated_at DESC
         LIMIT 100`,
        [ctx.tenantId]
      );

      return res.json({
        success: true,
        canSyncRaport: capabilities.canReviewAllQuestionBanks || isTeacher,
        sessions: sessRows.map((s) => ({
          id: String(s.id),
          title: String(s.title || ''),
          subject: String(s.subject || ''),
          examDate: String(s.exam_date || ''),
          startTime: String(s.start_time || ''),
          endTime: String(s.end_time || ''),
          status: String(s.status || 'DRAFT'),
          academicYear: String(s.academic_year || ''),
          semester: String(s.semester || ''),
          submittedCount: Number(s.submitted_count || 0),
          totalAttempts: Number(s.total_attempts || 0),
        })),
      });
    } catch (err) {
      console.error('[cbt/analytics/sessions] Error:', err);
      return res.status(500).json({ success: false, error: 'Gagal memuat daftar sesi evaluasi CBT.' });
    }
  });

  // =========================================================================
  // 2. FULL LAYER 1 PSYCHOMETRICS + UNIFIED SCOREBOARD + ESSAY QUEUE
  // =========================================================================
  router.get('/sessions/:sessionId/summary', async (req: Request, res: Response) => {
    try {
      const sessionId = String(req.params.sessionId || '').trim();
      const kktp = Math.max(0, Math.min(100, Number(req.query.kktp ?? 75) || 75));
      const ctx = await resolveAuthenticatedTenant(req, req.query.tenantId);
      if (!ctx.ok || !ctx.tenantId || !ctx.user) {
        return res.status(ctx.status || 401).json({ success: false, error: ctx.error || 'Autentikasi diperlukan.' });
      }
      const { roles, capabilities } = await deps.resolveCallerCbtCapabilities(
        ctx.user.uid,
        ctx.user.email || '',
        ctx.tenantId
      );
      if (!roles.has('teacher') && !capabilities.canReviewAllQuestionBanks) {
        return res.status(403).json({ success: false, error: 'Akses ditolak (RBAC).' });
      }

      const data = await loadSessionPsychometricsData(ctx.tenantId, sessionId, kktp);
      if (!data) {
        return res.status(404).json({ success: false, error: 'Sesi ujian CBT tidak ditemukan.' });
      }

      // Persist Layer 1 snapshot into `cbt_item_analytics`
      const pool = getDbPool();
      const now = Date.now();
      for (const item of data.report.itemAnalytics) {
        if (item.attemptCount === 0) continue;
        const iaId = `cbtia_${sessionId.slice(0, 48)}_${item.questionId.slice(0, 48)}`;
        await pool.query(
          `INSERT INTO cbt_item_analytics (
            id, tenant_id, question_id, session_id, attempt_count,
            difficulty_p, discrimination_d, distractor_stats_json, quality_badge, computed_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            attempt_count = VALUES(attempt_count),
            difficulty_p = VALUES(difficulty_p),
            discrimination_d = VALUES(discrimination_d),
            distractor_stats_json = VALUES(distractor_stats_json),
            quality_badge = VALUES(quality_badge),
            computed_at = VALUES(computed_at)`,
          [
            iaId,
            ctx.tenantId,
            item.questionId,
            sessionId,
            item.attemptCount,
            item.difficultyP,
            item.discriminationD,
            JSON.stringify(item.distractorStats),
            item.recommendedBadge,
            now,
          ]
        );
      }

      return res.json({
        success: true,
        session: {
          id: String(data.sess.id),
          title: String(data.sess.title || ''),
          subject: String(data.sess.subject || ''),
          examDate: String(data.sess.exam_date || ''),
          startTime: String(data.sess.start_time || ''),
          endTime: String(data.sess.end_time || ''),
          academicYear: String(data.sess.academic_year || ''),
          semester: String(data.sess.semester || ''),
          status: String(data.sess.status || ''),
        },
        report: data.report,
        essayQueue: data.essayQueue,
      });
    } catch (err) {
      console.error('[cbt/analytics/summary] Error:', err);
      return res.status(500).json({ success: false, error: 'Gagal menghitung analisis psikometri CBT.' });
    }
  });

  // =========================================================================
  // 3. APPLY LAYER 1 AUTO QUALITY BADGES TO LIVING ITEM BANK
  // =========================================================================
  router.post('/sessions/:sessionId/apply-quality-badges', async (req: Request, res: Response) => {
    try {
      const sessionId = String(req.params.sessionId || '').trim();
      const ctx = await resolveAuthenticatedTenant(req, req.body?.tenantId);
      if (!ctx.ok || !ctx.tenantId || !ctx.user) {
        return res.status(ctx.status || 401).json({ success: false, error: ctx.error || 'Autentikasi diperlukan.' });
      }
      const { roles, capabilities } = await deps.resolveCallerCbtCapabilities(
        ctx.user.uid,
        ctx.user.email || '',
        ctx.tenantId
      );
      if (!roles.has('teacher') && !capabilities.canReviewAllQuestionBanks) {
        return res.status(403).json({ success: false, error: 'Akses ditolak (RBAC).' });
      }

      const data = await loadSessionPsychometricsData(ctx.tenantId, sessionId, 75);
      if (!data) {
        return res.status(404).json({ success: false, error: 'Sesi CBT tidak ditemukan.' });
      }

      const pool = getDbPool();
      const now = Date.now();
      let updatedCount = 0;

      for (const item of data.report.itemAnalytics) {
        if (item.attemptCount < 2) continue;
        if (item.currentCurationStatus === 'COOLDOWN') continue;
        await pool.query(
          `UPDATE cbt_question_bank SET curation_status = ?, updated_at = ? WHERE tenant_id = ? AND id = ?`,
          [item.recommendedBadge, now, ctx.tenantId, item.questionId]
        );
        updatedCount += 1;
      }

      await deps.writeCbtAuditLog({
        tenantId: ctx.tenantId,
        actorUid: ctx.user.uid,
        actorName: ctx.user.displayName || ctx.user.email || ctx.user.uid,
        action: 'CBT_PSYCHOMETRIC_BADGES_APPLIED',
        detail: `Menerapkan lencana mutu Lapis 1 ke ${updatedCount} butir soal dari sesi "${data.sess.title}".`,
      });

      return res.json({ success: true, updatedCount });
    } catch (err) {
      console.error('[cbt/analytics/apply-badges] Error:', err);
      return res.status(500).json({ success: false, error: 'Gagal memperbarui lencana mutu Bank Soal.' });
    }
  });

  // =========================================================================
  // 4. FAST ESSAY GRADING (PER NUMBER) + AUTO RECOMPUTE FINAL SCORE 0-100
  // =========================================================================
  router.post('/answers/grade-essay', async (req: Request, res: Response) => {
    try {
      const { tenantId: rawTid, grades = [] } = req.body || {};
      const ctx = await resolveAuthenticatedTenant(req, rawTid);
      if (!ctx.ok || !ctx.tenantId || !ctx.user) {
        return res.status(ctx.status || 401).json({ success: false, error: ctx.error || 'Autentikasi diperlukan.' });
      }
      const { roles, capabilities } = await deps.resolveCallerCbtCapabilities(
        ctx.user.uid,
        ctx.user.email || '',
        ctx.tenantId
      );
      if (!roles.has('teacher') && !capabilities.canReviewAllQuestionBanks) {
        return res.status(403).json({ success: false, error: 'Akses ditolak (RBAC).' });
      }
      if (!Array.isArray(grades) || grades.length === 0) {
        return res.status(400).json({ success: false, error: 'Data skor esai kosong.' });
      }

      const pool = getDbPool();
      const now = Date.now();
      const affectedAttemptIds = new Set<string>();

      for (const item of grades.slice(0, 200)) {
        const attemptId = String(item?.attemptId || '').trim();
        const questionId = String(item?.questionId || '').trim();
        const maxWeight = Math.max(0.5, Number(item?.maxWeight || 10));
        const pts = Math.max(0, Math.min(maxWeight, Number(item?.pointsEarned ?? 0)));
        if (!attemptId || !questionId) continue;

        const isCorrect = pts >= maxWeight * 0.7 ? 1 : 0;
        const ansId = `cbtans_${attemptId.slice(0, 60)}_${questionId.slice(0, 60)}`;
        await pool.query(
          `INSERT INTO cbt_answers (
            id, tenant_id, attempt_id, question_id, answer_json, is_doubtful,
            is_correct, points_earned, graded_by, graded_at, updated_at
          ) VALUES (?, ?, ?, ?, '{}', 0, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            is_correct = VALUES(is_correct),
            points_earned = VALUES(points_earned),
            graded_by = VALUES(graded_by),
            graded_at = VALUES(graded_at),
            updated_at = VALUES(updated_at)`,
          [ansId, ctx.tenantId, attemptId, questionId, isCorrect, pts, ctx.user.uid, now, now]
        );
        affectedAttemptIds.add(attemptId);
      }

      // Recompute final_score (0-100) for every affected attempt
      for (const attemptId of affectedAttemptIds) {
        const [attRows] = await pool.query<RowDataPacket[]>(
          `SELECT id, question_order_json FROM cbt_attempts WHERE tenant_id = ? AND id = ? LIMIT 1`,
          [ctx.tenantId, attemptId]
        );
        if (attRows.length === 0) continue;
        const order = safeJsonParse<CbtLockedQuestionOrderEntry[]>(attRows[0].question_order_json, []);
        const [ansRows] = await pool.query<RowDataPacket[]>(
          `SELECT question_id, points_earned FROM cbt_answers WHERE tenant_id = ? AND attempt_id = ?`,
          [ctx.tenantId, attemptId]
        );
        const ptsMap = new Map<string, number | null>();
        for (const r of ansRows) {
          ptsMap.set(String(r.question_id), r.points_earned === null ? null : Number(r.points_earned));
        }
        const computed = computeAttemptFinalScore(
          order.map((e) => ({
            weight: Number(e.weight || 1),
            pointsEarned: ptsMap.has(e.questionId) ? ptsMap.get(e.questionId)! : 0,
          }))
        );
        await pool.query(
          `UPDATE cbt_attempts SET final_score = ?, updated_at = ? WHERE tenant_id = ? AND id = ?`,
          [computed.finalScore, now, ctx.tenantId, attemptId]
        );
      }

      return res.json({
        success: true,
        gradedCount: grades.length,
        recomputedAttempts: affectedAttemptIds.size,
      });
    } catch (err) {
      console.error('[cbt/analytics/grade-essay] Error:', err);
      return res.status(500).json({ success: false, error: 'Gagal menyimpan nilai koreksi esai.' });
    }
  });

  // =========================================================================
  // 5. PURE-BYOK AI ESSAY RUBRIC ASSIST (ON-DEMAND)
  // =========================================================================
  router.post('/ai-essay-assist', async (req: Request, res: Response) => {
    try {
      const { tenantId: rawTid, questionId, studentAnswer = '', maxWeight = 10 } = req.body || {};
      const ctx = await resolveAuthenticatedTenant(req, rawTid);
      if (!ctx.ok || !ctx.tenantId || !ctx.user) {
        return res.status(ctx.status || 401).json({ success: false, error: ctx.error || 'Autentikasi diperlukan.' });
      }
      const { roles, capabilities } = await deps.resolveCallerCbtCapabilities(
        ctx.user.uid,
        ctx.user.email || '',
        ctx.tenantId
      );
      if (!roles.has('teacher') && !capabilities.canReviewAllQuestionBanks) {
        return res.status(403).json({ success: false, error: 'Akses ditolak (RBAC).' });
      }

      const pool = getDbPool();
      const [qRows] = await pool.query<RowDataPacket[]>(
        `SELECT subject, content_json, answer_key_json FROM cbt_question_bank WHERE tenant_id = ? AND id = ? LIMIT 1`,
        [ctx.tenantId, String(questionId || '')]
      );
      if (qRows.length === 0) {
        return res.status(404).json({ success: false, error: 'Soal esai tidak ditemukan.' });
      }
      const content = safeJsonParse<CbtQuestionContent>(qRows[0].content_json, { questionText: '' });
      const key = safeJsonParse<CbtAnswerKey>(qRows[0].answer_key_json, {});
      const maxW = Math.max(1, Number(maxWeight || 10));

      const prompt = `Anda adalah asisten koreksi esai bagi Guru Mapel ${qRows[0].subject}.
Nilailah jawaban siswa secara objektif berdasarkan rubrik dan contoh jawaban ideal.
- Pertanyaan: ${content.questionText}
- Contoh Jawaban Ideal: ${key.essaySampleAnswer || '-'}
- Rubrik Penskoran (Skor Maksimal ${maxW}): ${key.essayRubric || `Skor 0 sampai ${maxW} sesuai ketepatan konsep dan langkah logis.`}
- Jawaban Siswa: ${String(studentAnswer || '(Kosong)')}

Kembalikan HANYA JSON murni:
{"suggestedScore": number_0_sampai_${maxW}, "rationale": "penjelasan singkat 1-2 kalimat berdasarkan rubrik dalam Bahasa Indonesia"}`;

      const aiRes = await callTenantAI(req, {
        tenantId: ctx.tenantId,
        feature: 'cbt_essay_rubric_assist',
        taskTier: 'reasoning',
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: { responseMimeType: 'application/json', temperature: 0.2 },
        fallbackErrorMessage: 'Gagal mendapatkan saran skor esai AI.',
      });
      if (!aiRes.ok) {
        return res.status(aiRes.status || 500).json({ success: false, code: aiRes.code, error: aiRes.error });
      }
      const rawText =
        typeof aiRes.response?.text === 'string'
          ? aiRes.response.text
          : String(aiRes.response?.candidates?.[0]?.content?.parts?.[0]?.text || '');
      const parsed = extractJsonObjectLenient(rawText);
      const suggestedScore = Math.max(0, Math.min(maxW, Number(parsed?.suggestedScore ?? 0)));
      return res.json({
        success: true,
        suggestedScore: Math.round(suggestedScore * 2) / 2,
        rationale: String(parsed?.rationale || 'Saran skor berdasarkan kesesuaian konsep dengan rubrik.'),
      });
    } catch (err) {
      console.error('[cbt/analytics/ai-essay-assist] Error:', err);
      return res.status(500).json({ success: false, error: 'Gagal memanggil AI koreksi esai.' });
    }
  });

  // =========================================================================
  // 6. LAYER 2 — ON-DEMAND AI ITEM CURATOR (POST-EXAM DIAGNOSIS + v2 REVISION)
  // =========================================================================
  router.post('/ai-curate-item', async (req: Request, res: Response) => {
    try {
      const { tenantId: rawTid, questionId, psychometricSummary } = req.body || {};
      const ctx = await resolveAuthenticatedTenant(req, rawTid);
      if (!ctx.ok || !ctx.tenantId || !ctx.user) {
        return res.status(ctx.status || 401).json({ success: false, error: ctx.error || 'Autentikasi diperlukan.' });
      }
      const { roles, capabilities } = await deps.resolveCallerCbtCapabilities(
        ctx.user.uid,
        ctx.user.email || '',
        ctx.tenantId
      );
      if (!roles.has('teacher') && !capabilities.canReviewAllQuestionBanks) {
        return res.status(403).json({ success: false, error: 'Akses ditolak (RBAC).' });
      }

      const pool = getDbPool();
      const [qRows] = await pool.query<RowDataPacket[]>(
        `SELECT * FROM cbt_question_bank WHERE tenant_id = ? AND id = ? LIMIT 1`,
        [ctx.tenantId, String(questionId || '')]
      );
      if (qRows.length === 0) {
        return res.status(404).json({ success: false, error: 'Butir soal tidak ditemukan.' });
      }
      const q = qRows[0];
      const subject = String(q.subject || '');
      const isStem = isScienceFormulaSubject(subject);
      const content = safeJsonParse<CbtQuestionContent>(q.content_json, { questionText: '' });
      const answerKey = safeJsonParse<CbtAnswerKey>(q.answer_key_json, {});

      const prompt = `Anda adalah Kurator Psikometri Asesmen Kurikulum Merdeka (Lapis 2 — Pasca-Ujian).
Analisis butir soal berikut beserta statistik empiris siswa (Lapis 1 CTT), lalu susun diagnosis tajam dan usulan revisi siap pakai untuk versi berikutnya (v${Number(q.version || 1) + 1}).

DATA BUTIR SOAL:
- Kode: ${q.item_code} v${q.version} | Mapel: ${subject} | Kelas ${q.class_level} (Fase ${q.phase})
- TP: ${q.tp_text || '-'}
- Tipe: ${q.question_type} | Kognitif: ${q.cognitive_level} | Estimasi Kesulitan Guru: ${q.difficulty_level || 'MEDIUM'}
- Konten JSON: ${JSON.stringify(content)}
- Kunci Jawaban JSON: ${JSON.stringify(answerKey)}

STATISTIK EMPIRIS SISWA (LAPIS 1):
${JSON.stringify(psychometricSummary || {})}

INSTRUKSI:
1. Jelaskan akar masalah secara konkret (mis. ambiguitas kata, kemungkinan kunci keliru, pengecoh mati 0%, terlalu mudah/sukar dibanding estimasi guru, atau jebakan bahasa).
2. Buat usulan \`revisedContent\` dan \`revisedAnswerKey\` dengan struktur JSON yang SAMA PERSIS dengan konten & kunci asli, dalam Bahasa Indonesia baku (EYD V).
${isStem ? '3. WAJIB STEM KaTeX: gunakan $...$ dengan double backslash pada JSON agar valid JSON.' : ''}

Kembalikan HANYA JSON murni:
{
  "diagnosis": "ringkasan 2-3 kalimat penyebab empiris soal bermasalah/perlu perbaikan",
  "suspectedKeyError": boolean,
  "recommendedDifficultyLevel": "EASY" | "MEDIUM" | "HARD",
  "improvementSummary": ["poin perbaikan 1", "poin perbaikan 2"],
  "revisedContent": { ...struktur persis content asli... },
  "revisedAnswerKey": { ...struktur persis answerKey asli... }
}`;

      const aiRes = await callTenantAI(req, {
        tenantId: ctx.tenantId,
        feature: 'cbt_item_curator_layer2',
        taskTier: 'reasoning',
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: { responseMimeType: 'application/json', temperature: 0.25 },
        fallbackErrorMessage: 'Gagal menjalankan Kurator AI Lapis 2.',
      });
      if (!aiRes.ok) {
        return res.status(aiRes.status || 500).json({ success: false, code: aiRes.code, error: aiRes.error });
      }
      const rawText =
        typeof aiRes.response?.text === 'string'
          ? aiRes.response.text
          : String(aiRes.response?.candidates?.[0]?.content?.parts?.[0]?.text || '');
      const parsed = extractJsonObjectLenient(rawText);
      if (!parsed) {
        return res.status(502).json({ success: false, error: 'Respons Kurator AI belum valid JSON. Coba klik lagi.' });
      }

      const revisedContent = isStem
        ? (deepSanitizeScienceObject(parsed.revisedContent || content) as CbtQuestionContent)
        : ((parsed.revisedContent || content) as CbtQuestionContent);

      return res.json({
        success: true,
        model: aiRes.model || 'gemini',
        curation: {
          questionId: String(q.id),
          itemCode: String(q.item_code),
          currentVersion: Number(q.version || 1),
          subject,
          phase: String(q.phase || 'E'),
          classLevel: String(q.class_level || 'X'),
          tpId: q.tp_id ? String(q.tp_id) : null,
          tpText: q.tp_text ? String(q.tp_text) : null,
          questionType: String(q.question_type || 'pg'),
          cognitiveLevel: String(q.cognitive_level || 'MOTS'),
          defaultWeight: Number(q.default_weight || 2),
          diagnosis: String(parsed.diagnosis || ''),
          suspectedKeyError: Boolean(parsed.suspectedKeyError),
          recommendedDifficultyLevel: normalizeDifficultyLevel(parsed.recommendedDifficultyLevel || q.difficulty_level),
          improvementSummary: Array.isArray(parsed.improvementSummary)
            ? parsed.improvementSummary.map(String)
            : [],
          revisedContent,
          revisedAnswerKey: (parsed.revisedAnswerKey || answerKey) as CbtAnswerKey,
        },
      });
    } catch (err) {
      console.error('[cbt/analytics/ai-curate-item] Error:', err);
      return res.status(500).json({ success: false, error: 'Gagal menjalankan Kurator AI Lapis 2.' });
    }
  });

  // =========================================================================
  // 7. 1-CLICK SYNC TO BUKU NILAI & E-RAPORT (academic_assessments + academic_grades)
  // =========================================================================
  router.post('/sessions/:sessionId/sync-raport', async (req: Request, res: Response) => {
    try {
      const sessionId = String(req.params.sessionId || '').trim();
      const {
        tenantId: rawTid,
        assessmentType = 'STS',
        assessmentTitle,
        kktp = 75,
      } = req.body || {};

      const ctx = await resolveAuthenticatedTenant(req, rawTid);
      if (!ctx.ok || !ctx.tenantId || !ctx.user) {
        return res.status(ctx.status || 401).json({ success: false, error: ctx.error || 'Autentikasi diperlukan.' });
      }
      const { roles, capabilities } = await deps.resolveCallerCbtCapabilities(
        ctx.user.uid,
        ctx.user.email || '',
        ctx.tenantId
      );
      if (!roles.has('teacher') && !capabilities.canReviewAllQuestionBanks) {
        return res.status(403).json({
          success: false,
          error: 'Akses ditolak (RBAC): Hanya Guru Mapel, Waka Kurikulum, Panitia Ujian, Kepala Sekolah, atau Admin yang dapat menarik nilai CBT ke E-Raport.',
        });
      }

      const data = await loadSessionPsychometricsData(ctx.tenantId, sessionId, Number(kktp || 75));
      if (!data) {
        return res.status(404).json({ success: false, error: 'Sesi CBT tidak ditemukan.' });
      }
      if (data.report.unifiedScoreboard.length === 0) {
        return res.status(400).json({
          success: false,
          error: 'Belum ada peserta yang mengumpulkan ujian pada sesi ini.',
        });
      }

      const pool = getDbPool();
      const now = Date.now();
      const subjectsMapping = safeJsonParse<Record<string, string> | null>(
        data.sess.subjects_mapping_json,
        null
      );

      // Collect primary TP metadata from the exam's questions
      const distinctTps = Array.from(
        new Map(
          data.questions
            .filter((q) => q.tpText && q.tpText.trim())
            .map((q) => [q.tpId || q.tpText!.toLowerCase(), { tpId: q.tpId || '', tpText: q.tpText!.trim() }])
        ).values()
      );
      const primaryTpId = distinctTps[0]?.tpId || '';
      const combinedTpText =
        distinctTps.length > 0
          ? distinctTps.map((t) => t.tpText).slice(0, 3).join('; ')
          : '';

      // Group scoreboard rows by (className, resolvedSubject)
      const classGroups = new Map<
        string,
        { className: string; subject: string; rows: typeof data.report.unifiedScoreboard }
      >();

      for (const row of data.report.unifiedScoreboard) {
        const cls = String(row.className || 'Umum').trim();
        const resolvedSubj = resolveStudentExamSubject({
          studentClassName: cls,
          defaultSubject: String(data.sess.subject || 'Umum'),
          subjectsMapping,
        });
        const gk = `${cls}::${resolvedSubj}`;
        const existing = classGroups.get(gk) || { className: cls, subject: resolvedSubj, rows: [] };
        existing.rows.push(row);
        classGroups.set(gk, existing);
      }

      let syncedAssessments = 0;
      let syncedGrades = 0;
      const syncedClassNames: string[] = [];

      const safeType = ['STS', 'SAS', 'Sumatif', 'Formatif', 'Ujian Sekolah'].includes(String(assessmentType))
        ? String(assessmentType)
        : 'STS';

      for (const grp of classGroups.values()) {
        const assessId = `cbt_ass_${slugPart(sessionId)}_${slugPart(grp.className)}_${slugPart(grp.subject)}`;
        const title =
          String(assessmentTitle || '').trim() ||
          `${safeType} CBT — ${grp.subject} (${String(data.sess.exam_date || '')})`;

        const assessDoc = {
          id: assessId,
          tenantId: ctx.tenantId,
          className: grp.className,
          subject: grp.subject,
          teacherId: ctx.user.uid,
          title,
          type: safeType,
          date: String(data.sess.exam_date || new Date().toISOString().slice(0, 10)),
          tpId: primaryTpId || undefined,
          tpText: combinedTpText || undefined,
          tpLabel: combinedTpText || undefined,
          kktp: Number(kktp || 75),
          academicYear: String(data.sess.academic_year || ''),
          semester: String(data.sess.semester || ''),
          source: 'cbt',
          cbtSessionId: sessionId,
          updatedAt: now,
        };

        await pool.query(
          `INSERT INTO app_documents (collection_path, doc_id, tenant_id, data, updated_at)
           VALUES ('academic_assessments', ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE data = VALUES(data), tenant_id = VALUES(tenant_id), updated_at = VALUES(updated_at)`,
          [assessId, ctx.tenantId, JSON.stringify(assessDoc), now]
        );
        syncedAssessments += 1;
        syncedClassNames.push(`${grp.className} (${grp.subject})`);

        for (const row of grp.rows) {
          const gradeId = `cbt_grd_${assessId}_${slugPart(row.studentUid)}_${crypto
            .createHash('sha1')
            .update(row.studentUid)
            .digest('hex')
            .slice(0, 6)}`;
          const feedbackParts = [`CBT Paket ${row.packageCode}`];
          if (row.highestTp) {
            feedbackParts.push(`TP Kuat: ${row.highestTp.tpText} (${row.highestTp.percentage}%)`);
          }
          if (row.lowestTp && row.lowestTp.tpText !== row.highestTp?.tpText) {
            feedbackParts.push(`Perlu Penguatan: ${row.lowestTp.tpText} (${row.lowestTp.percentage}%)`);
          }

          const gradeDoc = {
            id: gradeId,
            tenantId: ctx.tenantId,
            studentId: row.studentUid,
            studentName: row.studentName,
            className: grp.className,
            subject: grp.subject,
            assessmentId: assessId,
            score: Math.round(Number(row.finalScore || 0)),
            rawScore: Number(row.finalScore || 0),
            feedback: feedbackParts.join(' • '),
            tpBreakdown: row.tpBreakdown,
            highestTpText: row.highestTp?.tpText || null,
            lowestTpText: row.lowestTp?.tpText || null,
            academicYear: String(data.sess.academic_year || ''),
            semester: String(data.sess.semester || ''),
            cbtAttemptId: row.attemptId,
            cbtPackageCode: row.packageCode,
            updatedAt: now,
          };

          await pool.query(
            `INSERT INTO app_documents (collection_path, doc_id, tenant_id, data, updated_at)
             VALUES ('academic_grades', ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE data = VALUES(data), tenant_id = VALUES(tenant_id), updated_at = VALUES(updated_at)`,
            [gradeId, ctx.tenantId, JSON.stringify(gradeDoc), now]
          );
          syncedGrades += 1;
        }
      }

      await deps.writeCbtAuditLog({
        tenantId: ctx.tenantId,
        actorUid: ctx.user.uid,
        actorName: ctx.user.displayName || ctx.user.email || ctx.user.uid,
        action: 'CBT_SYNCED_TO_RAPORT',
        detail: `Menarik ${syncedGrades} nilai peserta (${syncedAssessments} daftar penilaian ${safeType}) dari sesi "${data.sess.title}" ke Buku Nilai & E-Raport.`,
      });

      return res.json({
        success: true,
        syncedAssessments,
        syncedGrades,
        classes: syncedClassNames,
        message: `Berhasil menarik ${syncedGrades} nilai siswa (${syncedAssessments} penilaian ${safeType}) ke Buku Nilai & E-Raport lengkap dengan tautan TP!`,
      });
    } catch (err) {
      console.error('[cbt/analytics/sync-raport] Error:', err);
      return res.status(500).json({ success: false, error: 'Gagal menyinkronkan nilai CBT ke Buku Nilai & E-Raport.' });
    }
  });

  return router;
}
