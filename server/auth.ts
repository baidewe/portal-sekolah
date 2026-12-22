import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import { RowDataPacket } from 'mysql2';
import { getDbPool } from './db';

export interface SessionUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  emailVerified: boolean;
}

const SESSION_COOKIE_NAME = 'portal_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

// Brute-force protection for password login (5 failed attempts / 15 min)
const failedLoginBuckets = new Map<string, { count: number; resetAt: number }>();
const LOGIN_RATE_MAX = 5;
const LOGIN_RATE_WINDOW_MS = 15 * 60 * 1000;

// Short-lived one-time tokens for Chrome Custom Tabs -> Android APK WebView Google OAuth handoff
const MOBILE_HANDOFF_TTL_MS = 90 * 1000;
const mobileHandoffStore = new Map<string, { user: SessionUser; nextPath: string; expiresAt: number }>();

export function sanitizeMobileNextPath(raw: unknown, fallback = '/login'): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (
    !s ||
    !s.startsWith('/') ||
    s.startsWith('//') ||
    s.includes('\\') ||
    /[\u0000-\u001f\u007f]/.test(s)
  ) {
    return fallback;
  }
  try {
    const parsed = new URL(s, 'https://placeholder.local');
    if (parsed.origin !== 'https://placeholder.local' || parsed.pathname.startsWith('//')) {
      return fallback;
    }
  } catch {
    return fallback;
  }
  return s.slice(0, 300);
}

export function createMobileHandoffToken(user: SessionUser, nextPath?: string): string {
  const now = Date.now();
  // Prune expired tokens opportunistically
  if (mobileHandoffStore.size > 200) {
    for (const [k, v] of mobileHandoffStore.entries()) {
      if (v.expiresAt <= now) mobileHandoffStore.delete(k);
    }
  }
  const code = crypto.randomBytes(24).toString('hex');
  mobileHandoffStore.set(code, {
    user,
    nextPath: sanitizeMobileNextPath(nextPath, '/login'),
    expiresAt: now + MOBILE_HANDOFF_TTL_MS,
  });
  return code;
}

export function consumeMobileHandoffToken(code: string): { user: SessionUser; nextPath: string } | null {
  const clean = String(code || '').trim();
  if (!clean || clean.length < 24) return null;
  const entry = mobileHandoffStore.get(clean);
  if (!entry) return null;
  mobileHandoffStore.delete(clean); // strict one-time use
  if (Date.now() > entry.expiresAt) return null;
  return { user: entry.user, nextPath: entry.nextPath };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  try {
    const [, salt, hexHash] = parts;
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hexHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function getRateKey(req: Request, identifier: string): string {
  const ip = String(req.headers['x-forwarded-for'] || req.ip || 'unknown').split(',')[0].trim();
  return `${ip}::${identifier.toLowerCase().trim()}`;
}

function isLoginRateLimited(key: string): boolean {
  const now = Date.now();
  const entry = failedLoginBuckets.get(key);
  if (!entry) return false;
  if (now > entry.resetAt) {
    failedLoginBuckets.delete(key);
    return false;
  }
  return entry.count >= LOGIN_RATE_MAX;
}

function recordFailedLogin(key: string): void {
  const now = Date.now();
  const entry = failedLoginBuckets.get(key);
  if (!entry || now > entry.resetAt) {
    failedLoginBuckets.set(key, { count: 1, resetAt: now + LOGIN_RATE_WINDOW_MS });
  } else {
    entry.count++;
  }
}

function clearFailedLogin(key: string): void {
  failedLoginBuckets.delete(key);
}

async function loadUserProfileDoc(uid: string): Promise<Record<string, any> | null> {
  const pool = getDbPool();
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT data FROM app_documents WHERE collection_path = 'users' AND doc_id = ? LIMIT 1`,
    [uid]
  );
  if (rows.length === 0) return null;
  try {
    return JSON.parse(rows[0].data);
  } catch {
    return null;
  }
}

async function resolveCallerRolesAndTenants(session: SessionUser): Promise<{
  roles: Set<string>;
  tenantIds: Set<string>;
  isPlatformStaff: boolean;
  canManagePasswords: boolean;
}> {
  const pool = getDbPool();
  const profile = await loadUserProfileDoc(session.uid);
  const roles = new Set<string>();
  const tenantIds = new Set<string>();

  if (profile?.role) roles.add(String(profile.role));
  if (Array.isArray(profile?.additionalRoles)) profile.additionalRoles.forEach((r: any) => r && roles.add(String(r)));
  if (Array.isArray(profile?.roles)) profile.roles.forEach((r: any) => r && roles.add(String(r)));
  if (profile?.tenantId) tenantIds.add(String(profile.tenantId));

  const [memRows] = await pool.query<RowDataPacket[]>(
    `SELECT data FROM app_documents WHERE collection_path = 'tenant_memberships'`
  );
  for (const row of memRows) {
    try {
      const m = JSON.parse(row.data);
      if (
        (m.userId === session.uid || String(m.email || '').toLowerCase() === session.email.toLowerCase()) &&
        m.status !== 'suspended' &&
        m.status !== 'disabled'
      ) {
        if (m.tenantId) tenantIds.add(String(m.tenantId));
        if (m.role) roles.add(String(m.role));
        if (Array.isArray(m.roles)) m.roles.forEach((r: any) => r && roles.add(String(r)));
      }
    } catch {
      // ignore
    }
  }

  const isPlatformStaff = roles.has('platform_admin') || roles.has('platform_engineer');
  const canManagePasswords =
    isPlatformStaff || roles.has('super_admin') || roles.has('school_admin') || roles.has('admin') || roles.has('tu');

  return { roles, tenantIds, isPlatformStaff, canManagePasswords };
}

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret && process.env.NODE_ENV === 'production') {
    console.warn('[auth] WARNING: JWT_SECRET is not set in production environment!');
  }
  return secret || 'dev-portal-sekolah-jwt-secret-change-me';
}

export function getSessionUser(req: Request): SessionUser | null {
  const token = req.cookies?.[SESSION_COOKIE_NAME];
  if (!token || typeof token !== 'string') return null;

  try {
    const decoded = jwt.verify(token, getJwtSecret()) as SessionUser;
    if (!decoded || !decoded.uid || !decoded.email) return null;
    return {
      uid: decoded.uid,
      email: decoded.email,
      displayName: decoded.displayName || '',
      photoURL: decoded.photoURL || '',
      emailVerified: true,
    };
  } catch {
    return null;
  }
}

export function getSessionCookieBaseOptions(env: NodeJS.ProcessEnv = process.env): {
  httpOnly: true;
  sameSite: 'lax';
  secure: boolean;
  path: '/';
} {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production' && env.COOKIE_SECURE !== 'false',
    path: '/',
  };
}

export function clearSessionCookie(res: Response, env: NodeJS.ProcessEnv = process.env): void {
  res.clearCookie(SESSION_COOKIE_NAME, getSessionCookieBaseOptions(env));
}

function setSessionCookie(res: Response, user: SessionUser) {
  const token = jwt.sign(user, getJwtSecret(), { expiresIn: SESSION_TTL_SECONDS });
  res.cookie(SESSION_COOKIE_NAME, token, {
    ...getSessionCookieBaseOptions(),
    maxAge: SESSION_TTL_SECONDS * 1000,
  });
}

async function verifyGoogleCredentials(params: {
  credential?: string;
  accessToken?: string;
}): Promise<{ sub: string; email: string; name: string; picture: string }> {
  const allowedClientIds = Array.from(
    new Set(
      [
        ...(process.env.GOOGLE_CLIENT_ID || '').split(','),
        ...(process.env.VITE_GOOGLE_CLIENT_ID || '').split(','),
      ]
        .map((id) => id.trim())
        .filter((id) => id && id !== 'dummy_client_id_for_preview')
    )
  );

  if (params.credential) {
    const oauthClient = new OAuth2Client(allowedClientIds[0] || undefined);
    const ticket = await oauthClient.verifyIdToken({
      idToken: params.credential,
      audience: allowedClientIds.length > 0 ? allowedClientIds : undefined,
    });
    const payload = ticket.getPayload();
    if (!payload || !payload.email || !payload.sub) {
      throw new Error('Token Google tidak valid');
    }
    return {
      sub: payload.sub,
      email: payload.email.toLowerCase().trim(),
      name: payload.name || payload.email.split('@')[0],
      picture: payload.picture || '',
    };
  }

  if (params.accessToken) {
    // Verify token audience if GOOGLE_CLIENT_ID / VITE_GOOGLE_CLIENT_ID is configured
    if (allowedClientIds.length > 0) {
      const infoRes = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(params.accessToken)}`
      );
      if (!infoRes.ok) {
        throw new Error('Access token Google tidak valid atau sudah kedaluwarsa');
      }
      const tokenInfo = (await infoRes.json()) as { aud?: string; azp?: string };
      const matchesAllowed = allowedClientIds.some(
        (cid) => tokenInfo.aud === cid || tokenInfo.azp === cid
      );
      if ((tokenInfo.aud || tokenInfo.azp) && !matchesAllowed) {
        throw new Error('Token Google bukan milik aplikasi ini');
      }
    }

    const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${params.accessToken}` },
    });
    if (!userRes.ok) {
      throw new Error('Gagal mengambil profil akun Google');
    }
    const profile = (await userRes.json()) as {
      sub?: string;
      email?: string;
      name?: string;
      picture?: string;
    };
    if (!profile.email || !profile.sub) {
      throw new Error('Profil Google tidak menyertakan email yang valid');
    }
    return {
      sub: profile.sub,
      email: profile.email.toLowerCase().trim(),
      name: profile.name || profile.email.split('@')[0],
      picture: profile.picture || '',
    };
  }

  throw new Error('Kredensial Google tidak ditemukan');
}

/**
 * Resolves the stable application UID for a Google email.
 * Crucial for migrated Firebase data: if a document in `users` already exists
 * with this email, we reuse its existing `doc_id` so all tenant_memberships,
 * roles, supervisions, and foreign-key references remain 100% intact.
 */
async function resolveOrCreateAuthUser(googleUser: {
  sub: string;
  email: string;
  name: string;
  picture: string;
}): Promise<SessionUser> {
  const pool = getDbPool();
  const now = Date.now();
  const normalizedEmail = googleUser.email.toLowerCase().trim();

  // 1. Check existing auth_users by email
  const [existingAuth] = await pool.query<RowDataPacket[]>(
    'SELECT uid FROM auth_users WHERE email = ? LIMIT 1',
    [normalizedEmail]
  );

  let resolvedUid: string | null = existingAuth.length > 0 ? String(existingAuth[0].uid) : null;

  // 2. If not yet in auth_users, check migrated `users` collection for matching email
  if (!resolvedUid) {
    const [migratedUsers] = await pool.query<RowDataPacket[]>(
      'SELECT doc_id, data FROM app_documents WHERE collection_path = ?',
      ['users']
    );
    for (const row of migratedUsers) {
      try {
        const parsed = JSON.parse(row.data);
        if (typeof parsed?.email === 'string' && parsed.email.toLowerCase().trim() === normalizedEmail) {
          resolvedUid = String(row.doc_id);
          break;
        }
      } catch {
        // Ignore malformed JSON row
      }
    }
  }

  // 3. Fallback to Google sub for brand-new users
  if (!resolvedUid) {
    resolvedUid = googleUser.sub;
  }

  // 4. Upsert into auth_users
  await pool.query(
    `INSERT INTO auth_users (uid, google_sub, email, display_name, photo_url, created_at, last_login_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       google_sub = VALUES(google_sub),
       display_name = VALUES(display_name),
       photo_url = VALUES(photo_url),
       last_login_at = VALUES(last_login_at)`,
    [resolvedUid, googleUser.sub, normalizedEmail, googleUser.name, googleUser.picture, now, now]
  );

  // 5. Optional Bootstrap Admin auto-creation if BOOTSTRAP_ADMIN_EMAIL matches and user doc doesn't exist yet
  const bootstrapEmails = (process.env.BOOTSTRAP_ADMIN_EMAIL || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  if (bootstrapEmails.includes(normalizedEmail)) {
    const [existingProfile] = await pool.query<RowDataPacket[]>(
      'SELECT doc_id, data FROM app_documents WHERE collection_path = ? AND doc_id = ? LIMIT 1',
      ['users', resolvedUid]
    );
    if (existingProfile.length === 0) {
      const adminProfile = {
        uid: resolvedUid,
        authUid: resolvedUid,
        email: normalizedEmail,
        name: googleUser.name,
        photoUrl: googleUser.picture,
        role: 'super_admin',
        additionalRoles: ['platform_admin', 'admin', 'teacher', 'curriculum', 'tu', 'bendahara'],
        createdAt: now,
      };
      await pool.query(
        `INSERT INTO app_documents (collection_path, doc_id, tenant_id, data, created_at, updated_at)
         VALUES (?, ?, NULL, ?, ?, ?)`,
        ['users', resolvedUid, JSON.stringify(adminProfile), now, now]
      );
    } else {
      // Ensure existing user matching BOOTSTRAP_ADMIN_EMAIL also has platform_admin + super_admin access
      try {
        const current = JSON.parse(existingProfile[0].data);
        const existingAdditional = Array.isArray(current.additionalRoles) ? current.additionalRoles : [];
        const mergedAdditional = Array.from(new Set([...existingAdditional, 'platform_admin', 'super_admin']));
        current.additionalRoles = mergedAdditional;
        await pool.query(
          'UPDATE app_documents SET data = ?, updated_at = ? WHERE collection_path = ? AND doc_id = ?',
          [JSON.stringify(current), now, 'users', resolvedUid]
        );
      } catch {
        // ignore
      }
    }

    // Ensure bootstrap admin has ACTIVE membership on the first active tenant (if any exists)
    const [tenants] = await pool.query<RowDataPacket[]>(
      'SELECT doc_id FROM app_documents WHERE collection_path = ? LIMIT 1',
      ['tenants']
    );
    if (tenants.length > 0) {
      const firstTenantId = String(tenants[0].doc_id);
      const membershipId = `${firstTenantId}_${resolvedUid}`;
      const membershipData = {
        id: membershipId,
        userId: resolvedUid,
        tenantId: firstTenantId,
        roles: ['super_admin', 'platform_admin'],
        permissions: ['*'],
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now,
      };
      await pool.query(
        `INSERT IGNORE INTO app_documents (collection_path, doc_id, tenant_id, data, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        ['tenant_memberships', membershipId, firstTenantId, JSON.stringify(membershipData), now, now]
      );
    }
  }

  return {
    uid: resolvedUid,
    email: normalizedEmail,
    displayName: googleUser.name,
    photoURL: googleUser.picture,
    emailVerified: true,
  };
}

export function createAuthRouter(): Router {
  const router = Router();

  router.get('/me', (req: Request, res: Response) => {
    const user = getSessionUser(req);
    res.json({ success: true, user });
  });

  router.post('/google', async (req: Request, res: Response) => {
    try {
      const { credential, accessToken } = req.body || {};
      const googleUser = await verifyGoogleCredentials({ credential, accessToken });
      const sessionUser = await resolveOrCreateAuthUser(googleUser);
      setSessionCookie(res, sessionUser);
      res.json({ success: true, user: sessionUser });
    } catch (error: any) {
      console.error('[auth/google] Error:', error);
      res.status(401).json({
        success: false,
        error: error?.message || 'Gagal autentikasi dengan Google',
      });
    }
  });

  router.post('/logout', (_req: Request, res: Response) => {
    clearSessionCookie(res);
    res.json({ success: true });
  });

  // HYBRID AUTH: Login using Email / NISN / Username + Password
  // Security Invariant: Graduated Alumni accounts are STRICTLY Google-Only (anti-account-sharing for licensed books!)
  router.post('/login-password', async (req: Request, res: Response) => {
    try {
      const { identifier, password, tenantId } = req.body || {};
      const cleanId = String(identifier || '').trim();
      const rawPassword = String(password || '');

      if (!cleanId || !rawPassword) {
        return res.status(400).json({ success: false, error: 'Email / NISN dan password wajib diisi.' });
      }

      const rateKey = getRateKey(req, cleanId);
      if (isLoginRateLimited(rateKey)) {
        return res.status(429).json({
          success: false,
          code: 'RATE_LIMITED',
          error: 'Terlalu banyak percobaan gagal. Silakan tunggu 15 menit atau masuk menggunakan Google.',
        });
      }

      const pool = getDbPool();
      const normId = cleanId.toLowerCase();
      const reqTenant = String(tenantId || '').trim();

      // 1. Find candidate in auth_users by email or username
      const [authRows] = await pool.query<RowDataPacket[]>(
        `SELECT * FROM auth_users WHERE LOWER(email) = ? OR LOWER(username) = ? LIMIT 1`,
        [normId, normId]
      );

      let authRow: any = authRows.length > 0 ? authRows[0] : null;
      let userProfile: Record<string, any> | null = authRow ? await loadUserProfileDoc(String(authRow.uid)) : null;

      // 2. Fallback: look up by NISN / NIS / email / username inside app_documents('users')
      if (!authRow) {
        const [userDocs] = await pool.query<RowDataPacket[]>(
          `SELECT doc_id, tenant_id, data FROM app_documents WHERE collection_path = 'users'`
        );
        for (const row of userDocs) {
          try {
            const u = JSON.parse(row.data);
            const tenantMatches =
              !reqTenant || reqTenant === 'default' || !u.tenantId || u.tenantId === reqTenant || row.tenant_id === reqTenant;
            if (!tenantMatches) continue;
            const matches =
              String(u.email || '').toLowerCase().trim() === normId ||
              String(u.nisn || '').toLowerCase().trim() === normId ||
              String(u.nis || '').toLowerCase().trim() === normId ||
              String(u.username || '').toLowerCase().trim() === normId;
            if (matches) {
              const uid = String(u.uid || row.doc_id);
              const [byUid] = await pool.query<RowDataPacket[]>(
                `SELECT * FROM auth_users WHERE uid = ? LIMIT 1`,
                [uid]
              );
              if (byUid.length > 0) {
                authRow = byUid[0];
                userProfile = u;
              } else {
                // Profile exists but password never configured
                userProfile = u;
              }
              break;
            }
          } catch {
            // ignore
          }
        }
      }

      if (!authRow && !userProfile) {
        recordFailedLogin(rateKey);
        return res.status(401).json({ success: false, error: 'Email / NISN atau password salah.' });
      }

      // Check account status BEFORE exposing password validity
      const status = String(userProfile?.status || '').toLowerCase();
      if (status === 'suspended' || status === 'blocked') {
        return res.status(403).json({
          success: false,
          code: 'ACCOUNT_SUSPENDED',
          error: 'Akun Anda sedang dinonaktifkan. Silakan hubungi Admin Sekolah.',
        });
      }

      // CRITICAL ANTI-ACCOUNT-SHARING INVARIANT: Graduated Alumni MUST use Google OAuth!
      if (status === 'graduated') {
        return res.status(403).json({
          success: false,
          code: 'ALUMNI_GOOGLE_ONLY',
          error:
            'Akun Alumni wajib masuk menggunakan tombol "Masuk dengan Google" demi keamanan lisensi buku digital pribadi Anda.',
        });
      }

      if (!authRow || !authRow.password_hash) {
        return res.status(401).json({
          success: false,
          code: 'PASSWORD_NOT_SET',
          error:
            'Akun ini belum mengatur password. Silakan masuk dengan tombol Google, atau minta Admin Sekolah / TU mengatur password awal Anda.',
        });
      }

      if (!verifyPassword(rawPassword, authRow.password_hash)) {
        recordFailedLogin(rateKey);
        return res.status(401).json({ success: false, error: 'Email / NISN atau password salah.' });
      }

      clearFailedLogin(rateKey);
      const now = Date.now();
      await pool.query(`UPDATE auth_users SET last_login_at = ? WHERE uid = ?`, [now, authRow.uid]);

      const sessionUser: SessionUser = {
        uid: String(authRow.uid),
        email: String(authRow.email),
        displayName: String(authRow.display_name || userProfile?.name || userProfile?.displayName || authRow.email),
        photoURL: String(authRow.photo_url || userProfile?.photoUrl || ''),
        emailVerified: true,
      };
      setSessionCookie(res, sessionUser);
      return res.json({
        success: true,
        user: sessionUser,
        mustChangePassword: Boolean(authRow.must_change_password),
      });
    } catch (err) {
      console.error('[auth/login-password] Error:', err);
      return res.status(500).json({ success: false, error: 'Gagal memproses login password.' });
    }
  });

  // CURRENT USER: Check password & Google-link security status
  router.get('/password-status', async (req: Request, res: Response) => {
    try {
      const session = getSessionUser(req);
      if (!session) return res.status(401).json({ success: false, error: 'Autentikasi diperlukan.' });
      const pool = getDbPool();
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT email, username, google_sub, password_hash, password_updated_at, must_change_password FROM auth_users WHERE uid = ? LIMIT 1`,
        [session.uid]
      );
      const profile = await loadUserProfileDoc(session.uid);
      const row = rows[0] || null;
      return res.json({
        success: true,
        email: row?.email || session.email,
        username: row?.username || profile?.nisn || profile?.nis || '',
        hasPassword: Boolean(row?.password_hash),
        hasGoogleLinked: Boolean(row?.google_sub),
        passwordUpdatedAt: row?.password_updated_at ? Number(row.password_updated_at) : null,
        mustChangePassword: Boolean(row?.must_change_password),
        isGraduated: String(profile?.status || '').toLowerCase() === 'graduated',
      });
    } catch (err) {
      console.error('[auth/password-status] Error:', err);
      return res.status(500).json({ success: false, error: 'Gagal memuat status keamanan akun.' });
    }
  });

  // CURRENT USER: Set or change own password (Blocked for Alumni — Google-Only!)
  router.post('/set-password', async (req: Request, res: Response) => {
    try {
      const session = getSessionUser(req);
      if (!session) return res.status(401).json({ success: false, error: 'Autentikasi diperlukan.' });

      const { currentPassword, newPassword } = req.body || {};
      const nextPass = String(newPassword || '');
      if (nextPass.length < 6) {
        return res.status(400).json({ success: false, error: 'Password baru minimal 6 karakter.' });
      }

      const profile = await loadUserProfileDoc(session.uid);
      if (String(profile?.status || '').toLowerCase() === 'graduated') {
        return res.status(403).json({
          success: false,
          code: 'ALUMNI_GOOGLE_ONLY',
          error: 'Akun Alumni hanya menggunakan Login Google dan tidak dapat mengaktifkan login password.',
        });
      }

      const pool = getDbPool();
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT * FROM auth_users WHERE uid = ? LIMIT 1`,
        [session.uid]
      );
      const existing = rows[0] || null;

      if (existing?.password_hash && !existing.must_change_password) {
        if (!verifyPassword(String(currentPassword || ''), existing.password_hash)) {
          return res.status(400).json({ success: false, error: 'Password saat ini tidak cocok.' });
        }
      }

      const hashed = hashPassword(nextPass);
      const now = Date.now();
      const usernameVal = existing?.username || profile?.nisn || profile?.nis || null;

      if (existing) {
        await pool.query(
          `UPDATE auth_users SET password_hash = ?, password_updated_at = ?, must_change_password = 0 WHERE uid = ?`,
          [hashed, now, session.uid]
        );
      } else {
        await pool.query(
          `INSERT INTO auth_users (uid, google_sub, email, username, password_hash, password_updated_at, must_change_password, display_name, photo_url, created_at, last_login_at)
           VALUES (?, NULL, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
          [session.uid, session.email.toLowerCase().trim(), usernameVal, hashed, now, session.displayName, session.photoURL, now, now]
        );
      }

      return res.json({ success: true, message: 'Password berhasil disimpan.' });
    } catch (err) {
      console.error('[auth/set-password] Error:', err);
      return res.status(500).json({ success: false, error: 'Gagal menyimpan password.' });
    }
  });

  // CURRENT USER: Link personal Google Account (critical for NISN-password students before graduating!)
  router.post('/link-google', async (req: Request, res: Response) => {
    try {
      const session = getSessionUser(req);
      if (!session) return res.status(401).json({ success: false, error: 'Autentikasi diperlukan.' });

      const { credential, accessToken } = req.body || {};
      const googleUser = await verifyGoogleCredentials({ credential, accessToken });
      const normalizedEmail = googleUser.email.toLowerCase().trim();
      const pool = getDbPool();

      // Ensure this Google account is NOT already owned by another UID
      const [conflicts] = await pool.query<RowDataPacket[]>(
        `SELECT uid FROM auth_users WHERE (google_sub = ? OR LOWER(email) = ?) AND uid <> ? LIMIT 1`,
        [googleUser.sub, normalizedEmail, session.uid]
      );
      if (conflicts.length > 0) {
        return res.status(409).json({
          success: false,
          error: 'Akun Google ini sudah terhubung dengan pengguna lain. Gunakan akun Google pribadi Anda yang lain.',
        });
      }

      const now = Date.now();
      const [existingRows] = await pool.query<RowDataPacket[]>(
        `SELECT uid FROM auth_users WHERE uid = ? LIMIT 1`,
        [session.uid]
      );
      if (existingRows.length > 0) {
        await pool.query(
          `UPDATE auth_users SET google_sub = ?, email = ?, photo_url = COALESCE(NULLIF(?, ''), photo_url), last_login_at = ? WHERE uid = ?`,
          [googleUser.sub, normalizedEmail, googleUser.picture, now, session.uid]
        );
      } else {
        await pool.query(
          `INSERT INTO auth_users (uid, google_sub, email, display_name, photo_url, created_at, last_login_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [session.uid, googleUser.sub, normalizedEmail, googleUser.name, googleUser.picture, now, now]
        );
      }

      // Sync linked email to app_documents('users') so Alumni Google login resolves seamlessly
      const profile = await loadUserProfileDoc(session.uid);
      if (profile) {
        profile.email = normalizedEmail;
        if (googleUser.picture && !profile.photoUrl) profile.photoUrl = googleUser.picture;
        profile.googleLinkedAt = now;
        profile.updatedAt = now;
        await pool.query(
          `UPDATE app_documents SET data = ?, updated_at = ? WHERE collection_path = 'users' AND doc_id = ?`,
          [JSON.stringify(profile), now, session.uid]
        );
      }

      const updatedSession: SessionUser = {
        uid: session.uid,
        email: normalizedEmail,
        displayName: session.displayName || googleUser.name,
        photoURL: googleUser.picture || session.photoURL,
        emailVerified: true,
      };
      setSessionCookie(res, updatedSession);
      return res.json({ success: true, user: updatedSession, message: 'Akun Google berhasil ditautkan!' });
    } catch (err: any) {
      console.error('[auth/link-google] Error:', err);
      return res.status(400).json({ success: false, error: err?.message || 'Gagal menautkan akun Google.' });
    }
  });

  // ADMIN / TU: Set or reset a school user's password (Strict RBAC + Anti-Escalation + Alumni Guard)
  router.post('/admin/set-user-password', async (req: Request, res: Response) => {
    try {
      const session = getSessionUser(req);
      if (!session) return res.status(401).json({ success: false, error: 'Autentikasi diperlukan.' });

      const caller = await resolveCallerRolesAndTenants(session);
      if (!caller.canManagePasswords) {
        return res.status(403).json({
          success: false,
          error: 'Akses ditolak (RBAC): Hanya Admin Sekolah atau Tata Usaha yang dapat mengatur password pengguna.',
        });
      }

      const { targetUid, newPassword, username, mustChangePassword } = req.body || {};
      const cleanUid = String(targetUid || '').trim();
      const nextPass = String(newPassword || '');
      if (!cleanUid || nextPass.length < 6) {
        return res.status(400).json({ success: false, error: 'Target pengguna dan password baru (min. 6 karakter) wajib diisi.' });
      }

      const targetProfile = await loadUserProfileDoc(cleanUid);
      if (!targetProfile) {
        return res.status(404).json({ success: false, error: 'Profil pengguna target tidak ditemukan.' });
      }

      // Anti-escalation: non-platform admin CANNOT touch platform staff accounts
      const targetRoles = new Set<string>([
        String(targetProfile.role || ''),
        ...(Array.isArray(targetProfile.additionalRoles) ? targetProfile.additionalRoles.map(String) : []),
      ]);
      const targetIsPlatform =
        targetRoles.has('platform_admin') || targetRoles.has('platform_engineer') || targetRoles.has('platform_support');
      if (targetIsPlatform && !caller.isPlatformStaff) {
        return res.status(403).json({
          success: false,
          error: 'Akses ditolak (RBAC): Admin Sekolah tidak berwenang mengubah kredensial tim Platform.',
        });
      }

      // Tenant isolation check for non-platform admins
      if (!caller.isPlatformStaff && targetProfile.tenantId && caller.tenantIds.size > 0 && !caller.tenantIds.has(String(targetProfile.tenantId))) {
        return res.status(403).json({
          success: false,
          error: 'Akses ditolak (RBAC): Pengguna target bukan anggota sekolah Anda.',
        });
      }

      // Alumni Google-Only guard
      if (String(targetProfile.status || '').toLowerCase() === 'graduated') {
        return res.status(400).json({
          success: false,
          code: 'ALUMNI_GOOGLE_ONLY',
          error:
            'Akun Alumni dikunci hanya menggunakan Login Google demi keamanan lisensi buku. Pastikan email Google alumni sudah sesuai.',
        });
      }

      const pool = getDbPool();
      const hashed = hashPassword(nextPass);
      const now = Date.now();
      const cleanUsername = String(username || targetProfile.nisn || targetProfile.nis || '').trim() || null;
      const targetEmail = String(targetProfile.email || `${cleanUid}@local.eduos`).toLowerCase().trim();
      const targetName = String(targetProfile.name || targetProfile.displayName || targetEmail);
      const mustChange = mustChangePassword ? 1 : 0;

      const [existingAuth] = await pool.query<RowDataPacket[]>(
        `SELECT uid FROM auth_users WHERE uid = ? LIMIT 1`,
        [cleanUid]
      );
      if (existingAuth.length > 0) {
        await pool.query(
          `UPDATE auth_users SET password_hash = ?, password_updated_at = ?, must_change_password = ?, username = COALESCE(?, username) WHERE uid = ?`,
          [hashed, now, mustChange, cleanUsername, cleanUid]
        );
      } else {
        await pool.query(
          `INSERT INTO auth_users (uid, google_sub, email, username, password_hash, password_updated_at, must_change_password, display_name, photo_url, created_at, last_login_at)
           VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [cleanUid, targetEmail, cleanUsername, hashed, now, mustChange, targetName, String(targetProfile.photoUrl || ''), now, now]
        );
      }

      return res.json({
        success: true,
        message: `Password untuk ${targetName} berhasil diatur.${cleanUsername ? ` (Login via ${targetEmail} atau ${cleanUsername})` : ''}`,
      });
    } catch (err) {
      console.error('[auth/admin/set-user-password] Error:', err);
      return res.status(500).json({ success: false, error: 'Gagal mengatur password pengguna.' });
    }
  });

  // ANDROID APK OAUTH HANDOFF: Chrome Custom Tabs creates 90s one-time code -> APK WebView redeems into httpOnly cookie
  router.post('/mobile-handoff/create', (req: Request, res: Response) => {
    const session = getSessionUser(req);
    if (!session) {
      return res.status(401).json({
        success: false,
        error: 'Sesi login Google belum aktif. Silakan masuk terlebih dahulu.',
      });
    }
    const nextPath = sanitizeMobileNextPath(req.body?.nextPath, '/login');
    const code = createMobileHandoffToken(session, nextPath);
    return res.json({
      success: true,
      code,
      nextPath,
      expiresInSeconds: Math.round(MOBILE_HANDOFF_TTL_MS / 1000),
    });
  });

  router.get('/mobile-handoff/redeem', (req: Request, res: Response) => {
    const code = String(req.query.code || '').trim();
    const overrideNext = typeof req.query.next === 'string' ? req.query.next : '';
    const consumed = consumeMobileHandoffToken(code);
    if (!consumed) {
      const fallbackPath = sanitizeMobileNextPath(overrideNext, '/login');
      const sep = fallbackPath.includes('?') ? '&' : '?';
      return res.redirect(302, `${fallbackPath}${sep}handoffError=expired`);
    }
    setSessionCookie(res, consumed.user);
    const target = overrideNext
      ? sanitizeMobileNextPath(overrideNext, consumed.nextPath)
      : consumed.nextPath;
    return res.redirect(302, target);
  });

  return router;
}
