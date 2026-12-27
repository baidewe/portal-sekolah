import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useVirtualMode } from '../contexts/VirtualModeContext';
import { useTenant } from '../foundation/tenant/TenantContext';
import StudentDashboard from './student/StudentDashboard';
import TeacherDashboard from './teacher/TeacherDashboard';
import CurriculumDashboard from './curriculum/CurriculumDashboard';
import ExamCommitteeDashboard from './curriculum/ExamCommitteeDashboard';
import AdminDashboard from './admin/AdminDashboard';
import AdmissionStaffDashboard from './admin/admission/AdmissionStaffDashboard';
import SuperAdminDashboard from './superadmin/SuperAdminDashboard';
import TUDashboard from './tu/TUDashboard';
import BendaharaDashboard from './bendahara/BendaharaDashboard';
import ParentDashboard from './parent/ParentDashboard';
import Layout from '../components/Layout';
import { PermissionGuard } from '../components/PermissionGuard';
import { ModuleGuard } from '../components/ModuleGuard';
import { OnboardingProvider } from '../contexts/OnboardingContext';
import SchoolOnboardingWizard from '../components/onboarding/SchoolOnboardingWizard';

export default function DashboardRouter() {
  const { profile, activeRole, isPublicDemo } = useAuth();
  const { isVirtualMode } = useVirtualMode();
  const { activeTenant, loading } = useTenant();
  
  if (!profile) return <Navigate to="/setup-profile" replace />;

  if (loading) {
    return (
      <Layout>
        <div className="flex items-center justify-center min-h-[50vh]">
          <div className="text-gray-500 font-medium">Memuat konteks aplikasi...</div>
        </div>
      </Layout>
    );
  }

  const isPlatformUser = false; // Platform users should go to platform-hub, if they are here, they are acting as school admins and must have a tenant
  const isSuperAdmin = activeRole === 'super_admin';

  if (!isPlatformUser && !isSuperAdmin && !activeTenant) {
    return (
      <Layout>
        <div className="flex flex-col items-center justify-center min-h-[50vh] space-y-4 pt-16">
          <h2 className="text-2xl font-bold text-gray-800">Tenant Belum Ditentukan</h2>
          <p className="text-gray-600">Anda tidak tergabung ke dalam instansi / sekolah (Tenant) manapun yang aktif.</p>
          <p className="text-sm text-gray-500">Silakan hubungi administrator sistem untuk mendapatkan akses.</p>
        </div>
      </Layout>
    );
  }

  // Scope React subtree key to effective user + role + sandbox mode so switching Virtual Persona
  // guarantees 100% clean state isolation with zero leftover tabs/homeroom/student selections.
  const dashboardIdentityKey = `${profile.uid}_${activeRole || 'none'}_${isVirtualMode ? 'virtual' : 'live'}`;

  const getDashboardByRole = () => {
    switch (activeRole) {
      case 'student': 
        return (
          <PermissionGuard key={dashboardIdentityKey} permission="dashboard:access" fallback={<div>Akses Ditolak</div>}>
            <ModuleGuard moduleCode="student"><StudentDashboard /></ModuleGuard>
          </PermissionGuard>
        );
      case 'teacher': 
        return (
          <PermissionGuard key={dashboardIdentityKey} permission="dashboard:access" fallback={<div>Akses Ditolak</div>}>
            <ModuleGuard moduleCode="teacher"><TeacherDashboard /></ModuleGuard>
          </PermissionGuard>
        );
      case 'curriculum': 
        return (
          <PermissionGuard key={dashboardIdentityKey} permission="dashboard:access" fallback={<div>Akses Ditolak</div>}>
            <ModuleGuard moduleCode="academic"><CurriculumDashboard /></ModuleGuard>
          </PermissionGuard>
        );
      case 'exam_committee':
        return (
          <PermissionGuard key={dashboardIdentityKey} permission="dashboard:access" fallback={<div>Akses Ditolak</div>}>
            <ModuleGuard moduleCode="academic"><ExamCommitteeDashboard /></ModuleGuard>
          </PermissionGuard>
        );
      case 'admin':
        return (
          <PermissionGuard key={dashboardIdentityKey} permission="dashboard:access" fallback={<div>Akses Ditolak</div>}>
            <ModuleGuard moduleCode="admin"><AdminDashboard /></ModuleGuard>
          </PermissionGuard>
        );
      case 'admission_staff':
        return (
          <PermissionGuard key={dashboardIdentityKey} permission="dashboard:access" fallback={<div>Akses Ditolak</div>}>
            <ModuleGuard moduleCode="admission"><AdmissionStaffDashboard /></ModuleGuard>
          </PermissionGuard>
        );
      case 'tu': 
        return (
          <PermissionGuard key={dashboardIdentityKey} permission="dashboard:access" fallback={<div>Akses Ditolak</div>}>
            <ModuleGuard moduleCode="tu"><TUDashboard /></ModuleGuard>
          </PermissionGuard>
        );
      case 'parent': 
         return (
          <PermissionGuard key={dashboardIdentityKey} permission="dashboard:access" fallback={<div>Akses Ditolak</div>}>
            <ModuleGuard moduleCode="parent"><ParentDashboard /></ModuleGuard>
          </PermissionGuard>
        );

      case 'bendahara': 
        return (
          <PermissionGuard key={dashboardIdentityKey} permission="dashboard:access" fallback={<div>Akses Ditolak</div>}>
            <ModuleGuard moduleCode="finance"><BendaharaDashboard /></ModuleGuard>
          </PermissionGuard>
        );
      case 'super_admin':
      case 'platform_admin':
        return <SuperAdminDashboard key={dashboardIdentityKey} />;

      default: return <div>Role not recognized</div>;
    }
  };

  return (
    <OnboardingProvider>
      <Layout>
        {!isPublicDemo && <SchoolOnboardingWizard />}
        <Routes>
          <Route path="/" element={getDashboardByRole()} />
          {/* Add more nested routes for specific roles if needed here */}
        </Routes>
      </Layout>
    </OnboardingProvider>
  );
}
