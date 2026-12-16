import React, { useState, useEffect } from 'react';
import { Users, BookOpen, LayoutDashboard, Megaphone, DollarSign, CheckCircle2, Trash2, ShieldCheck } from 'lucide-react';
import { collection, query, where, getDocs, orderBy, addDoc, deleteDoc, doc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { useTenant } from '../../foundation/tenant/TenantContext';
import { getCurriculumConfig, getMasterCurriculumConfig } from '../../domains/academic/services';

import AdmissionAdminPanel from './admission/AdmissionAdminPanel';
import WebsiteAdminPanel from './website/WebsiteAdminPanel';
import SupervisorDashboardTab from './supervision/SupervisorDashboardTab';
import LegalDocumentsConsole from '../../components/legal/LegalDocumentsConsole';
import SetupChecklistWidget from '../../components/onboarding/SetupChecklistWidget';

interface AnnouncementItem {
  id: string;
  text: string;
  date: string;
  createdAt?: number;
  authorName?: string;
}

interface TeacherRealActivity {
  id: string;
  name: string;
  attendanceCount: number;
  rppCount: number;
  lkpdCount: number;
}

function formatFlexibleDate(value: any): string {
  if (!value) return '-';
  if (typeof value?.toDate === 'function') {
    return value.toDate().toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  if (typeof value === 'number' || typeof value === 'string') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
    }
  }
  return '-';
}

export default function AdminDashboard() {
  const { activeTenant, entitlement } = useTenant();
  const { profile, activeRole, hasPermission } = useAuth();
  const hasModule = (code: string) =>
    !entitlement?.activeModules || entitlement.activeModules.includes(code);
  const [activeTab, setActiveTab] = useState<'overview' | 'admission' | 'website' | 'supervision' | 'legal'>(
    activeRole === 'admission_staff' ? 'admission' : 'overview'
  );
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [newAnnouncement, setNewAnnouncement] = useState('');
  const [savingAnnouncement, setSavingAnnouncement] = useState(false);

  // Real Stats
  const [totalStudents, setTotalStudents] = useState(0);
  const [totalTeachers, setTotalTeachers] = useState(0);
  const [totalClasses, setTotalClasses] = useState(0);
  const [financialTotal, setFinancialTotal] = useState(0);

  const [teacherActivities, setTeacherActivities] = useState<TeacherRealActivity[]>([]);
  const [payments, setPayments] = useState<any[]>([]);

  useEffect(() => {
    let isMounted = true;

    const fetchOverviewData = async () => {
      try {
        const [
          snapStudent,
          snapTeacher,
          snapClassesCol,
          masterConfigRes,
          fallbackConfigRes,
          snapPayments,
          snapAnnouncements,
          snapAttendanceLogs,
          snapTeacherDocs,
        ] = await Promise.all([
          getDocs(query(collection(db, 'users'), where('role', '==', 'student'))).catch(() => null),
          getDocs(query(collection(db, 'users'), where('role', '==', 'teacher'))).catch(() => null),
          getDocs(collection(db, 'classes')).catch(() => null),
          getMasterCurriculumConfig().catch(() => null),
          getCurriculumConfig('master').catch(() => null),
          getDocs(query(collection(db, 'payments'), orderBy('createdAt', 'desc'))).catch(() => null),
          getDocs(collection(db, 'school_announcements')).catch(() => null),
          getDocs(collection(db, 'attendance_logs')).catch(() => null),
          getDocs(collection(db, 'teacher_documents')).catch(() => null),
        ]);

        if (!isMounted) return;

        // 1. Students & Teachers (real counts)
        setTotalStudents(snapStudent ? snapStudent.size : 0);
        setTotalTeachers(snapTeacher ? snapTeacher.size : 0);

        // 2. Classes (real count from active curriculum config or classes collection — no hardcoded fallback)
        const configClasses =
          (masterConfigRes?.isSuccess && masterConfigRes.getValue()?.classes) ||
          (fallbackConfigRes?.isSuccess && fallbackConfigRes.getValue()?.classes) ||
          [];
        const realClassCount =
          Array.isArray(configClasses) && configClasses.length > 0
            ? configClasses.length
            : snapClassesCol
              ? snapClassesCol.size
              : 0;
        setTotalClasses(realClassCount);

        // 3. Payments (real approved transactions)
        const paymentData: any[] = snapPayments
          ? snapPayments.docs.map((d) => ({ id: d.id, ...d.data() }))
          : [];
        setPayments(paymentData);
        const approvedTotal = paymentData
          .filter((p) => p.status === 'approved')
          .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
        setFinancialTotal(approvedTotal);

        // 4. Announcements (real data from school_announcements — zero dummy defaults)
        const annList: AnnouncementItem[] = snapAnnouncements
          ? snapAnnouncements.docs
              .map((d) => {
                const data: any = d.data();
                return {
                  id: d.id,
                  text: String(data.text || ''),
                  date: data.date || formatFlexibleDate(data.createdAt),
                  createdAt: Number(data.createdAt) || 0,
                  authorName: data.authorName || '',
                  tenantId: data.tenantId,
                };
              })
              .filter((a: any) => a.text && (!activeTenant?.id || !a.tenantId || a.tenantId === activeTenant.id))
              .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
          : [];
        setAnnouncements(annList);

        // 5. Teacher Real Activity (real attendance_logs + teacher_documents only — no mock percentages)
        const attendanceByTeacher: Record<string, number> = {};
        if (snapAttendanceLogs) {
          snapAttendanceLogs.docs.forEach((d) => {
            const data: any = d.data();
            const tid = data.teacherId;
            if (tid) attendanceByTeacher[tid] = (attendanceByTeacher[tid] || 0) + 1;
          });
        }

        const rppByTeacher: Record<string, number> = {};
        const lkpdByTeacher: Record<string, number> = {};
        if (snapTeacherDocs) {
          snapTeacherDocs.docs.forEach((d) => {
            const data: any = d.data();
            const tid = data.teacherId;
            if (!tid) return;
            const kind = String(data.jenis || data.type || '').toUpperCase();
            if (kind.includes('RPP') || kind.includes('MODUL')) {
              rppByTeacher[tid] = (rppByTeacher[tid] || 0) + 1;
            } else if (kind.includes('LKPD')) {
              lkpdByTeacher[tid] = (lkpdByTeacher[tid] || 0) + 1;
            }
          });
        }

        const realTeacherRows: TeacherRealActivity[] = snapTeacher
          ? snapTeacher.docs
              .map((d) => {
                const data: any = d.data();
                const uid = data.uid || d.id;
                return {
                  id: d.id,
                  name: data.name || data.displayName || data.email || 'Guru',
                  attendanceCount: (attendanceByTeacher[uid] || 0) + (uid !== d.id ? attendanceByTeacher[d.id] || 0 : 0),
                  rppCount: (rppByTeacher[uid] || 0) + (uid !== d.id ? rppByTeacher[d.id] || 0 : 0),
                  lkpdCount: (lkpdByTeacher[uid] || 0) + (uid !== d.id ? lkpdByTeacher[d.id] || 0 : 0),
                };
              })
              .filter((row) => row.attendanceCount > 0 || row.rppCount > 0 || row.lkpdCount > 0)
              .sort(
                (a, b) =>
                  b.attendanceCount + b.rppCount + b.lkpdCount -
                  (a.attendanceCount + a.rppCount + a.lkpdCount)
              )
          : [];
        setTeacherActivities(realTeacherRows);
      } catch (error) {
        console.error('Error loading admin overview data:', error);
      }
    };

    fetchOverviewData();

    return () => {
      isMounted = false;
    };
  }, [activeTenant?.id]);

  const handleAddAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newAnnouncement.trim();
    if (!trimmed) return;
    setSavingAnnouncement(true);
    try {
      const now = Date.now();
      const dateStr = new Date(now).toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
      const payload: Record<string, any> = {
        text: trimmed,
        date: dateStr,
        createdAt: now,
        authorId: profile?.uid || '',
        authorName: profile?.name || 'Kepala Sekolah',
      };
      if (activeTenant?.id) payload.tenantId = activeTenant.id;

      const docRef = await addDoc(collection(db, 'school_announcements'), payload);
      setAnnouncements((prev) => [{ id: docRef.id, text: trimmed, date: dateStr, createdAt: now, authorName: payload.authorName }, ...prev]);
      setNewAnnouncement('');
      setShowForm(false);
    } catch (error) {
      console.error('Error saving announcement:', error);
      alert('Gagal menyimpan pengumuman ke database.');
    } finally {
      setSavingAnnouncement(false);
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'school_announcements', id));
      setAnnouncements((prev) => prev.filter((a) => a.id !== id));
    } catch (error) {
      console.error('Error deleting announcement:', error);
    }
  };

  const approvedPayments = payments.filter((p) => p.status === 'approved').slice(0, 10);

  return (
    <div className="space-y-6 flex flex-col">
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="bg-gradient-to-r from-blue-700 to-indigo-800 p-6 md:p-8 text-white">
          <h2 className="text-2xl md:text-3xl font-bold mb-2">Dashboard Kepala Sekolah</h2>
          <p className="text-blue-100">Ringkasan aktivitas dan pengawasan seluruh elemen sekolah.</p>
        </div>
        <div className="flex border-b border-gray-100 bg-white overflow-x-auto">
          <button 
            onClick={() => setActiveTab('overview')}
            className={`px-6 py-4 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${activeTab === 'overview' ? 'border-blue-600 text-blue-700' : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50'}`}
          >
            Overview
          </button>
          {hasModule('supervision') && (
          <button 
            onClick={() => setActiveTab('supervision')}
            className={`px-6 py-4 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${activeTab === 'supervision' ? 'border-blue-600 text-blue-700' : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50'}`}
          >
            Supervisi
          </button>
          )}
          {activeRole !== 'admission_staff' && (
          <button
            onClick={() => setActiveTab('legal')}
            className={`px-6 py-4 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap flex items-center gap-2 ${activeTab === 'legal' ? 'border-blue-600 text-blue-700' : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50'}`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>SK &amp; E-Sign Digital</span>
          </button>
          )}
          {hasPermission('admission:read') && hasModule('admission') && (
          <button 
            onClick={() => setActiveTab('admission')}
            className={`px-6 py-4 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${activeTab === 'admission' ? 'border-blue-600 text-blue-700' : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50'}`}
          >
            Dashboard PPDB
          </button>
          )}
          {hasModule('website') && (
          <button 
            onClick={() => setActiveTab('website')}
            className={`px-6 py-4 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${activeTab === 'website' ? 'border-blue-600 text-blue-700' : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50'}`}
          >
            Website / CMS
          </button>
          )}
        </div>
      </div>

      <SetupChecklistWidget
        currentRole="admin"
        onNavigateTab={(tab) => setActiveTab(tab as any)}
        supportedTabs={['overview', 'supervision', 'legal', 'admission', 'website']}
      />

      {activeTab === 'website' ? (
        <WebsiteAdminPanel />
      ) : activeTab === 'admission' ? (
        <AdmissionAdminPanel />
      ) : activeTab === 'supervision' ? (
        <SupervisorDashboardTab roleMode="principal" />
      ) : activeTab === 'legal' ? (
        <LegalDocumentsConsole mode="principal" />
      ) : (
      <>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        <StatCard title="Total Siswa" value={totalStudents.toString()} icon={<Users className="w-6 h-6 text-blue-500" />} />
        <StatCard title="Total Guru" value={totalTeachers.toString()} icon={<BookOpen className="w-6 h-6 text-green-500" />} />
        <StatCard title="Total Kelas" value={totalClasses.toString()} icon={<LayoutDashboard className="w-6 h-6 text-orange-500" />} />
        <StatCard title="Total Pemasukan" value={`Rp ${financialTotal.toLocaleString('id-ID')}`} icon={<DollarSign className="w-6 h-6 text-emerald-500" />} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Rekap Keuangan */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 flex flex-col max-h-[400px]">
          <h3 className="text-lg font-bold text-gray-900 mb-4 flex items-center space-x-2">
            <DollarSign className="w-5 h-5 text-emerald-600" />
            <span>Riwayat Transaksi Terakhir</span>
          </h3>
          <div className="flex-1 overflow-y-auto pr-2">
            <div className="space-y-3">
              {approvedPayments.length > 0 ? (
                approvedPayments.map((payment) => (
                  <div key={payment.id} className="flex justify-between items-center p-3 border border-gray-100 rounded-xl bg-gray-50">
                    <div>
                      <p className="font-semibold text-gray-900 text-sm">{payment.type || payment.title || 'Pembayaran'}</p>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {payment.studentName || '-'} - {formatFlexibleDate(payment.createdAt)}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="font-bold text-emerald-600 text-sm">
                        +Rp {(Number(payment.amount) || 0).toLocaleString('id-ID')}
                      </span>
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center py-8 text-gray-500 text-sm">
                  Belum ada transaksi yang disetujui.
                </div>
              )}
            </div>
          </div>
        </div>
        
        {/* Pengumuman Sekolah */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 flex flex-col max-h-[400px]">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-lg font-bold text-gray-900 flex items-center space-x-2">
              <Megaphone className="w-5 h-5 text-blue-600" />
              <span>Pengumuman Sekolah</span>
            </h3>
            <button 
              type="button"
              onClick={() => setShowForm(!showForm)}
              className="text-sm font-medium text-blue-600 hover:text-blue-800 bg-blue-50 px-3 py-1 rounded-md"
            >
              {showForm ? 'Batal' : '+ Tambah'}
            </button>
          </div>

          {showForm && (
            <form onSubmit={handleAddAnnouncement} className="mb-4">
              <textarea
                value={newAnnouncement}
                onChange={(e) => setNewAnnouncement(e.target.value)}
                placeholder="Tulis pengumuman..."
                className="w-full border border-gray-300 rounded-lg px-3 py-2 outline-none focus:border-blue-500 mb-2 h-20 resize-none text-sm"
                required
              />
              <button 
                type="submit"
                disabled={savingAnnouncement}
                className="w-full bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors disabled:opacity-50"
              >
                {savingAnnouncement ? 'Menyimpan...' : 'Kirim Pengumuman'}
              </button>
            </form>
          )}

          <div className="flex-1 overflow-y-auto space-y-3 pr-2">
            {announcements.length > 0 ? announcements.map(ann => (
              <div key={ann.id} className="p-4 border border-blue-100 rounded-xl bg-blue-50/50 flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm text-gray-800 font-medium">{ann.text}</p>
                  <span className="text-xs text-gray-500 mt-1.5 block">{ann.date}</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteAnnouncement(ann.id)}
                  className="text-gray-400 hover:text-red-500 p-1 rounded"
                  title="Hapus pengumuman"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            )) : (
              <div className="text-center py-8 text-gray-500 text-sm">
                Belum ada pengumuman sekolah.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Aktivitas Real Guru — hanya tampil jika sudah ada data absensi mengajar / RPP / LKPD real */}
      {teacherActivities.length > 0 && (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
          <h3 className="text-lg font-bold text-gray-900 mb-2 flex items-center space-x-2">
            <CheckCircle2 className="w-5 h-5 text-indigo-600" />
            <span>Aktivitas Mengajar &amp; Perangkat Guru</span>
          </h3>
          <p className="text-sm text-gray-500 mb-5">
            Rekap real berdasarkan jurnal absensi mengajar dan unggahan RPP/LKPD yang tersimpan di sistem.
          </p>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="px-4 py-3 font-semibold text-gray-600">Nama Guru</th>
                  <th className="px-4 py-3 font-semibold text-gray-600 text-center">Sesi Mengajar Tercatat</th>
                  <th className="px-4 py-3 font-semibold text-gray-600 text-center">Dokumen RPP / Modul</th>
                  <th className="px-4 py-3 font-semibold text-gray-600 text-center">Dokumen LKPD</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {teacherActivities.map((t) => (
                  <tr key={t.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3 font-medium text-gray-900 flex items-center space-x-3">
                      <div className="w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-700 font-bold text-xs">
                        {t.name.charAt(0).toUpperCase()}
                      </div>
                      <span>{t.name}</span>
                    </td>
                    <td className="px-4 py-3 text-center font-medium text-gray-800">
                      {t.attendanceCount} sesi
                    </td>
                    <td className="px-4 py-3 text-center font-medium text-gray-800">
                      {t.rppCount} file
                    </td>
                    <td className="px-4 py-3 text-center font-medium text-gray-800">
                      {t.lkpdCount} file
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}

function StatCard({ title, value, icon }: { title: string, value: string, icon: React.ReactNode }) {
  return (
    <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 flex items-center space-x-4 hover:shadow-md transition-shadow">
      <div className="p-3 bg-gray-50 rounded-xl">
        {icon}
      </div>
      <div>
        <p className="text-sm font-medium text-gray-500">{title}</p>
        <h4 className="text-2xl font-bold text-gray-900">{value}</h4>
      </div>
    </div>
  );
}
