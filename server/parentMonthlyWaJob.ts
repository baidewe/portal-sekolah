import crypto from 'crypto';
import { RowDataPacket } from 'mysql2';
import { getDbPool } from './db';
import { decryptSecret } from './aiGateway';

/**
 * Automated Monthly Parent Performance WhatsApp Scheduler (1st of every month)
 *
 * Product Design:
 * - Sends ONE short, polite monthly summary per student to their parent's WhatsApp on the 1st of every month.
 * - Shows concise 1-month performance % (attendance + optional average grade) + direct link to the Web Parent Portal
 *   so parents open the portal for full details (attendance history, grades, and teacher special notes).
 * - Uses each school's own encrypted BYOK Fonnte token (Rp 0 central WA cost).
 * - Deduplicated per (tenant_id, YYYY-MM) so restarts never double-send.
 */

const MONTH_NAMES_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

export function getPreviousMonthKey(refDate = new Date()): string {
  const y = refDate.getFullYear();
  const m = refDate.getMonth(); // 0-based; previous month is m (1-based) or Dec of y-1
  const prev = new Date(y, m - 1, 1);
  return `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
}

export function formatMonthLabelId(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const mIdx = Number(mStr) - 1;
  if (mIdx >= 0 && mIdx < 12) {
    return `${MONTH_NAMES_ID[mIdx]} ${yStr}`;
  }
  return monthKey;
}

function normalizeWaPhone(raw: unknown): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length < 9) return '';
  if (digits.startsWith('0')) return '62' + digits.slice(1);
  if (digits.startsWith('8')) return '62' + digits;
  return digits;
}

function normalizeStatusCode(raw: unknown): 'H' | 'T' | 'S' | 'I' | 'A' | '' {
  const v = String(raw || '').trim().toLowerCase();
  if (v === 'h' || v === 'hadir' || v === 'present') return 'H';
  if (v === 't' || v === 'terlambat' || v === 'late') return 'T';
  if (v === 's' || v === 'sakit' || v === 'sick') return 'S';
  if (v === 'i' || v === 'izin' || v === 'excused') return 'I';
  if (v === 'a' || v === 'alfa' || v === 'alpa' || v === 'absent') return 'A';
  return '';
}

export interface StudentMonthlyPerformance {
  studentId: string;
  studentName: string;
  className: string;
  parentPhone: string;
  parentName?: string;
  totalSessions: number;
  presentSessions: number;
  attendancePercent: number | null;
  avgGrade: number | null;
  notesCount: number;
  performancePercent: number;
  message: string;
}

async function resolveSchoolPortalUrl(
  tenantId: string,
  configuredPortalBaseUrl?: string | null
): Promise<{ schoolName: string; portalUrl: string }> {
  const pool = getDbPool();
  const [tenantRows] = await pool.query<RowDataPacket[]>(
    `SELECT data FROM app_documents WHERE collection_path = 'tenants' AND doc_id = ? LIMIT 1`,
    [tenantId]
  );
  const tenant = tenantRows.length > 0 ? JSON.parse(tenantRows[0].data) : {};

  const [pubRows] = await pool.query<RowDataPacket[]>(
    `SELECT data FROM app_documents WHERE collection_path = 'tenant_public_profiles' AND doc_id = ? LIMIT 1`,
    [tenantId]
  );
  const pub = pubRows.length > 0 ? JSON.parse(pubRows[0].data) : {};

  const schoolName = pub.schoolName || tenant.name || tenantId;
  const customDomain = pub.domainMappings?.customDomain;
  const subdomain = pub.domainMappings?.subdomain || tenant.subdomain || tenantId;

  let portalUrl = '';
  if (configuredPortalBaseUrl && configuredPortalBaseUrl.trim()) {
    portalUrl = configuredPortalBaseUrl.trim().replace(/\/+$/, '');
  } else if (customDomain && pub.domainMappings?.status === 'ACTIVE') {
    portalUrl = `https://${customDomain}/login`;
  } else {
    const appBase = (process.env.APP_BASE_URL || process.env.PUBLIC_URL || 'http://localhost:3000').replace(/\/+$/, '');
    portalUrl = `${appBase}/s/${subdomain}/login`;
  }

  return { schoolName, portalUrl };
}

export function buildShortParentMonthlyMessage(params: {
  schoolName: string;
  monthLabel: string;
  studentName: string;
  className: string;
  performancePercent: number;
  presentSessions: number;
  totalSessions: number;
  avgGrade: number | null;
  notesCount: number;
  portalUrl: string;
}): string {
  const metricsParts: string[] = [];
  if (params.totalSessions > 0) {
    metricsParts.push(`Kehadiran ${params.presentSessions}/${params.totalSessions} sesi`);
  }
  if (params.avgGrade !== null) {
    metricsParts.push(`Rata-rata Nilai ${params.avgGrade}`);
  }
  if (params.notesCount > 0) {
    metricsParts.push(`${params.notesCount} catatan guru`);
  }
  const detailLine = metricsParts.length > 0 ? ` (${metricsParts.join(' • ')})` : '';

  return (
    `*Ringkasan Performa 1 Bulan — ${params.schoolName}*\n` +
    `Periode: ${params.monthLabel}\n` +
    `Siswa: ${params.studentName}${params.className ? ` (${params.className})` : ''}\n` +
    `Performa Bulanan: *${params.performancePercent}%*${detailLine}\n\n` +
    `Buka Portal Orang Tua untuk melihat rincian lengkap:\n${params.portalUrl}`
  );
}

/**
 * Computes real 1-month student performance summaries + matched parent WA contacts for a tenant.
 */
export async function computeTenantMonthlyParentReports(
  tenantId: string,
  monthKey = getPreviousMonthKey(),
  configuredPortalBaseUrl?: string | null
): Promise<{
  monthKey: string;
  monthLabel: string;
  schoolName: string;
  portalUrl: string;
  totalStudents: number;
  matchedParentCount: number;
  reports: StudentMonthlyPerformance[];
}> {
  const pool = getDbPool();
  const { schoolName, portalUrl } = await resolveSchoolPortalUrl(tenantId, configuredPortalBaseUrl);
  const monthLabel = formatMonthLabelId(monthKey);

  // Determine whether this is primary tenant (for legacy untagged docs)
  const [tenantRows] = await pool.query<RowDataPacket[]>(
    `SELECT doc_id FROM app_documents WHERE collection_path = 'tenants' ORDER BY created_at ASC`
  );
  const isPrimary = tenantRows.length === 1 || tenantRows[0]?.doc_id === tenantId;

  const belongsToTenant = (row: RowDataPacket, parsed: any) => {
    const docTenant = parsed.tenantId || row.tenant_id || null;
    if (docTenant) return docTenant === tenantId;
    return isPrimary;
  };

  // 1. Load students of this tenant
  const [memberRows] = await pool.query<RowDataPacket[]>(
    `SELECT data FROM app_documents WHERE collection_path = 'tenant_memberships'`
  );
  const memberIds = new Set<string>();
  for (const r of memberRows) {
    try {
      const m = JSON.parse(r.data);
      if (m.tenantId === tenantId && m.userId) memberIds.add(String(m.userId));
    } catch { /* ignore */ }
  }

  const [userRows] = await pool.query<RowDataPacket[]>(
    `SELECT doc_id, tenant_id, data FROM app_documents WHERE collection_path = 'users'`
  );
  const students: any[] = [];
  for (const r of userRows) {
    try {
      const u = JSON.parse(r.data);
      const isStudent = u.role === 'student' || (Array.isArray(u.additionalRoles) && u.additionalRoles.includes('student'));
      if (!isStudent) continue;
      const inTenant = u.tenantId === tenantId || r.tenant_id === tenantId || memberIds.has(r.doc_id) || (!u.tenantId && !r.tenant_id && isPrimary);
      if (!inTenant) continue;
      students.push({ id: r.doc_id, ...u });
    } catch { /* ignore */ }
  }

  // 2. Resolve parent WhatsApp numbers from parents + parent_student_relations + student_guardians
  const parentPhoneByStudentId = new Map<string, { phone: string; name?: string }>();

  const [parentRows] = await pool.query<RowDataPacket[]>(
    `SELECT doc_id, tenant_id, data FROM app_documents WHERE collection_path = 'parents'`
  );
  const parentById = new Map<string, { phone: string; name?: string }>();
  for (const r of parentRows) {
    try {
      const p = JSON.parse(r.data);
      if (!belongsToTenant(r, p)) continue;
      const phone = normalizeWaPhone(p.phone || p.waNumber || p.whatsapp);
      if (phone) parentById.set(r.doc_id, { phone, name: p.name || p.fullName });
    } catch { /* ignore */ }
  }

  const [relRows] = await pool.query<RowDataPacket[]>(
    `SELECT doc_id, tenant_id, data FROM app_documents WHERE collection_path = 'parent_student_relations'`
  );
  for (const r of relRows) {
    try {
      const rel = JSON.parse(r.data);
      if (!belongsToTenant(r, rel)) continue;
      const pInfo = parentById.get(rel.parentId);
      if (pInfo && rel.studentId && !parentPhoneByStudentId.has(rel.studentId)) {
        parentPhoneByStudentId.set(rel.studentId, pInfo);
      }
    } catch { /* ignore */ }
  }

  const [guardianRows] = await pool.query<RowDataPacket[]>(
    `SELECT doc_id, tenant_id, data FROM app_documents WHERE collection_path = 'student_guardians'`
  );
  for (const r of guardianRows) {
    try {
      const g = JSON.parse(r.data);
      if (!belongsToTenant(r, g)) continue;
      const phone = normalizeWaPhone(g.phone || g.waNumber || g.whatsapp);
      const sid = g.studentId || g.userId;
      if (phone && sid && !parentPhoneByStudentId.has(sid)) {
        parentPhoneByStudentId.set(sid, { phone, name: g.name || g.fullName });
      }
    } catch { /* ignore */ }
  }

  // Fallback directly on student profile fields (parentPhone / parentWa / waNumber)
  for (const st of students) {
    if (!parentPhoneByStudentId.has(st.id)) {
      const phone = normalizeWaPhone(st.parentPhone || st.parentWa || st.waOrangTua || st.guardianPhone);
      if (phone) parentPhoneByStudentId.set(st.id, { phone, name: st.parentName });
    }
  }

  // 3. Aggregate 1-month attendance_logs for monthKey (YYYY-MM)
  const [attRows] = await pool.query<RowDataPacket[]>(
    `SELECT doc_id, tenant_id, data FROM app_documents WHERE collection_path = 'attendance_logs'`
  );
  const attByStudent = new Map<string, { weighted: number; present: number; total: number }>();

  for (const r of attRows) {
    try {
      const log = JSON.parse(r.data);
      if (!belongsToTenant(r, log)) continue;
      const dateStr = String(log.tanggal || log.date || '');
      if (!dateStr.startsWith(monthKey)) continue;

      if (Array.isArray(log.students)) {
        for (const s of log.students) {
          const sid = s.uid || s.studentId || s.id;
          if (!sid) continue;
          const code = normalizeStatusCode(s.status || s.attendance);
          if (!code) continue;
          const cur = attByStudent.get(sid) || { weighted: 0, present: 0, total: 0 };
          cur.total++;
          if (code === 'H') { cur.present++; cur.weighted += 100; }
          else if (code === 'T') { cur.present++; cur.weighted += 85; }
          else if (code === 'S' || code === 'I') { cur.weighted += 60; }
          else { cur.weighted += 0; }
          attByStudent.set(sid, cur);
        }
      }
    } catch { /* ignore */ }
  }

  // 4. Aggregate 1-month academic_grades (if recorded in monthKey)
  const [gradeRows] = await pool.query<RowDataPacket[]>(
    `SELECT doc_id, tenant_id, data, created_at FROM app_documents WHERE collection_path = 'academic_grades'`
  );
  const gradeByStudent = new Map<string, { sum: number; count: number }>();
  for (const r of gradeRows) {
    try {
      const g = JSON.parse(r.data);
      if (!belongsToTenant(r, g)) continue;
      const gDate = g.date ? String(g.date) : new Date(Number(r.created_at || 0)).toISOString().slice(0, 10);
      if (!gDate.startsWith(monthKey)) continue;
      if (g.studentId && typeof g.score === 'number') {
        const cur = gradeByStudent.get(g.studentId) || { sum: 0, count: 0 };
        cur.sum += g.score;
        cur.count++;
        gradeByStudent.set(g.studentId, cur);
      }
    } catch { /* ignore */ }
  }

  // 5. Count 1-month teacher notes in student_cases
  const [caseRows] = await pool.query<RowDataPacket[]>(
    `SELECT doc_id, tenant_id, data, created_at FROM app_documents WHERE collection_path = 'student_cases'`
  );
  const notesByStudent = new Map<string, number>();
  for (const r of caseRows) {
    try {
      const c = JSON.parse(r.data);
      if (!belongsToTenant(r, c)) continue;
      const ts = Number(c.createdAt || r.created_at || 0);
      const cMonth = ts > 0 ? new Date(ts).toISOString().slice(0, 7) : '';
      if (cMonth !== monthKey) continue;
      if (c.studentId) {
        notesByStudent.set(c.studentId, (notesByStudent.get(c.studentId) || 0) + 1);
      }
    } catch { /* ignore */ }
  }

  const reports: StudentMonthlyPerformance[] = [];
  for (const st of students) {
    const pInfo = parentPhoneByStudentId.get(st.id);
    if (!pInfo?.phone) continue;

    const att = attByStudent.get(st.id);
    const gr = gradeByStudent.get(st.id);
    const notesCount = notesByStudent.get(st.id) || 0;

    const attendancePercent = att && att.total > 0 ? Math.round(att.weighted / att.total) : null;
    const avgGrade = gr && gr.count > 0 ? Math.round(gr.sum / gr.count) : null;

    // Combined performance %: weighted 60% attendance + 40% grades if both exist, else whichever exists, else 100% baseline
    let performancePercent = 100;
    if (attendancePercent !== null && avgGrade !== null) {
      performancePercent = Math.round(attendancePercent * 0.6 + avgGrade * 0.4);
    } else if (attendancePercent !== null) {
      performancePercent = attendancePercent;
    } else if (avgGrade !== null) {
      performancePercent = avgGrade;
    }

    const message = buildShortParentMonthlyMessage({
      schoolName,
      monthLabel,
      studentName: st.name || st.displayName || 'Siswa',
      className: st.className || '',
      performancePercent,
      presentSessions: att?.present || 0,
      totalSessions: att?.total || 0,
      avgGrade,
      notesCount,
      portalUrl,
    });

    reports.push({
      studentId: st.id,
      studentName: st.name || st.displayName || 'Siswa',
      className: st.className || '',
      parentPhone: pInfo.phone,
      parentName: pInfo.name,
      totalSessions: att?.total || 0,
      presentSessions: att?.present || 0,
      attendancePercent,
      avgGrade,
      notesCount,
      performancePercent,
      message,
    });
  }

  return {
    monthKey,
    monthLabel,
    schoolName,
    portalUrl,
    totalStudents: students.length,
    matchedParentCount: reports.length,
    reports,
  };
}

/**
 * Dispatches monthly parent performance WA summaries using the school's BYOK Fonnte token.
 */
export async function dispatchTenantMonthlyParentWa(
  tenantId: string,
  options?: { monthKey?: string; actorEmail?: string; trigger?: 'scheduled' | 'manual' }
): Promise<{
  success: boolean;
  monthKey: string;
  sentCount: number;
  failedCount: number;
  totalTargets: number;
  error?: string;
}> {
  const pool = getDbPool();
  const monthKey = options?.monthKey || getPreviousMonthKey();

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT fonnte_token_enc, portal_base_url FROM tenant_integrations WHERE tenant_id = ? LIMIT 1`,
    [tenantId]
  );

  const token = rows[0]?.fonnte_token_enc ? decryptSecret(rows[0].fonnte_token_enc) : null;
  if (!token) {
    return {
      success: false,
      monthKey,
      sentCount: 0,
      failedCount: 0,
      totalTargets: 0,
      error: 'Token Fonnte WhatsApp sekolah belum dihubungkan.',
    };
  }

  const computed = await computeTenantMonthlyParentReports(tenantId, monthKey, rows[0]?.portal_base_url);
  let sentCount = 0;
  let failedCount = 0;

  for (const r of computed.reports) {
    try {
      const resp = await fetch('https://api.fonnte.com/send', {
        method: 'POST',
        headers: {
          Authorization: token,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          target: r.parentPhone,
          message: r.message,
          delay: '2',
        }),
      });
      const json = await resp.json().catch(() => ({}));
      if (resp.ok && json?.status !== false) {
        sentCount++;
      } else {
        failedCount++;
      }
    } catch {
      failedCount++;
    }
  }

  const now = Date.now();
  await pool.query(
    `UPDATE tenant_integrations
     SET monthly_parent_wa_last_month = ?, monthly_parent_wa_last_count = ?, updated_at = ?
     WHERE tenant_id = ?`,
    [monthKey, sentCount, now, tenantId]
  );

  // Record in tenant audit_logs
  try {
    const docId = `audit_${now}_${crypto.randomBytes(4).toString('hex')}`;
    const auditPayload = {
      id: docId,
      tenantId,
      action: options?.trigger === 'manual' ? 'MONTHLY_PARENT_WA_MANUAL_DISPATCH' : 'MONTHLY_PARENT_WA_AUTO_DISPATCH',
      detail: `Pengiriman ringkasan performa bulanan (${computed.monthLabel}): ${sentCount} terkirim, ${failedCount} gagal dari ${computed.matchedParentCount} wali murid terdaftar.`,
      user: options?.actorEmail || 'Sistem Penjadwal Otomatis (Tgl 1)',
      actorEmail: options?.actorEmail || 'system-scheduler',
      time: new Date(now).toISOString(),
      timestamp: now,
      status: failedCount > 0 && sentCount === 0 ? 'Failed' : 'Success',
      metadata: { monthKey, sentCount, failedCount, totalTargets: computed.matchedParentCount },
    };
    await pool.query(
      `INSERT INTO app_documents (collection_path, doc_id, tenant_id, data, created_at, updated_at)
       VALUES ('audit_logs', ?, ?, ?, ?, ?)`,
      [docId, tenantId, JSON.stringify(auditPayload), now, now]
    );
  } catch { /* ignore */ }

  return {
    success: true,
    monthKey,
    sentCount,
    failedCount,
    totalTargets: computed.matchedParentCount,
  };
}

let schedulerStarted = false;

/**
 * Background scheduler: checks every hour whether today is the 1st of the month (>= 07:00)
 * and automatically sends monthly parent performance WA for enabled BYOK tenants (once per month).
 */
export function startMonthlyParentWaScheduler(): void {
  if (schedulerStarted) return;
  schedulerStarted = true;

  const checkAndRun = async () => {
    try {
      const now = new Date();
      // Only auto-dispatch on day 1 of the month, starting from 07:00 local server time
      if (now.getDate() !== 1 || now.getHours() < 7) return;

      const targetMonthKey = getPreviousMonthKey(now);
      const pool = getDbPool();
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT tenant_id FROM tenant_integrations
         WHERE monthly_parent_wa_enabled = 1
           AND fonnte_token_enc IS NOT NULL
           AND (monthly_parent_wa_last_month IS NULL OR monthly_parent_wa_last_month <> ?)`,
        [targetMonthKey]
      );

      for (const row of rows) {
        const tenantId = String(row.tenant_id);
        console.log(`[monthly-parent-wa] Dispatching scheduled 1st-of-month summary for tenant "${tenantId}" (${targetMonthKey})...`);
        await dispatchTenantMonthlyParentWa(tenantId, {
          monthKey: targetMonthKey,
          trigger: 'scheduled',
        });
      }
    } catch (err) {
      console.error('[monthly-parent-wa] Scheduler tick error:', err);
    }
  };

  // Run first check 15 seconds after startup, then every 60 minutes
  setTimeout(checkAndRun, 15_000);
  setInterval(checkAndRun, 60 * 60 * 1000);
}
