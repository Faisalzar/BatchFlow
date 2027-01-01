'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ClassoraLogo } from '@/components/brand/Logo';
import { getDashboardPathForRole } from '@/lib/auth-routes';
import { useClassora } from '@/lib/data-provider';

interface AuthRedirectGuardProps {
  /** Also check `/api/student/me` cookie session (for `/student-login`). */
  checkStudent?: boolean;
  /** Skip checking tutor/parent/admin session (for pages intended purely for students). */
  studentOnly?: boolean;
  children: React.ReactNode;
}

/**
 * Redirects already-authenticated users away from login/signup routes back to
 * their active dashboard (including when restored from browser bfcache).
 */
export function AuthRedirectGuard({
  checkStudent = false,
  studentOnly = false,
  children,
}: AuthRedirectGuardProps) {
  const router = useRouter();
  const { ready, currentUser, getDatasetForStudentPortal } = useClassora();
  const [studentRedirecting, setStudentRedirecting] = useState(false);

  const isStaffOrParentAuthenticated = !studentOnly && ready && Boolean(currentUser);

  const checkStudentSession = useCallback(async () => {
    if (!checkStudent) return;
    if (typeof window !== 'undefined' && !ready) return;
    try {
      const res = await fetch('/api/student/me', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as {
        authenticated?: boolean;
        mode?: 'supabase' | 'local';
        session?: { studentId?: string; tuitionId?: string };
      };
      if (data.authenticated) {
        if (data.mode === 'local') {
          const tid = data.session?.tuitionId ?? '';
          const sid = data.session?.studentId ?? '';
          const ds = getDatasetForStudentPortal(tid);
          const stu = ds.students.find((s) => s.id === sid);
          const t = ds.tuitions.find((x) => x.id === tid);
          if (!stu || !stu.is_active || !stu.student_portal_enabled || !t || !t.is_active) {
            await fetch('/api/student/logout', { method: 'POST' }).catch(() => {});
            return;
          }
        }
        setStudentRedirecting(true);
        router.replace('/student');
      }
    } catch {
      // Ignore network errors
    }
  }, [checkStudent, ready, getDatasetForStudentPortal, router]);

  useEffect(() => {
    if (isStaffOrParentAuthenticated && currentUser) {
      router.replace(getDashboardPathForRole(currentUser.role));
    }
  }, [isStaffOrParentAuthenticated, currentUser, router]);

  useEffect(() => {
    if (!checkStudent) return;
    checkStudentSession();

    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        checkStudentSession();
      }
    };
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, [checkStudent, checkStudentSession]);

  useEffect(() => {
    if (studentOnly) return;
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted && ready && currentUser) {
        router.replace(getDashboardPathForRole(currentUser.role));
      }
    };
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, [studentOnly, ready, currentUser, router]);

  if (isStaffOrParentAuthenticated || studentRedirecting) {
    return (
      <div className="min-h-screen bg-[#EBE3E2] dark:bg-[#0E0307] flex flex-col items-center justify-center p-6 text-center space-y-4">
        <ClassoraLogo />
        <p className="text-sm font-medium text-[#5E454C] dark:text-rose-200/75">
          You are already signed in — taking you to your dashboard...
        </p>
      </div>
    );
  }

  return <>{children}</>;
}
