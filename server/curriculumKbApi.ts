import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { RowDataPacket } from 'mysql2';
import { getDbPool } from './db';
import { resolveAuthenticatedTenant } from './aiGateway';
import {
  CurriculumFramework,
  CurriculumPhase,
  SchoolLevel,
  PHASE_DESCRIPTIONS,
  MANDATORY_MODUL_AJAR_RULES,
  MANDATORY_RAPORT_ASSESSMENT_RULES,
  findNationalCpReference,
  getAllowedPhasesForSchoolLevel,
  getNationalCpCatalogForLevel,
} from './curriculumKnowledgeBase';
import {
  SchoolCurriculumKB,
  SchoolSubjectAtpOverride,
  getSchoolCurriculumKB,
  resolvePhaseAndLevel,
  findSchoolAtpOverride,
  computeAnnualPrecisionEffectiveJP,
} from './curriculumRuleEngine';

const VALID_FRAMEWORKS: CurriculumFramework[] = ['KURIKULUM_MERDEKA', 'K13', 'MADRASAH_KMA'];
const VALID_LEVELS: SchoolLevel[] = ['SD', 'MI', 'SMP', 'MTs', 'SMA', 'MA', 'SMK'];
const VALID_PHASES: CurriculumPhase[] = ['A', 'B', 'C', 'D', 'E', 'F'];

async function canEditCurriculumKb(uid: string, email: string, tenantId: string): Promise<boolean> {
  const pool = getDbPool();
  const [userRows] = await pool.query<RowDataPacket[]>(
    `SELECT data FROM app_documents WHERE collection_path = 'users' AND doc_id = ? LIMIT 1`,
    [uid]
  );

  const editorRoles = new Set(['curriculum', 'super_admin', 'admin', 'platform_admin', 'platform_engineer']);

  if (userRows.length > 0) {
    try {
      const profile = JSON.parse(userRows[0].data);
      const roles = [
        String(profile.role || ''),
        ...(Array.isArray(profile.additionalRoles) ? profile.additionalRoles.map(String) : []),
      ];
      if (roles.some((r) => r === 'platform_admin' || r === 'platform_engineer')) {
        return true;
      }
      const userTenantId = String(profile.tenantId || '');
      if ((!userTenantId || userTenantId === tenantId) && roles.some((r) => editorRoles.has(r))) {
        return true;
      }
    } catch {
      // ignore
    }
  }

  const [membershipRows] = await pool.query<RowDataPacket[]>(
    `SELECT data FROM app_documents WHERE collection_path = 'tenant_memberships'`
  );
  for (const row of membershipRows) {
    try {
      const m = JSON.parse(row.data);
      if (
        (m.userId === uid || m.email === email) &&
        m.tenantId === tenantId &&
        m.status !== 'suspended' &&
        m.status !== 'disabled'
      ) {
        const mRoles = [
          String(m.role || ''),
          ...(Array.isArray(m.additionalRoles) ? m.additionalRoles.map(String) : []),
          ...(Array.isArray(m.roles) ? m.roles.map(String) : []),
        ];
        if (mRoles.some((r) => editorRoles.has(r))) {
          return true;
        }
      }
    } catch {
      // ignore
    }
  }

  return false;
}

export function createCurriculumKbRouter(): Router {
  const router = Router();

  /**
   * GET /api/curriculum-kb?tenantId=...
   * Returns Tier-2 School Curriculum KB (KOSP + Custom ATP) + Tier-1 National CP Catalog (BSKAP 2024).
   */
  router.get('/', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveAuthenticatedTenant(req, req.query.tenantId);
      if (!ctx.ok || !ctx.tenantId) {
        return res.status(ctx.status || 401).json({ success: false, code: ctx.code, error: ctx.error });
      }

      const schoolKb = await getSchoolCurriculumKB(ctx.tenantId);
      const requestedLevel = String(req.query.schoolLevel || '').trim();
      const effectiveLevel = (VALID_LEVELS.find((l) => l.toUpperCase() === requestedLevel.toUpperCase()) ||
        schoolKb.schoolLevel) as SchoolLevel;
      const allowedPhases = getAllowedPhasesForSchoolLevel(effectiveLevel);
      const scopedPhaseDescriptions: Record<string, (typeof PHASE_DESCRIPTIONS)[CurriculumPhase]> = {};
      for (const ph of allowedPhases) {
        scopedPhaseDescriptions[ph] = PHASE_DESCRIPTIONS[ph];
      }

      return res.json({
        success: true,
        tenantId: ctx.tenantId,
        schoolKb,
        allowedPhases,
        nationalCatalog: getNationalCpCatalogForLevel(effectiveLevel),
        phaseDescriptions: scopedPhaseDescriptions,
        mandatoryModulAjarRules: MANDATORY_MODUL_AJAR_RULES,
        mandatoryRaportRules: MANDATORY_RAPORT_ASSESSMENT_RULES,
      });
    } catch (err) {
      console.error('[GET /api/curriculum-kb] Error:', err);
      return res.status(500).json({ success: false, error: 'Gagal memuat Basis Pengetahuan Kurikulum.' });
    }
  });

  /**
   * PUT /api/curriculum-kb
   * Saves Tier-2 School Curriculum KB (restricted to Waka Kurikulum / Admin Sekolah / Platform Admin).
   */
  router.put('/', async (req: Request, res: Response) => {
    try {
      const body = req.body || {};
      const ctx = await resolveAuthenticatedTenant(req, body.tenantId);
      if (!ctx.ok || !ctx.tenantId || !ctx.user) {
        return res.status(ctx.status || 401).json({ success: false, code: ctx.code, error: ctx.error });
      }

      const allowed = await canEditCurriculumKb(ctx.user.uid, ctx.user.email, ctx.tenantId);
      if (!allowed) {
        return res.status(403).json({
          success: false,
          error: 'Hanya Waka Kurikulum atau Admin Sekolah yang dapat mengubah Basis Pengetahuan Kurikulum.',
        });
      }

      const existing = await getSchoolCurriculumKB(ctx.tenantId);

      const framework: CurriculumFramework = VALID_FRAMEWORKS.includes(body.curriculumFramework)
        ? body.curriculumFramework
        : existing.curriculumFramework;

      const schoolLevel: SchoolLevel = VALID_LEVELS.includes(body.schoolLevel)
        ? body.schoolLevel
        : existing.schoolLevel;

      const rawKktp = Number(body.defaultKktp);
      const defaultKktp = Number.isFinite(rawKktp)
        ? Math.min(100, Math.max(50, Math.round(rawKktp)))
        : existing.defaultKktp;

      const rawOverrides = Array.isArray(body.subjectAtpOverrides) ? body.subjectAtpOverrides : [];
      const subjectAtpOverrides: SchoolSubjectAtpOverride[] = rawOverrides
        .slice(0, 60)
        .filter((item: any) => item && String(item.subject || '').trim().length > 0)
        .map((item: any) => {
          const itemPhase = VALID_PHASES.includes(item.phase) ? (item.phase as CurriculumPhase) : '';
          const itemKktpNum = Number(item.kktp);
          return {
            subject: String(item.subject).trim().slice(0, 100),
            phase: itemPhase,
            customCp: String(item.customCp || '').trim().slice(0, 1200),
            atpNotes: String(item.atpNotes || '').trim().slice(0, 1500),
            kktp:
              Number.isFinite(itemKktpNum) && itemKktpNum >= 50 && itemKktpNum <= 100
                ? Math.round(itemKktpNum)
                : undefined,
          };
        });

      const updated: SchoolCurriculumKB = {
        tenantId: ctx.tenantId,
        curriculumFramework: framework,
        schoolLevel,
        visionMissionValues: String(body.visionMissionValues || '').trim().slice(0, 1500),
        defaultKktp,
        p5Themes: String(body.p5Themes || '').trim().slice(0, 600),
        localContentNotes: String(body.localContentNotes || '').trim().slice(0, 1200),
        subjectAtpOverrides,
        updatedAt: Date.now(),
        updatedBy: ctx.user.displayName || ctx.user.email,
      };

      const pool = getDbPool();
      const now = Date.now();
      await pool.query(
        `INSERT INTO app_documents (collection_path, doc_id, tenant_id, data, created_at, updated_at)
         VALUES ('curriculum_kb', ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE tenant_id = VALUES(tenant_id), data = VALUES(data), updated_at = VALUES(updated_at)`,
        [ctx.tenantId, ctx.tenantId, JSON.stringify(updated), now, now]
      );

      // Audit log
      try {
        const auditId = `audit_kb_${now}_${crypto.randomBytes(3).toString('hex')}`;
        const auditData = {
          id: auditId,
          tenantId: ctx.tenantId,
          action: 'UPDATE_CURRICULUM_KB',
          module: 'academic_curriculum',
          actorUid: ctx.user.uid,
          actorEmail: ctx.user.email,
          actorName: ctx.user.displayName || ctx.user.email,
          details: `Memperbarui Basis Pengetahuan Kurikulum (${framework}, Jenjang ${schoolLevel}, KKTP ${defaultKktp}, ${subjectAtpOverrides.length} ATP Mapel).`,
          timestamp: now,
          createdAt: now,
        };
        await pool.query(
          `INSERT INTO app_documents (collection_path, doc_id, tenant_id, data, created_at, updated_at)
           VALUES ('audit_logs', ?, ?, ?, ?, ?)`,
          [auditId, ctx.tenantId, JSON.stringify(auditData), now, now]
        );
      } catch (auditErr) {
        console.warn('[PUT /api/curriculum-kb] Audit log warning:', auditErr);
      }

      return res.json({ success: true, schoolKb: updated });
    } catch (err) {
      console.error('[PUT /api/curriculum-kb] Error:', err);
      return res.status(500).json({ success: false, error: 'Gagal menyimpan Basis Pengetahuan Kurikulum.' });
    }
  });

  /**
   * POST /api/curriculum-kb/effective-jp
   * Deterministic Precision Calendar Effective JP Calculator + Phase & CP Grounding Preview.
   */
  router.post('/effective-jp', async (req: Request, res: Response) => {
    try {
      const { tenantId, subject, className, teacherId } = req.body || {};
      const ctx = await resolveAuthenticatedTenant(req, tenantId);
      if (!ctx.ok || !ctx.tenantId || !ctx.user) {
        return res.status(ctx.status || 401).json({ success: false, code: ctx.code, error: ctx.error });
      }

      if (!subject || !className) {
        return res.status(400).json({ success: false, error: 'Mata pelajaran dan kelas wajib disertakan.' });
      }

      const targetTeacherId = String(teacherId || ctx.user.uid);
      const schoolKb = await getSchoolCurriculumKB(ctx.tenantId);
      const phaseInfo = resolvePhaseAndLevel(String(className), schoolKb.schoolLevel);
      const nationalCp = findNationalCpReference(String(subject), phaseInfo.phase);
      const schoolAtp = findSchoolAtpOverride(schoolKb, String(subject), phaseInfo.phase);

      const annualCalc = await computeAnnualPrecisionEffectiveJP({
        tenantId: ctx.tenantId,
        teacherId: targetTeacherId,
        subject: String(subject),
        className: String(className),
      });
      const jpCalc = annualCalc.activeSemesterKey === 'genap' ? annualCalc.genap : annualCalc.ganjil;

      return res.json({
        success: true,
        tenantId: ctx.tenantId,
        phaseInfo,
        jpCalc,
        annualCalc,
        groundingPreview: {
          framework: schoolKb.curriculumFramework,
          schoolLevel: schoolKb.schoolLevel,
          phase: phaseInfo.phase,
          kktp: schoolAtp?.kktp || schoolKb.defaultKktp || 75,
          nationalCpMatched: nationalCp.matched,
          nationalCpSubject: nationalCp.subjectName,
          nationalCpElements: nationalCp.elements,
          schoolAtpApplied: Boolean(schoolAtp?.customCp || schoolAtp?.atpNotes),
          schoolKospApplied: Boolean(schoolKb.visionMissionValues || schoolKb.localContentNotes),
        },
      });
    } catch (err) {
      console.error('[POST /api/curriculum-kb/effective-jp] Error:', err);
      return res.status(500).json({ success: false, error: 'Gagal menghitung JP efektif kalender akademik.' });
    }
  });

  return router;
}
