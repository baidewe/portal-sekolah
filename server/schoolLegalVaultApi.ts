import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { RowDataPacket } from 'mysql2';
import { getDbPool } from './db';
import { resolveAuthenticatedTenant } from './aiGateway';
import {
  canRoleReadVaultDocument,
  resolveSchoolLegalVaultAccess,
  VALID_SCHOOL_LEGAL_CATEGORIES,
  type SchoolLegalCategory,
  type SchoolLegalVaultDoc,
} from '../src/domains/legal/schoolLegalVaultUtils';

const MAX_VAULT_FILE_BYTES = 15 * 1024 * 1024; // 15 MB per institutional legal document

const ALLOWED_EXTENSIONS: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_VAULT_FILE_BYTES,
  },
});

function getPrivateLegalVaultRootDir(): string {
  const dir = path.resolve(process.cwd(), 'uploads_private', 'legal_vault');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function sanitizeSegment(raw: string): string {
  return String(raw || 'default')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 64) || 'default';
}

function validateFileMagicBytes(ext: string, buf: Buffer): boolean {
  if (!buf || buf.length < 4) return false;
  if (ext === '.pdf') {
    return buf.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (ext === '.png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (ext === '.jpg' || ext === '.jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (ext === '.webp') {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

let vaultTableReady = false;

async function ensureVaultTableReady(): Promise<void> {
  if (vaultTableReady) return;
  const pool = getDbPool();
  await pool.query(`
    CREATE TABLE IF NOT EXISTS school_legal_vault_docs (
      id VARCHAR(120) PRIMARY KEY,
      tenant_id VARCHAR(120) NOT NULL,
      category VARCHAR(48) NOT NULL,
      title VARCHAR(255) NOT NULL,
      doc_number VARCHAR(160) DEFAULT '',
      issuer VARCHAR(180) DEFAULT '',
      issued_date VARCHAR(20) DEFAULT '',
      is_permanent TINYINT(1) NOT NULL DEFAULT 1,
      expires_at VARCHAR(20) DEFAULT '',
      notes TEXT,
      allow_tu_read TINYINT(1) NOT NULL DEFAULT 0,
      file_name VARCHAR(255) NOT NULL,
      file_mime VARCHAR(80) NOT NULL,
      file_size BIGINT NOT NULL DEFAULT 0,
      stored_rel_path VARCHAR(512) NOT NULL,
      uploaded_by_uid VARCHAR(128) NOT NULL,
      uploaded_by_name VARCHAR(180) DEFAULT '',
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL,
      INDEX idx_slv_tenant_updated (tenant_id, updated_at),
      INDEX idx_slv_tenant_tu (tenant_id, allow_tu_read)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  vaultTableReady = true;
}

async function resolveCallerRolesForTenant(
  uid: string,
  email: string,
  tenantId: string
): Promise<string[]> {
  const pool = getDbPool();
  const roles = new Set<string>();

  const [userRows] = await pool.query<RowDataPacket[]>(
    `SELECT data FROM app_documents WHERE collection_path = 'users' AND doc_id = ? LIMIT 1`,
    [uid]
  );
  if (userRows.length > 0) {
    try {
      const profile = JSON.parse(userRows[0].data);
      const userTenantId = String(profile.tenantId || '');
      if (!userTenantId || userTenantId === tenantId) {
        if (profile.role) roles.add(String(profile.role));
        if (Array.isArray(profile.additionalRoles)) {
          profile.additionalRoles.forEach((r: any) => r && roles.add(String(r)));
        }
      }
    } catch {
      // ignore malformed JSON
    }
  }

  const [membershipRows] = await pool.query<RowDataPacket[]>(
    `SELECT data FROM app_documents WHERE collection_path = 'tenant_memberships'`
  );
  for (const row of membershipRows) {
    try {
      const m = JSON.parse(row.data);
      if (
        (m.userId === uid || (email && m.email === email)) &&
        m.tenantId === tenantId &&
        m.status !== 'suspended' &&
        m.status !== 'disabled'
      ) {
        if (m.role) roles.add(String(m.role));
        if (Array.isArray(m.additionalRoles)) {
          m.additionalRoles.forEach((r: any) => r && roles.add(String(r)));
        }
        if (Array.isArray(m.roles)) {
          m.roles.forEach((r: any) => r && roles.add(String(r)));
        }
      }
    } catch {
      // ignore malformed JSON
    }
  }

  return Array.from(roles);
}

async function writeVaultAuditLog(params: {
  tenantId: string;
  actorUid: string;
  actorName: string;
  action: string;
  details: string;
}) {
  try {
    const pool = getDbPool();
    const now = Date.now();
    const id = `audit_slv_${now}_${crypto.randomBytes(3).toString('hex')}`;
    const payload = {
      id,
      tenantId: params.tenantId,
      action: params.action,
      module: 'school_legal_vault',
      actorUid: params.actorUid,
      actorName: params.actorName,
      details: params.details,
      timestamp: now,
      createdAt: now,
    };
    await pool.query(
      `INSERT INTO app_documents (collection_path, doc_id, data, updated_at)
       VALUES ('audit_logs', ?, ?, ?)
       ON DUPLICATE KEY UPDATE data = VALUES(data), updated_at = VALUES(updated_at)`,
      [id, JSON.stringify(payload), now]
    );
  } catch (err) {
    console.warn('[schoolLegalVaultApi] Audit log skipped:', err);
  }
}

function mapVaultRow(row: RowDataPacket): SchoolLegalVaultDoc {
  return {
    id: String(row.id),
    tenantId: String(row.tenant_id),
    category: (VALID_SCHOOL_LEGAL_CATEGORIES.has(String(row.category))
      ? String(row.category)
      : 'LAINNYA') as SchoolLegalCategory,
    title: String(row.title || ''),
    docNumber: String(row.doc_number || ''),
    issuer: String(row.issuer || ''),
    issuedDate: String(row.issued_date || ''),
    isPermanent: Boolean(row.is_permanent),
    expiresAt: String(row.expires_at || ''),
    notes: String(row.notes || ''),
    allowTuRead: Boolean(row.allow_tu_read),
    fileName: String(row.file_name || 'dokumen.pdf'),
    fileMime: String(row.file_mime || 'application/pdf'),
    fileSize: Number(row.file_size || 0),
    uploadedByUid: String(row.uploaded_by_uid || ''),
    uploadedByName: String(row.uploaded_by_name || ''),
    createdAt: Number(row.created_at || 0),
    updatedAt: Number(row.updated_at || 0),
  };
}

function parseBoolField(raw: any, fallback = false): boolean {
  if (typeof raw === 'boolean') return raw;
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'true' || s === '1' || s === 'yes' || s === 'on') return true;
  if (s === 'false' || s === '0' || s === 'no' || s === 'off') return false;
  return fallback;
}

function safeResolveVaultFile(storedRelPath: string): string | null {
  const root = getPrivateLegalVaultRootDir();
  const resolved = path.resolve(root, storedRelPath);
  if (!resolved.startsWith(root + path.sep)) return null;
  return resolved;
}

function deletePrivateFileQuietly(storedRelPath?: string | null): void {
  if (!storedRelPath) return;
  const full = safeResolveVaultFile(storedRelPath);
  if (full && fs.existsSync(full)) {
    try {
      fs.unlinkSync(full);
    } catch {
      // ignore disk cleanup errors
    }
  }
}

export function createSchoolLegalVaultRouter(): Router {
  const router = Router();

  // =========================================================================
  // 1. LIST INSTITUTIONAL LEGAL VAULT DOCUMENTS
  //    - Principal: all tenant vault docs (canManage: true)
  //    - TU: ONLY docs where allow_tu_read = 1 (canManage: false)
  //    - Others (including pure super_admin, teacher, student): HTTP 403
  // =========================================================================
  router.get('/docs', async (req: Request, res: Response) => {
    try {
      await ensureVaultTableReady();
      const ctx = await resolveAuthenticatedTenant(req, req.query.tenantId);
      if (!ctx.ok || !ctx.tenantId || !ctx.user) {
        return res.status(ctx.status || 401).json({ success: false, error: ctx.error || 'Autentikasi diperlukan.' });
      }

      const roles = await resolveCallerRolesForTenant(ctx.user.uid, ctx.user.email || '', ctx.tenantId);
      const access = resolveSchoolLegalVaultAccess(roles);
      if (!access.canViewAny) {
        return res.status(403).json({
          success: false,
          error: 'Akses ditolak. Brankas Legalitas Sekolah hanya dapat diakses oleh Kepala Sekolah (dan Staf TU atas izin KS).',
        });
      }

      const pool = getDbPool();
      const requestTuPreview = String(req.query.scope || '').trim().toLowerCase() === 'tu';
      const onlyTuAllowed = !access.isPrincipal || requestTuPreview;
      const sql = onlyTuAllowed
        ? `SELECT * FROM school_legal_vault_docs WHERE tenant_id = ? AND allow_tu_read = 1 ORDER BY updated_at DESC`
        : `SELECT * FROM school_legal_vault_docs WHERE tenant_id = ? ORDER BY updated_at DESC`;

      const [rows] = await pool.query<RowDataPacket[]>(sql, [ctx.tenantId]);
      return res.json({
        success: true,
        canManage: access.canManage && !requestTuPreview,
        isPrincipal: access.isPrincipal,
        docs: rows.map(mapVaultRow),
      });
    } catch (err) {
      console.error('[legal-vault/list] Error:', err);
      return res.status(500).json({ success: false, error: 'Gagal memuat brankas legalitas sekolah.' });
    }
  });

  // =========================================================================
  // 2. UPLOAD NEW INSTITUTIONAL LEGAL DOCUMENT (PRINCIPAL ONLY)
  // =========================================================================
  router.post('/docs', upload.single('file'), async (req: Request, res: Response) => {
    try {
      await ensureVaultTableReady();
      const body = req.body || {};
      const ctx = await resolveAuthenticatedTenant(req, body.tenantId || req.query.tenantId);
      if (!ctx.ok || !ctx.tenantId || !ctx.user) {
        return res.status(ctx.status || 401).json({ success: false, error: ctx.error || 'Autentikasi diperlukan.' });
      }

      const roles = await resolveCallerRolesForTenant(ctx.user.uid, ctx.user.email || '', ctx.tenantId);
      const access = resolveSchoolLegalVaultAccess(roles);
      if (!access.canManage) {
        return res.status(403).json({
          success: false,
          error: 'Hanya Kepala Sekolah yang berwenang mengunggah dokumen legalitas institusi.',
        });
      }

      const file = req.file;
      if (!file || !file.buffer || file.buffer.length === 0) {
        return res.status(400).json({ success: false, error: 'File dokumen (PDF/JPG/PNG/WEBP) wajib diunggah.' });
      }

      const ext = path.extname(file.originalname || '').toLowerCase();
      const safeMime = ALLOWED_EXTENSIONS[ext];
      if (!safeMime || !validateFileMagicBytes(ext, file.buffer)) {
        return res.status(400).json({
          success: false,
          error: 'Format file tidak didukung atau rusak. Unggah file asli berformat PDF, JPG, PNG, atau WEBP (maks. 15 MB).',
        });
      }

      const title = String(body.title || '').trim();
      if (!title) {
        return res.status(400).json({ success: false, error: 'Judul dokumen wajib diisi.' });
      }

      const rawCategory = String(body.category || 'LAINNYA').trim().toUpperCase();
      const category = (VALID_SCHOOL_LEGAL_CATEGORIES.has(rawCategory) ? rawCategory : 'LAINNYA') as SchoolLegalCategory;
      const docNumber = String(body.docNumber || '').trim().slice(0, 160);
      const issuer = String(body.issuer || '').trim().slice(0, 180);
      const issuedDate = String(body.issuedDate || '').trim().slice(0, 20);
      const isPermanent = parseBoolField(body.isPermanent, true);
      const expiresAt = isPermanent ? '' : String(body.expiresAt || '').trim().slice(0, 20);
      const notes = String(body.notes || '').trim().slice(0, 2000);
      const allowTuRead = parseBoolField(body.allowTuRead, false);

      const now = Date.now();
      const docId = `slv_${now}_${crypto.randomBytes(4).toString('hex')}`;
      const safeTid = sanitizeSegment(ctx.tenantId);
      const relPath = path.join(safeTid, `${docId}${ext}`);
      const fullPath = safeResolveVaultFile(relPath);
      if (!fullPath) {
        return res.status(500).json({ success: false, error: 'Gagal menyiapkan penyimpanan privat.' });
      }

      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      fs.writeFileSync(fullPath, file.buffer);

      const safeDisplayName = path.basename(file.originalname || `${docId}${ext}`).slice(0, 240);
      const pool = getDbPool();
      await pool.query(
        `INSERT INTO school_legal_vault_docs (
          id, tenant_id, category, title, doc_number, issuer, issued_date,
          is_permanent, expires_at, notes, allow_tu_read,
          file_name, file_mime, file_size, stored_rel_path,
          uploaded_by_uid, uploaded_by_name, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          docId,
          ctx.tenantId,
          category,
          title.slice(0, 255),
          docNumber,
          issuer,
          issuedDate,
          isPermanent ? 1 : 0,
          expiresAt,
          notes,
          allowTuRead ? 1 : 0,
          safeDisplayName,
          safeMime,
          file.size || file.buffer.length,
          relPath.replace(/\\/g, '/'),
          ctx.user.uid,
          String(ctx.user.displayName || ctx.user.email || 'Kepala Sekolah').slice(0, 180),
          now,
          now,
        ]
      );

      await writeVaultAuditLog({
        tenantId: ctx.tenantId,
        actorUid: ctx.user.uid,
        actorName: ctx.user.displayName || ctx.user.email || 'Kepala Sekolah',
        action: 'UPLOAD_SCHOOL_LEGAL_VAULT_DOC',
        details: `Mengunggah dokumen legal institusi "${title}" (${category})${allowTuRead ? ' [Izin TU: Lihat & Cetak]' : ' [Khusus KS]'}`,
      });

      const [fresh] = await pool.query<RowDataPacket[]>(
        `SELECT * FROM school_legal_vault_docs WHERE tenant_id = ? AND id = ? LIMIT 1`,
        [ctx.tenantId, docId]
      );
      return res.json({ success: true, doc: mapVaultRow(fresh[0]) });
    } catch (err: any) {
      if (err?.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({ success: false, error: 'Ukuran file maksimal 15 MB.' });
      }
      console.error('[legal-vault/create] Error:', err);
      return res.status(500).json({ success: false, error: 'Gagal menyimpan dokumen ke Brankas Legal Sekolah.' });
    }
  });

  // =========================================================================
  // 3. UPDATE METADATA / OPTIONAL FILE REPLACEMENT (PRINCIPAL ONLY)
  // =========================================================================
  router.put('/docs/:docId', upload.single('file'), async (req: Request, res: Response) => {
    try {
      await ensureVaultTableReady();
      const docId = String(req.params.docId || '').trim();
      const body = req.body || {};
      const ctx = await resolveAuthenticatedTenant(req, body.tenantId || req.query.tenantId);
      if (!ctx.ok || !ctx.tenantId || !ctx.user) {
        return res.status(ctx.status || 401).json({ success: false, error: ctx.error || 'Autentikasi diperlukan.' });
      }

      const roles = await resolveCallerRolesForTenant(ctx.user.uid, ctx.user.email || '', ctx.tenantId);
      const access = resolveSchoolLegalVaultAccess(roles);
      if (!access.canManage) {
        return res.status(403).json({
          success: false,
          error: 'Hanya Kepala Sekolah yang berwenang memperbarui dokumen legalitas institusi.',
        });
      }

      const pool = getDbPool();
      const [existingRows] = await pool.query<RowDataPacket[]>(
        `SELECT * FROM school_legal_vault_docs WHERE tenant_id = ? AND id = ? LIMIT 1`,
        [ctx.tenantId, docId]
      );
      if (existingRows.length === 0) {
        return res.status(404).json({ success: false, error: 'Dokumen tidak ditemukan.' });
      }
      const existing = existingRows[0];

      const title = String(body.title ?? existing.title ?? '').trim();
      if (!title) {
        return res.status(400).json({ success: false, error: 'Judul dokumen wajib diisi.' });
      }

      const rawCategory = String(body.category ?? existing.category ?? 'LAINNYA').trim().toUpperCase();
      const category = (VALID_SCHOOL_LEGAL_CATEGORIES.has(rawCategory) ? rawCategory : 'LAINNYA') as SchoolLegalCategory;
      const docNumber = String(body.docNumber ?? existing.doc_number ?? '').trim().slice(0, 160);
      const issuer = String(body.issuer ?? existing.issuer ?? '').trim().slice(0, 180);
      const issuedDate = String(body.issuedDate ?? existing.issued_date ?? '').trim().slice(0, 20);
      const isPermanent = parseBoolField(body.isPermanent, Boolean(existing.is_permanent));
      const expiresAt = isPermanent ? '' : String(body.expiresAt ?? existing.expires_at ?? '').trim().slice(0, 20);
      const notes = String(body.notes ?? existing.notes ?? '').trim().slice(0, 2000);
      const allowTuRead = parseBoolField(body.allowTuRead, Boolean(existing.allow_tu_read));

      let fileName = String(existing.file_name);
      let fileMime = String(existing.file_mime);
      let fileSize = Number(existing.file_size || 0);
      let storedRelPath = String(existing.stored_rel_path);
      let oldRelPathToCleanup: string | null = null;

      if (req.file && req.file.buffer && req.file.buffer.length > 0) {
        const ext = path.extname(req.file.originalname || '').toLowerCase();
        const safeMime = ALLOWED_EXTENSIONS[ext];
        if (!safeMime || !validateFileMagicBytes(ext, req.file.buffer)) {
          return res.status(400).json({
            success: false,
            error: 'Format file pengganti tidak valid. Gunakan PDF, JPG, PNG, atau WEBP (maks. 15 MB).',
          });
        }
        const safeTid = sanitizeSegment(ctx.tenantId);
        const newRel = path.join(safeTid, `${docId}_${Date.now()}${ext}`);
        const newFull = safeResolveVaultFile(newRel);
        if (!newFull) {
          return res.status(500).json({ success: false, error: 'Gagal menyimpan file pengganti.' });
        }
        fs.mkdirSync(path.dirname(newFull), { recursive: true });
        fs.writeFileSync(newFull, req.file.buffer);
        oldRelPathToCleanup = storedRelPath;
        storedRelPath = newRel.replace(/\\/g, '/');
        fileName = path.basename(req.file.originalname || `${docId}${ext}`).slice(0, 240);
        fileMime = safeMime;
        fileSize = req.file.size || req.file.buffer.length;
      }

      const now = Date.now();
      await pool.query(
        `UPDATE school_legal_vault_docs
         SET category = ?, title = ?, doc_number = ?, issuer = ?, issued_date = ?,
             is_permanent = ?, expires_at = ?, notes = ?, allow_tu_read = ?,
             file_name = ?, file_mime = ?, file_size = ?, stored_rel_path = ?, updated_at = ?
         WHERE tenant_id = ? AND id = ?`,
        [
          category,
          title.slice(0, 255),
          docNumber,
          issuer,
          issuedDate,
          isPermanent ? 1 : 0,
          expiresAt,
          notes,
          allowTuRead ? 1 : 0,
          fileName,
          fileMime,
          fileSize,
          storedRelPath,
          now,
          ctx.tenantId,
          docId,
        ]
      );

      if (oldRelPathToCleanup && oldRelPathToCleanup !== storedRelPath) {
        deletePrivateFileQuietly(oldRelPathToCleanup);
      }

      await writeVaultAuditLog({
        tenantId: ctx.tenantId,
        actorUid: ctx.user.uid,
        actorName: ctx.user.displayName || ctx.user.email || 'Kepala Sekolah',
        action: 'UPDATE_SCHOOL_LEGAL_VAULT_DOC',
        details: `Memperbarui dokumen legal institusi "${title}" (${category})`,
      });

      const [fresh] = await pool.query<RowDataPacket[]>(
        `SELECT * FROM school_legal_vault_docs WHERE tenant_id = ? AND id = ? LIMIT 1`,
        [ctx.tenantId, docId]
      );
      return res.json({ success: true, doc: mapVaultRow(fresh[0]) });
    } catch (err: any) {
      if (err?.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({ success: false, error: 'Ukuran file maksimal 15 MB.' });
      }
      console.error('[legal-vault/update] Error:', err);
      return res.status(500).json({ success: false, error: 'Gagal memperbarui dokumen legal sekolah.' });
    }
  });

  // =========================================================================
  // 4. 1-CLICK TOGGLE TU VIEW & PRINT PERMISSION (PRINCIPAL ONLY)
  // =========================================================================
  router.patch('/docs/:docId/tu-access', async (req: Request, res: Response) => {
    try {
      await ensureVaultTableReady();
      const docId = String(req.params.docId || '').trim();
      const { tenantId: rawTid, allowTuRead } = req.body || {};
      const ctx = await resolveAuthenticatedTenant(req, rawTid || req.query.tenantId);
      if (!ctx.ok || !ctx.tenantId || !ctx.user) {
        return res.status(ctx.status || 401).json({ success: false, error: ctx.error || 'Autentikasi diperlukan.' });
      }

      const roles = await resolveCallerRolesForTenant(ctx.user.uid, ctx.user.email || '', ctx.tenantId);
      const access = resolveSchoolLegalVaultAccess(roles);
      if (!access.canManage) {
        return res.status(403).json({
          success: false,
          error: 'Hanya Kepala Sekolah yang dapat memberikan atau mencabut izin baca/cetak TU.',
        });
      }

      const pool = getDbPool();
      const [existingRows] = await pool.query<RowDataPacket[]>(
        `SELECT id, title FROM school_legal_vault_docs WHERE tenant_id = ? AND id = ? LIMIT 1`,
        [ctx.tenantId, docId]
      );
      if (existingRows.length === 0) {
        return res.status(404).json({ success: false, error: 'Dokumen tidak ditemukan.' });
      }

      const nextAllow = parseBoolField(allowTuRead, false);
      const now = Date.now();
      await pool.query(
        `UPDATE school_legal_vault_docs SET allow_tu_read = ?, updated_at = ? WHERE tenant_id = ? AND id = ?`,
        [nextAllow ? 1 : 0, now, ctx.tenantId, docId]
      );

      await writeVaultAuditLog({
        tenantId: ctx.tenantId,
        actorUid: ctx.user.uid,
        actorName: ctx.user.displayName || ctx.user.email || 'Kepala Sekolah',
        action: nextAllow ? 'GRANT_TU_LEGAL_VAULT_ACCESS' : 'REVOKE_TU_LEGAL_VAULT_ACCESS',
        details: `${nextAllow ? 'Memberikan' : 'Mencabut'} izin Lihat & Cetak Staf TU untuk dokumen "${existingRows[0].title}"`,
      });

      return res.json({ success: true, id: docId, allowTuRead: nextAllow });
    } catch (err) {
      console.error('[legal-vault/tu-access] Error:', err);
      return res.status(500).json({ success: false, error: 'Gagal mengubah izin akses TU.' });
    }
  });

  // =========================================================================
  // 5. DELETE DOCUMENT & PRIVATE FILE (PRINCIPAL ONLY)
  // =========================================================================
  router.delete('/docs/:docId', async (req: Request, res: Response) => {
    try {
      await ensureVaultTableReady();
      const docId = String(req.params.docId || '').trim();
      const ctx = await resolveAuthenticatedTenant(req, req.query.tenantId);
      if (!ctx.ok || !ctx.tenantId || !ctx.user) {
        return res.status(ctx.status || 401).json({ success: false, error: ctx.error || 'Autentikasi diperlukan.' });
      }

      const roles = await resolveCallerRolesForTenant(ctx.user.uid, ctx.user.email || '', ctx.tenantId);
      const access = resolveSchoolLegalVaultAccess(roles);
      if (!access.canManage) {
        return res.status(403).json({
          success: false,
          error: 'Hanya Kepala Sekolah yang berwenang menghapus dokumen legalitas sekolah.',
        });
      }

      const pool = getDbPool();
      const [existingRows] = await pool.query<RowDataPacket[]>(
        `SELECT title, stored_rel_path FROM school_legal_vault_docs WHERE tenant_id = ? AND id = ? LIMIT 1`,
        [ctx.tenantId, docId]
      );
      if (existingRows.length === 0) {
        return res.status(404).json({ success: false, error: 'Dokumen tidak ditemukan.' });
      }

      await pool.query(
        `DELETE FROM school_legal_vault_docs WHERE tenant_id = ? AND id = ?`,
        [ctx.tenantId, docId]
      );
      deletePrivateFileQuietly(String(existingRows[0].stored_rel_path || ''));

      await writeVaultAuditLog({
        tenantId: ctx.tenantId,
        actorUid: ctx.user.uid,
        actorName: ctx.user.displayName || ctx.user.email || 'Kepala Sekolah',
        action: 'DELETE_SCHOOL_LEGAL_VAULT_DOC',
        details: `Menghapus dokumen legal institusi "${existingRows[0].title}"`,
      });

      return res.json({ success: true, deletedId: docId });
    } catch (err) {
      console.error('[legal-vault/delete] Error:', err);
      return res.status(500).json({ success: false, error: 'Gagal menghapus dokumen legal sekolah.' });
    }
  });

  // =========================================================================
  // 6. AUTHENTICATED PRIVATE FILE STREAM (VIEW / PRINT / DOWNLOAD)
  //    - Principal: ALWAYS allowed for own tenant
  //    - TU: ALLOWED ONLY if allow_tu_read = 1
  //    - Everyone else (including unauthenticated / super_admin): HTTP 403/401
  // =========================================================================
  router.get('/docs/:docId/file', async (req: Request, res: Response) => {
    try {
      await ensureVaultTableReady();
      const docId = String(req.params.docId || '').trim();
      const ctx = await resolveAuthenticatedTenant(req, req.query.tenantId);
      if (!ctx.ok || !ctx.tenantId || !ctx.user) {
        return res.status(ctx.status || 401).json({ success: false, error: ctx.error || 'Autentikasi diperlukan.' });
      }

      const roles = await resolveCallerRolesForTenant(ctx.user.uid, ctx.user.email || '', ctx.tenantId);
      const pool = getDbPool();
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT * FROM school_legal_vault_docs WHERE tenant_id = ? AND id = ? LIMIT 1`,
        [ctx.tenantId, docId]
      );
      if (rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Dokumen tidak ditemukan.' });
      }
      const row = rows[0];
      const allowed = canRoleReadVaultDocument(roles, { allowTuRead: Boolean(row.allow_tu_read) });
      if (!allowed) {
        return res.status(403).json({
          success: false,
          error: 'Akses ditolak. Dokumen ini berstatus rahasia Kepala Sekolah dan belum diizinkan untuk peran Anda.',
        });
      }

      const fullPath = safeResolveVaultFile(String(row.stored_rel_path || ''));
      if (!fullPath || !fs.existsSync(fullPath)) {
        return res.status(404).json({ success: false, error: 'Berkas fisik tidak ditemukan di penyimpanan privat server.' });
      }

      const isDownload = String(req.query.download || '') === '1';
      const safeFileName = String(row.file_name || 'dokumen.pdf').replace(/["\r\n]/g, '_');

      res.setHeader('Content-Type', String(row.file_mime || 'application/pdf'));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.setHeader(
        'Content-Disposition',
        `${isDownload ? 'attachment' : 'inline'}; filename="${safeFileName}"`
      );
      return res.sendFile(fullPath);
    } catch (err) {
      console.error('[legal-vault/file] Error:', err);
      return res.status(500).json({ success: false, error: 'Gagal membuka berkas legal.' });
    }
  });

  return router;
}
