import { AcademicYear, AcademicSemesterMaster } from '../academic/types';

export type SchoolLevel = 'SD' | 'SMP' | 'SMA' | 'SMK';

export type OnboardingStage = 'foundation' | 'academic' | 'admin_tu' | 'finance';

export interface CoreTeamInvite {
  role: 'curriculum' | 'tu' | 'bendahara';
  label: string;
  email: string;
  name?: string;
}

export interface OnboardingState {
  id?: string;
  tenantId: string;
  completed: boolean;
  completedAt?: number;
  completedBy?: string;
  skippedAt?: number;
  skippedBy?: string;
  schoolLevel?: SchoolLevel;
  npsn?: string;
  headmasterName?: string;
  address?: string;
  managementMode?: 'single_operator' | 'delegated_team';
  coreTeamInvites?: CoreTeamInvite[];
  checklistDismissed?: boolean;
  updatedAt?: number;
}

export interface ReadinessItem {
  id: string;
  stage: OnboardingStage;
  stageLabel: string;
  roles: string[];
  title: string;
  description: string;
  completed: boolean;
  count?: number;
  countLabel?: string;
  dependencyIds?: string[];
  actionLabel?: string;
  targetRole?: string;
  targetTab?: string;
  openWizardStep?: number;
}

export interface ExistingSchoolData {
  schoolName: string;
  schoolLevel: SchoolLevel;
  npsn: string;
  headmasterName: string;
  address: string;
  logoUrl: string;
  activeYear: AcademicYear | null;
  activeSemester: AcademicSemesterMaster | null;
  planningYear: AcademicYear | null;
  planningSemester: AcademicSemesterMaster | null;
  classes: string[];
  daysPerWeek: number;
  periodsPerDay: number;
  startTime: string;
  periodDuration: number;
  breakDuration: number;
  break1AfterPeriod: number;
  break2AfterPeriod: number;
  hasExistingCurriculumConfig: boolean;
}

export interface SchoolReadinessSnapshot {
  tenantKey: string;
  isFoundationReady: boolean;
  isAutoDetectedLegacy: boolean;
  shouldShowWizard: boolean;
  completionPercent: number;
  completedCount: number;
  totalCount: number;
  items: ReadinessItem[];
  existingData: ExistingSchoolData;
  onboardingState: OnboardingState | null;
  summary: {
    hasActivePeriod: boolean;
    hasClasses: boolean;
    hasSchedules: boolean;
    hasCalendar: boolean;
    teachersCount: number;
    studentsCount: number;
    isPartialFetchError?: boolean;
  };
}

export interface FoundationWizardPayload {
  // Step 1: School Identity
  schoolName: string;
  schoolLevel: SchoolLevel;
  npsn: string;
  headmasterName: string;
  address: string;
  logoUrl: string;
  // Step 2: Active Academic Period
  academicYearName: string;
  academicYearStart: string; // YYYY-MM-DD
  academicYearEnd: string;   // YYYY-MM-DD
  semesterType: 'GANJIL' | 'GENAP';
  semesterStart: string;     // YYYY-MM-DD
  semesterEnd: string;       // YYYY-MM-DD
  // Step 3: Classes
  classes: string[];
  // Step 4: Time structure
  daysPerWeek: number;
  periodsPerDay: number;
  startTime: string;
  periodDuration: number;
  breakDuration: number;
  break1AfterPeriod: number;
  break2AfterPeriod: number;
  // Step 5: Team mode
  managementMode: 'single_operator' | 'delegated_team';
  coreTeamInvites: CoreTeamInvite[];
}
