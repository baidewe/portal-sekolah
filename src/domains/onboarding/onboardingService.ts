import { collection, doc, getDoc, getDocs, setDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import {
  academicYearService,
  academicSemesterService,
  periodLifecycleService,
  getCurriculumConfig,
  updateCurriculumConfig,
  getSchedules,
} from '../academic/services';
import { AcademicConfig, AcademicSemesterMaster, AcademicYear } from '../academic/types';
import { hasTimeStructureConfigured } from '../academic/curriculumConfigUtils';
import {
  resolveCurriculumDocsForReadiness,
  summarizeUsersForReadiness,
} from './readinessUtils';
import { getBillingEventsOrderByDateResult } from '../finance/services';
import { websiteService } from '../website/services/WebsiteService';
import { SecurityContext } from '../../foundation/security/types';
import {
  FoundationWizardPayload,
  OnboardingState,
  ReadinessItem,
  SchoolLevel,
  SchoolReadinessSnapshot,
} from './types';
import { SCHOOL_LEVEL_PRESETS } from './presets';

function resolveTenantKey(tenantId?: string | null): string {
  return tenantId && tenantId.trim() ? tenantId.trim() : 'default';
}

function parseDateToMs(dateStr: string, fallbackMs: number): number {
  if (!dateStr) return fallbackMs;
  const parsed = new Date(`${dateStr}T00:00:00`).getTime();
  return Number.isFinite(parsed) ? parsed : fallbackMs;
}

function inferSchoolLevel(schoolName: string, classes: string[]): SchoolLevel {
  const upper = (schoolName || '').toUpperCase();
  if (upper.includes('SMK') || upper.includes('MAK')) return 'SMK';
  if (upper.includes('SMP') || upper.includes('MTS')) return 'SMP';
  if (upper.includes('SD ') || upper.startsWith('SD') || upper.includes('MI ')) return 'SD';
  if (classes.some((c) => /^VII|^VIII|^IX/i.test(c))) return 'SMP';
  if (classes.some((c) => /^[1-6][A-Z\-\s]?$/i.test(c))) return 'SD';
  return 'SMA';
}

export class OnboardingService {
  async getOnboardingState(tenantId?: string | null): Promise<OnboardingState | null> {
    try {
      const tenantKey = resolveTenantKey(tenantId);
      const snap = await getDoc(doc(db, 'onboarding_states', tenantKey));
      if (!snap.exists()) return null;
      return { id: snap.id, ...snap.data() } as OnboardingState;
    } catch (error) {
      console.warn('[onboarding] Failed to load onboarding_states:', error);
      return null;
    }
  }

  async getSchoolReadiness(
    tenantId?: string | null,
    fallbackTenantName?: string | null,
    options?: { lightweight?: boolean },
  ): Promise<SchoolReadinessSnapshot> {
    const tenantKey = resolveTenantKey(tenantId);
    const isLightweight = Boolean(options?.lightweight);

    // Run in small batches (max 3 concurrent HTTP requests) and deduplicate collection scans
    // (`curriculum_data` once, `users` once, `academic_years` once) so cPanel shared hosting
    // never hits HTTP 508 Resource Limit Reached on initial dashboard load.
    // For non-management roles (teacher/student/parent), lightweight mode skips admin/billing/users
    // collections altogether — stricter RBAC & much lighter page load.
    const [onboardingState, globalSettingsSnap, tenantProfileRes] = isLightweight
      ? [null, null, null]
      : await Promise.all([
          this.getOnboardingState(tenantId),
          getDoc(doc(db, 'settings', 'global')).catch(() => null),
          tenantId ? websiteService.getTenantProfile(tenantId).catch(() => null) : Promise.resolve(null),
        ]);

    const [yearsRes, semestersRes, curriculumDocsSnap] = await Promise.all([
      academicYearService.getAll().catch(() => null),
      academicSemesterService.getAll().catch(() => null),
      getDocs(collection(db, 'curriculum_data')).catch(() => null),
    ]);

    const globalSettings: Record<string, any> =
      globalSettingsSnap && globalSettingsSnap.exists() ? globalSettingsSnap.data() : {};
    const tenantProfile =
      tenantProfileRes && tenantProfileRes.isSuccess ? tenantProfileRes.getValue() : null;

    const allYears: AcademicYear[] = yearsRes && yearsRes.isSuccess ? yearsRes.getValue() || [] : [];
    const allSemesters: AcademicSemesterMaster[] =
      semestersRes && semestersRes.isSuccess ? semestersRes.getValue() || [] : [];

    const activeYear = allYears.find((y) => y.state === 'ACTIVE' || y.isActive) || null;
    const planningYear =
      !activeYear ? allYears.find((y) => y.state === 'PLANNING') || null : null;

    const targetYearForSem = activeYear || planningYear;
    const activeSemester =
      allSemesters.find(
        (s) =>
          (s.state === 'ACTIVE' || s.isActive) &&
          (!activeYear?.id || s.academicYearId === activeYear.id),
      ) || null;
    const planningSemester =
      !activeSemester && targetYearForSem?.id
        ? allSemesters.find(
            (s) => s.state === 'PLANNING' && s.academicYearId === targetYearForSem.id,
          ) || null
        : null;

    const rawCurriculumDocs = curriculumDocsSnap
      ? curriculumDocsSnap.docs.map((d) => ({ id: d.id, data: (d.data() || {}) as Record<string, any> }))
      : [];
    const { curriculumConfig, calendarEvents } = resolveCurriculumDocsForReadiness(
      rawCurriculumDocs,
      activeYear?.id || null,
      tenantId,
    );

    const [usersSnap, schedulesRes] = isLightweight
      ? [null, await getSchedules(tenantId || undefined, activeYear?.id || undefined).catch(() => null)]
      : await Promise.all([
          getDocs(collection(db, 'users')).catch(() => null),
          getSchedules(tenantId || undefined, activeYear?.id || undefined).catch(() => null),
        ]);

    const [billingRes, templatesSnap] = isLightweight
      ? [null, null]
      : await Promise.all([
          getBillingEventsOrderByDateResult().catch(() => null),
          getDocs(collection(db, 'letter_templates')).catch(() => null),
        ]);

    const isPartialFetchError =
      !yearsRes ||
      !yearsRes.isSuccess ||
      !semestersRes ||
      !semestersRes.isSuccess ||
      !curriculumDocsSnap ||
      !schedulesRes ||
      !schedulesRes.isSuccess;

    const classes: string[] = Array.isArray(curriculumConfig?.classes)
      ? curriculumConfig!.classes.filter(Boolean)
      : [];
    const teachingLoads = Array.isArray(curriculumConfig?.teachingLoads)
      ? curriculumConfig!.teachingLoads
      : [];
    const schedulesCount =
      schedulesRes && schedulesRes.isSuccess ? (schedulesRes.getValue() || []).length : 0;
    const billingCount =
      billingRes && billingRes.isSuccess ? (billingRes.getValue() || []).length : 0;

    const rawUsers = usersSnap
      ? usersSnap.docs.map((d) => ({ id: d.id, ...(d.data() || {}) }))
      : [];
    const { teachersCount, studentsCount, placedStudentsCount, parentsCount } =
      summarizeUsersForReadiness(rawUsers, tenantId);
    const templatesCount = templatesSnap ? templatesSnap.size : 0;

    const resolvedSchoolName =
      tenantProfile?.schoolName ||
      globalSettings.schoolName ||
      fallbackTenantName ||
      '';
    const hasSchoolProfile =
      Boolean(resolvedSchoolName && resolvedSchoolName !== 'New School') &&
      Boolean(
        onboardingState?.completed ||
          tenantProfile?.address ||
          globalSettings.npsn ||
          onboardingState?.npsn ||
          globalSettings.schoolName ||
          tenantProfile?.schoolName,
      );

    const hasActivePeriod = Boolean(activeYear && activeSemester);
    const hasTimeStructure = hasTimeStructureConfigured(curriculumConfig);
    const hasClasses = classes.length > 0;
    const hasCalendar = calendarEvents.length > 0;
    const hasTeachingLoads = teachingLoads.length > 0;
    const hasSchedules = schedulesCount > 0;

    // Backward-compatible legacy auto-detection:
    // If an existing school already has an active academic year & semester AND real operational data,
    // treat foundation as ready automatically so existing deployments are never forced through the wizard.
    const isAutoDetectedLegacy =
      !onboardingState?.completed &&
      hasActivePeriod &&
      (hasClasses || teachersCount > 0 || studentsCount > 0 || hasSchedules);

    const isFoundationReady = Boolean(
      onboardingState?.completed ||
        isAutoDetectedLegacy ||
        (hasActivePeriod && hasClasses && hasTimeStructure),
    );

    const shouldShowWizard = !isFoundationReady && !onboardingState?.skippedAt;

    const inferredLevel: SchoolLevel =
      onboardingState?.schoolLevel ||
      (globalSettings.schoolLevel as SchoolLevel) ||
      inferSchoolLevel(resolvedSchoolName, classes);
    const preset = SCHOOL_LEVEL_PRESETS[inferredLevel];

    const items: ReadinessItem[] = [
      // Stage 1: Foundation (Super Admin / Admin)
      {
        id: 'school_profile',
        stage: 'foundation',
        stageLabel: 'Tahap 1 • Fondasi Sekolah',
        roles: ['super_admin', 'admin'],
        title: 'Identitas & Profil Sekolah',
        description: 'Nama resmi sekolah, jenjang, NPSN, alamat, kepala sekolah, dan logo untuk kop surat serta website.',
        completed: hasSchoolProfile,
        countLabel: resolvedSchoolName || 'Belum diisi',
        actionLabel: 'Atur Profil',
        targetRole: 'admin',
        targetTab: 'website',
        openWizardStep: 1,
      },
      {
        id: 'academic_period',
        stage: 'foundation',
        stageLabel: 'Tahap 1 • Fondasi Sekolah',
        roles: ['super_admin', 'admin'],
        title: 'Tahun Ajaran & Semester Aktif',
        description: 'Aktifkan Tahun Ajaran dan Semester berjalan agar seluruh modul (jadwal, nilai, keuangan) terikat ke periode yang benar.',
        completed: hasActivePeriod,
        countLabel: hasActivePeriod
          ? `TA ${activeYear?.name} (${activeSemester?.type})`
          : 'Belum aktif',
        actionLabel: 'Aktifkan Periode',
        targetRole: 'super_admin',
        targetTab: 'period',
        openWizardStep: 2,
      },
      {
        id: 'teachers_staff',
        stage: 'foundation',
        stageLabel: 'Tahap 1 • Fondasi Sekolah',
        roles: ['super_admin', 'admin'],
        title: 'Data Akun Guru & Staf',
        description: 'Tambahkan akun guru dan staf inti (Kurikulum, TU, Bendahara) agar pembagian tugas berjalan.',
        completed: teachersCount > 0,
        count: teachersCount,
        countLabel: `${teachersCount} guru terdaftar`,
        dependencyIds: ['academic_period'],
        actionLabel: 'Kelola Pengguna',
        targetRole: 'super_admin',
        targetTab: 'users',
      },

      // Stage 2: Academic / Curriculum
      {
        id: 'time_structure',
        stage: 'academic',
        stageLabel: 'Tahap 2 • Persiapan Akademik',
        roles: ['curriculum', 'super_admin', 'admin'],
        title: 'Struktur Hari & Jam Pelajaran',
        description: 'Atur hari belajar (5/6 hari), jam masuk, durasi per JP, dan waktu istirahat.',
        completed: hasTimeStructure,
        countLabel: hasTimeStructure
          ? `${curriculumConfig?.daysPerWeek || preset.daysPerWeek} hari • ${curriculumConfig?.periodsPerDay || preset.periodsPerDay} JP`
          : 'Belum diatur',
        dependencyIds: ['academic_period'],
        actionLabel: 'Atur Jam',
        targetRole: 'curriculum',
        targetTab: 'waktu',
        openWizardStep: 4,
      },
      {
        id: 'classes_master',
        stage: 'academic',
        stageLabel: 'Tahap 2 • Persiapan Akademik',
        roles: ['curriculum', 'super_admin', 'admin'],
        title: 'Daftar Kelas / Rombel',
        description: 'Siapkan daftar kelas aktif dan wali kelas sebagai dasar jadwal, absensi, dan tagihan.',
        completed: hasClasses,
        count: classes.length,
        countLabel: `${classes.length} kelas`,
        dependencyIds: ['academic_period'],
        actionLabel: 'Atur Kelas',
        targetRole: 'curriculum',
        targetTab: 'master',
        openWizardStep: 3,
      },
      {
        id: 'academic_calendar',
        stage: 'academic',
        stageLabel: 'Tahap 2 • Persiapan Akademik',
        roles: ['curriculum', 'super_admin'],
        title: 'Kalender Akademik (Ekstraksi AI)',
        description: 'Upload gambar kalender dinas dan ekstrak otomatis hari efektif, ujian, serta hari libur KBM.',
        completed: hasCalendar,
        count: calendarEvents.length,
        countLabel: `${calendarEvents.length} agenda`,
        dependencyIds: ['academic_period'],
        actionLabel: 'Upload Kalender',
        targetRole: 'curriculum',
        targetTab: 'kalender',
      },
      {
        id: 'students_master',
        stage: 'academic',
        stageLabel: 'Tahap 2 • Persiapan Akademik',
        roles: ['curriculum', 'tu', 'super_admin', 'admin'],
        title: 'Data Siswa & Penempatan Kelas',
        description: 'Import CSV/Excel siswa atau tambahkan data siswa ke masing-masing kelas aktif.',
        completed: studentsCount > 0,
        count: studentsCount,
        countLabel:
          studentsCount > 0 && placedStudentsCount > 0
            ? `${studentsCount} siswa (${placedStudentsCount} di kelas)`
            : `${studentsCount} siswa`,
        dependencyIds: ['classes_master'],
        actionLabel: 'Kelola Siswa',
        targetRole: 'curriculum',
        targetTab: 'siswa',
      },
      {
        id: 'teaching_loads',
        stage: 'academic',
        stageLabel: 'Tahap 2 • Persiapan Akademik',
        roles: ['curriculum', 'super_admin'],
        title: 'Beban Mengajar & Mapel Guru',
        description: 'Petakan mata pelajaran, guru pengampu, dan jumlah jam mengajar per kelas.',
        completed: hasTeachingLoads,
        count: teachingLoads.length,
        countLabel: `${teachingLoads.length} penugasan`,
        dependencyIds: ['classes_master', 'teachers_staff'],
        actionLabel: 'Atur Beban',
        targetRole: 'curriculum',
        targetTab: 'beban',
      },
      {
        id: 'schedule_generated',
        stage: 'academic',
        stageLabel: 'Tahap 2 • Persiapan Akademik',
        roles: ['curriculum', 'super_admin'],
        title: 'Generate & Publikasi Jadwal Pelajaran',
        description: 'Bangkitkan jadwal KBM otomatis agar guru, siswa, dan guru piket dapat melihat jadwal.',
        completed: hasSchedules,
        count: schedulesCount,
        countLabel: `${schedulesCount} slot jadwal`,
        dependencyIds: ['time_structure', 'classes_master', 'teaching_loads'],
        actionLabel: 'Buat Jadwal',
        targetRole: 'curriculum',
        targetTab: 'otomatisasi',
      },

      // Stage 3: Administration / TU
      {
        id: 'letter_templates',
        stage: 'admin_tu',
        stageLabel: 'Tahap 3 • Administrasi (TU)',
        roles: ['tu', 'super_admin', 'admin'],
        title: 'Template Surat Resmi Sekolah',
        description: 'Siapkan template surat (keterangan siswa, panggilan orang tua, dll.) dengan bantuan AI.',
        completed: templatesCount > 0,
        count: templatesCount,
        countLabel: `${templatesCount} template`,
        dependencyIds: ['school_profile'],
        actionLabel: 'Atur Template',
        targetRole: 'tu',
        targetTab: 'templates',
      },
      {
        id: 'parents_data',
        stage: 'admin_tu',
        stageLabel: 'Tahap 3 • Administrasi (TU)',
        roles: ['tu', 'super_admin'],
        title: 'Data Orang Tua / Wali Siswa',
        description: 'Hubungkan akun/kontak orang tua dengan siswa untuk akses portal wali & notifikasi.',
        completed: parentsCount > 0,
        count: parentsCount,
        countLabel: `${parentsCount} akun orang tua`,
        dependencyIds: ['students_master'],
        actionLabel: 'Kelola Ortu',
        targetRole: 'tu',
        targetTab: 'parents',
      },

      // Stage 4: Finance / Bendahara
      {
        id: 'finance_master_billing',
        stage: 'finance',
        stageLabel: 'Tahap 4 • Keuangan (Bendahara)',
        roles: ['bendahara', 'super_admin', 'admin'],
        title: 'Master Pos Tagihan (SPP & Biaya)',
        description: 'Buat daftar pos tagihan sekolah (SPP bulanan, kegiatan, dll.) untuk siswa aktif.',
        completed: billingCount > 0,
        count: billingCount,
        countLabel: `${billingCount} pos tagihan`,
        dependencyIds: ['academic_period', 'classes_master'],
        actionLabel: 'Atur Tagihan',
        targetRole: 'bendahara',
        targetTab: 'master',
      },
    ];

    const completedCount = items.filter((item) => item.completed).length;
    const totalCount = items.length;
    const completionPercent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

    return {
      tenantKey,
      isFoundationReady,
      isAutoDetectedLegacy,
      shouldShowWizard,
      completionPercent,
      completedCount,
      totalCount,
      items,
      existingData: {
        schoolName: resolvedSchoolName,
        schoolLevel: inferredLevel,
        npsn: onboardingState?.npsn || globalSettings.npsn || '',
        headmasterName: onboardingState?.headmasterName || globalSettings.headmasterName || '',
        address: tenantProfile?.address || onboardingState?.address || globalSettings.address || '',
        logoUrl: tenantProfile?.logoUrl || globalSettings.schoolLogo || '',
        activeYear,
        activeSemester,
        planningYear,
        planningSemester,
        classes: classes.length > 0 ? classes : preset.defaultClasses,
        daysPerWeek: curriculumConfig?.daysPerWeek || preset.daysPerWeek,
        periodsPerDay: curriculumConfig?.periodsPerDay || preset.periodsPerDay,
        startTime: curriculumConfig?.startTime || preset.startTime,
        periodDuration: curriculumConfig?.periodDuration || preset.periodDuration,
        breakDuration: curriculumConfig?.breakDuration || preset.breakDuration,
        break1AfterPeriod: curriculumConfig?.break1AfterPeriod || preset.break1AfterPeriod,
        break2AfterPeriod: curriculumConfig?.break2AfterPeriod || preset.break2AfterPeriod,
        hasExistingCurriculumConfig: Boolean(curriculumConfig),
      },
      onboardingState,
      summary: {
        hasActivePeriod,
        hasClasses,
        hasSchedules,
        hasCalendar,
        teachersCount,
        studentsCount,
        isPartialFetchError,
      },
    };
  }

  async saveFoundationWizard(
    payload: FoundationWizardPayload,
    userId: string,
    tenantId?: string | null,
    securityContext?: SecurityContext | null,
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const tenantKey = resolveTenantKey(tenantId);
      const now = Date.now();

      // 1. Save School Profile (non-destructive merge into TenantPublicProfile + settings/global)
      if (tenantId && securityContext) {
        await websiteService
          .updateTenantProfile(securityContext, {
            schoolName: payload.schoolName.trim(),
            officialName: payload.schoolName.trim(),
            shortName: payload.schoolName.trim(),
            address: payload.address.trim(),
            ...(payload.logoUrl.trim() ? { logoUrl: payload.logoUrl.trim() } : {}),
          })
          .catch((e) => console.warn('[onboarding] websiteService update skipped:', e));
      }

      await setDoc(
        doc(db, 'settings', 'global'),
        {
          schoolName: payload.schoolName.trim(),
          ...(payload.logoUrl.trim() ? { schoolLogo: payload.logoUrl.trim() } : {}),
          schoolLevel: payload.schoolLevel,
          npsn: payload.npsn.trim(),
          headmasterName: payload.headmasterName.trim(),
          address: payload.address.trim(),
          academicYear: payload.academicYearName.trim(),
          semester: payload.semesterType === 'GANJIL' ? 'Ganjil' : 'Genap',
          updatedAt: now,
        },
        { merge: true },
      );

      // 2. Ensure & Activate Academic Year FIRST (prevents curriculum config falling back to 'master')
      const yearStartMs = parseDateToMs(payload.academicYearStart, now);
      const yearEndMs = parseDateToMs(
        payload.academicYearEnd,
        now + 365 * 24 * 60 * 60 * 1000,
      );
      if (yearStartMs >= yearEndMs) {
        return { success: false, error: 'Tanggal mulai Tahun Ajaran harus lebih awal dari tanggal selesai.' };
      }

      const yearsRes = await academicYearService.getAll();
      const allYears = yearsRes.isSuccess ? yearsRes.getValue() || [] : [];
      let activeYear = allYears.find((y) => y.state === 'ACTIVE' || y.isActive) || null;

      if (!activeYear) {
        const planningYear = allYears.find((y) => y.state === 'PLANNING') || null;
        if (planningYear?.id) {
          const updated = await academicYearService.update(planningYear.id, {
            name: payload.academicYearName.trim(),
            startDate: yearStartMs,
            endDate: yearEndMs,
          });
          if (updated.isFailure) {
            return { success: false, error: `Gagal memperbarui Tahun Ajaran: ${updated.getError()}` };
          }
          const activated = await periodLifecycleService.activateAcademicYear(planningYear.id, userId);
          if (activated.isFailure) {
            return { success: false, error: `Gagal mengaktifkan Tahun Ajaran: ${activated.getError()}` };
          }
          activeYear = activated.getValue();
        } else {
          const created = await academicYearService.create({
            name: payload.academicYearName.trim(),
            startDate: yearStartMs,
            endDate: yearEndMs,
            createdBy: userId,
          });
          if (created.isFailure) {
            return { success: false, error: `Gagal membuat Tahun Ajaran: ${created.getError()}` };
          }
          if (!created.getValue()?.id) {
            return { success: false, error: 'Gagal membuat Tahun Ajaran: ID tidak ditemukan.' };
          }
          const activated = await periodLifecycleService.activateAcademicYear(
            created.getValue().id!,
            userId,
          );
          if (activated.isFailure) {
            return { success: false, error: `Gagal mengaktifkan Tahun Ajaran: ${activated.getError()}` };
          }
          activeYear = activated.getValue();
        }
      }

      // 3. Ensure & Activate Semester inside the Active Academic Year
      if (!activeYear?.id) {
        return { success: false, error: 'Tahun Ajaran aktif tidak dapat diverifikasi.' };
      }

      let semStartMs = parseDateToMs(payload.semesterStart, activeYear.startDate || yearStartMs);
      let semEndMs = parseDateToMs(payload.semesterEnd, activeYear.endDate || yearEndMs);
      if (semStartMs < (activeYear.startDate || yearStartMs)) {
        semStartMs = activeYear.startDate || yearStartMs;
      }
      if (semEndMs > (activeYear.endDate || yearEndMs)) {
        semEndMs = activeYear.endDate || yearEndMs;
      }
      if (semStartMs >= semEndMs) {
        semStartMs = activeYear.startDate || yearStartMs;
        semEndMs = activeYear.endDate || yearEndMs;
      }

      const semListRes = await academicSemesterService.getByAcademicYearId(activeYear.id);
      const yearSemesters = semListRes.isSuccess ? semListRes.getValue() || [] : [];
      let activeSemester = yearSemesters.find((s) => s.state === 'ACTIVE' || s.isActive) || null;

      if (!activeSemester) {
        const planningSem =
          yearSemesters.find(
            (s) => s.state === 'PLANNING' && s.type === payload.semesterType,
          ) ||
          yearSemesters.find((s) => s.state === 'PLANNING') ||
          null;

        if (planningSem?.id) {
          await academicSemesterService.update(planningSem.id, {
            type: payload.semesterType,
            startDate: semStartMs,
            endDate: semEndMs,
          });
          const actSem = await periodLifecycleService.activateSemester(planningSem.id, userId);
          if (actSem.isFailure) {
            return { success: false, error: `Gagal mengaktifkan Semester: ${actSem.getError()}` };
          }
          activeSemester = actSem.getValue();
        } else {
          const createdSem = await academicSemesterService.create({
            academicYearId: activeYear.id,
            type: payload.semesterType,
            startDate: semStartMs,
            endDate: semEndMs,
            createdBy: userId,
          });
          if (createdSem.isFailure) {
            return { success: false, error: `Gagal membuat Semester: ${createdSem.getError()}` };
          }
          if (!createdSem.getValue()?.id) {
            return { success: false, error: 'Gagal membuat Semester: ID tidak ditemukan.' };
          }
          const actSem = await periodLifecycleService.activateSemester(
            createdSem.getValue().id!,
            userId,
          );
          if (actSem.isFailure) {
            return { success: false, error: `Gagal mengaktifkan Semester: ${actSem.getError()}` };
          }
          activeSemester = actSem.getValue();
        }
      }

      // 4. Merge Time Structure & Classes into Curriculum Config (non-destructive!)
      const cleanedClasses = Array.from(
        new Set(payload.classes.map((c) => c.trim()).filter(Boolean)),
      );
      const existingYearCfgRes = await getCurriculumConfig(activeYear.id);
      const existingMasterCfgRes = await getCurriculumConfig('master');
      const existingCfg: Partial<AcademicConfig> =
        (existingYearCfgRes.isSuccess && existingYearCfgRes.getValue()) ||
        (existingMasterCfgRes.isSuccess && existingMasterCfgRes.getValue()) ||
        {};

      const mergedCurriculumConfig: Partial<AcademicConfig> = {
        ...existingCfg,
        classes: cleanedClasses.length > 0 ? cleanedClasses : existingCfg.classes || [],
        daysPerWeek: payload.daysPerWeek,
        periodsPerDay: payload.periodsPerDay,
        startTime: payload.startTime,
        periodDuration: payload.periodDuration,
        breakDuration: payload.breakDuration,
        break1AfterPeriod: payload.break1AfterPeriod,
        break2AfterPeriod: payload.break2AfterPeriod,
      };

      const cfgRes = await updateCurriculumConfig(activeYear.id, mergedCurriculumConfig);
      if (cfgRes.isFailure) {
        return { success: false, error: `Gagal menyimpan konfigurasi kurikulum: ${cfgRes.getError()}` };
      }

      // 5. Store optional Core Team Invites (non-destructive)
      const validInvites = (payload.coreTeamInvites || [])
        .map((inv) => ({
          ...inv,
          email: inv.email.trim().toLowerCase(),
          name: (inv.name || '').trim(),
        }))
        .filter((inv) => Boolean(inv.email));

      for (const inv of validInvites) {
        const inviteDocId = `${tenantKey}_${inv.role}_${inv.email.replace(/[^a-z0-9]/gi, '_')}`;
        await setDoc(
          doc(db, 'staff_invitations', inviteDocId),
          {
            tenantId: tenantKey,
            role: inv.role,
            email: inv.email,
            name: inv.name || inv.label,
            status: 'INVITED',
            invitedBy: userId,
            createdAt: now,
            updatedAt: now,
          },
          { merge: true },
        ).catch((e) => console.warn('[onboarding] invite write skipped:', e));
      }

      // 6. Save Onboarding State
      const nextState: OnboardingState = {
        tenantId: tenantKey,
        completed: true,
        completedAt: now,
        completedBy: userId,
        schoolLevel: payload.schoolLevel,
        npsn: payload.npsn.trim(),
        headmasterName: payload.headmasterName.trim(),
        address: payload.address.trim(),
        managementMode: payload.managementMode,
        coreTeamInvites: validInvites,
        checklistDismissed: false,
        updatedAt: now,
      };

      await setDoc(doc(db, 'onboarding_states', tenantKey), nextState, { merge: true });

      return { success: true };
    } catch (error: any) {
      console.error('[onboarding] saveFoundationWizard error:', error);
      return {
        success: false,
        error: error?.message || 'Terjadi kesalahan saat menyimpan inisialisasi sekolah.',
      };
    }
  }

  async skipWizard(tenantId: string | null | undefined, userId: string): Promise<void> {
    const tenantKey = resolveTenantKey(tenantId);
    await setDoc(
      doc(db, 'onboarding_states', tenantKey),
      {
        tenantId: tenantKey,
        skippedAt: Date.now(),
        skippedBy: userId,
        updatedAt: Date.now(),
      },
      { merge: true },
    );
  }

  async setChecklistDismissed(
    tenantId: string | null | undefined,
    dismissed: boolean,
  ): Promise<void> {
    const tenantKey = resolveTenantKey(tenantId);
    await setDoc(
      doc(db, 'onboarding_states', tenantKey),
      {
        tenantId: tenantKey,
        checklistDismissed: dismissed,
        updatedAt: Date.now(),
      },
      { merge: true },
    );
  }
}

export const onboardingService = new OnboardingService();
