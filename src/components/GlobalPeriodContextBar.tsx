import React, { useState, useEffect } from 'react';
import { usePeriod } from '../contexts/PeriodContext';
import { useAuth } from '../contexts/AuthContext';
import { Calendar, ChevronDown, Clock, AlertTriangle, Check, Lock } from 'lucide-react';
import { AcademicYear, AcademicSemesterMaster } from '../domains/academic/types';
import { academicYearService, academicSemesterService } from '../domains/academic/services';

export default function GlobalPeriodContextBar() {
  const { profile } = useAuth();
  const { activeYear, activeSemester, viewingYear, viewingSemester, isReadOnly, setViewingContext, resetToActive, loading } = usePeriod();
  
  const [isOpen, setIsOpen] = useState(false);
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [semesters, setSemesters] = useState<Record<string, AcademicSemesterMaster[]>>({});

  useEffect(() => {
    // Only load full history if user is staff/teacher/admin, otherwise parent/student just see active.
    const isStaff = ['super_admin', 'admin', 'curriculum', 'tu', 'bendahara', 'teacher'].includes(profile?.role || '');
    if (isStaff && isOpen && years.length === 0) {
      loadHistory();
    }
  }, [isOpen, profile?.role]);

  const loadHistory = async () => {
    const yRes = await academicYearService.getAll();
    const sRes = await academicSemesterService.getAll();
    
    if (yRes.isSuccess && sRes.isSuccess) {
      const sortedYears = yRes.getValue().sort((a, b) => b.startDate - a.startDate);
      setYears(sortedYears);
      
      const semMap: Record<string, AcademicSemesterMaster[]> = {};
      sRes.getValue().forEach(s => {
        if (!semMap[s.academicYearId]) semMap[s.academicYearId] = [];
        semMap[s.academicYearId].push(s);
      });
      setSemesters(semMap);
    }
  };

  const isStaff = ['super_admin', 'admin', 'curriculum', 'tu', 'bendahara', 'teacher'].includes(profile?.role || '');

  if (loading) {
    return <div className="h-10 bg-white border-b border-neutral-900/[0.08] print:hidden" />;
  }

  if (!viewingYear || !viewingSemester) {
    return null; // Not initialized or no periods
  }

  const isViewingPast = viewingYear.id !== activeYear?.id || viewingSemester.id !== activeSemester?.id;
  const formatSemesterType = (rawType?: string) => {
    const upper = String(rawType || '').trim().toUpperCase();
    if (upper === 'GANJIL') return 'Ganjil';
    if (upper === 'GENAP') return 'Genap';
    return rawType || '-';
  };

  return (
    <div className="relative z-20 print:hidden">
      {/* Top Banner (If ReadOnly/Past — preserved high-contrast operational safety indicator) */}
      {isViewingPast && (
        <div className="bg-amber-50 border-b border-amber-200/90 px-4 py-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs sm:text-sm font-medium text-amber-900">
          <span className="inline-flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" strokeWidth={1.5} />
            <span>
              Arsip periode{' '}
              <span className="font-mono tabular-nums">{viewingYear.name}</span> · Semester{' '}
              {formatSemesterType(viewingSemester.type)} (hanya baca)
            </span>
          </span>
          <button 
            onClick={resetToActive}
            className="text-amber-950 underline underline-offset-2 hover:text-amber-700 transition-colors duration-150"
          >
            Kembali ke periode aktif
          </button>
        </div>
      )}

      {/* Main Bar aligned to app shell max-width */}
      <div className={`border-b ${isViewingPast ? 'bg-amber-50/40 border-amber-200/80' : 'bg-white/90 border-neutral-900/[0.08]'}`}>
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-2 flex items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm min-w-0">
            <Calendar className={`w-4 h-4 shrink-0 ${isViewingPast ? 'text-amber-700' : 'text-neutral-500'}`} strokeWidth={1.5} />
            <span className="text-neutral-500 hidden sm:inline">Konteks data</span>
            <span className={`font-mono tabular-nums font-medium ${isViewingPast ? 'text-amber-950' : 'text-neutral-900'}`}>
              TA {viewingYear.name}
            </span>
            <span className="text-neutral-300" aria-hidden="true">/</span>
            <span className={`font-medium ${isViewingPast ? 'text-amber-950' : 'text-neutral-800'}`}>
              Semester {formatSemesterType(viewingSemester.type)}
            </span>
            {!isViewingPast && (
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                <span className="w-1.5 h-1.5 bg-emerald-600 rounded-full" />
                Aktif
              </span>
            )}
          </div>

          {isStaff && (
            <div className="relative shrink-0">
              <button 
                onClick={() => setIsOpen(!isOpen)}
                className="flex items-center gap-2 text-xs sm:text-sm font-medium text-neutral-700 hover:text-neutral-900 bg-white hover:bg-neutral-50 border border-neutral-900/[0.1] rounded-lg px-3 py-1.5 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/30"
              >
                <Clock className="w-4 h-4 text-neutral-500" strokeWidth={1.5} />
                <span>Mesin waktu</span>
                <ChevronDown className="w-4 h-4 text-neutral-500" strokeWidth={1.5} />
              </button>

              {isOpen && (
                <div className="absolute right-0 mt-1.5 w-64 bg-white rounded-xl shadow-[0_8px_24px_rgba(0,0,0,0.06)] border border-neutral-900/[0.08] p-1.5">
                  <div className="px-2.5 py-1.5 border-b border-neutral-900/[0.06] mb-1">
                    <p className="text-xs font-medium text-neutral-500">Pilih konteks waktu</p>
                  </div>
                  <div className="max-h-64 overflow-y-auto space-y-1">
                    {years.map(y => (
                      <div key={y.id} className="space-y-0.5">
                        <div className="text-xs font-mono tabular-nums font-medium text-neutral-500 px-2.5 py-1">
                          {y.name} {y.id === activeYear?.id && '(Aktif)'}
                        </div>
                        {(semesters[y.id!] || []).map(s => (
                          <button
                            key={s.id}
                            onClick={() => {
                              setViewingContext(y, s);
                              setIsOpen(false);
                            }}
                            className={`w-full flex items-center justify-between text-left px-2.5 py-1.5 text-sm rounded-lg transition-colors duration-150 ${
                              viewingSemester?.id === s.id 
                                ? 'bg-blue-50 text-blue-700 font-medium' 
                                : 'text-neutral-700 hover:bg-neutral-50'
                            }`}
                          >
                            <span>Semester {formatSemesterType(s.type)}</span>
                            <span className="inline-flex items-center gap-1">
                              {s.state === 'ACTIVE' && (
                                <Check className="w-3.5 h-3.5 text-emerald-600" strokeWidth={1.75} aria-label="Semester aktif" />
                              )}
                              {s.state === 'ARCHIVED' && (
                                <Lock className="w-3.5 h-3.5 text-neutral-400" strokeWidth={1.5} aria-label="Diarsipkan" />
                              )}
                            </span>
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
