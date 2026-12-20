/**
 * Virtual Sandbox LMS Correlation Engine
 *
 * When Mode Virtual (Zero-Leak Sandbox) is active, LMS REST endpoints (/api/lms/*)
 * cannot hit live MySQL because:
 * 1. Schedules & teaching loads newly generated in Sandbox exist only in browser IndexedDB.
 * 2. When Admin Sekolah simulates a specific Teacher, Student, Alumni, or Parent account
 *    (Virtual Persona Switcher), the live server JWT cookie still belongs to Admin Sekolah.
 * 3. Mutations (creating materials, quizzes, student submissions, grading, syncing to Input Nilai)
 *    must never leak to live MySQL.
 *
 * This module executes LMS room auto-provisioning, material publishing, quiz/assignment
 * auto-grading, teacher grading, 1-click gradebook sync (`academic_assessments` + `academic_grades`),
 * student overview, and parent child-summary directly against VirtualDatabase tables.
 */

export interface VirtualLmsHost {
  getTables(): Record<string, Record<string, any>>;
  getSnapshotTenantId(): string;
  getEffectiveActor(): {
    uid: string;
    name: string;
    email: string;
    role: string;
    additionalRoles: string[];
    className: string;
    status: string;
  } | null;
  setDoc(collectionPath: string, docId: string, data: any, options?: { merge?: boolean }): Promise<void>;
  deleteDoc(collectionPath: string, docId: string): Promise<void>;
  logNetworkCall(log: {
    service?: 'WHATSAPP' | 'EMAIL' | 'SMS' | 'WEBHOOK' | 'STORAGE' | 'API';
    method?: string;
    url?: string;
    target?: string;
    message?: string;
    payload?: any;
  }): void;
}

import {
  normalizeAssignmentMetadata,
  validateStudentSubmissionLinks,
} from '../../domains/academic/lmsAssignmentUtils';

const COL_ROOMS = '__virtual_lms_rooms';
const COL_MATERIALS = '__virtual_lms_materials';
const COL_ASSIGNMENTS = '__virtual_lms_assignments';
const COL_SUBMISSIONS = '__virtual_lms_submissions';
const COL_PROGRESS = '__virtual_lms_progress';
const COL_BOOKS = '__virtual_lms_books';

function norm(v: unknown): string {
  return String(v || '').trim().toLowerCase();
}

function safeKey(v: unknown): string {
  return norm(v).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'x';
}

function jsonResponse(payload: any, status = 200): Response {
  return new Response(JSON.stringify({ ...payload, virtualMode: true }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function getTeacherNameFromUsers(tables: Record<string, Record<string, any>>, teacherId: string, fallback = 'Guru'): string {
  const users = tables['users'] || {};
  if (users[teacherId]) {
    return users[teacherId].name || users[teacherId].displayName || fallback;
  }
  for (const [docId, u] of Object.entries(users)) {
    if (u && (u.uid === teacherId || u.id === teacherId || docId === teacherId)) {
      return u.name || u.displayName || fallback;
    }
  }
  return fallback;
}

function getClassStudentsFromTables(
  tables: Record<string, Record<string, any>>,
  tenantId: string,
  className: string
): { uid: string; name: string; nisn: string; email: string }[] {
  const target = norm(className);
  if (!target) return [];
  const users = tables['users'] || {};
  const list: { uid: string; name: string; nisn: string; email: string }[] = [];
  for (const [docId, u] of Object.entries(users)) {
    if (!u) continue;
    const tenantOk = !u.tenantId || !tenantId || tenantId === 'default' || u.tenantId === tenantId;
    const status = norm(u.status);
    if (
      tenantOk &&
      u.role === 'student' &&
      status !== 'suspended' &&
      status !== 'graduated' &&
      norm(u.className) === target
    ) {
      list.push({
        uid: String(u.uid || docId),
        name: String(u.name || u.displayName || 'Siswa'),
        nisn: String(u.nisn || u.nis || ''),
        email: String(u.email || ''),
      });
    }
  }
  return list.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Collects official (teacherId, className, subject) assignments from sandbox `schedules` and `curriculum_data`.
 */
function collectAllSandboxAssignments(
  tables: Record<string, Record<string, any>>,
  tenantId: string
): { teacherId: string; teacherName: string; className: string; subject: string }[] {
  const map = new Map<string, { teacherId: string; teacherName: string; className: string; subject: string }>();

  const schedules = Object.values(tables['schedules'] || {});
  for (const s of schedules) {
    if (!s || !s.teacherId || !s.className || !s.subject) continue;
    const tenantOk = !s.tenantId || !tenantId || tenantId === 'default' || s.tenantId === tenantId;
    if (!tenantOk) continue;
    const tId = String(s.teacherId).trim();
    const cls = String(s.className).trim();
    const subj = String(s.subject).trim();
    const key = `${tId}::${norm(cls)}::${norm(subj)}`;
    map.set(key, {
      teacherId: tId,
      teacherName: s.teacherName || getTeacherNameFromUsers(tables, tId),
      className: cls,
      subject: subj,
    });
  }

  const currDocs = Object.entries(tables['curriculum_data'] || {});
  for (const [docId, d] of currDocs) {
    if (docId.startsWith('academic_calendar') || !d || !Array.isArray(d.teachingLoads)) continue;
    const tenantOk = !d.tenantId || !tenantId || tenantId === 'default' || d.tenantId === tenantId;
    if (!tenantOk) continue;
    for (const l of d.teachingLoads) {
      if (!l || !l.teacherId || !l.className || !l.subject) continue;
      const tId = String(l.teacherId).trim();
      const cls = String(l.className).trim();
      const subj = String(l.subject).trim();
      const key = `${tId}::${norm(cls)}::${norm(subj)}`;
      if (!map.has(key)) {
        map.set(key, {
          teacherId: tId,
          teacherName: l.teacherName || getTeacherNameFromUsers(tables, tId),
          className: cls,
          subject: subj,
        });
      }
    }
  }

  return Array.from(map.values());
}

async function ensureSandboxRoomsProvisioned(host: VirtualLmsHost, tenantId: string): Promise<any[]> {
  const tables = host.getTables();
  const assignments = collectAllSandboxAssignments(tables, tenantId);
  const existingRooms = tables[COL_ROOMS] || {};
  const now = Date.now();

  for (const a of assignments) {
    const roomId = `vroom_${safeKey(tenantId)}_${safeKey(a.teacherId)}_${safeKey(a.className)}_${safeKey(a.subject)}`;
    if (!existingRooms[roomId]) {
      await host.setDoc(COL_ROOMS, roomId, {
        id: roomId,
        tenantId,
        teacherId: a.teacherId,
        teacherName: a.teacherName,
        className: a.className,
        subject: a.subject,
        title: `${a.subject} — Kelas ${a.className}`,
        description: `Ruang Kelas Digital (Mode Virtual) mata pelajaran ${a.subject} untuk Kelas ${a.className}.`,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  return Object.values(host.getTables()[COL_ROOMS] || {}).filter(
    (r: any) => r && r.status !== 'archived' && (!r.tenantId || !tenantId || r.tenantId === tenantId)
  );
}

export async function handleVirtualLmsRequest(
  host: VirtualLmsHost,
  method: string,
  pathname: string,
  searchParams: URLSearchParams,
  body: any
): Promise<Response | null> {
  const actor = host.getEffectiveActor();
  // Only virtualize LMS when we have an effective actor in Virtual Mode
  if (!actor) return null;

  const tenantId =
    String(searchParams.get('tenantId') || body?.tenantId || host.getSnapshotTenantId() || 'default').trim() ||
    'default';

  const roles = new Set<string>([actor.role, ...(actor.additionalRoles || [])].filter(Boolean));
  const isAdminOrCurriculum =
    roles.has('super_admin') || roles.has('admin') || roles.has('curriculum') || roles.has('platform_admin');
  const isTeacher = isAdminOrCurriculum || roles.has('teacher');
  const isGraduated = norm(actor.status) === 'graduated';

  // 1. GET /api/lms/teacher/rooms
  if (method === 'GET' && pathname === '/api/lms/teacher/rooms') {
    if (!isTeacher) {
      return jsonResponse({ success: false, error: 'Akses ditolak (RBAC): Khusus Guru / Kurikulum.' }, 403);
    }
    const allRooms = await ensureSandboxRoomsProvisioned(host, tenantId);
    const tables = host.getTables();
    const assignments = collectAllSandboxAssignments(tables, tenantId).filter((a) => a.teacherId === actor.uid);
    const assignedKeys = new Set(assignments.map((a) => `${norm(a.className)}::${norm(a.subject)}`));

    const teacherRooms = allRooms
      .filter((r: any) => r.teacherId === actor.uid && assignedKeys.has(`${norm(r.className)}::${norm(r.subject)}`))
      .sort((a: any, b: any) => String(a.className).localeCompare(String(b.className)) || String(a.subject).localeCompare(String(b.subject)));

    const materials = Object.values(tables[COL_MATERIALS] || {});
    const assList = Object.values(tables[COL_ASSIGNMENTS] || {});
    const subs = Object.values(tables[COL_SUBMISSIONS] || {});

    const enriched = teacherRooms.map((r: any) => {
      const students = getClassStudentsFromTables(tables, tenantId, r.className);
      return {
        id: r.id,
        tenantId: r.tenantId,
        teacherId: r.teacherId,
        teacherName: r.teacherName,
        className: r.className,
        subject: r.subject,
        title: r.title,
        description: r.description,
        studentCount: students.length,
        materialCount: materials.filter((m: any) => m?.roomId === r.id).length,
        assignmentCount: assList.filter((a: any) => a?.roomId === r.id).length,
        pendingGradingCount: subs.filter((s: any) => s?.roomId === r.id && s?.status === 'submitted').length,
      };
    });

    return jsonResponse({ success: true, rooms: enriched, assignmentCount: assignments.length });
  }

  // 2. GET /api/lms/student/overview
  if (method === 'GET' && pathname === '/api/lms/student/overview') {
    if (isGraduated && !isAdminOrCurriculum) {
      return jsonResponse(
        {
          success: false,
          code: 'ALUMNI_RESTRICTED',
          error: 'Akun Alumni tidak memiliki akses ke kelas aktif. Gunakan menu Rak Buku Alumni.',
        },
        403
      );
    }
    const overrideCls = String(searchParams.get('className') || '').trim();
    const effectiveClass = isAdminOrCurriculum && overrideCls ? overrideCls : actor.className;
    if (!effectiveClass) {
      return jsonResponse({ success: true, className: '', rooms: [], upcomingAssignments: [], recentMaterials: [] });
    }

    const allRooms = await ensureSandboxRoomsProvisioned(host, tenantId);
    const tables = host.getTables();
    const classRooms = allRooms
      .filter((r: any) => norm(r.className) === norm(effectiveClass))
      .sort((a: any, b: any) => String(a.subject).localeCompare(String(b.subject)));

    const roomIds = new Set(classRooms.map((r: any) => r.id));
    const materials = Object.values(tables[COL_MATERIALS] || {}).filter((m: any) => m && roomIds.has(m.roomId));
    const assignments = Object.values(tables[COL_ASSIGNMENTS] || {}).filter((a: any) => a && roomIds.has(a.roomId));
    const mySubs = Object.values(tables[COL_SUBMISSIONS] || {}).filter(
      (s: any) => s && roomIds.has(s.roomId) && s.studentId === actor.uid
    );
    const myProg = Object.values(tables[COL_PROGRESS] || {}).filter(
      (p: any) => p && roomIds.has(p.roomId) && p.studentId === actor.uid
    );

    const readSet = new Set(myProg.map((p: any) => p.materialId));
    const subByAss = new Map<string, any>();
    mySubs.forEach((s: any) => subByAss.set(s.assignmentId, s));

    const roomsSummary = classRooms.map((r: any) => {
      const rMats = materials.filter((m: any) => m.roomId === r.id);
      const rAss = assignments.filter((a: any) => a.roomId === r.id);
      const pendingCount = rAss.filter((a: any) => !subByAss.has(a.id)).length;
      return {
        id: r.id,
        className: r.className,
        subject: r.subject,
        title: r.title,
        teacherName: r.teacherName,
        materialCount: rMats.length,
        unreadMaterialCount: rMats.filter((m: any) => !readSet.has(m.id)).length,
        assignmentCount: rAss.length,
        pendingAssignmentCount: pendingCount,
      };
    });

    const upcomingAssignments = assignments
      .map((a: any) => {
        const room = classRooms.find((r: any) => r.id === a.roomId);
        const sub = subByAss.get(a.id);
        return {
          id: a.id,
          roomId: a.roomId,
          subject: room?.subject || a.subject,
          title: a.title,
          assignmentType: a.assignmentType,
          dueDate: a.dueDate || null,
          maxScore: a.maxScore || 100,
          submissionStatus: sub ? sub.status : 'pending',
          finalScore: sub?.finalScore ?? null,
        };
      })
      .sort((a, b) => (a.dueDate || Number.MAX_SAFE_INTEGER) - (b.dueDate || Number.MAX_SAFE_INTEGER));

    const recentMaterials = materials
      .sort((a: any, b: any) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
      .slice(0, 8)
      .map((m: any) => {
        const room = classRooms.find((r: any) => r.id === m.roomId);
        return {
          id: m.id,
          roomId: m.roomId,
          subject: room?.subject || '',
          title: m.title,
          pertemuan: m.pertemuan || '',
          isRead: readSet.has(m.id),
          createdAt: m.createdAt,
        };
      });

    return jsonResponse({
      success: true,
      className: effectiveClass,
      rooms: roomsSummary,
      upcomingAssignments,
      recentMaterials,
    });
  }

  // 3. GET /api/lms/parent/child-summary
  if (method === 'GET' && pathname === '/api/lms/parent/child-summary') {
    const studentId = String(searchParams.get('studentId') || '').trim();
    if (!studentId) {
      return jsonResponse({
        success: true,
        totalAssignments: 0,
        submittedCount: 0,
        pendingCount: 0,
        gradedAverage: null,
        upcomingAssignments: [],
        recentGrades: [],
      });
    }
    await ensureSandboxRoomsProvisioned(host, tenantId);
    const tables = host.getTables();
    const users = tables['users'] || {};
    let studentDoc: any = users[studentId];
    if (!studentDoc) {
      studentDoc = Object.values(users).find((u: any) => u && (u.uid === studentId || u.id === studentId));
    }
    const studentCls = String(studentDoc?.className || '');
    const classRooms = Object.values(tables[COL_ROOMS] || {}).filter(
      (r: any) => r && norm(r.className) === norm(studentCls)
    );
    const roomIds = new Set(classRooms.map((r: any) => r.id));
    const assList = Object.values(tables[COL_ASSIGNMENTS] || {}).filter((a: any) => a && roomIds.has(a.roomId));
    const studentSubs = Object.values(tables[COL_SUBMISSIONS] || {}).filter(
      (s: any) => s && roomIds.has(s.roomId) && s.studentId === studentId
    );
    const subMap = new Map<string, any>();
    studentSubs.forEach((s: any) => subMap.set(s.assignmentId, s));

    const graded = studentSubs.filter((s: any) => s.status === 'graded' && s.finalScore != null);
    const gradedAverage =
      graded.length > 0
        ? Math.round(
            graded.reduce((acc: number, s: any) => acc + (Number(s.finalScore) / Math.max(1, Number(s.maxScore || 100))) * 100, 0) /
              graded.length
          )
        : null;

    const upcomingAssignments = assList
      .filter((a: any) => !subMap.has(a.id))
      .map((a: any) => ({
        id: a.id,
        title: a.title,
        subject: a.subject,
        dueDate: a.dueDate || null,
      }))
      .slice(0, 5);

    const recentGrades = graded
      .sort((a: any, b: any) => Number(b.gradedAt || 0) - Number(a.gradedAt || 0))
      .slice(0, 5)
      .map((s: any) => {
        const ass = assList.find((a: any) => a.id === s.assignmentId);
        return {
          id: s.id,
          title: ass?.title || 'Tugas LMS',
          subject: ass?.subject || '',
          finalScore: Number(s.finalScore),
          maxScore: Number(s.maxScore || 100),
          teacherFeedback: s.teacherFeedback || '',
          gradedAt: s.gradedAt || null,
        };
      });

    return jsonResponse({
      success: true,
      totalAssignments: assList.length,
      submittedCount: studentSubs.length,
      pendingCount: Math.max(0, assList.length - studentSubs.length),
      gradedAverage,
      upcomingAssignments,
      recentGrades,
    });
  }

  // 4. GET /api/lms/rooms/:roomId/detail
  const roomDetailMatch = pathname.match(/^\/api\/lms\/rooms\/([^/]+)\/detail$/);
  if (method === 'GET' && roomDetailMatch) {
    const roomId = decodeURIComponent(roomDetailMatch[1]);
    await ensureSandboxRoomsProvisioned(host, tenantId);
    const tables = host.getTables();
    const room = tables[COL_ROOMS]?.[roomId];
    if (!room) {
      return jsonResponse({ success: false, error: 'Ruang kelas virtual tidak ditemukan.' }, 404);
    }

    const viewAs = searchParams.get('viewAs');
    const isRoomTeacher = isTeacher && (room.teacherId === actor.uid || isAdminOrCurriculum) && viewAs !== 'student';
    const materials = Object.values(tables[COL_MATERIALS] || {})
      .filter((m: any) => m?.roomId === roomId)
      .sort((a: any, b: any) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
    const assignments = Object.values(tables[COL_ASSIGNMENTS] || {})
      .filter((a: any) => a?.roomId === roomId)
      .sort((a: any, b: any) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
    const subs = Object.values(tables[COL_SUBMISSIONS] || {}).filter((s: any) => s?.roomId === roomId);
    const progs = Object.values(tables[COL_PROGRESS] || {}).filter((p: any) => p?.roomId === roomId);

    if (isRoomTeacher) {
      const students = getClassStudentsFromTables(tables, tenantId, room.className);
      const roster = students.map((st) => {
        const stSubs = subs.filter((s: any) => s.studentId === st.uid);
        const gradedSubs = stSubs.filter((s: any) => s.status === 'graded' && s.finalScore != null);
        const avg =
          gradedSubs.length > 0
            ? Math.round(
                gradedSubs.reduce(
                  (acc: number, s: any) => acc + (Number(s.finalScore) / Math.max(1, Number(s.maxScore || 100))) * 100,
                  0
                ) / gradedSubs.length
              )
            : null;
        return {
          ...st,
          materialsRead: progs.filter((p: any) => p.studentId === st.uid).length,
          totalMaterials: materials.length,
          assignmentsSubmitted: stSubs.length,
          totalAssignments: assignments.length,
          averageScore: avg,
        };
      });

      return jsonResponse({
        success: true,
        roleView: 'teacher',
        room: {
          id: room.id,
          className: room.className,
          subject: room.subject,
          title: room.title,
          description: room.description,
          teacherName: room.teacherName,
        },
        materials: materials.map((m: any) => ({
          id: m.id,
          sourceType: m.sourceType,
          sourceRefId: m.sourceRefId || null,
          title: m.title,
          description: m.description || '',
          fileUrl: m.fileUrl || '',
          pertemuan: m.pertemuan || '',
          readCount: progs.filter((p: any) => p.materialId === m.id).length,
          createdAt: m.createdAt,
        })),
        assignments: assignments.map((a: any) => {
          const aSubs = subs.filter((s: any) => s.assignmentId === a.id);
          return {
            id: a.id,
            title: a.title,
            description: a.description || '',
            assignmentType: a.assignmentType,
            metadata: a.metadata || {},
            dueDate: a.dueDate || null,
            maxScore: a.maxScore || 100,
            questionCount: Array.isArray(a.questions) ? a.questions.length : 0,
            submittedCount: aSubs.length,
            gradedCount: aSubs.filter((s: any) => s.status === 'graded').length,
            syncedAssessmentId: a.syncedAssessmentId || null,
            createdAt: a.createdAt,
          };
        }),
        roster,
      });
    }

    // Student view
    const readSet = new Set(progs.filter((p: any) => p.studentId === actor.uid).map((p: any) => p.materialId));
    const subMap = new Map<string, any>();
    subs.filter((s: any) => s.studentId === actor.uid).forEach((s: any) => subMap.set(s.assignmentId, s));

    return jsonResponse({
      success: true,
      roleView: 'student',
      room: {
        id: room.id,
        className: room.className,
        subject: room.subject,
        title: room.title,
        description: room.description,
        teacherName: room.teacherName,
      },
      materials: materials.map((m: any) => ({
        id: m.id,
        sourceType: m.sourceType,
        sourceRefId: m.sourceRefId || null,
        title: m.title,
        description: m.description || '',
        fileUrl: m.fileUrl || '',
        pertemuan: m.pertemuan || '',
        isRead: readSet.has(m.id),
        createdAt: m.createdAt,
      })),
      assignments: assignments.map((a: any) => {
        const sub = subMap.get(a.id);
        return {
          id: a.id,
          title: a.title,
          description: a.description || '',
          assignmentType: a.assignmentType,
          metadata: a.metadata || {},
          dueDate: a.dueDate || null,
          maxScore: a.maxScore || 100,
          questionCount: Array.isArray(a.questions) ? a.questions.length : 0,
          mySubmission: sub
            ? {
                id: sub.id,
                status: sub.status,
                finalScore: sub.finalScore ?? null,
                autoScore: sub.autoScore || 0,
                teacherFeedback: sub.teacherFeedback || '',
                submittedAt: sub.submittedAt,
              }
            : null,
          createdAt: a.createdAt,
        };
      }),
    });
  }

  // 5. POST /api/lms/rooms/:roomId/materials
  const postMatMatch = pathname.match(/^\/api\/lms\/rooms\/([^/]+)\/materials$/);
  if (method === 'POST' && postMatMatch) {
    const roomId = decodeURIComponent(postMatMatch[1]);
    const room = host.getTables()[COL_ROOMS]?.[roomId];
    if (!room) return jsonResponse({ success: false, error: 'Ruang kelas tidak ditemukan.' }, 404);
    const id = `vmat_${Date.now()}`;
    const docData = {
      id,
      tenantId,
      roomId,
      className: room.className,
      subject: room.subject,
      teacherId: actor.uid,
      sourceType: body?.sourceType || 'link',
      sourceRefId: body?.sourceRefId || null,
      title: String(body?.title || 'Materi').trim(),
      description: String(body?.description || '').trim(),
      fileUrl: String(body?.fileUrl || '').trim(),
      pertemuan: String(body?.pertemuan || '').trim(),
      createdAt: Date.now(),
    };
    await host.setDoc(COL_MATERIALS, id, docData);
    return jsonResponse({ success: true, id, material: docData });
  }

  // 6. DELETE /api/lms/materials/:id
  const delMatMatch = pathname.match(/^\/api\/lms\/materials\/([^/]+)$/);
  if (method === 'DELETE' && delMatMatch) {
    const matId = decodeURIComponent(delMatMatch[1]);
    await host.deleteDoc(COL_MATERIALS, matId);
    return jsonResponse({ success: true });
  }

  // 7. POST /api/lms/materials/:id/progress
  const progMatMatch = pathname.match(/^\/api\/lms\/materials\/([^/]+)\/progress$/);
  if (method === 'POST' && progMatMatch) {
    const matId = decodeURIComponent(progMatMatch[1]);
    const mat = host.getTables()[COL_MATERIALS]?.[matId];
    if (mat) {
      const progId = `vprog_${matId}_${safeKey(actor.uid)}`;
      await host.setDoc(COL_PROGRESS, progId, {
        id: progId,
        tenantId,
        roomId: mat.roomId,
        materialId: matId,
        studentId: actor.uid,
        readAt: Date.now(),
      });
    }
    return jsonResponse({ success: true });
  }

  // 8. POST /api/lms/rooms/:roomId/assignments
  const postAssMatch = pathname.match(/^\/api\/lms\/rooms\/([^/]+)\/assignments$/);
  if (method === 'POST' && postAssMatch) {
    const roomId = decodeURIComponent(postAssMatch[1]);
    const room = host.getTables()[COL_ROOMS]?.[roomId];
    if (!room) return jsonResponse({ success: false, error: 'Ruang kelas tidak ditemukan.' }, 404);
    const id = `vass_${Date.now()}`;
    const rawQs = Array.isArray(body?.questions) ? body.questions : [];
    const questions = rawQs.map((q: any, idx: number) => ({
      id: `vq_${id}_${idx}`,
      orderIndex: idx,
      questionType: q.questionType || 'multiple_choice',
      prompt: String(q.prompt || '').trim(),
      options: Array.isArray(q.options) ? q.options.map((o: any) => String(o)) : [],
      correctAnswer: String(q.correctAnswer || '').trim(),
      points: Number(q.points || 10),
    }));
    const normalizedMeta = normalizeAssignmentMetadata(body?.metadata);
    const rubricSum =
      Array.isArray(normalizedMeta.rubricCriteria) && normalizedMeta.rubricCriteria.length > 0
        ? normalizedMeta.rubricCriteria.reduce((acc, c) => acc + Math.max(1, Number(c.maxPoints || 0)), 0)
        : 0;
    const computedMax =
      questions.length > 0
        ? questions.reduce((acc: number, q: any) => acc + Math.max(1, Number(q.points || 10)), 0)
        : rubricSum > 0
          ? rubricSum
          : Number(body?.maxScore || 100);
    const assDoc = {
      id,
      tenantId,
      roomId,
      className: room.className,
      subject: room.subject,
      teacherId: room.teacherId,
      title: String(body?.title || 'Tugas').trim(),
      description: String(body?.description || '').trim(),
      assignmentType: body?.assignmentType || 'quiz',
      metadata: normalizedMeta,
      dueDate: body?.dueDate || null,
      maxScore: computedMax,
      questions,
      syncedAssessmentId: null,
      createdAt: Date.now(),
    };
    await host.setDoc(COL_ASSIGNMENTS, id, assDoc);
    return jsonResponse({ success: true, id, assignment: assDoc });
  }

  // 8B. POST /api/lms/piket/publish-handover-task (Mode Virtual Piket -> Student LMS)
  if (method === 'POST' && pathname === '/api/lms/piket/publish-handover-task') {
    if (!isTeacher) {
      return jsonResponse({ success: false, error: 'Akses ditolak (RBAC): Khusus Guru / Petugas Piket.' }, 403);
    }
    const cleanClass = String(body?.className || '').trim();
    const cleanSubject = String(body?.subject || '').trim();
    const cleanInstructions = String(body?.taskInstructions || '').trim();
    if (!cleanClass || !cleanSubject || !cleanInstructions) {
      return jsonResponse({ success: false, error: 'Kelas, mata pelajaran, dan instruksi tugas wajib diisi.' }, 400);
    }

    const allRooms = await ensureSandboxRoomsProvisioned(host, tenantId);
    const tables = host.getTables();
    const ownerTeacherId = String(body?.absentTeacherId || '').trim() || actor.uid;
    const ownerTeacherName =
      String(body?.absentTeacherName || '').trim() || getTeacherNameFromUsers(tables, ownerTeacherId, actor.name);

    let room: any = allRooms.find(
      (r: any) =>
        norm(r.className) === norm(cleanClass) &&
        norm(r.subject) === norm(cleanSubject) &&
        r.teacherId === ownerTeacherId
    );
    if (!room) {
      room = allRooms.find((r: any) => norm(r.className) === norm(cleanClass) && norm(r.subject) === norm(cleanSubject));
    }
    const now = Date.now();
    if (!room) {
      const roomId = `vroom_${safeKey(tenantId)}_${safeKey(ownerTeacherId)}_${safeKey(cleanClass)}_${safeKey(cleanSubject)}`;
      room = {
        id: roomId,
        tenantId,
        teacherId: ownerTeacherId,
        teacherName: ownerTeacherName,
        className: cleanClass,
        subject: cleanSubject,
        title: `${cleanSubject} — Kelas ${cleanClass}`,
        description: `Ruang Kelas Digital (Mode Virtual) mata pelajaran ${cleanSubject} untuk Kelas ${cleanClass}.`,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      };
      await host.setDoc(COL_ROOMS, roomId, room);
    }

    const cleanDate = String(body?.date || new Date().toISOString().split('T')[0]).trim();
    const cleanAttachUrl = String(body?.attachmentUrl || '').trim();
    const cleanAttachTitle = String(body?.attachmentTitle || 'Lampiran Tugas Piket').trim();
    const descParts = [cleanInstructions];
    if (String(body?.notes || '').trim()) descParts.push(`Catatan Piket: ${String(body.notes).trim()}`);
    if (cleanAttachUrl) descParts.push(`Lampiran (${cleanAttachTitle}): ${cleanAttachUrl}`);
    descParts.push(`Dibagikan melalui Guru Piket (${actor.name}) mewakili ${ownerTeacherName}.`);

    const assId = `vass_${now}`;
    const assDoc = {
      id: assId,
      tenantId,
      roomId: room.id,
      className: room.className,
      subject: room.subject,
      teacherId: room.teacherId,
      title: `[Tugas Piket] ${cleanSubject} (${cleanDate})`,
      description: descParts.join('\n\n'),
      assignmentType: 'task',
      dueDate: body?.dueDate || null,
      maxScore: 100,
      questions: [],
      syncedAssessmentId: null,
      createdAt: now,
    };
    await host.setDoc(COL_ASSIGNMENTS, assId, assDoc);

    if (cleanAttachUrl) {
      const matId = `vmat_${now}`;
      await host.setDoc(COL_MATERIALS, matId, {
        id: matId,
        tenantId,
        roomId: room.id,
        className: room.className,
        subject: room.subject,
        teacherId: room.teacherId,
        sourceType: 'link',
        sourceRefId: body?.absenceId || null,
        title: `[Lampiran Piket] ${cleanAttachTitle}`,
        description: `Lampiran tugas titipan ${ownerTeacherName} (${cleanDate}) dibagikan oleh Guru Piket ${actor.name}.`,
        fileUrl: cleanAttachUrl,
        pertemuan: '',
        createdAt: now,
      });
    }

    return jsonResponse({
      success: true,
      id: assId,
      roomId: room.id,
      roomTitle: room.title,
      ownerTeacherName: room.teacherName,
    });
  }

  // 9. GET or DELETE /api/lms/assignments/:assignmentId
  const singleAssMatch = pathname.match(/^\/api\/lms\/assignments\/([^/]+)$/);
  if (singleAssMatch) {
    const assId = decodeURIComponent(singleAssMatch[1]);
    const tables = host.getTables();
    const ass = tables[COL_ASSIGNMENTS]?.[assId];
    if (!ass) return jsonResponse({ success: false, error: 'Tugas virtual tidak ditemukan.' }, 404);

    if (method === 'DELETE') {
      await host.deleteDoc(COL_ASSIGNMENTS, assId);
      return jsonResponse({ success: true });
    }

    if (method === 'GET') {
      const viewAs = searchParams.get('viewAs');
      const isOwner = isTeacher && (ass.teacherId === actor.uid || isAdminOrCurriculum) && viewAs !== 'student';
      const subId = `vsub_${assId}_${safeKey(actor.uid)}`;
      const mySub = tables[COL_SUBMISSIONS]?.[subId] || null;
      const revealKey = isOwner || (mySub && mySub.status === 'graded');
      const questions = (ass.questions || []).map((q: any) => ({
        id: q.id,
        orderIndex: q.orderIndex,
        questionType: q.questionType,
        prompt: q.prompt,
        options: q.options || [],
        points: Number(q.points || 10),
        ...(revealKey ? { correctAnswer: q.correctAnswer } : {}),
      }));

      return jsonResponse({
        success: true,
        assignment: {
          id: ass.id,
          roomId: ass.roomId,
          className: ass.className,
          subject: ass.subject,
          title: ass.title,
          description: ass.description,
          assignmentType: ass.assignmentType,
          metadata: ass.metadata || {},
          dueDate: ass.dueDate,
          maxScore: Number(ass.maxScore || 100),
          syncedAssessmentId: ass.syncedAssessmentId || null,
        },
        questions,
        mySubmission: mySub,
      });
    }
  }

  // 10. POST /api/lms/assignments/:assignmentId/submit
  const submitAssMatch = pathname.match(/^\/api\/lms\/assignments\/([^/]+)\/submit$/);
  if (method === 'POST' && submitAssMatch) {
    const assId = decodeURIComponent(submitAssMatch[1]);
    const ass = host.getTables()[COL_ASSIGNMENTS]?.[assId];
    if (!ass) return jsonResponse({ success: false, error: 'Tugas tidak ditemukan.' }, 404);

    const qs: any[] = Array.isArray(ass.questions) ? ass.questions : [];
    const linkCheck = validateStudentSubmissionLinks({
      assignmentType: String(ass.assignmentType || 'task'),
      metadata: ass.metadata || {},
      attachmentUrl: body?.attachmentUrl,
      videoLinkUrl: body?.submissionMetadata?.videoLinkUrl,
      textResponse: body?.textResponse,
      hasQuestions: qs.length > 0,
    });
    if (!linkCheck.ok) {
      return jsonResponse({ success: false, error: linkCheck.error }, 400);
    }

    const rawAns: any[] = Array.isArray(body?.answers) ? body.answers : [];
    const ansByQ = new Map<string, string>();
    rawAns.forEach((a) => {
      if (a?.questionId) ansByQ.set(String(a.questionId), String(a.answerText || ''));
    });

    let earnedTotal = 0;
    let totalPoints = 0;
    let hasEssay = ass.assignmentType === 'task' || ass.assignmentType === 'project';
    const evaluatedAnswers = qs.map((q) => {
      const pts = Number(q.points || 10);
      totalPoints += pts;
      const given = ansByQ.get(q.id) || '';
      if (q.questionType === 'essay') {
        hasEssay = true;
        return { questionId: q.id, answerText: given, isCorrect: null, earnedPoints: 0 };
      }
      const isCorrect = norm(given) !== '' && norm(given) === norm(q.correctAnswer);
      const earned = isCorrect ? pts : 0;
      earnedTotal += earned;
      return { questionId: q.id, answerText: given, isCorrect, earnedPoints: earned };
    });

    const maxScore = Number(ass.maxScore || 100);
    const autoScore = totalPoints > 0 ? Math.round((earnedTotal / totalPoints) * maxScore) : 0;
    const isAutoGraded = qs.length > 0 && !hasEssay;
    const status = isAutoGraded ? 'graded' : 'submitted';
    const finalScore = isAutoGraded ? autoScore : null;
    const now = Date.now();
    const subId = `vsub_${assId}_${safeKey(actor.uid)}`;

    const subDoc = {
      id: subId,
      tenantId,
      roomId: ass.roomId,
      assignmentId: assId,
      studentId: actor.uid,
      studentName: actor.name,
      textResponse: String(body?.textResponse || ''),
      attachmentUrl: String(body?.attachmentUrl || ''),
      metadata: body?.submissionMetadata && typeof body.submissionMetadata === 'object' ? body.submissionMetadata : {},
      autoScore,
      finalScore,
      maxScore,
      status,
      teacherFeedback: '',
      submittedAt: now,
      gradedAt: isAutoGraded ? now : null,
      answers: evaluatedAnswers,
    };

    await host.setDoc(COL_SUBMISSIONS, subId, subDoc);
    return jsonResponse({
      success: true,
      submissionId: subId,
      status,
      autoScore,
      finalScore,
      maxScore,
    });
  }

  // 11. GET /api/lms/assignments/:assignmentId/submissions
  const listSubsMatch = pathname.match(/^\/api\/lms\/assignments\/([^/]+)\/submissions$/);
  if (method === 'GET' && listSubsMatch) {
    const assId = decodeURIComponent(listSubsMatch[1]);
    const tables = host.getTables();
    const ass = tables[COL_ASSIGNMENTS]?.[assId];
    if (!ass) return jsonResponse({ success: false, error: 'Tugas tidak ditemukan.' }, 404);
    const subs = Object.values(tables[COL_SUBMISSIONS] || {})
      .filter((s: any) => s?.assignmentId === assId)
      .sort((a: any, b: any) => String(a.studentName || '').localeCompare(String(b.studentName || '')));
    return jsonResponse({
      success: true,
      assignment: {
        id: ass.id,
        title: ass.title,
        maxScore: ass.maxScore || 100,
        assignmentType: ass.assignmentType,
        metadata: ass.metadata || {},
      },
      questions: (ass.questions || []).map((q: any) => ({
        id: q.id,
        prompt: q.prompt,
        questionType: q.questionType,
        correctAnswer: q.correctAnswer,
        points: Number(q.points || 10),
      })),
      submissions: subs,
    });
  }

  // 12. POST /api/lms/submissions/:submissionId/grade
  const gradeSubMatch = pathname.match(/^\/api\/lms\/submissions\/([^/]+)\/grade$/);
  if (method === 'POST' && gradeSubMatch) {
    const subId = decodeURIComponent(gradeSubMatch[1]);
    const sub = host.getTables()[COL_SUBMISSIONS]?.[subId];
    if (!sub) return jsonResponse({ success: false, error: 'Pengumpulan tidak ditemukan.' }, 404);
    const maxS = Number(sub.maxScore || 100);
    const parsedScore = Math.max(0, Math.min(maxS, Number(body?.finalScore || 0)));
    const existingMeta = sub.metadata && typeof sub.metadata === 'object' ? { ...sub.metadata } : {};
    if (body?.rubricScores && typeof body.rubricScores === 'object') {
      existingMeta.rubricScores = body.rubricScores;
    }
    await host.setDoc(
      COL_SUBMISSIONS,
      subId,
      {
        finalScore: parsedScore,
        teacherFeedback: body?.teacherFeedback ? String(body.teacherFeedback).trim() : '',
        metadata: existingMeta,
        status: 'graded',
        gradedAt: Date.now(),
        gradedBy: actor.uid,
      },
      { merge: true }
    );
    return jsonResponse({ success: true, finalScore: parsedScore });
  }

  // 12B. POST /api/lms/submissions/:submissionId/promote-portfolio
  const promoteMatch = pathname.match(/^\/api\/lms\/submissions\/([^/]+)\/promote-portfolio$/);
  if (method === 'POST' && promoteMatch) {
    const subId = decodeURIComponent(promoteMatch[1]);
    const tables = host.getTables();
    const sub = tables[COL_SUBMISSIONS]?.[subId];
    if (!sub) return jsonResponse({ success: false, error: 'Pengumpulan tidak ditemukan.' }, 404);
    const ass = tables[COL_ASSIGNMENTS]?.[sub.assignmentId];
    const now = Date.now();
    const existingProfile = tables['student_talent_profiles']?.[sub.studentId] || {};
    const portfolios: any[] = Array.isArray(existingProfile.portfolios) ? existingProfile.portfolios : [];
    const pfId = `pf_lms_${subId}`;
    const newEntry = {
      id: pfId,
      title: `${ass?.title || 'Proyek LMS'} (${ass?.subject || ''})`,
      category: ass?.assignmentType === 'project' ? 'Proyek PjBL' : 'Karya Tugas LMS',
      level: 'Sekolah',
      year: String(new Date().getFullYear()),
      description:
        sub.metadata?.reflectionNote ||
        sub.teacherFeedback ||
        `Karya unggulan (Nilai: ${sub.finalScore ?? '-'}/${sub.maxScore || 100}).`,
      linkUrl: sub.attachmentUrl || sub.metadata?.videoLinkUrl || undefined,
      verifiedStatus: 'verified',
      verifiedBy: actor.name,
      verifiedAt: now,
    };
    await host.setDoc(
      'student_talent_profiles',
      sub.studentId,
      {
        id: sub.studentId,
        tenantId,
        studentId: sub.studentId,
        studentName: sub.studentName || existingProfile.studentName || 'Siswa',
        className: ass?.className || existingProfile.className || '',
        interestClusters: Array.isArray(existingProfile.interestClusters) ? existingProfile.interestClusters : [],
        strengthsNote: existingProfile.strengthsNote || '',
        preferredElectives: Array.isArray(existingProfile.preferredElectives) ? existingProfile.preferredElectives : [],
        careerGoal: existingProfile.careerGoal || 'Masih Eksplorasi Minat',
        careerDetail: existingProfile.careerDetail || '',
        portfolios: [newEntry, ...portfolios.filter((p) => p?.id !== pfId)],
        updatedAt: now,
      },
      { merge: true }
    );
    await host.setDoc(
      COL_SUBMISSIONS,
      subId,
      { metadata: { ...(sub.metadata || {}), promotedToPortfolio: true } },
      { merge: true }
    );
    return jsonResponse({ success: true, portfolioId: pfId, message: 'Mode Virtual: Karya berhasil ditambahkan ke Portofolio Terverifikasi siswa!' });
  }

  // 13. POST /api/lms/assignments/:assignmentId/sync-grades -> writes to virtual `academic_assessments` & `academic_grades`!
  const syncGradesMatch = pathname.match(/^\/api\/lms\/assignments\/([^/]+)\/sync-grades$/);
  if (method === 'POST' && syncGradesMatch) {
    const assId = decodeURIComponent(syncGradesMatch[1]);
    const tables = host.getTables();
    const ass = tables[COL_ASSIGNMENTS]?.[assId];
    if (!ass) return jsonResponse({ success: false, error: 'Tugas tidak ditemukan.' }, 404);
    const gradedSubs = Object.values(tables[COL_SUBMISSIONS] || {}).filter(
      (s: any) => s?.assignmentId === assId && s?.status === 'graded' && s?.finalScore != null
    );
    if (gradedSubs.length === 0) {
      return jsonResponse({ success: false, error: 'Belum ada pengumpulan siswa yang berstatus dinilai (graded).' }, 400);
    }

    const now = Date.now();
    const todayStr = new Date().toISOString().slice(0, 10);
    const assessmentId = ass.syncedAssessmentId || `lms_ass_${assId}`;
    const maxS = Math.max(1, Number(ass.maxScore || 100));

    const assMeta = ass.metadata || {};
    await host.setDoc('academic_assessments', assessmentId, {
      id: assessmentId,
      tenantId,
      teacherId: ass.teacherId,
      className: ass.className,
      subject: ass.subject,
      type: ass.assignmentType === 'project' ? 'Proyek (PjBL)' : 'Formatif',
      title: `[LMS] ${ass.title}`,
      date: todayStr,
      source: 'lms',
      lmsAssignmentId: assId,
      ...(assMeta.tpId ? { tpId: assMeta.tpId } : {}),
      ...(assMeta.tpText ? { tpText: assMeta.tpText } : {}),
      ...(assMeta.tpBab ? { tpBab: assMeta.tpBab } : {}),
      ...(assMeta.jpWeight ? { jpWeight: assMeta.jpWeight } : {}),
      createdAt: now,
      updatedAt: now,
    });

    for (const s of gradedSubs) {
      const scaled100 = Math.round((Number(s.finalScore) / maxS) * 100);
      const gradeDocId = `${assessmentId}_${s.studentId}`;
      await host.setDoc('academic_grades', gradeDocId, {
        id: gradeDocId,
        tenantId,
        assessmentId,
        studentId: s.studentId,
        studentName: s.studentName || 'Siswa',
        className: ass.className,
        subject: ass.subject,
        teacherId: ass.teacherId,
        score: scaled100,
        notes: s.teacherFeedback || `Nilai LMS (${s.finalScore}/${maxS})`,
        source: 'lms',
        updatedAt: now,
      });
    }

    await host.setDoc(COL_ASSIGNMENTS, assId, { syncedAssessmentId: assessmentId, updatedAt: now }, { merge: true });
    return jsonResponse({
      success: true,
      assessmentId,
      syncedCount: gradedSubs.length,
      message: `Mode Virtual: ${gradedSubs.length} nilai siswa berhasil disinkronkan ke tab Input Nilai Sandbox!`,
    });
  }

  // 14. Basic sandbox support for Interactive Books listing (/api/lms/books/mine, /api/lms/books/room/:id, /api/lms/books/alumni)
  if (method === 'GET' && pathname === '/api/lms/books/mine') {
    const books = Object.values(host.getTables()[COL_BOOKS] || {}).filter((b: any) => b?.teacherId === actor.uid);
    return jsonResponse({ success: true, books });
  }
  const roomBooksMatch = pathname.match(/^\/api\/lms\/books\/room\/([^/]+)$/);
  if (roomBooksMatch && method === 'GET') {
    const roomId = decodeURIComponent(roomBooksMatch[1]);
    const viewAs = searchParams.get('viewAs');
    const books = Object.values(host.getTables()[COL_BOOKS] || {}).filter(
      (b: any) => b?.roomId === roomId && (viewAs !== 'student' || b?.isPublished)
    );
    return jsonResponse({ success: true, books });
  }
  if (method === 'GET' && pathname === '/api/lms/books/alumni') {
    const books = Object.values(host.getTables()[COL_BOOKS] || {}).filter(
      (b: any) => b?.isPublished && Array.isArray(b?.entitledUserIds) && b.entitledUserIds.includes(actor.uid)
    );
    return jsonResponse({ success: true, books });
  }

  return null;
}
