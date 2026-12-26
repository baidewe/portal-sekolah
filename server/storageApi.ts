import { Router, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { RowDataPacket } from 'mysql2';
import { getSessionUser } from './auth';
import { getDbPool } from './db';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 20 * 1024 * 1024, // 20MB max per upload
  },
});

const SAFE_GENERAL_UPLOAD_EXTENSIONS = new Set([
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.csv',
  '.txt',
  '.zip',
  '.mp3',
  '.wav',
  '.ogg',
  '.mp4',
  '.webm',
]);

const EDUCATOR_HTML_EXTENSIONS = new Set(['.html', '.htm']);

const STAFF_PRIVILEGED_ROLES = new Set([
  'super_admin',
  'school_admin',
  'admin',
  'principal',
  'tu',
  'curriculum',
  'platform_admin',
  'platform_engineer',
  'platform_support',
]);

const EDUCATOR_ROLES = new Set([
  ...STAFF_PRIVILEGED_ROLES,
  'teacher',
  'homeroom',
  'bendahara',
  'admission_staff',
]);

async function resolveStorageUserRoles(uid: string): Promise<{
  isPrivilegedStaff: boolean;
  isEducatorOrStaff: boolean;
}> {
  try {
    const pool = getDbPool();
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT data FROM app_documents WHERE collection_path = 'users' AND doc_id = ? LIMIT 1`,
      [uid]
    );
    const roles = new Set<string>();
    if (rows.length > 0) {
      const u = JSON.parse(rows[0].data);
      if (u?.role) roles.add(String(u.role));
      if (Array.isArray(u?.additionalRoles)) {
        u.additionalRoles.forEach((r: any) => r && roles.add(String(r)));
      }
      if (u?.isPlatformAdmin === true) roles.add('platform_admin');
    }
    const isPrivilegedStaff = Array.from(roles).some((r) => STAFF_PRIVILEGED_ROLES.has(r));
    const isEducatorOrStaff = Array.from(roles).some((r) => EDUCATOR_ROLES.has(r));
    return { isPrivilegedStaff, isEducatorOrStaff };
  } catch {
    return { isPrivilegedStaff: false, isEducatorOrStaff: false };
  }
}

/**
 * Pure allowlist validator for uploaded file extensions.
 * Blocks executable/script files (.js, .php, .sh, .exe, .svg, etc.) and restricts .html
 * strictly to Educator/Staff archival documents (e.g. RPP/LKPD HTML archives).
 */
export function isUploadExtensionAllowed(
  rawFilenameOrPath: string,
  isEducatorOrStaff: boolean,
  relPath = ''
): { ok: boolean; ext: string; error?: string } {
  const ext = path.extname(String(rawFilenameOrPath || '')).toLowerCase();
  if (!ext) {
    return {
      ok: false,
      ext: '',
      error: 'Berkas harus memiliki ekstensi resmi (mis. .pdf, .jpg, .png, .docx).',
    };
  }
  if (SAFE_GENERAL_UPLOAD_EXTENSIONS.has(ext)) {
    return { ok: true, ext };
  }
  if (EDUCATOR_HTML_EXTENSIONS.has(ext)) {
    const normPath = String(relPath || rawFilenameOrPath).replace(/\\/g, '/').toLowerCase();
    const allowedHtmlFolder =
      normPath.startsWith('teacher-docs/') ||
      normPath.startsWith('legal-docs/') ||
      normPath.startsWith('rpp-archives/');
    if (isEducatorOrStaff && allowedHtmlFolder) {
      return { ok: true, ext };
    }
    return {
      ok: false,
      ext,
      error: 'Unggahan berkas HTML hanya diizinkan untuk arsip dokumen RPP/LKPD Guru atau Staf Sekolah.',
    };
  }
  return {
    ok: false,
    ext,
    error: `Tipe berkas "${ext}" tidak diizinkan demi keamanan server sekolah.`,
  };
}

/**
 * Pure ownership guard for file deletion (prevents IDOR deletion of another user's or school's files).
 */
export function canUserDeleteStoragePath(
  safeRelPath: string,
  uid: string,
  isPrivilegedStaff: boolean
): boolean {
  if (isPrivilegedStaff) return true;
  if (!uid || !safeRelPath) return false;
  const cleanUid = uid.replace(/[^a-zA-Z0-9._\-]/g, '_');
  const segments = safeRelPath.split('/').filter(Boolean);
  return segments.includes(cleanUid);
}

export function getUploadsRootDir(): string {
  const configured = process.env.UPLOAD_DIR;
  const rootDir = configured ? path.resolve(configured) : path.join(process.cwd(), 'uploads');
  if (!fs.existsSync(rootDir)) {
    fs.mkdirSync(rootDir, { recursive: true });
  }
  return rootDir;
}

export function sanitizeRelativeStoragePath(rawPath: string): string {
  const normalized = rawPath
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .split('/')
    .filter((segment) => segment && segment !== '.' && segment !== '..')
    .map((segment) => segment.replace(/[^a-zA-Z0-9._\-]/g, '_'))
    .join('/');

  if (!normalized) {
    throw new Error('Path file tidak valid');
  }
  return normalized;
}

export function createStorageRouter(): Router {
  const router = Router();

  router.post('/upload', upload.single('file'), async (req: Request, res: Response) => {
    try {
      const user = getSessionUser(req);
      if (!user) {
        return res.status(401).json({ success: false, error: 'Autentikasi diperlukan untuk mengunggah file.' });
      }

      const file = req.file;
      if (!file) {
        return res.status(400).json({ success: false, error: 'File tidak ditemukan dalam permintaan.' });
      }

      const requestedPath = String(req.body?.path || `${Date.now()}_${file.originalname || 'file'}`);
      const safeRelPath = sanitizeRelativeStoragePath(requestedPath);

      const { isEducatorOrStaff } = await resolveStorageUserRoles(user.uid);
      const extCheck = isUploadExtensionAllowed(
        path.extname(safeRelPath) ? safeRelPath : file.originalname || '',
        isEducatorOrStaff,
        safeRelPath
      );
      if (!extCheck.ok) {
        return res.status(400).json({ success: false, error: extCheck.error });
      }

      const rootDir = getUploadsRootDir();
      const targetFullPath = path.resolve(rootDir, safeRelPath);

      if (targetFullPath !== rootDir && !targetFullPath.startsWith(rootDir + path.sep)) {
        return res.status(400).json({ success: false, error: 'Path penyimpanan tidak diizinkan.' });
      }

      fs.mkdirSync(path.dirname(targetFullPath), { recursive: true });
      fs.writeFileSync(targetFullPath, file.buffer);

      const publicUrl = `/uploads/${safeRelPath}`;
      res.json({ success: true, path: safeRelPath, url: publicUrl });
    } catch (error: any) {
      console.error('[storage/upload] Error:', error);
      res.status(500).json({ success: false, error: error?.message || 'Gagal mengunggah file' });
    }
  });

  router.post('/delete', async (req: Request, res: Response) => {
    try {
      const user = getSessionUser(req);
      if (!user) {
        return res.status(401).json({ success: false, error: 'Autentikasi diperlukan untuk menghapus file.' });
      }

      const requestedPath = String(req.body?.path || '');
      const safeRelPath = sanitizeRelativeStoragePath(requestedPath);
      const { isPrivilegedStaff } = await resolveStorageUserRoles(user.uid);

      if (!canUserDeleteStoragePath(safeRelPath, user.uid, isPrivilegedStaff)) {
        return res.status(403).json({
          success: false,
          error: 'Akses ditolak (RBAC): Anda hanya dapat menghapus berkas milik akun Anda sendiri.',
        });
      }

      const rootDir = getUploadsRootDir();
      const targetFullPath = path.resolve(rootDir, safeRelPath);

      if (targetFullPath !== rootDir && !targetFullPath.startsWith(rootDir + path.sep)) {
        return res.status(400).json({ success: false, error: 'Path penyimpanan tidak diizinkan.' });
      }

      if (fs.existsSync(targetFullPath)) {
        fs.unlinkSync(targetFullPath);
      }

      res.json({ success: true });
    } catch (error: any) {
      console.error('[storage/delete] Error:', error);
      res.status(500).json({ success: false, error: error?.message || 'Gagal menghapus file' });
    }
  });

  return router;
}
