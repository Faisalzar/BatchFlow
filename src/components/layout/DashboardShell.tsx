'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  Award,
  BookOpen,
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  RotateCcw,
  Search,
  Settings,
  Shield,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import { ClassoraLogo } from '@/components/brand/Logo';
import { ThemeToggle, useTheme } from '@/components/providers/ThemeProvider';
import { Dock, type DockItemData } from '@/components/reactbits';
import { useClassora } from '@/lib/data-provider';
import { detectActiveSession } from '@/lib/upi';
import { cn } from '@/lib/utils';

interface NavItem {
  label: string;
  shortLabel: string;
  href: string;
  icon: React.ReactNode;
  badge?: number;
}

interface DashboardShellProps {
  role: 'tutor' | 'parent' | 'admin';
  children: React.ReactNode;
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
  activeSession?: string;
  onSessionChange?: (s: string) => void;
}

export function DashboardShell({
  role,
  children,
  searchQuery,
  onSearchChange,
  activeSession,
  onSessionChange,
}: DashboardShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    ready,
    mode,
    currentUser,
    activeTuition,
    fees,
    inquiries,
    enterDemoMode,
    resetDemoSandbox,
    logout,
  } = useClassora();

  const [collapsed, setCollapsed] = useState(false);
  const { theme } = useTheme();

  const pendingVerifications = useMemo(
    () => fees.filter((f) => f.status === 'verification_pending').length,
    [fees]
  );
  const newInquiriesCount = useMemo(
    () => inquiries.filter((i) => i.status === 'new').length,
    [inquiries]
  );

  const navItems: NavItem[] = useMemo(() => {
    if (role === 'tutor') {
      return [
        { label: 'Overview', shortLabel: 'Home', href: '/tutor', icon: <LayoutDashboard className="h-4 w-4" /> },
        { label: 'Attendance', shortLabel: 'Attend', href: '/tutor/attendance', icon: <CalendarCheck2 className="h-4 w-4" /> },
        { label: 'Students', shortLabel: 'Students', href: '/tutor/students', icon: <Users className="h-4 w-4" /> },
        { label: 'Homework', shortLabel: 'HW', href: '/tutor/homework', icon: <BookOpen className="h-4 w-4" /> },
        {
          label: 'Fee Ledger',
          shortLabel: 'Fees',
          href: '/tutor/fees',
          icon: <IndianRupee className="h-4 w-4" />,
          badge: pendingVerifications,
        },
        { label: 'Tests & Quizzes', shortLabel: 'Tests', href: '/tutor/tests', icon: <Award className="h-4 w-4" /> },
        {
          label: 'Settings & Leads',
          shortLabel: 'Setup',
          href: '/tutor/settings',
          icon: <Settings className="h-4 w-4" />,
          badge: newInquiriesCount,
        },
      ];
    }

    if (role === 'parent') {
      return [
        { label: 'Daily Feed', shortLabel: 'Feed', href: '/parent', icon: <LayoutDashboard className="h-4 w-4" /> },
        { label: 'Fees & UPI / Cash', shortLabel: 'Fees', href: '/parent/fees', icon: <IndianRupee className="h-4 w-4" /> },
        { label: 'Progress & Reports', shortLabel: 'Progress', href: '/parent/progress', icon: <TrendingUp className="h-4 w-4" /> },
      ];
    }

    return [
      { label: 'Platform Admin', shortLabel: 'Admin', href: '/admin', icon: <Shield className="h-4 w-4" /> },
    ];
  }, [role, pendingVerifications, newInquiriesCount]);

  const dockItems: DockItemData[] = navItems.map((item) => ({
    label: item.shortLabel,
    icon: item.icon,
    active: pathname === item.href,
    badge: item.badge && item.badge > 0 ? item.badge : undefined,
    onClick: () => router.push(item.href),
  }));

  const currentSlot =
    activeSession ||
    (activeTuition ? detectActiveSession(activeTuition.sessions_offered) : 'Morning');

  if (!ready) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8F9FC] dark:bg-[#09090B] text-sm text-[#475569] dark:text-slate-400">
        Loading BatchFlow workspace...
      </div>
    );
  }

  if (!currentUser || (role !== 'admin' && !activeTuition)) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F8F9FC] dark:bg-[#09090B] p-6 text-center space-y-5">
        <ClassoraLogo size="lg" />
        <h1 className="text-2xl font-bold text-[#0F172A] dark:text-white">
          Sign In or Try a Demo Sandbox
        </h1>
        <p className="max-w-md text-sm text-[#475569] dark:text-slate-400">
          Connect to your tuition workspace or launch an isolated fictional demo workspace to explore all features.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link
            href="/login"
            className="rounded-xl bg-[#4F46E5] hover:bg-[#4338CA] px-5 py-2.5 text-sm font-semibold text-white shadow-sm"
          >
            Login
          </Link>
          <Link
            href="/register"
            className="rounded-xl border border-[#E2E8F0] dark:border-white/10 bg-white dark:bg-[#121216] px-5 py-2.5 text-sm font-semibold text-[#0F172A] dark:text-white"
          >
            Create Free Class
          </Link>
          <button
            type="button"
            onClick={() =>
              enterDemoMode(
                role === 'parent'
                  ? 'parent_deshmukh'
                  : role === 'admin'
                    ? 'admin'
                    : 'tutor_brightspark'
              )
            }
            className="rounded-xl bg-[#059669] hover:bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white cursor-pointer"
          >
            Launch Demo Sandbox
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8F9FC] dark:bg-[#09090B] text-[#0F172A] dark:text-slate-50 flex flex-col">
      {/* Editorial Demo Sandbox Banner */}
      {mode === 'demo' && (
        <div className="bg-[#0F172A] dark:bg-[#121216] border-b border-slate-800 text-slate-100 px-4 py-2 text-xs font-medium flex flex-wrap items-center justify-between gap-2 z-50">
          <div className="flex items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 text-[#818CF8] shrink-0" />
            <span>
              <strong className="text-white">Demo Sandbox Mode</strong> — Create a real account to save your own tuition data.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                enterDemoMode('tutor_brightspark');
                router.push('/tutor');
              }}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                activeTuition?.slug === 'brightspark-demo' && role === 'tutor'
                  ? 'bg-[#4F46E5] text-white'
                  : 'bg-white/10 hover:bg-white/20 text-slate-200'
              }`}
            >
              BrightSpark (KG–10th)
            </button>
            <button
              type="button"
              onClick={() => {
                enterDemoMode('tutor_vertex');
                router.push('/tutor');
              }}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                activeTuition?.slug === 'vertex-demo' && role === 'tutor'
                  ? 'bg-[#4F46E5] text-white'
                  : 'bg-white/10 hover:bg-white/20 text-slate-200'
              }`}
            >
              Vertex (11th–12th &amp; NEET)
            </button>
            <button
              type="button"
              onClick={() => {
                enterDemoMode('parent_deshmukh');
                router.push('/parent');
              }}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                role === 'parent'
                  ? 'bg-[#059669] text-white'
                  : 'bg-white/10 hover:bg-white/20 text-zinc-200'
              }`}
            >
              Parent View
            </button>
            <button
              type="button"
              onClick={resetDemoSandbox}
              title="Reset demo sandbox"
              className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/20 px-2 py-1 text-[11px] font-semibold text-zinc-200 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" /> Reset
            </button>
            <Link
              href="/register"
              className="rounded-lg bg-white text-[#09090B] px-2.5 py-1 text-[11px] font-semibold hover:bg-zinc-200"
            >
              Create Real Account
            </Link>
          </div>
        </div>
      )}

      {mode === 'local' && (
        <div className="bg-[#0F172A] dark:bg-[#121216] text-slate-100 px-4 py-1.5 text-xs flex flex-wrap items-center justify-between gap-2 border-b border-slate-800">
          <span>
            <strong>Local Workspace Mode</strong> — Isolated preview for{' '}
            <strong>{activeTuition?.name}</strong> (connect Supabase in{' '}
            <code className="font-mono-num">.env.local</code> for cloud sync).
          </span>
          <Link href="/" className="underline text-[#A5B4FC] text-[11px]">
            Landing Page
          </Link>
        </div>
      )}

      <div className="flex flex-1 min-h-0">
        {/* Desktop Collapsible Editorial Sidebar with Shared-Element Spring Pill */}
        <aside
          className={cn(
            'hidden md:flex flex-col shrink-0 border-r border-[#E2E8F0] dark:border-white/[0.08] bg-white dark:bg-[#121216] transition-all duration-200 sticky top-0 h-screen',
            collapsed ? 'w-[76px]' : 'w-64'
          )}
        >
          <div className="flex items-center justify-between px-4 py-4 border-b border-slate-100 dark:border-white/[0.06]">
            <Link href="/" className="overflow-hidden">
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
              className="rounded-lg p-1.5 text-[#475569] dark:text-slate-400 hover:bg-[#EEF2FF] dark:hover:bg-slate-800 cursor-pointer"
            >
              {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
            {navItems.map((item) => {
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    'relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                    isActive
                      ? 'text-white'
                      : 'text-[#475569] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white hover:bg-[#EEF2FF]/70 dark:hover:bg-slate-800/60'
                  )}
                >
                  {isActive && (
                    <motion.span
                      layoutId="activeNavPill"
                      transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                      className="absolute inset-0 rounded-xl bg-brand-gradient shadow-sm shadow-indigo-500/20"
                    />
                  )}
                  <span className="relative z-10 shrink-0">{item.icon}</span>
                  {!collapsed && (
                    <span className="relative z-10 flex-1 truncate">{item.label}</span>
                  )}
                  {!collapsed && item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={cn(
                        'relative z-10 rounded-full px-2 py-0.5 text-[11px] font-semibold font-mono-num',
                        isActive
                          ? 'bg-white text-[#4F46E5]'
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

          <div className="p-3 border-t border-slate-100 dark:border-white/[0.06] space-y-2">
            {activeTuition && (
              <Link
                href={`/t/${activeTuition.slug}`}
                target="_blank"
                className={cn(
                  'flex items-center gap-2 rounded-xl border border-[#E2E8F0] dark:border-white/10 px-3 py-2 text-xs font-medium text-[#0F172A] dark:text-slate-200 hover:bg-[#EEF2FF]/60 dark:hover:bg-slate-800',
                  collapsed && 'justify-center px-2'
                )}
              >
                <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#4F46E5] dark:text-[#818CF8]" />
                {!collapsed && <span className="truncate">Public Mini-Site</span>}
              </Link>
            )}
            <button
              type="button"
              onClick={async () => {
                await logout();
                router.push('/');
              }}
              className={cn(
                'w-full flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-[#BE123C] dark:text-rose-400 hover:bg-[#FFF1F2] dark:hover:bg-rose-950/30 transition-colors cursor-pointer',
                collapsed && 'justify-center px-2'
              )}
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" />
              {!collapsed && <span>Sign Out</span>}
            </button>
          </div>
        </aside>

        {/* Main Content Area */}
        <div className="flex-1 flex flex-col min-w-0">
          <header className="sticky top-0 z-30 border-b border-[#E2E8F0] dark:border-white/[0.08] bg-white/85 dark:bg-[#09090B]/85 backdrop-blur-xl px-4 sm:px-6 py-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="md:hidden">
                  <Link href="/">
                    <ClassoraLogo size="sm" showWordmark={false} />
                  </Link>
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#4F46E5] dark:text-[#818CF8] truncate">
                    {activeTuition ? activeTuition.name : 'BatchFlow Founder Admin'}
                  </p>
                  <p className="text-xs text-[#475569] dark:text-slate-400 truncate">
                    {currentUser.full_name} ·{' '}
                    <span className="capitalize">{currentUser.role.replace('_', ' ')}</span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 sm:gap-3">
                {onSearchChange !== undefined && (
                  <div className="hidden md:flex items-center gap-2 rounded-xl border border-[#E2E8F0] dark:border-white/10 bg-[#F8F9FC] dark:bg-[#121216] px-3 py-1.5 w-56">
                    <Search className="h-3.5 w-3.5 text-slate-400" />
                    <input
                      type="text"
                      value={searchQuery ?? ''}
                      onChange={(e) => onSearchChange(e.target.value)}
                      placeholder="Quick search..."
                      className="w-full bg-transparent text-xs outline-none"
                    />
                  </div>
                )}

                {activeTuition && role === 'tutor' && (
                  <div className="hidden sm:flex items-center gap-1 rounded-xl border border-[#E2E8F0] dark:border-white/10 bg-[#F8F9FC] dark:bg-[#121216] p-1">
                    {activeTuition.sessions_offered.map((slot) => (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => onSessionChange?.(slot)}
                        className={cn(
                          'rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer',
                          currentSlot === slot
                            ? 'bg-[#4F46E5] dark:bg-[#6366F1] text-white shadow-sm'
                            : 'text-[#475569] dark:text-slate-400 hover:bg-[#EEF2FF] dark:hover:bg-slate-800'
                        )}
                      >
                        {slot}
                      </button>
                    ))}
                  </div>
                )}

                <ThemeToggle />

                <button
                  type="button"
                  onClick={async () => {
                    await logout();
                    router.push('/');
                  }}
                  title="Sign Out"
                  className="md:hidden rounded-xl border border-[#E2E8F0] dark:border-white/10 p-2 text-[#BE123C] dark:text-rose-400 hover:bg-[#FFF1F2] dark:hover:bg-rose-950/40 cursor-pointer"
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
          accentColor="#4F46E5"
          badgeColor="#7C3AED"
        />
      </div>
    </div>
  );
}
