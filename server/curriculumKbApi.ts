import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { RowDataPacket } from 'mysql2';
import { getDbPool } from './db';
import { getSessionUser } from './auth';
import { resolveAuthenticatedTenant } from './aiGateway';
import {
  CurriculumFramework,
  CurriculumPhase,
  SchoolLevel,
  PHASE_DESCRIPTIONS,
  findNationalCpReference,
  getAllowedPhasesForSchoolLevel,
  getNationalCpCatalogForLevel,
  ensureActiveRegulationLoaded,
  getBuiltinRegulationBundle,
  invalidateActiveRegulationCache,
  ActiveCurriculumRegulationBundle,
} from './curriculumKnowledgeBase';
import { validateAndNormalizeRegulationBundle } from '../src/domains/curriculum/regulationParserUtils';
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

async function isPlatformRegulationAdmin(uid: string): Promise<boolean> {
  const pool = getDbPool();
  const [userRows] = await pool.query<RowDataPacket[]>(
    `SELECT data FROM app_documents WHERE collection_path = 'users' AND doc_id = ? LIMIT 1`,
    [uid]
  );
  if (userRows.length === 0) return false;
  try {
    const profile = JSON.parse(userRows[0].data);
    const roles = [
      String(profile.role || ''),
      ...(Array.isArray(profile.roles) ? profile.roles.map(String) : []),
      ...(Array.isArray(profile.additionalRoles) ? profile.additionalRoles.map(String) : []),
    ];
    return roles.some((r) => r === 'platform_admin' || r === 'platform_engineer');
  } catch {
    return false;
  }
}

export function createCurriculumKbRouter(): Router {
  const router = Router();

  /**
   * GET /api/curriculum-kb?tenantId=...
   * Returns Tier-2 School Curriculum KB (KOSP + Custom ATP) + Active Tier-1 National CP Catalog.
   */
  router.get('/', async (req: Request, res: Response) => {
    try {
      const ctx = await resolveAuthenticatedTenant(req, req.query.tenantId);
      if (!ctx.ok || !ctx.tenantId) {
        return res.status(ctx.status || 401).json({ success: false, code: ctx.code, error: ctx.error });
      }

      const activeReg = await ensureActiveRegulationLoaded();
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
        activeRegulation: {
          versionId: activeReg.versionId,
          regulationCode: activeReg.regulationCode,
          regulationTitle: activeReg.regulationTitle,
          effectiveYear: activeReg.effectiveYear,
          isBuiltin: activeReg.isBuiltin,
          updatedAt: activeReg.updatedAt,
          updatedBy: activeReg.updatedBy,
          subjectCount: activeReg.catalog.length,
        },
        nationalCatalog: getNationalCpCatalogForLevel(effectiveLevel),
        phaseDescriptions: scopedPhaseDescriptions,
        mandatoryModulAjarRules: activeReg.mandatoryModulAjarRules,
        mandatoryRaportRules: activeReg.mandatoryRaportRules,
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
            customCp: String(item.customCp || '').trim().slice(0, 6000),
            atpNotes: String(item.atpNotes || '').trim().slice(0, 2000),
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

      await ensureActiveRegulationLoaded();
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

  /**
   * PLATFORM ADMIN ONLY: GET /api/curriculum-kb/platform/regulations
   * Returns active Tier-1 national regulation bundle + version history for Platform Control Plane.
   */
  router.get('/platform/regulations', async (req: Request, res: Response) => {
    try {
      const user = getSessionUser(req);
      if (!user) {
        return res.status(401).json({ success: false, error: 'Autentikasi diperlukan.' });
      }
      if (!(await isPlatformRegulationAdmin(user.uid))) {
        return res.status(403).json({
          success: false,
          error: 'Akses ditolak: Hanya Platform Admin / Platform Engineer yang dapat mengelola regulasi kurikulum nasional.',
        });
      }

      const active = await ensureActiveRegulationLoaded(true);
      const builtin = getBuiltinRegulationBundle();
      const pool = getDbPool();
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT doc_id, data, updated_at FROM app_documents WHERE collection_path = 'platform_curriculum_regulations' AND doc_id LIKE 'ver_%' ORDER BY updated_at DESC LIMIT 15`
      );

      const versions = rows
        .map((r) => {
          try {
            const d = JSON.parse(r.data);
            return {
              versionId: r.doc_id,
              regulationCode: String(d.regulationCode || ''),
              regulationTitle: String(d.regulationTitle || ''),
              effectiveYear: String(d.effectiveYear || ''),
              notes: String(d.notes || ''),
              subjectCount: Array.isArray(d.catalog) ? d.catalog.length : 0,
              updatedAt: Number(d.updatedAt || r.updated_at || 0),
              updatedBy: String(d.updatedBy || 'Platform Admin'),
            };
          } catch {
            return null;
          }
        })
        .filter(Boolean);

      return res.json({
        success: true,
        active,
        versions,
        builtinSummary: {
          versionId: builtin.versionId,
          regulationCode: builtin.regulationCode,
          regulationTitle: builtin.regulationTitle,
          effectiveYear: builtin.effectiveYear,
          subjectCount: builtin.catalog.length,
        },
      });
    } catch (err) {
      console.error('[GET /api/curriculum-kb/platform/regulations] Error:', err);
      return res.status(500).json({ success: false, error: 'Gagal memuat data regulasi kurikulum platform.' });
    }
  });

  /**
   * PLATFORM ADMIN ONLY: POST /api/curriculum-kb/platform/regulations/publish
   * Publishes a new active national curriculum / BSKAP bundle to MySQL (immediately active for all tenants).
   */
  router.post('/platform/regulations/publish', async (req: Request, res: Response) => {
    try {
      const user = getSessionUser(req);
      if (!user) {
        return res.status(401).json({ success: false, error: 'Autentikasi diperlukan.' });
      }
      if (!(await isPlatformRegulationAdmin(user.uid))) {
        return res.status(403).json({
          success: false,
          error: 'Akses ditolak: Hanya Platform Admin / Platform Engineer yang dapat menerbitkan regulasi kurikulum.',
        });
      }

      const currentActive = await ensureActiveRegulationLoaded(true);
      const validation = validateAndNormalizeRegulationBundle(req.body, currentActive);
      if (!validation.ok || !validation.bundle) {
        return res.status(400).json({ success: false, error: validation.error || 'Format regulasi tidak valid.' });
      }

      const now = Date.now();
      const versionId = `ver_${now}_${crypto.randomBytes(3).toString('hex')}`;
      const actorName = user.displayName || user.email || user.uid;

      const publishedBundle: ActiveCurriculumRegulationBundle = {
        ...validation.bundle,
        versionId,
        isBuiltin: false,
        updatedAt: now,
        updatedBy: actorName,
      };

      const pool = getDbPool();
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();

        // 1. Save immutable version snapshot
        await conn.query(
          `INSERT INTO app_documents (collection_path, doc_id, tenant_id, data, created_at, updated_at)
           VALUES ('platform_curriculum_regulations', ?, NULL, ?, ?, ?)`,
          [versionId, JSON.stringify(publishedBundle), now, now]
        );

        // 2. Point 'active' to published bundle
        await conn.query(
          `INSERT INTO app_documents (collection_path, doc_id, tenant_id, data, created_at, updated_at)
           VALUES ('platform_curriculum_regulations', 'active', NULL, ?, ?, ?)
           ON DUPLICATE KEY UPDATE data = VALUES(data), updated_at = VALUES(updated_at)`,
          [JSON.stringify(publishedBundle), now, now]
        );

        // 3. Platform audit log
        const auditId = `audit_preg_${now}_${crypto.randomBytes(3).toString('hex')}`;
        const auditDoc = {
          id: auditId,
          action: 'PUBLISH_PLATFORM_CURRICULUM_REGULATION',
          module: 'platform_curriculum',
          actorUid: user.uid,
          actorEmail: user.email,
          actorName,
          details: `Menerbitkan regulasi kurikulum nasional ${publishedBundle.regulationCode} (${publishedBundle.effectiveYear}, ${publishedBundle.catalog.length} mapel) — versi ${versionId}.`,
          timestamp: now,
          createdAt: now,
        };
        await conn.query(
          `INSERT INTO app_documents (collection_path, doc_id, tenant_id, data, created_at, updated_at)
           VALUES ('audit_logs', ?, NULL, ?, ?, ?)`,
          [auditId, JSON.stringify(auditDoc), now, now]
        );

        await conn.commit();
      } catch (txErr) {
        await conn.rollback();
        throw txErr;
      } finally {
        conn.release();
      }

      invalidateActiveRegulationCache();
      await ensureActiveRegulationLoaded(true);

      return res.json({
        success: true,
        active: publishedBundle,
      });
    } catch (err) {
      console.error('[POST /api/curriculum-kb/platform/regulations/publish] Error:', err);
      return res.status(500).json({ success: false, error: 'Gagal menerbitkan regulasi kurikulum nasional.' });
    }
  });

  /**
   * PLATFORM ADMIN ONLY: POST /api/curriculum-kb/platform/regulations/rollback
   * Rolls back active Tier-1 national regulation to a saved versionId or 'builtin' (BSKAP 046/H/KR/2025).
   */
  router.post('/platform/regulations/rollback', async (req: Request, res: Response) => {
    try {
      const user = getSessionUser(req);
      if (!user) {
        return res.status(401).json({ success: false, error: 'Autentikasi diperlukan.' });
      }
      if (!(await isPlatformRegulationAdmin(user.uid))) {
        return res.status(403).json({
          success: false,
          error: 'Akses ditolak: Hanya Platform Admin / Platform Engineer yang dapat melakukan rollback regulasi.',
        });
      }

      const targetVersionId = String(req.body?.versionId || '').trim();
      if (!targetVersionId) {
        return res.status(400).json({ success: false, error: 'versionId tujuan wajib diisi.' });
      }

      const pool = getDbPool();
      const now = Date.now();
      const actorName = user.displayName || user.email || user.uid;

      if (targetVersionId === 'builtin' || targetVersionId === 'builtin-bskap-046-2025') {
        await pool.query(
          `DELETE FROM app_documents WHERE collection_path = 'platform_curriculum_regulations' AND doc_id = 'active'`
        );
        invalidateActiveRegulationCache();
        const active = await ensureActiveRegulationLoaded(true);
        return res.json({ success: true, active });
      }

      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT data FROM app_documents WHERE collection_path = 'platform_curriculum_regulations' AND doc_id = ? LIMIT 1`,
        [targetVersionId]
      );
      if (rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Versi regulasi yang dipilih tidak ditemukan.' });
      }

      const targetBundle = JSON.parse(rows[0].data);
      const restoredBundle = {
        ...targetBundle,
        versionId: targetVersionId,
        isBuiltin: false,
        updatedAt: now,
        updatedBy: `${actorName} (Rollback)`,
      };

      await pool.query(
        `INSERT INTO app_documents (collection_path, doc_id, tenant_id, data, created_at, updated_at)
         VALUES ('platform_curriculum_regulations', 'active', NULL, ?, ?, ?)
         ON DUPLICATE KEY UPDATE data = VALUES(data), updated_at = VALUES(updated_at)`,
        [JSON.stringify(restoredBundle), now, now]
      );

      const auditId = `audit_preg_rb_${now}_${crypto.randomBytes(3).toString('hex')}`;
      const auditDoc = {
        id: auditId,
        action: 'ROLLBACK_PLATFORM_CURRICULUM_REGULATION',
        module: 'platform_curriculum',
        actorUid: user.uid,
        actorEmail: user.email,
        actorName,
        details: `Rollback regulasi kurikulum nasional ke versi ${targetVersionId} (${restoredBundle.regulationCode || ''}).`,
        timestamp: now,
        createdAt: now,
      };
      await pool.query(
        `INSERT INTO app_documents (collection_path, doc_id, tenant_id, data, created_at, updated_at)
         VALUES ('audit_logs', ?, NULL, ?, ?, ?)`,
        [auditId, JSON.stringify(auditDoc), now, now]
      );

      invalidateActiveRegulationCache();
      const active = await ensureActiveRegulationLoaded(true);

      return res.json({ success: true, active });
    } catch (err) {
      console.error('[POST /api/curriculum-kb/platform/regulations/rollback] Error:', err);
      return res.status(500).json({ success: false, error: 'Gagal melakukan rollback regulasi kurikulum.' });
    }
  });

  return router;
}
