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
  Search,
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
import { BatchFlowLoader } from '@/components/ui/BatchFlowLoader';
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

  if (!ready || wrongRoleRedirect) {
    return (
      <BatchFlowLoader
        label={wrongRoleRedirect ? 'Redirecting to your portal...' : 'Loading BatchFlow workspace...'}
      />
    );
  }

  if (!currentUser) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F9F9FB] dark:bg-[#09090B] p-6 text-center space-y-5">
        <ClassoraLogo size="lg" />
        <h1 className="text-2xl font-bold text-[#09090B] dark:text-white">
          {role === 'admin'
            ? 'Platform Admin Sign In Required'
            : role === 'parent'
              ? 'Sign In to Your Parent Portal'
              : 'Sign In to Your Coaching Workspace'}
        </h1>
        <p className="max-w-md text-sm text-[#52525B] dark:text-zinc-400">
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
            className="rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] px-5 py-2.5 text-sm font-semibold text-white shadow-sm"
          >
            {role === 'admin' ? 'Admin Sign In' : 'Login'}
          </Link>
          {role === 'tutor' && (
            <Link
              href="/register"
              className="rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] px-5 py-2.5 text-sm font-semibold text-[#09090B] dark:text-white"
            >
              Create Free Class
            </Link>
          )}
          {role === 'parent' && (
            <Link
              href="/student-login"
              className="rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] px-5 py-2.5 text-sm font-semibold text-[#09090B] dark:text-white"
            >
              Student PIN Portal
            </Link>
          )}
          <Link
            href="/"
            className="rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] px-5 py-2.5 text-sm font-semibold text-[#52525B] dark:text-zinc-300"
          >
            Back to Home
          </Link>
        </div>
      </div>
    );
  }

  if (role !== 'admin' && !activeTuition) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F9F9FB] dark:bg-[#09090B] p-6 text-center space-y-5">
        <ClassoraLogo size="lg" />
        <div className="max-w-md w-full rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-6 shadow-editorial space-y-4">
          <h1 className="text-xl font-bold text-[#09090B] dark:text-white">
            {role === 'parent'
              ? 'Not Enrolled in Any Class'
              : 'Workspace Not Found'}
          </h1>
          <p className="text-sm text-[#52525B] dark:text-zinc-400">
            {role === 'parent'
              ? `Signed in as ${currentUser.full_name}. You are not currently linked to an active class (or your access was removed by your tutor).`
              : `Signed in as ${currentUser.full_name}. No tuition workspace is currently linked to your account.`}
          </p>
          <div className="flex flex-wrap justify-center gap-2.5 pt-1">
            {role === 'parent' && (
              <Link
                href="/contact"
                className="rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] px-4 py-2 text-sm font-semibold text-white shadow-sm"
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
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4E4E7] dark:border-white/10 px-4 py-2 text-sm font-semibold text-[#BE123C] hover:bg-[#FFF1F2] cursor-pointer"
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
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F9F9FB] dark:bg-[#09090B] p-6 text-center space-y-5">
        <ClassoraLogo size="lg" />
        <div className="max-w-md w-full rounded-2xl border border-[#FDE68A] dark:border-amber-800/70 bg-white dark:bg-[#121215] p-7 shadow-editorial space-y-4">
          <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFFBEB] dark:bg-amber-950/60 border border-[#FDE68A] text-[#B45309]">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-[#09090B] dark:text-white">
            Staff Access Paused
          </h1>
          <p className="text-xs sm:text-sm text-[#52525B] dark:text-zinc-400 leading-relaxed">
            Your Co-Teacher / Assistant access for <strong>{activeTuition?.name || 'this class'}</strong> has been paused by the Primary Tuition Owner.
          </p>
          <button
            type="button"
            onClick={async () => {
              await logout();
              router.replace('/');
            }}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-[#09090B] dark:text-white hover:bg-zinc-100 cursor-pointer"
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
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F9F9FB] dark:bg-[#09090B] p-6 text-center space-y-5">
        <ClassoraLogo size="lg" />
        <div className="max-w-md w-full rounded-2xl border border-[#FECDD3] dark:border-rose-800/70 bg-white dark:bg-[#121215] p-7 shadow-editorial space-y-4">
          <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFF1F2] dark:bg-rose-950/60 border border-[#FECDD3] dark:border-rose-800 text-[#BE123C] dark:text-rose-300">
            <Lock className="h-6 w-6" />
          </div>
          <span className="inline-flex rounded-full bg-[#FFF1F2] dark:bg-rose-950/50 border border-[#FECDD3] dark:border-rose-800 px-3 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#BE123C] dark:text-rose-300">
            Workspace Suspended
          </span>
          <h1 className="text-xl font-bold text-[#09090B] dark:text-white">
            {activeTuition.name} is temporarily paused
          </h1>
          <p className="text-xs sm:text-sm text-[#52525B] dark:text-zinc-400 leading-relaxed">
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
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#09090B] dark:text-white hover:bg-zinc-100 cursor-pointer"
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
    <div className="min-h-screen bg-[#F9F9FB] dark:bg-[#09090B] text-[#09090B] dark:text-zinc-50 flex flex-col">
      {isParentSafePause && activeTuition && (
        <div className="bg-[#FFFBEB] dark:bg-amber-950/60 border-b border-[#FDE68A] dark:border-amber-800 px-4 py-2.5 text-xs text-[#92400E] dark:text-amber-200 text-center font-medium">
          <strong>Notice:</strong> {activeTuition.name} is temporarily paused on BatchFlow. New fee payments, UPI QR links &amp; homework uploads are disabled — your historical attendance &amp; <strong>PDF Fee Receipts</strong> remain safe to download.
        </div>
      )}

      {mode === 'local' && (
        <div className="bg-[#09090B] dark:bg-[#121215] text-zinc-100 px-4 py-1.5 text-xs flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800">
          <span>
            <strong>Local Workspace Mode</strong> — Isolated preview for{' '}
            <strong>{activeTuition?.name}</strong> (connect Supabase in{' '}
            <code className="font-mono-num">.env.local</code> for cloud sync).
          </span>
          <Link href="/" className="underline text-[#93C5FD] text-[11px]">
            Landing Page
          </Link>
        </div>
      )}

      <div className="flex flex-1 min-h-0">
        {/* Desktop Collapsible Editorial Sidebar with Shared-Element Spring Pill */}
        <aside
          className={cn(
            'hidden md:flex flex-col shrink-0 border-r border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] transition-[width] duration-200 sticky top-0 h-screen',
            collapsed ? 'w-[78px]' : 'w-64'
          )}
        >
          <div
            className={cn(
              'border-b border-zinc-100 dark:border-white/[0.06]',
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
                'flex items-center justify-center text-[#52525B] dark:text-zinc-400 hover:bg-[#F0F9FF] dark:hover:bg-zinc-800 hover:text-[#1D4ED8] dark:hover:text-white transition-colors cursor-pointer',
                collapsed
                  ? 'h-7 w-11 rounded-lg border border-[#E4E4E7] dark:border-white/10 bg-[#F8F9FC] dark:bg-white/[0.04]'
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
                      : 'text-[#52525B] dark:text-zinc-400 hover:text-[#09090B] dark:hover:text-white hover:bg-[#F0F9FF]/70 dark:hover:bg-zinc-800/60'
                  )}
                >
                  {isActive && (
                    <motion.span
                      layoutId="activeNavPill"
                      transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                      className="absolute inset-0 rounded-xl bg-[#1D4ED8] dark:bg-[#3B82F6] shadow-sm"
                    />
                  )}
                  <span className="relative z-10 shrink-0">{item.icon}</span>
                  {collapsed && item.badge !== undefined && item.badge > 0 && (
                    <span
                      aria-label={`${item.badge} notifications`}
                      className={cn(
                        'absolute top-1.5 right-1.5 z-20 h-2 w-2 rounded-full ring-2',
                        isActive
                          ? 'bg-amber-300 ring-[#1D4ED8] dark:ring-[#3B82F6]'
                          : 'bg-rose-500 ring-white dark:ring-[#121215]'
                      )}
                    />
                  )}
                  {!collapsed && (
                    <span className="relative z-10 flex-1 truncate">{item.label}</span>
                  )}
                  {!collapsed && item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={cn(
                        'relative z-10 rounded-full px-2 py-0.5 text-[11px] font-semibold font-mono-num',
                        isActive
                          ? 'bg-white text-[#1D4ED8]'
                          : 'bg-[#FFFBEB] border border-[#FDE68A] text-[#B45309] dark:bg-amber-950/60 dark:border-amber-800 dark:text-amber-300'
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
              'border-t border-zinc-100 dark:border-white/[0.06]',
              collapsed ? 'px-2 py-3 flex flex-col items-center gap-2' : 'p-3 space-y-2'
            )}
          >
            {activeTuition && (
              <Link
                href={`/t/${activeTuition.slug}`}
                target="_blank"
                title={collapsed ? 'Public Mini-Site' : undefined}
                aria-label="Public Mini-Site"
                className={cn(
                  'flex items-center rounded-xl border border-[#E4E4E7] dark:border-white/10 text-xs font-medium text-[#09090B] dark:text-zinc-200 hover:bg-[#F0F9FF]/60 dark:hover:bg-zinc-800 transition-colors',
                  collapsed ? 'h-11 w-11 justify-center p-0' : 'gap-2 px-3 py-2'
                )}
              >
                <ExternalLink className="h-4 w-4 shrink-0 text-[#1D4ED8] dark:text-[#3B82F6]" />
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
                'flex items-center rounded-xl text-xs font-semibold text-[#BE123C] dark:text-rose-400 hover:bg-[#FFF1F2] dark:hover:bg-rose-950/30 transition-colors cursor-pointer',
                collapsed ? 'h-11 w-11 justify-center p-0' : 'w-full gap-2 px-3 py-2'
              )}
            >
              <LogOut className="h-4 w-4 shrink-0" />
              {!collapsed && <span>Sign Out</span>}
            </button>
          </div>
        </aside>

        {/* Main Content Area */}
        <div className="flex-1 flex flex-col min-w-0">
          <header className="sticky top-0 z-30 border-b border-[#E4E4E7] dark:border-white/[0.08] bg-white/85 dark:bg-[#09090B]/85 backdrop-blur-xl px-4 sm:px-6 py-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(true)}
                  aria-label="Open navigation menu"
                  className="md:hidden rounded-xl border border-[#E4E4E7] dark:border-white/10 p-2 text-[#09090B] dark:text-zinc-200 hover:bg-[#F0F9FF] dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <Menu className="h-4 w-4" />
                </button>
                <div className="md:hidden">
                  <Link href="/">
                    <ClassoraLogo size="sm" showWordmark={false} />
                  </Link>
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#1D4ED8] dark:text-[#3B82F6] truncate">
                    {activeTuition ? activeTuition.name : 'BatchFlow Founder Admin'}
                  </p>
                  <p className="text-xs text-[#52525B] dark:text-zinc-400 truncate">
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
                  <div className="hidden md:flex items-center gap-2 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-[#121215] px-3 py-1.5 w-56">
                    <Search className="h-3.5 w-3.5 text-zinc-400" />
                    <input
                      type="text"
                      value={searchQuery ?? ''}
                      onChange={(e) => onSearchChange(e.target.value)}
                      placeholder="Quick search..."
                      className="w-full bg-transparent text-xs outline-none"
                    />
                  </div>
                )}

                <ThemeToggle />

                <button
                  type="button"
                  onClick={async () => {
                    await logout();
                    router.replace('/');
                  }}
                  title="Sign Out"
                  className="md:hidden rounded-xl border border-[#E4E4E7] dark:border-white/10 p-2 text-[#BE123C] dark:text-rose-400 hover:bg-[#FFF1F2] dark:hover:bg-rose-950/40 cursor-pointer"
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
            className="fixed inset-0 z-50 md:hidden bg-black/45 backdrop-blur-xs flex"
            onClick={() => setMobileMenuOpen(false)}
          >
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 32 }}
              onClick={(e) => e.stopPropagation()}
              className="w-72 max-w-[85vw] h-full bg-white dark:bg-[#121215] border-r border-[#E4E4E7] dark:border-white/10 flex flex-col shadow-2xl"
            >
              <div className="flex items-center justify-between px-4 py-4 border-b border-zinc-100 dark:border-white/[0.06]">
                <ClassoraLogo
                  size="sm"
                  subtitle={activeTuition?.name || 'BatchFlow'}
                />
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="rounded-lg p-1.5 text-[#52525B] hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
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
                          ? 'bg-[#1D4ED8] dark:bg-[#3B82F6] text-white'
                          : 'text-[#52525B] dark:text-zinc-300 hover:bg-[#F0F9FF]/70 dark:hover:bg-zinc-800'
                      )}
                    >
                      <span className="shrink-0">{item.icon}</span>
                      <span className="flex-1 truncate">{item.label}</span>
                      {item.badge !== undefined && item.badge > 0 && (
                        <span
                          className={cn(
                            'rounded-full px-2 py-0.5 text-[11px] font-semibold font-mono-num',
                            isActive
                              ? 'bg-white text-[#1D4ED8]'
                              : 'bg-[#FFFBEB] border border-[#FDE68A] text-[#B45309] dark:bg-amber-950/60 dark:text-amber-300'
                          )}
                        >
                          {item.badge}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </nav>
              <div className="border-t border-zinc-100 dark:border-white/[0.06] p-3 space-y-2">
                {activeTuition && (
                  <Link
                    href={`/t/${activeTuition.slug}`}
                    target="_blank"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center gap-2 rounded-xl border border-[#E4E4E7] dark:border-white/10 px-3 py-2 text-xs font-medium"
                  >
                    <ExternalLink className="h-4 w-4 text-[#1D4ED8]" />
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
                  className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-[#BE123C] dark:text-rose-400 hover:bg-[#FFF1F2] dark:hover:bg-rose-950/30 cursor-pointer"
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
          accentColor="#1D4ED8"
          badgeColor="#1D4ED8"
        />
      </div>
    </div>
  );
}
