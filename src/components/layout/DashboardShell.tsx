'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Award,
  BookOpen,
  CalendarCheck2,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FolderOpen,
  IndianRupee,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  MessageSquare,
  Settings,
  Shield,
  TrendingUp,
  Trophy,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { ClassoraLogo } from '@/components/brand/Logo';
import { ThemeToggle, useTheme } from '@/components/providers/ThemeProvider';
import { Dock, type DockItemData } from '@/components/reactbits';
import { ExpandableSearch } from '@/components/ui/ExpandableSearch';
import { PortalWorkspaceSkeleton, SkeletonHandoff } from '@/components/ui/SkeletonHandoff';
import { WhatsAppIcon } from '@/components/ui/WhatsAppIcon';
import { getDashboardPathForRole } from '@/lib/auth-routes';
import { useClassora } from '@/lib/data-provider';
import { isPrimaryTuitionOwner } from '@/lib/staff-permissions';
import { cn } from '@/lib/utils';

interface NavItem {
  label: string;
  shortLabel: string;
  href: string;
  icon: React.ReactNode;
  badge?: number;
  hideOnMobileDock?: boolean;
}

interface DashboardShellProps {
  role: 'tutor' | 'parent' | 'admin';
  children: React.ReactNode;
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
}

export function DashboardShell({
  role,
  children,
  searchQuery,
  onSearchChange,
}: DashboardShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    ready,
    mode,
    currentUser,
    activeTuition,
    students,
    fees,
    feeInstallments,
    inquiries,
    portalMessages,
    tuitionParents,
    canAccess,
    logout,
  } = useClassora();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { theme } = useTheme();

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  const wrongRoleRedirect =
    ready &&
    Boolean(currentUser) &&
    currentUser?.role !== role &&
    currentUser?.role !== 'super_admin';

  useEffect(() => {
    if (wrongRoleRedirect && currentUser) {
      router.replace(getDashboardPathForRole(currentUser.role));
    }
  }, [wrongRoleRedirect, currentUser, router]);

  const pendingVerifications = useMemo(
    () =>
      fees.filter((f) => f.status === 'verification_pending').length +
      feeInstallments.filter((fi) => fi.status === 'verification_pending').length,
    [fees, feeInstallments]
  );
  const newInquiriesCount = useMemo(
    () => inquiries.filter((i) => i.status === 'new').length,
    [inquiries]
  );

  const parentAttentionCount = useMemo(() => {
    const unlinkedWarnings = students.filter((s) => s.is_active && Boolean(s.unlinked_by_parent_at)).length;
    const waitingParents = tuitionParents.filter(
      (p) => !students.some((s) => s.is_active && s.parent_id === p.id)
    ).length;
    return unlinkedWarnings + waitingParents;
  }, [students, tuitionParents]);

  const unreadMessagesCount = useMemo(() => {
    if (!currentUser) return 0;
    if (role === 'tutor') {
      return portalMessages.filter((m) => !m.is_read_by_tutor).length;
    }
    if (role === 'parent') {
      return portalMessages.filter(
        (m) => m.parent_id === currentUser.id && !m.is_read_by_parent
      ).length;
    }
    return 0;
  }, [portalMessages, currentUser, role]);

  const navItems: NavItem[] = useMemo(() => {
    if (role === 'tutor') {
      const isOwner = isPrimaryTuitionOwner(currentUser, activeTuition);
      const items: NavItem[] = [
        { label: 'Overview', shortLabel: 'Home', href: '/tutor', icon: <LayoutDashboard className="h-4 w-4" /> },
      ];
      if (canAccess('attendance')) {
        items.push({
          label: 'Attendance & QR',
          shortLabel: 'Attend',
          href: '/tutor/attendance',
          icon: <CalendarCheck2 className="h-4 w-4" />,
        });
      }
      items.push({
        label: 'Students',
        shortLabel: 'Students',
        href: '/tutor/students',
        icon: <Users className="h-4 w-4" />,
      });
      if (canAccess('parents')) {
        items.push({
          label: 'Parents',
          shortLabel: 'Parents',
          href: '/tutor/parents',
          icon: <UserCheck className="h-4 w-4" />,
          badge: parentAttentionCount,
          hideOnMobileDock: true,
        });
      }
      if (canAccess('homework')) {
        items.push({
          label: 'Homework',
          shortLabel: 'HW',
          href: '/tutor/homework',
          icon: <BookOpen className="h-4 w-4" />,
        });
      }
      if (canAccess('materials')) {
        items.push({
          label: 'Notes Vault',
          shortLabel: 'Notes',
          href: '/tutor/materials',
          icon: <FolderOpen className="h-4 w-4" />,
          hideOnMobileDock: true,
        });
      }
      if (canAccess('schedule') || canAccess('holidays')) {
        items.push({
          label: 'Timetable & Offs',
          shortLabel: 'Schedule',
          href: '/tutor/schedule',
          icon: <CalendarDays className="h-4 w-4" />,
          hideOnMobileDock: true,
        });
      }
      if (canAccess('fees') || canAccess('expenses')) {
        items.push({
          label: 'Fee Ledger & P&L',
          shortLabel: 'Fees',
          href: '/tutor/fees',
          icon: <IndianRupee className="h-4 w-4" />,
          badge: canAccess('fees') ? pendingVerifications : 0,
        });
      }
      if (canAccess('messages')) {
        items.push({
          label: 'Messages',
          shortLabel: 'Msgs',
          href: '/tutor/messages',
          icon: <MessageSquare className="h-4 w-4" />,
          badge: unreadMessagesCount,
        });
      }
      if (canAccess('tests')) {
        items.push({
          label: 'Tests & Quizzes',
          shortLabel: 'Tests',
          href: '/tutor/tests',
          icon: <Award className="h-4 w-4" />,
          hideOnMobileDock: true,
        });
      }
      if (canAccess('achievements')) {
        items.push({
          label: 'Achievements',
          shortLabel: 'Awards',
          href: '/tutor/achievements',
          icon: <Trophy className="h-4 w-4" />,
          hideOnMobileDock: true,
        });
      }
      if (isOwner || canAccess('settings')) {
        items.push({
          label: isOwner ? 'Settings & Staff' : 'Settings & Leads',
          shortLabel: 'Setup',
          href: '/tutor/settings',
          icon: <Settings className="h-4 w-4" />,
          badge: newInquiriesCount,
          hideOnMobileDock: items.filter((i) => !i.hideOnMobileDock).length >= 5,
        });
      }
      return items;
    }

    if (role === 'parent') {
      return [
        { label: 'Daily Feed', shortLabel: 'Feed', href: '/parent', icon: <LayoutDashboard className="h-4 w-4" /> },
        { label: 'Fees & UPI / Cash', shortLabel: 'Fees', href: '/parent/fees', icon: <IndianRupee className="h-4 w-4" /> },
        {
          label: 'Messages',
          shortLabel: 'Msgs',
          href: '/parent/messages',
          icon: <MessageSquare className="h-4 w-4" />,
          badge: unreadMessagesCount,
        },
        {
          label: 'Notes & Schedule',
          shortLabel: 'Notes',
          href: '/parent/resources',
          icon: <FolderOpen className="h-4 w-4" />,
        },
        { label: 'Progress & Reports', shortLabel: 'Progress', href: '/parent/progress', icon: <TrendingUp className="h-4 w-4" /> },
        {
          label: 'Awards & Certificates',
          shortLabel: 'Awards',
          href: '/parent/achievements',
          icon: <Trophy className="h-4 w-4" />,
          hideOnMobileDock: true,
        },
      ];
    }

    return [
      { label: 'Platform Admin', shortLabel: 'Admin', href: '/admin', icon: <Shield className="h-4 w-4" /> },
    ];
  }, [
    role,
    currentUser,
    activeTuition,
    canAccess,
    pendingVerifications,
    newInquiriesCount,
    parentAttentionCount,
    unreadMessagesCount,
  ]);

  const dockItems: DockItemData[] = navItems
    .filter((item) => !item.hideOnMobileDock)
    .map((item) => ({
      label: item.shortLabel,
      icon: item.icon,
      active:
        pathname === item.href ||
        (item.href === '/tutor/students' && pathname === '/tutor/parents'),
      badge: item.badge && item.badge > 0 ? item.badge : undefined,
      onClick: () => router.push(item.href),
    }));

  const renderResolvedShell = () => {
    if (!currentUser) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#EBE3E2] dark:bg-[#0E0307] p-6 text-center space-y-5">
        <ClassoraLogo size="lg" />
        <h1 className="text-2xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
          {role === 'admin'
            ? 'Platform Admin Sign In Required'
            : role === 'parent'
              ? 'Sign In to Your Parent Portal'
              : 'Sign In to Your Coaching Workspace'}
        </h1>
        <p className="max-w-md text-sm text-[#5E454C] dark:text-rose-200/75">
          {role === 'admin'
            ? 'This console is restricted to authorized BatchFlow administrators.'
            : role === 'parent'
              ? 'Sign in with your parent account or join your child’s class using your Tutor Invite Code.'
              : 'Sign in with your tutor credentials or launch your free tuition workspace in 60 seconds.'}
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link
            href={
              role === 'admin'
                ? '/admin'
                : role === 'parent'
                  ? '/login?portal=parent'
                  : '/login'
            }
            className="rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors"
          >
            {role === 'admin' ? 'Admin Sign In' : 'Login'}
          </Link>
          {role === 'tutor' && (
            <Link
              href="/register"
              className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] px-5 py-2.5 text-sm font-semibold text-[#1B0D11] dark:text-[#FDF2F4]"
            >
              Create Free Class
            </Link>
          )}
          {role === 'parent' && (
            <Link
              href="/student-login"
              className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] px-5 py-2.5 text-sm font-semibold text-[#1B0D11] dark:text-[#FDF2F4]"
            >
              Student PIN Portal
            </Link>
          )}
          <Link
            href="/"
            className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] px-5 py-2.5 text-sm font-semibold text-[#5E454C] dark:text-rose-200/80"
          >
            Back to Home
          </Link>
        </div>
      </div>
    );
  }

  if (role !== 'admin' && !activeTuition) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#EBE3E2] dark:bg-[#0E0307] p-6 text-center space-y-5">
        <ClassoraLogo size="lg" />
        <div className="max-w-md w-full rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-6 shadow-editorial space-y-4">
          <h1 className="text-xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
            {role === 'parent'
              ? 'Not Enrolled in Any Class'
              : 'Workspace Not Found'}
          </h1>
          <p className="text-sm text-[#5E454C] dark:text-rose-200/75">
            {role === 'parent'
              ? `Signed in as ${currentUser.full_name}. You are not currently linked to an active class (or your access was removed by your tutor).`
              : `Signed in as ${currentUser.full_name}. No tuition workspace is currently linked to your account.`}
          </p>
          <div className="flex flex-wrap justify-center gap-2.5 pt-1">
            {role === 'parent' && (
              <Link
                href="/contact"
                className="rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors"
              >
                Ask Tutor / Support
              </Link>
            )}
            <button
              type="button"
              onClick={async () => {
                await logout();
                router.replace('/');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-950/15 dark:border-rose-200/15 px-4 py-2 text-sm font-semibold text-[#BE123C] dark:text-[#FDA4AF] hover:bg-[#FFF1F2] dark:hover:bg-[#260912] cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isStaffPaused =
    role === 'tutor' &&
    Boolean(currentUser.is_staff && currentUser.staff_active === false);

  if (isStaffPaused) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#EBE3E2] dark:bg-[#0E0307] p-6 text-center space-y-5">
        <ClassoraLogo size="lg" />
        <div className="max-w-md w-full rounded-2xl border border-[#FDE68A] dark:border-amber-800/70 bg-white dark:bg-[#19050B] p-7 shadow-editorial space-y-4">
          <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFFBEB] dark:bg-amber-950/60 border border-[#FDE68A] text-[#B45309]">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
            Staff Access Paused
          </h1>
          <p className="text-xs sm:text-sm text-[#5E454C] dark:text-rose-200/75 leading-relaxed">
            Your Co-Teacher / Assistant access for <strong>{activeTuition?.name || 'this class'}</strong> has been paused by the Primary Tuition Owner.
          </p>
          <button
            type="button"
            onClick={async () => {
              await logout();
              router.replace('/');
            }}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#260912] px-4 py-2.5 text-sm font-semibold text-[#1B0D11] dark:text-[#FDF2F4] hover:bg-[#FFF1F2] dark:hover:bg-[#350D1A] cursor-pointer"
          >
            <LogOut className="h-4 w-4" /> Sign Out
          </button>
        </div>
      </div>
    );
  }

  const isSuspendedLockout =
    Boolean(activeTuition && !activeTuition.is_active) &&
    role !== 'admin' &&
    (role === 'tutor' || Boolean(activeTuition?.suspended_strict));

  const isParentSafePause =
    role === 'parent' && Boolean(activeTuition && !activeTuition.is_active && !activeTuition.suspended_strict);

  if (isSuspendedLockout && activeTuition) {
    const supportMsg = encodeURIComponent(
      `Hello BatchFlow Admin, my workspace "${activeTuition.name}" (${activeTuition.slug}) is currently paused/suspended. Please help reactivate it.`
    );
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#EBE3E2] dark:bg-[#0E0307] p-6 text-center space-y-5">
        <ClassoraLogo size="lg" />
        <div className="max-w-md w-full rounded-2xl border border-[#FECDD3] dark:border-rose-800/70 bg-white dark:bg-[#19050B] p-7 shadow-editorial space-y-4">
          <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFF1F2] dark:bg-rose-950/60 border border-[#FECDD3] dark:border-rose-800 text-[#BE123C] dark:text-rose-300">
            <Lock className="h-6 w-6" />
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#BE123C] dark:text-rose-300">
            <span className="h-1.5 w-1.5 rounded-full bg-[#BE123C]" />
            Workspace Suspended
          </span>
          <h1 className="text-xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
            {activeTuition.name} is temporarily paused
          </h1>
          <p className="text-xs sm:text-sm text-[#5E454C] dark:text-rose-200/75 leading-relaxed">
            {role === 'tutor'
              ? activeTuition.suspension_reason?.trim() ||
                'Your BatchFlow workspace has been paused by the Platform Administrator. All student, attendance, and fee actions are locked until reactivation.'
              : 'This class portal is currently paused by the Platform Administrator. Please reach out to your tutor or BatchFlow Support.'}
          </p>
          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            {role === 'tutor' && (
              <a
                href={`https://wa.me/918879606491?text=${supportMsg}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#25D366] hover:bg-[#16A34A] px-4 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm"
              >
                <WhatsAppIcon className="h-4 w-4" />
                Contact BatchFlow Admin
              </a>
            )}
            <button
              type="button"
              onClick={async () => {
                await logout();
                router.replace('/');
              }}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#260912] px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#1B0D11] dark:text-[#FDF2F4] hover:bg-[#FFF1F2] dark:hover:bg-[#350D1A] cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#EBE3E2] dark:bg-[#0E0307] text-[#1B0D11] dark:text-[#FDF2F4] flex flex-col">
      {isParentSafePause && activeTuition && (
        <div className="bg-[#FFFBEB] dark:bg-amber-950/60 border-b border-[#FDE68A] dark:border-amber-800 px-4 py-2.5 text-xs text-[#92400E] dark:text-amber-200 text-center font-medium">
          <strong>Notice:</strong> {activeTuition.name} is temporarily paused on BatchFlow. New fee payments, UPI QR links &amp; homework uploads are disabled — your historical attendance &amp; <strong>PDF Fee Receipts</strong> remain safe to download.
        </div>
      )}

      {mode === 'local' && (
        <div className="bg-[#1B0D11] dark:bg-[#19050B] text-[#FDF2F4] px-4 py-1.5 text-xs flex flex-wrap items-center justify-between gap-2 border-b border-rose-950/30 dark:border-rose-200/15">
          <span>
            <strong>Local Workspace Mode</strong> — Isolated preview for{' '}
            <strong>{activeTuition?.name}</strong> (connect Supabase in{' '}
            <code className="font-mono-num">.env.local</code> for cloud sync).
          </span>
          <Link href="/" className="underline text-[#FDA4AF] text-[11px]">
            Landing Page
          </Link>
        </div>
      )}

      <div className="flex flex-1 min-h-0">
        {/* Desktop Collapsible Editorial Sidebar with Shared-Element Spring Pill */}
        <aside
          className={cn(
            'hidden md:flex flex-col shrink-0 border-r border-rose-950/12 dark:border-rose-200/15 bg-white/95 dark:bg-[#19050B] transition-[width] duration-200 sticky top-0 h-screen',
            collapsed ? 'w-[78px]' : 'w-64'
          )}
        >
          <div
            className={cn(
              'border-b border-rose-950/10 dark:border-rose-200/10',
              collapsed
                ? 'flex flex-col items-center justify-center gap-2.5 px-2 py-3.5'
                : 'flex items-center justify-between px-4 py-4'
            )}
          >
            <Link
              href="/"
              title="BatchFlow Home"
              className={cn('overflow-hidden', collapsed && 'flex items-center justify-center')}
            >
              <ClassoraLogo
                size="sm"
                showWordmark={!collapsed}
                subtitle={!collapsed ? activeTuition?.name || 'Platform Admin' : undefined}
              />
            </Link>
            <button
              type="button"
              onClick={() => setCollapsed(!collapsed)}
              aria-label="Toggle sidebar"
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className={cn(
                'flex items-center justify-center text-[#5E454C] dark:text-rose-200/75 hover:bg-[#FFF1F2] dark:hover:bg-[#260912] hover:text-[#BE123C] dark:hover:text-[#FDA4AF] transition-colors cursor-pointer',
                collapsed
                  ? 'h-7 w-11 rounded-lg border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#260912]'
                  : 'rounded-lg p-1.5'
              )}
            >
              {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
            </button>
          </div>

          <nav
            className={cn(
              'flex-1 overflow-y-auto py-4',
              collapsed ? 'px-2 flex flex-col items-center gap-2' : 'px-3 space-y-1'
            )}
          >
            {navItems.map((item) => {
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={collapsed ? item.label : undefined}
                  aria-label={item.label}
                  className={cn(
                    'relative flex items-center rounded-xl text-sm font-medium transition-colors',
                    collapsed ? 'h-11 w-11 justify-center p-0 shrink-0' : 'gap-3 px-3 py-2.5',
                    isActive
                      ? 'text-white'
                      : 'text-[#5E454C] dark:text-rose-200/75 hover:text-[#1B0D11] dark:hover:text-white hover:bg-[#FFF1F2]/75 dark:hover:bg-[#260912]'
                  )}
                >
                  {isActive && (
                    <motion.span
                      layoutId="activeNavPill"
                      transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                      className="absolute inset-0 rounded-xl bg-[#BE123C] dark:bg-[#E11D48] shadow-sm"
                    />
                  )}
                  <span className="relative z-10 shrink-0">{item.icon}</span>
                  {collapsed && item.badge !== undefined && item.badge > 0 && (
                    <span
                      aria-label={`${item.badge} notifications`}
                      className={cn(
                        'absolute top-1.5 right-1.5 z-20 h-2 w-2 rounded-full ring-2',
                        isActive
                          ? 'bg-amber-300 ring-[#BE123C] dark:ring-[#E11D48]'
                          : 'bg-[#E11D48] ring-white dark:ring-[#19050B]'
                      )}
                    />
                  )}
                  {!collapsed && (
                    <span className="relative z-10 flex-1 truncate">{item.label}</span>
                  )}
                  {!collapsed && item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={cn(
                        'relative z-10 rounded-md px-1.5 py-0.5 text-[11px] font-semibold font-mono-num',
                        isActive
                          ? 'bg-white/20 text-white'
                          : 'text-[#B45309] dark:text-amber-300'
                      )}
                    >
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          <div
            className={cn(
              'border-t border-rose-950/10 dark:border-rose-200/10',
              collapsed ? 'px-2 py-3 flex flex-col items-center gap-2' : 'p-3 space-y-2'
            )}
          >
            {activeTuition && (
              <Link
                href={`/t/${activeTuition.slug}`}
                target="_blank"
                rel="noopener noreferrer"
                title={collapsed ? 'Public Mini-Site' : undefined}
                aria-label="Public Mini-Site"
                className={cn(
                  'flex items-center rounded-xl border border-rose-950/15 dark:border-rose-200/15 text-xs font-medium text-[#1B0D11] dark:text-[#FDF2F4] hover:bg-[#FFF1F2] dark:hover:bg-[#260912] transition-colors',
                  collapsed ? 'h-11 w-11 justify-center p-0' : 'gap-2 px-3 py-2'
                )}
              >
                <ExternalLink className="h-4 w-4 shrink-0 text-[#BE123C] dark:text-[#FDA4AF]" />
                {!collapsed && <span className="truncate">Public Mini-Site</span>}
              </Link>
            )}
            <button
              type="button"
              title={collapsed ? 'Sign Out' : undefined}
              aria-label="Sign Out"
              onClick={async () => {
                await logout();
                router.replace('/');
              }}
              className={cn(
                'flex items-center rounded-xl text-xs font-semibold text-[#BE123C] dark:text-rose-400 hover:bg-[#FFF1F2] dark:hover:bg-rose-950/40 transition-colors cursor-pointer',
                collapsed ? 'h-11 w-11 justify-center p-0' : 'w-full gap-2 px-3 py-2'
              )}
            >
              <LogOut className="h-4 w-4 shrink-0" />
              {!collapsed && <span>Sign Out</span>}
            </button>
          </div>
        </aside>

        {/* Main Content Area */}
        <div className="flex-1 flex flex-col min-w-0 overflow-x-clip">
          <header className="sticky top-0 z-30 border-b border-rose-950/12 dark:border-rose-200/15 bg-[#EBE3E2]/90 dark:bg-[#0E0307]/90 backdrop-blur-xl px-4 sm:px-6 py-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(true)}
                  aria-label="Open navigation menu"
                  className="md:hidden rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white/80 dark:bg-[#19050B] p-2 text-[#1B0D11] dark:text-[#FDF2F4] hover:bg-[#FFF1F2] dark:hover:bg-[#260912] cursor-pointer"
                >
                  <Menu className="h-4 w-4" />
                </button>
                <div className="md:hidden">
                  <Link href="/">
                    <ClassoraLogo size="sm" showWordmark={false} />
                  </Link>
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#BE123C] dark:text-[#FDA4AF] truncate">
                    {activeTuition ? activeTuition.name : 'BatchFlow Founder Admin'}
                  </p>
                  <p className="text-xs text-[#5E454C] dark:text-rose-200/75 truncate">
                    {currentUser.full_name} ·{' '}
                    <span className="capitalize">
                      {currentUser.is_staff
                        ? currentUser.staff_title || 'Co-Teacher'
                        : currentUser.role.replace('_', ' ')}
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 sm:gap-3">
                {onSearchChange !== undefined && (
                  <ExpandableSearch
                    value={searchQuery ?? ''}
                    onChange={onSearchChange}
                    placeholder="Quick search"
                    expandedWidthClass="w-36 sm:w-56"
                    className="hidden sm:flex"
                  />
                )}

                <ThemeToggle />

                <button
                  type="button"
                  onClick={async () => {
                    await logout();
                    router.replace('/');
                  }}
                  title="Sign Out"
                  className="md:hidden rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white/80 dark:bg-[#19050B] p-2 text-[#BE123C] dark:text-rose-400 hover:bg-[#FFF1F2] dark:hover:bg-[#260912] cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            </div>
          </header>

          <main className="flex-1 px-4 sm:px-6 py-6 pb-24 md:pb-10 max-w-7xl w-full mx-auto">
            {children}
          </main>
        </div>
      </div>

      {/* Mobile Slide-Over Navigation Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 md:hidden bg-[#0E0307]/60 backdrop-blur-xs flex"
            onClick={() => setMobileMenuOpen(false)}
          >
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 32 }}
              onClick={(e) => e.stopPropagation()}
              className="w-72 max-w-[85vw] h-full bg-white dark:bg-[#19050B] border-r border-rose-950/15 dark:border-rose-200/15 flex flex-col shadow-2xl"
            >
              <div className="flex items-center justify-between px-4 py-4 border-b border-rose-950/10 dark:border-rose-200/10">
                <ClassoraLogo
                  size="sm"
                  subtitle={activeTuition?.name || 'BatchFlow'}
                />
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="rounded-lg p-1.5 text-[#5E454C] dark:text-rose-200/75 hover:bg-[#FFF1F2] dark:hover:bg-[#260912] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
                {navItems.map((item) => {
                  const isActive = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className={cn(
                        'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                        isActive
                          ? 'bg-[#BE123C] dark:bg-[#E11D48] text-white'
                          : 'text-[#5E454C] dark:text-rose-200/80 hover:bg-[#FFF1F2] dark:hover:bg-[#260912]'
                      )}
                    >
                      <span className="shrink-0">{item.icon}</span>
                      <span className="flex-1 truncate">{item.label}</span>
                      {item.badge !== undefined && item.badge > 0 && (
                        <span
                          className={cn(
                            'rounded-md px-1.5 py-0.5 text-[11px] font-semibold font-mono-num',
                            isActive
                              ? 'bg-white/20 text-white'
                              : 'text-[#B45309] dark:text-amber-300'
                          )}
                        >
                          {item.badge}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </nav>
              <div className="border-t border-rose-950/10 dark:border-rose-200/10 p-3 space-y-2">
                {activeTuition && (
                  <Link
                    href={`/t/${activeTuition.slug}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center gap-2 rounded-xl border border-rose-950/15 dark:border-rose-200/15 px-3 py-2 text-xs font-medium text-[#1B0D11] dark:text-[#FDF2F4] hover:bg-[#FFF1F2] dark:hover:bg-[#260912]"
                  >
                    <ExternalLink className="h-4 w-4 text-[#BE123C] dark:text-[#FDA4AF]" />
                    Public Mini-Site
                  </Link>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    setMobileMenuOpen(false);
                    await logout();
                    router.replace('/');
                  }}
                  className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-[#BE123C] dark:text-rose-400 hover:bg-[#FFF1F2] dark:hover:bg-rose-950/40 cursor-pointer"
                >
                  <LogOut className="h-4 w-4" /> Sign Out
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile Bottom Floating React Bits Dock (< 768px) */}
      <div className="fixed inset-x-0 bottom-0 h-20 z-40 pointer-events-none md:hidden [&>div]:pointer-events-auto">
        <Dock
          items={dockItems}
          theme={theme === 'dark' ? 'dark' : 'light'}
          baseItemSize={40}
          magnification={52}
          panelHeight={54}
          gap={6}
          showLabels={true}
          showIndicators={true}
          showBadges={true}
          accentColor="#BE123C"
          badgeColor="#E11D48"
        />
      </div>
    </div>
    );
  };

  return (
    <SkeletonHandoff
      loading={!ready || wrongRoleRedirect}
      skeleton={<PortalWorkspaceSkeleton />}
      contentKey={!ready || wrongRoleRedirect ? 'loading' : `shell-${currentUser?.id || 'guest'}`}
    >
      {!ready || wrongRoleRedirect ? null : renderResolvedShell()}
    </SkeletonHandoff>
  );
}
