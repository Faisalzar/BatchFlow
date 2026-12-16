'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  BookOpen,
  CalendarCheck2,
  CheckCircle2,
  Copy,
  ExternalLink,
  IndianRupee,
  Plus,
  Smartphone,
  Sparkles,
  Trophy,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { PushNotificationBanner } from '@/components/pwa/PushNotificationBanner';
import { useTheme } from '@/components/providers/ThemeProvider';
import {
  AnimatedList,
  BlurText,
  Counter,
  Magnet,
  SpotlightCard,
} from '@/components/reactbits';
import { VoiceActionFab } from '@/components/ui/VoiceActionFab';
import { useClassora } from '@/lib/data-provider';
import { formatBillingMonthLabel, formatINR, getCurrentBillingMonth, getTodayISO } from '@/lib/upi';

export default function TutorOverviewPage() {
  const { theme } = useTheme();
  const { activeTuition, students, attendance, homework, fees, inquiries } = useClassora();

  const today = getTodayISO();
  const currMonth = getCurrentBillingMonth();

  const activeStudents = useMemo(() => students.filter((s) => s.is_active), [students]);
  const unlinkedStudents = useMemo(
    () => activeStudents.filter((s) => !s.parent_id),
    [activeStudents]
  );
  const parentUnlinkedAlerts = useMemo(
    () => activeStudents.filter((s) => Boolean(s.unlinked_by_parent_at)),
    [activeStudents]
  );

  const todayCheckinsBySession = useMemo(() => {
    const slots = activeTuition?.sessions_offered ?? ['Morning', 'Evening'];
    return slots.map((slot) => ({
      slot,
      count: attendance.filter(
        (a) =>
          a.attendance_date === today &&
          a.session === slot &&
          (a.status === 'present' || a.status === 'late')
      ).length,
    }));
  }, [activeTuition, attendance, today]);

  const totalTodayCheckins = useMemo(
    () => todayCheckinsBySession.reduce((acc, item) => acc + item.count, 0),
    [todayCheckinsBySession]
  );

  const monthFeeStats = useMemo(() => {
    const monthFees = fees.filter((f) => f.billing_month === currMonth);
    const upiCollected = monthFees
      .filter((f) => f.payment_mode === 'upi' && (f.status === 'paid' || f.status === 'partial'))
      .reduce((sum, f) => sum + Number(f.amount_paid || 0), 0);
    const cashCollected = monthFees
      .filter((f) => f.payment_mode === 'cash' && (f.status === 'paid' || f.status === 'partial'))
      .reduce((sum, f) => sum + Number(f.amount_paid || 0), 0);
    const totalCollected = upiCollected + cashCollected;
    const totalPending = monthFees.reduce(
      (sum, f) => sum + Math.max(0, Number(f.amount_due || 0) - Number(f.amount_paid || 0)),
      0
    );
    const verPendingCount = monthFees.filter((f) => f.status === 'verification_pending').length;
    return { upiCollected, cashCollected, totalCollected, totalPending, verPendingCount };
  }, [fees, currMonth]);

  const weeklyAttendanceData = useMemo(() => {
    const days: { label: string; present: number; absent: number }[] = [];
    for (let i = 4; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      const dayRecords = attendance.filter((a) => a.attendance_date === iso);
      days.push({
        label: d.toLocaleDateString('en-IN', { weekday: 'short' }),
        present: dayRecords.filter((r) => r.status === 'present' || r.status === 'late').length,
        absent: dayRecords.filter((r) => r.status === 'absent').length,
      });
    }
    return days;
  }, [attendance]);

  const monthlyCollectionData = useMemo(() => {
    const months = Array.from(new Set(fees.map((f) => f.billing_month)))
      .sort()
      .slice(-4);
    if (!months.includes(currMonth)) months.push(currMonth);
    return months.sort().map((ym) => {
      const rows = fees.filter((f) => f.billing_month === ym);
      const upi = rows
        .filter((f) => f.payment_mode === 'upi' && (f.status === 'paid' || f.status === 'partial'))
        .reduce((s, r) => s + Number(r.amount_paid || 0), 0);
      const cash = rows
        .filter((f) => f.payment_mode === 'cash' && (f.status === 'paid' || f.status === 'partial'))
        .reduce((s, r) => s + Number(r.amount_paid || 0), 0);
      return {
        month: formatBillingMonthLabel(ym).split(' ')[0].slice(0, 3),
        UPI: upi,
        Cash: cash,
      };
    });
  }, [fees, currMonth]);

  const newInquiries = useMemo(() => inquiries.filter((i) => i.status === 'new'), [inquiries]);

  const copyShareUrl = (path: string, label: string) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://batchflow.in';
    const full = `${origin}${path}`;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(full).then(
        () => toast.success(`${label} copied: ${full}`),
        () => toast.info(`${label}: ${full}`)
      );
    } else {
      toast.info(`${label}: ${full}`);
    }
  };

  return (
    <DashboardShell role="tutor">
      <div className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <BlurText
              as="h1"
              text={`Welcome, ${activeTuition?.name ?? 'BatchFlow Tutor'}`}
              className="text-2xl sm:text-3xl font-bold text-[#09090B] dark:text-white"
            />
            <p className="text-sm text-[#52525B] dark:text-zinc-400 mt-1">
              {activeTuition?.levels_offered.length ?? 0} levels configured · Invite Code:{' '}
              <span className="font-mono-num font-semibold text-[#1D4ED8] dark:text-[#3B82F6]">
                {activeTuition?.invite_code}
              </span>
            </p>
          </div>

          {activeTuition && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => copyShareUrl(`/t/${activeTuition.slug}`, 'Class Website URL')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] px-3.5 py-2 text-xs font-semibold hover:bg-[#F0F9FF]/60 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <ExternalLink className="h-3.5 w-3.5 text-[#1D4ED8] dark:text-[#3B82F6]" />
                Share My Class Website
              </button>
              <button
                type="button"
                onClick={() =>
                  copyShareUrl(`/join/${activeTuition.invite_code}`, 'Parent Invite Link')
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white shadow-sm cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy Parent Invite Link
              </button>
            </div>
          )}
        </div>

        {activeStudents.length === 0 && (
          <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] p-6 shadow-editorial">
            <div className="flex items-center gap-2 text-[#1D4ED8] dark:text-[#3B82F6] font-semibold text-xs uppercase tracking-wider mb-2">
              <Sparkles className="h-4 w-4" /> Quick Start Checklist — Fresh Workspace
            </div>
            <h2 className="text-xl font-bold text-[#09090B] dark:text-white">
              Your class is ready! Let&apos;s enroll your first batch in 3 steps:
            </h2>
            <div className="grid gap-3 sm:grid-cols-3 mt-4">
              <Link
                href="/tutor/students"
                className="flex items-start gap-3 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 p-4 hover:border-[#1D4ED8] transition-colors"
              >
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#1D4ED8] text-xs font-bold text-white font-mono-num">
                  1
                </span>
                <div>
                  <p className="text-sm font-semibold text-[#09090B] dark:text-white">
                    Add your first student
                  </p>
                  <p className="text-xs text-[#52525B] dark:text-zinc-400 mt-0.5">
                    Pick from your {activeTuition?.levels_offered.length} levels &amp; set monthly fee
                  </p>
                </div>
              </Link>

              <button
                type="button"
                onClick={() =>
                  activeTuition &&
                  copyShareUrl(`/join/${activeTuition.invite_code}`, 'Parent Invite Link')
                }
                className="flex items-start gap-3 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 p-4 text-left hover:border-[#1D4ED8] transition-colors cursor-pointer"
              >
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#1D4ED8] text-xs font-bold text-white font-mono-num">
                  2
                </span>
                <div>
                  <p className="text-sm font-semibold text-[#09090B] dark:text-white">
                    Share Parent Invite Link
                  </p>
                  <p className="text-xs text-[#52525B] dark:text-zinc-400 mt-0.5">
                    Parents auto-link their kids via phone
                  </p>
                </div>
              </button>

              <Link
                href="/tutor/attendance"
                className="flex items-start gap-3 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 p-4 hover:border-[#059669] transition-colors"
              >
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#059669] text-xs font-bold text-white font-mono-num">
                  3
                </span>
                <div>
                  <p className="text-sm font-semibold text-[#09090B] dark:text-white">
                    Mark today&apos;s attendance
                  </p>
                  <p className="text-xs text-[#52525B] dark:text-zinc-400 mt-0.5">
                    1-tap Morning / Evening check-ins
                  </p>
                </div>
              </Link>
            </div>
          </div>
        )}

        {/* KPI Cards using React Bits SpotlightCard + Counter */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <SpotlightCard
            theme={theme === 'dark' ? 'dark' : 'light'}
            proximity={80}
            ambient={true}
            spotlightColor={theme === 'dark' ? 'rgba(59, 130, 246, 0.22)' : 'rgba(29, 78, 216, 0.12)'}
            className="!p-5 !rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08]"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#52525B] dark:text-zinc-400">
                Active Students
              </span>
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#F0F9FF] dark:bg-sky-950/60 text-[#1D4ED8] dark:text-[#3B82F6]">
                <Users className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2 font-mono-num text-3xl font-bold text-[#09090B] dark:text-white">
              <Counter value={activeStudents.length} locale="en-IN" motionBlur={true} fontSize={30} fontWeight={700} />
            </div>
            <p className="mt-1 text-xs text-[#52525B] dark:text-zinc-400">
              Across {activeTuition?.levels_offered.length ?? 0} levels · Max {activeTuition?.max_students ?? 20}
            </p>
          </SpotlightCard>

          <SpotlightCard
            theme={theme === 'dark' ? 'dark' : 'light'}
            proximity={80}
            ambient={true}
            spotlightColor="rgba(5, 150, 105, 0.12)"
            className="!p-5 !rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08]"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#52525B] dark:text-zinc-400">
                Today&apos;s Check-Ins
              </span>
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#ECFDF5] dark:bg-emerald-950/60 text-[#059669]">
                <CalendarCheck2 className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2 font-mono-num text-3xl font-bold text-[#09090B] dark:text-white">
              <Counter value={totalTodayCheckins} locale="en-IN" motionBlur={true} fontSize={30} fontWeight={700} />
            </div>
            <p className="mt-1 text-xs text-[#52525B] dark:text-zinc-400 truncate">
              {todayCheckinsBySession.map((s) => `${s.slot}: ${s.count}`).join(' · ')}
            </p>
          </SpotlightCard>

          <SpotlightCard
            theme={theme === 'dark' ? 'dark' : 'light'}
            proximity={80}
            ambient={true}
            spotlightColor={theme === 'dark' ? 'rgba(59, 130, 246, 0.22)' : 'rgba(29, 78, 216, 0.12)'}
            className="!p-5 !rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08]"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#52525B] dark:text-zinc-400">
                Collected This Month
              </span>
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#F0F9FF] dark:bg-sky-950/60 text-[#1D4ED8] dark:text-[#3B82F6]">
                <IndianRupee className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2 font-mono-num text-3xl font-bold text-[#09090B] dark:text-white">
              <Counter value={monthFeeStats.totalCollected} prefix="₹" locale="en-IN" motionBlur={true} fontSize={30} fontWeight={700} />
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] font-semibold font-mono-num">
              <span className="inline-flex items-center gap-1 text-[#0369A1] dark:text-sky-300">
                <Smartphone className="h-3 w-3" /> UPI {formatINR(monthFeeStats.upiCollected)}
              </span>
              <span className="text-zinc-300 dark:text-zinc-700">·</span>
              <span className="inline-flex items-center gap-1 text-[#B45309] dark:text-amber-300">
                <Banknote className="h-3 w-3" /> Cash {formatINR(monthFeeStats.cashCollected)}
              </span>
            </div>
          </SpotlightCard>

          <SpotlightCard
            theme={theme === 'dark' ? 'dark' : 'light'}
            proximity={80}
            ambient={true}
            spotlightColor="rgba(180, 83, 9, 0.12)"
            className="!p-5 !rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08]"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#52525B] dark:text-zinc-400">
                Pending Dues &amp; Leads
              </span>
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFFBEB] dark:bg-amber-950/60 text-[#B45309]">
                <BookOpen className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2 font-mono-num text-3xl font-bold text-[#09090B] dark:text-white">
              <Counter value={monthFeeStats.totalPending} prefix="₹" locale="en-IN" motionBlur={true} fontSize={30} fontWeight={700} />
            </div>
            <p className="mt-1 text-xs text-[#52525B] dark:text-zinc-400">
              {homework.length} HW active · {newInquiries.length} new leads
            </p>
          </SpotlightCard>
        </div>

        {/* Quick Actions Bar */}
        <div className="flex flex-wrap items-center gap-2.5">
          <Magnet>
            <Link
              href="/tutor/attendance"
              className="inline-flex items-center gap-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-4 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm"
            >
              <CalendarCheck2 className="h-4 w-4" /> Mark Attendance
            </Link>
          </Magnet>
          <Link
            href="/tutor/students"
            className="inline-flex items-center gap-2 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] px-4 py-2.5 text-xs sm:text-sm font-semibold hover:bg-[#F0F9FF]/60 dark:hover:bg-zinc-800"
          >
            <UserPlus className="h-4 w-4 text-[#1D4ED8] dark:text-[#3B82F6]" /> Add Student
          </Link>
          <Link
            href="/tutor/homework"
            className="inline-flex items-center gap-2 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] px-4 py-2.5 text-xs sm:text-sm font-semibold hover:bg-[#F0F9FF]/60 dark:hover:bg-zinc-800"
          >
            <Plus className="h-4 w-4 text-[#09090B] dark:text-zinc-200" /> Assign Homework
          </Link>
          <Link
            href="/tutor/fees"
            className="inline-flex items-center gap-2 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] px-4 py-2.5 text-xs sm:text-sm font-semibold hover:bg-[#F0F9FF]/60 dark:hover:bg-zinc-800"
          >
            <IndianRupee className="h-4 w-4 text-[#059669]" /> Record Fee
            {monthFeeStats.verPendingCount > 0 && (
              <span className="rounded-full bg-[#FFFBEB] border border-[#FDE68A] px-2 py-0.5 text-[10px] font-bold text-[#B45309] font-mono-num">
                {monthFeeStats.verPendingCount} to verify
              </span>
            )}
          </Link>
          <Link
            href="/tutor/achievements"
            className="inline-flex items-center gap-2 rounded-xl border border-[#FDE68A] dark:border-amber-800 bg-[#FFFBEB]/70 dark:bg-amber-950/30 px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#B45309] dark:text-amber-300 hover:bg-[#FFFBEB] dark:hover:bg-amber-950/50"
          >
            <Trophy className="h-4 w-4" /> Award Certificate
          </Link>
        </div>

        {/* Urgent Alert if any Wrong Parent clicked "Not my child" */}
        {parentUnlinkedAlerts.length > 0 && (
          <div className="rounded-2xl border border-[#FECDD3] dark:border-rose-900 bg-[#FFF1F2] dark:bg-rose-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-100 dark:bg-rose-900/60 text-[#BE123C] dark:text-rose-300 mt-0.5">
                <AlertTriangle className="h-4 w-4" />
              </span>
              <div className="space-y-0.5">
                <p className="text-sm font-bold text-[#BE123C] dark:text-rose-200">
                  Wrong-Parent Unlink Alert ({parentUnlinkedAlerts.length})
                </p>
                <p className="text-xs text-[#9F1239] dark:text-rose-300">
                  {parentUnlinkedAlerts.map((s) => `${s.full_name} (unlinked by ${s.unlinked_by_parent_name || 'parent'})`).join(', ')} — enter the real parent phone number to re-link.
                </p>
              </div>
            </div>
            <Link
              href="/tutor/parents"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#BE123C] hover:bg-rose-800 px-3.5 py-2 text-xs font-semibold text-white shrink-0 w-fit"
            >
              View Unlink Alert <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        )}

        {/* Unlinked Parent Watchdog (prevents silent wrong-number blackouts) */}
        {unlinkedStudents.length > 0 && (
          <div className="rounded-2xl border border-[#FDE68A] dark:border-amber-800/70 bg-[#FFFBEB] dark:bg-amber-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 dark:bg-amber-900/60 text-[#B45309] dark:text-amber-300 mt-0.5">
                <AlertTriangle className="h-4 w-4" />
              </span>
              <div className="space-y-0.5">
                <p className="text-sm font-bold text-[#92400E] dark:text-amber-200">
                  {unlinkedStudents.length} student{unlinkedStudents.length === 1 ? '' : 's'} not linked to a Parent Portal yet
                </p>
                <p className="text-xs text-[#92400E]/90 dark:text-amber-300/90">
                  Check parent phone numbers for typos or send a 1-tap WhatsApp invite ({unlinkedStudents.slice(0, 3).map((s) => s.full_name).join(', ')}
                  {unlinkedStudents.length > 3 ? ` +${unlinkedStudents.length - 3} more` : ''}). Once fixed, all past attendance, homework, tests &amp; fees appear automatically.
                </p>
              </div>
            </div>
            <Link
              href="/tutor/students?link=unlinked"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#B45309] hover:bg-amber-800 px-3.5 py-2 text-xs font-semibold text-white shrink-0 w-fit"
            >
              Review Unlinked ({unlinkedStudents.length}) <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        )}

        {/* PWA Phone Push Notification Enable Banner */}
        <PushNotificationBanner />

        {/* Recharts Charts */}
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-5 shadow-editorial">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-semibold text-[#09090B] dark:text-white">
                  Monthly Fee Collection (UPI vs. Cash)
                </h2>
                <p className="text-xs text-[#52525B] dark:text-zinc-400">
                  Stacked breakdown by payment method
                </p>
              </div>
              <Link
                href="/tutor/fees"
                className="text-xs font-semibold text-[#1D4ED8] dark:text-[#3B82F6] hover:underline inline-flex items-center gap-1"
              >
                Open Ledger <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyCollectionData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                  <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="UPI" stackId="a" fill="#1D4ED8" radius={[0, 0, 4, 4]} />
                  <Bar dataKey="Cash" stackId="a" fill="#D97706" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-5 shadow-editorial">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-semibold text-[#09090B] dark:text-white">
                  Weekly Attendance Trend (Last 5 Days)
                </h2>
                <p className="text-xs text-[#52525B] dark:text-zinc-400">
                  Present vs Absent across sessions
                </p>
              </div>
              <Link
                href="/tutor/attendance"
                className="text-xs font-semibold text-[#1D4ED8] dark:text-[#3B82F6] hover:underline inline-flex items-center gap-1"
              >
                Mark Today <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weeklyAttendanceData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                  <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="present" name="Present" fill="#059669" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="absent" name="Absent" fill="#BE123C" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Actionable Feed using React Bits AnimatedList */}
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-5 shadow-editorial">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-semibold text-[#09090B] dark:text-white">
                Fee Verifications Pending
              </h3>
              <Link
                href="/tutor/fees?filter=verification_pending"
                className="text-xs font-semibold text-[#1D4ED8] dark:text-[#3B82F6]"
              >
                Review All →
              </Link>
            </div>
            {fees.filter((f) => f.status === 'verification_pending').length === 0 ? (
              <p className="text-xs text-[#52525B] dark:text-zinc-400 py-4 flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-[#059669]" />
                No parent payment reports waiting for verification.
              </p>
            ) : (
              <AnimatedList
                theme={theme === 'dark' ? 'dark' : 'light'}
                frame={false}
                width="100%"
                maxHeight="none"
                showGradients={false}
                selectOnHover={false}
                accentColor="#1D4ED8"
                gap={10}
                itemClassName="!p-0 !bg-transparent !shadow-none"
                items={fees
                  .filter((f) => f.status === 'verification_pending')
                  .map((f) => ({ id: f.id, title: f.id }))}
                renderItem={(_, idx) => {
                  const pendingFees = fees.filter((f) => f.status === 'verification_pending');
                  const f = pendingFees[idx];
                  if (!f) return null;
                  const stu = students.find((s) => s.id === f.student_id);
                  return (
                    <Link
                      href="/tutor/fees?filter=verification_pending"
                      className="w-full flex items-center justify-between rounded-xl border border-[#FDE68A] dark:border-amber-800/70 bg-[#FFFBEB] dark:bg-amber-950/30 p-3 hover:border-amber-400"
                    >
                      <div>
                        <p className="text-sm font-semibold text-[#09090B] dark:text-white">
                          {stu?.full_name ?? 'Student'}
                        </p>
                        <p className="text-xs text-[#52525B] dark:text-zinc-300">
                          Reported via <strong className="uppercase">{f.payment_mode || 'UPI'}</strong>
                          {f.utr_last4 ? ` · UTR ${f.utr_last4}` : ''}
                          {f.payment_note ? ` — "${f.payment_note}"` : ''}
                        </p>
                      </div>
                      <span className="font-mono-num text-sm font-bold text-[#B45309] dark:text-amber-300">
                        {formatINR(f.amount_due)}
                      </span>
                    </Link>
                  );
                }}
              />
            )}
          </div>

          <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-5 shadow-editorial">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-semibold text-[#09090B] dark:text-white">
                Recent Admission Inquiries
              </h3>
              <Link
                href="/tutor/settings"
                className="text-xs font-semibold text-[#1D4ED8] dark:text-[#3B82F6]"
              >
                Manage Leads →
              </Link>
            </div>
            {inquiries.length === 0 ? (
              <p className="text-xs text-[#52525B] dark:text-zinc-400 py-4">
                Share your public mini-site <code className="font-mono-num">/t/{activeTuition?.slug}</code> to collect admission leads!
              </p>
            ) : (
              <AnimatedList
                theme={theme === 'dark' ? 'dark' : 'light'}
                frame={false}
                width="100%"
                maxHeight="none"
                showGradients={false}
                selectOnHover={false}
                accentColor="#1D4ED8"
                gap={10}
                itemClassName="!p-0 !bg-transparent !shadow-none"
                items={inquiries.slice(0, 4).map((i) => ({ id: i.id, title: i.student_name }))}
                renderItem={(_, idx) => {
                  const inq = inquiries.slice(0, 4)[idx];
                  if (!inq) return null;
                  return (
                    <Link
                      href="/tutor/settings"
                      className="w-full flex items-center justify-between rounded-xl border border-[#E4E4E7] dark:border-white/[0.06] bg-[#F9F9FB] dark:bg-zinc-900/50 p-3 hover:border-[#1D4ED8]"
                    >
                      <div>
                        <p className="text-sm font-semibold text-[#09090B] dark:text-white">
                          {inq.student_name}{' '}
                          <span className="text-xs font-semibold text-[#1D4ED8] dark:text-[#3B82F6]">
                            ({inq.level})
                          </span>
                        </p>
                        <p className="text-xs text-[#52525B] dark:text-zinc-400">
                          {inq.contact_name} · <span className="font-mono-num">{inq.phone}</span> ·{' '}
                          {inq.preferred_slot}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                          inq.status === 'new'
                            ? 'bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669] dark:bg-emerald-950/50 dark:text-emerald-300'
                            : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300'
                        }`}
                      >
                        {inq.status}
                      </span>
                    </Link>
                  );
                }}
              />
            )}
          </div>
        </div>
      </div>

      <VoiceActionFab />
    </DashboardShell>
  );
}
