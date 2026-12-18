import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../../contexts/AuthContext';
import DashboardRouter from '../../DashboardRouter';
import type { PublicDemoRole } from '../../../foundation/sandbox/demoSchoolSeed';

const VALID_DEMO_ROLES: PublicDemoRole[] = ['admin', 'curriculum', 'teacher'];

export default function PublicDemoPage() {
  const [searchParams] = useSearchParams();
  const { isPublicDemo, enterPublicDemo, exitPublicDemo } = useAuth();
  const [booting, setBooting] = useState(true);

  const requestedRole = searchParams.get('role') as PublicDemoRole | null;
  const initialRole: PublicDemoRole =
    requestedRole && VALID_DEMO_ROLES.includes(requestedRole) ? requestedRole : 'admin';

  useEffect(() => {
    let active = true;
    const boot = async () => {
      setBooting(true);
      try {
        await enterPublicDemo(initialRole);
      } finally {
        if (active) setBooting(false);
      }
    };
    boot();

    return () => {
      active = false;
      exitPublicDemo();
    };
  }, [enterPublicDemo, exitPublicDemo, initialRole]);

  if (booting || !isPublicDemo) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 gap-3 px-4">
        <div className="animate-spin h-9 w-9 border-4 border-blue-600 rounded-full border-t-transparent" />
        <p className="text-sm font-semibold text-gray-700">Menyiapkan Demo Interaktif SMA Nusantara Mandiri...</p>
      </div>
    );
  }

  return <DashboardRouter />;
}
