import React from 'react';
import { Info, CalendarClock } from 'lucide-react';
import { useOnboarding } from '../../contexts/OnboardingContext';
import { usePeriod } from '../../contexts/PeriodContext';

interface SchoolNotReadyBannerProps {
  roleLabel?: string;
}

export default function SchoolNotReadyBanner({ roleLabel }: SchoolNotReadyBannerProps) {
  const { readiness, loading } = useOnboarding();
  const {
    activeYear: periodActiveYear,
    activeSemester: periodActiveSemester,
    loading: periodLoading,
  } = usePeriod();

  if (loading || periodLoading || !readiness) return null;

  const { hasActivePeriod, hasClasses, hasSchedules, isPartialFetchError } = readiness.summary;
  const effectiveHasActivePeriod =
    hasActivePeriod || Boolean(periodActiveYear && periodActiveSemester);

  if (isPartialFetchError || (effectiveHasActivePeriod && hasClasses && hasSchedules)) {
    return null;
  }

  if (!effectiveHasActivePeriod) {
    return (
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3 text-amber-900 shadow-xs">
        <CalendarClock className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
        <div className="text-xs sm:text-sm">
          <p className="font-bold">Portal Sekolah Sedang Dalam Tahap Persiapan</p>
          <p className="text-amber-800 mt-0.5">
            Admin Sekolah belum mengaktifkan Tahun Ajaran &amp; Semester berjalan. Sebagian data{' '}
            {roleLabel ? `untuk ${roleLabel}` : 'akademik'} (jadwal, kalender, atau tagihan) akan
            muncul otomatis setelah persiapan selesai.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex items-start gap-3 text-blue-900 shadow-xs">
      <Info className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
      <div className="text-xs sm:text-sm">
        <p className="font-bold">Jadwal Pelajaran Belum Dipublikasikan</p>
        <p className="text-blue-800 mt-0.5">
          Periode akademik sudah aktif, namun {!hasClasses ? 'daftar kelas dan ' : ''}jadwal KBM
          belum dipublikasikan oleh Waka Kurikulum. Silakan cek kembali secara berkala.
        </p>
      </div>
    </div>
  );
}
