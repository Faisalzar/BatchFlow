'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  BookOpen,
  CalendarCheck2,
  CalendarDays,
  CheckCircle2,
  Copy,
  ExternalLink,
  FolderOpen,
  IndianRupee,
  Plus,
  QrCode,
  ShieldCheck,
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
import { PortalHandwritingWelcome } from '@/components/portal/PortalHandwritingWelcome';
import { PushNotificationBanner } from '@/components/pwa/PushNotificationBanner';
import { useTheme } from '@/components/providers/ThemeProvider';
import {
  AnimatedList,
  Counter,
  Magnet,
  SpotlightCard,
} from '@/components/reactbits';
import { VoiceActionFab } from '@/components/ui/VoiceActionFab';
import { addDaysISO, isHolidayOrWeeklyOffDate, WORKSPACE_TIMEZONE } from '@/lib/attendance-eod';
import { useClassora } from '@/lib/data-provider';
import { isPrimaryTuitionOwner } from '@/lib/staff-permissions';
import { formatBillingMonthLabel, formatINR, getCurrentBillingMonth, getTodayISO } from '@/lib/upi';

export default function TutorOverviewPage() {
  const { theme } = useTheme();
  const {
    currentUser,
    activeTuition,
    students,
    attendance,
    homework,
    fees,
    feeInstallments,
    tuitionExpenses,
    holidays,
    studyMaterials,
    scheduleUpdates,
    inquiries,
    canAccess,
  } = useClassora();

  const canViewFees = canAccess('fees');
  const canViewExpenses = canAccess('expenses') || canViewFees;
  const canViewLeads = isPrimaryTuitionOwner(currentUser, activeTuition) || canAccess('settings');

  const today = getTodayISO();
  const currMonth = getCurrentBillingMonth();
  const todayOffStatus = useMemo(
    () =>
      isHolidayOrWeeklyOffDate({
        dateStr: today,
        weeklyOffDays: activeTuition?.weekly_off_days,
        holidays,
      }),
    [today, activeTuition?.weekly_off_days, holidays]
  );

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
    if (!canViewFees) {
      return {
        upiCollected: 0,
        cashCollected: 0,
        totalCollected: 0,
        totalPending: 0,
        verPendingCount: 0,
        expensesTotal: 0,
        netProfit: 0,
      };
    }
    const monthFees = fees.filter((f) => f.billing_month === currMonth);
    const monthInstPaid = feeInstallments.filter(
      (fi) =>
        (fi.status === 'paid' || fi.status === 'partial') &&
        (fi.paid_at ?? '').slice(0, 7) === currMonth
    );
    const upiCollected =
      monthFees
        .filter((f) => f.payment_mode === 'upi' && (f.status === 'paid' || f.status === 'partial'))
        .reduce((sum, f) => sum + Number(f.amount_paid || 0), 0) +
      monthInstPaid
        .filter((fi) => fi.payment_mode === 'upi')
        .reduce((sum, fi) => sum + Number(fi.amount_paid || 0), 0);
    const cashCollected =
      monthFees
        .filter((f) => f.payment_mode === 'cash' && (f.status === 'paid' || f.status === 'partial'))
        .reduce((sum, f) => sum + Number(f.amount_paid || 0), 0) +
      monthInstPaid
        .filter((fi) => fi.payment_mode === 'cash')
        .reduce((sum, fi) => sum + Number(fi.amount_paid || 0), 0);
    const totalCollected = upiCollected + cashCollected;
    const totalPending =
      monthFees.reduce(
        (sum, f) => sum + Math.max(0, Number(f.amount_due || 0) - Number(f.amount_paid || 0)),
        0
      ) +
      feeInstallments
        .filter((fi) => fi.status !== 'paid')
        .reduce((sum, fi) => sum + Math.max(0, Number(fi.amount_due || 0) - Number(fi.amount_paid || 0)), 0);
    const verPendingCount =
      monthFees.filter((f) => f.status === 'verification_pending').length +
      feeInstallments.filter((fi) => fi.status === 'verification_pending').length;
    const expensesTotal = canViewExpenses
      ? tuitionExpenses
          .filter((e) => e.month_key === currMonth)
          .reduce((sum, e) => sum + Number(e.amount || 0), 0)
      : 0;
    return {
      upiCollected,
      cashCollected,
      totalCollected,
      totalPending,
      verPendingCount,
      expensesTotal,
      netProfit: totalCollected - expensesTotal,
    };
  }, [canViewFees, canViewExpenses, fees, feeInstallments, tuitionExpenses, currMonth]);

  const upcomingScheduleEvents = useMemo(
    () =>
      scheduleUpdates
        .filter((u) => u.event_date >= today)
        .slice(0, 4),
    [scheduleUpdates, today]
  );

  const upcomingHolidays = useMemo(
    () => holidays.filter((h) => h.holiday_date >= today).slice(0, 4),
    [holidays, today]
  );

  const weeklyAttendanceData = useMemo(() => {
    const days: { label: string; present: number; absent: number }[] = [];
    for (let i = 4; i >= 0; i--) {
      const iso = addDaysISO(today, -i);
      const [y, m, day] = iso.split('-').map(Number);
      const d = new Date(Date.UTC(y, (m || 1) - 1, day || 1, 12, 0, 0));
      const dayRecords = attendance.filter((a) => a.attendance_date === iso);
      days.push({
        label: d.toLocaleDateString('en-IN', {
          weekday: 'short',
          timeZone: WORKSPACE_TIMEZONE,
        }),
        present: dayRecords.filter((r) => r.status === 'present' || r.status === 'late').length,
        absent: dayRecords.filter((r) => r.status === 'absent').length,
      });
    }
    return days;
  }, [attendance, today]);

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
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://batchflow-app.vercel.app';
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
            <PortalHandwritingWelcome
              greeting="Welcome,"
              name={currentUser?.full_name?.trim() || activeTuition?.name || 'BatchFlow Tutor'}
              accentClassName="text-[#BE123C] dark:text-[#FDA4AF]"
            />
            <p className="text-sm text-[#5E454C] dark:text-rose-200/75 mt-1">
              {activeTuition?.levels_offered.length ?? 0} levels configured · Invite Code:{' '}
              <span className="font-mono-num font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                {activeTuition?.invite_code}
              </span>
            </p>
          </div>

          {activeTuition && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => copyShareUrl(`/t/${activeTuition.slug}`, 'Class Website URL')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] px-3.5 py-2 text-xs font-semibold hover:bg-[#FFF1F2] dark:hover:bg-[#260912] cursor-pointer"
              >
                <ExternalLink className="h-3.5 w-3.5 text-[#BE123C] dark:text-[#FDA4AF]" />
                Share My Class Website
              </button>
              <button
                type="button"
                onClick={() =>
                  copyShareUrl('/login?portal=parent', 'Parent Portal Login URL')
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-3.5 py-2 text-xs font-semibold text-white shadow-sm cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy Parent Login URL
              </button>
            </div>
          )}
        </div>

        {activeStudents.length === 0 && (
          <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-6 shadow-editorial">
            <div className="flex items-center gap-2 text-[#BE123C] dark:text-[#FDA4AF] font-semibold text-xs uppercase tracking-wider mb-2">
              <Sparkles className="h-4 w-4" /> Quick Start Checklist — Fresh Workspace
            </div>
            <h2 className="text-xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
              Your class is ready! Let&apos;s enroll your first batch in 3 steps:
            </h2>
            <div className="grid gap-3 sm:grid-cols-3 mt-4">
              <Link
                href="/tutor/students"
                className="flex items-start gap-3 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] p-4 hover:border-[#BE123C] transition-colors"
              >
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#BE123C] dark:bg-[#E11D48] text-xs font-bold text-white font-mono-num">
                  1
                </span>
                <div>
                  <p className="text-sm font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                    Add your first student
                  </p>
                  <p className="text-xs text-[#5E454C] dark:text-rose-200/75 mt-0.5">
                    Pick from your {activeTuition?.levels_offered.length} levels &amp; set monthly fee
                  </p>
                </div>
              </Link>

              <Link
                href="/tutor/parents"
                className="flex items-start gap-3 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] p-4 text-left hover:border-[#BE123C] transition-colors"
              >
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#BE123C] dark:bg-[#E11D48] text-xs font-bold text-white font-mono-num">
                  2
                </span>
                <div>
                  <p className="text-sm font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                    Share Parent Mobile Login
                  </p>
                  <p className="text-xs text-[#5E454C] dark:text-rose-200/75 mt-0.5">
                    Send 6-digit passcode via 1-tap WhatsApp
                  </p>
                </div>
              </Link>

              <Link
                href="/tutor/attendance"
                className="flex items-start gap-3 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] p-4 hover:border-[#059669] transition-colors"
              >
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#059669] text-xs font-bold text-white font-mono-num">
                  3
                </span>
                <div>
                  <p className="text-sm font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                    Mark today&apos;s attendance
                  </p>
                  <p className="text-xs text-[#5E454C] dark:text-rose-200/75 mt-0.5">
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
            spotlightColor={theme === 'dark' ? 'rgba(225, 29, 72, 0.22)' : 'rgba(190, 18, 60, 0.12)'}
            className="!p-5 !rounded-2xl border border-rose-950/15 dark:border-rose-200/15"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#5E454C] dark:text-rose-200/75">
                Active Students
              </span>
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFF1F2] dark:bg-[#BE123C]/20 text-[#BE123C] dark:text-[#FDA4AF]">
                <Users className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2 font-mono-num text-3xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
              <Counter value={activeStudents.length} locale="en-IN" motionBlur={true} fontSize={30} fontWeight={700} />
            </div>
            <p className="mt-1 text-xs text-[#5E454C] dark:text-rose-200/75">
              Across {activeTuition?.levels_offered.length ?? 0} levels · Max {activeTuition?.max_students ?? 20}
            </p>
          </SpotlightCard>

          <SpotlightCard
            theme={theme === 'dark' ? 'dark' : 'light'}
            proximity={80}
            ambient={true}
            spotlightColor="rgba(5, 150, 105, 0.12)"
            className="!p-5 !rounded-2xl border border-rose-950/15 dark:border-rose-200/15"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#5E454C] dark:text-rose-200/75">
                Today&apos;s Check-Ins
              </span>
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#ECFDF5] dark:bg-emerald-950/60 text-[#059669]">
                <CalendarCheck2 className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2 font-mono-num text-3xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
              <Counter value={totalTodayCheckins} locale="en-IN" motionBlur={true} fontSize={30} fontWeight={700} />
            </div>
            <p className="mt-1 text-xs text-[#5E454C] dark:text-rose-200/75 truncate">
              {todayCheckinsBySession.map((s) => `${s.slot}: ${s.count}`).join(' · ')}
            </p>
          </SpotlightCard>

          <SpotlightCard
            theme={theme === 'dark' ? 'dark' : 'light'}
            proximity={80}
            ambient={true}
            spotlightColor={theme === 'dark' ? 'rgba(225, 29, 72, 0.22)' : 'rgba(190, 18, 60, 0.12)'}
            className="!p-5 !rounded-2xl border border-rose-950/15 dark:border-rose-200/15"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#5E454C] dark:text-rose-200/75">
                {canViewFees ? 'Collected This Month' : 'Notes & PYQ Vault'}
              </span>
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFF1F2] dark:bg-[#BE123C]/20 text-[#BE123C] dark:text-[#FDA4AF]">
                {canViewFees ? <IndianRupee className="h-4 w-4" /> : <FolderOpen className="h-4 w-4" />}
              </span>
            </div>
            {canViewFees ? (
              <>
                <div className="mt-2 font-mono-num text-3xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
                  <Counter value={monthFeeStats.totalCollected} prefix="₹" locale="en-IN" motionBlur={true} fontSize={30} fontWeight={700} />
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] font-semibold font-mono-num">
                  <span className="inline-flex items-center gap-1 text-[#BE123C] dark:text-[#FDA4AF]">
                    <Smartphone className="h-3 w-3" /> UPI {formatINR(monthFeeStats.upiCollected)}
                  </span>
                  <span className="text-rose-950/25 dark:text-rose-200/25">·</span>
                  <span className="inline-flex items-center gap-1 text-[#B45309] dark:text-amber-300">
                    <Banknote className="h-3 w-3" /> Cash {formatINR(monthFeeStats.cashCollected)}
                  </span>
                </div>
              </>
            ) : (
              <>
                <div className="mt-2 font-mono-num text-3xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
                  <Counter value={studyMaterials.length} locale="en-IN" motionBlur={true} fontSize={30} fontWeight={700} />
                </div>
                <p className="mt-1 text-xs text-[#5E454C] dark:text-rose-200/75 flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#059669]" /> Fees protected (Co-Teacher mode)
                </p>
              </>
            )}
          </SpotlightCard>

          <SpotlightCard
            theme={theme === 'dark' ? 'dark' : 'light'}
            proximity={80}
            ambient={true}
            spotlightColor="rgba(180, 83, 9, 0.12)"
            className="!p-5 !rounded-2xl border border-rose-950/15 dark:border-rose-200/15"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#5E454C] dark:text-rose-200/75">
                {canViewFees ? 'Pending Dues & Net P&L' : 'Homework & Schedule'}
              </span>
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFFBEB] dark:bg-amber-950/60 text-[#B45309]">
                <BookOpen className="h-4 w-4" />
              </span>
            </div>
            {canViewFees ? (
              <>
                <div className="mt-2 font-mono-num text-3xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
                  <Counter value={monthFeeStats.totalPending} prefix="₹" locale="en-IN" motionBlur={true} fontSize={30} fontWeight={700} />
                </div>
                <p className="mt-1 text-xs text-[#5E454C] dark:text-rose-200/75 font-mono-num">
                  {canViewExpenses
                    ? `Net Surplus: ${formatINR(monthFeeStats.netProfit)}`
                    : `${homework.length} HW active`}
                  {canViewLeads ? ` · ${newInquiries.length} leads` : ''}
                </p>
              </>
            ) : (
              <>
                <div className="mt-2 font-mono-num text-3xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
                  <Counter value={homework.length} locale="en-IN" motionBlur={true} fontSize={30} fontWeight={700} />
                </div>
                <p className="mt-1 text-xs text-[#5E454C] dark:text-rose-200/75">
                  {upcomingScheduleEvents.length} extra/updates · {upcomingHolidays.length} holidays
                </p>
              </>
            )}
          </SpotlightCard>
        </div>

        {todayOffStatus.isOff && (
          <div className="rounded-2xl border border-[#FECDD3] dark:border-rose-300/20 bg-[#FFF1F2] dark:bg-[#BE123C]/15 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#BE123C] dark:text-[#FDA4AF]">
            <span className="font-medium">
              <strong>Today ({today}): {todayOffStatus.reason}</strong> — End-of-day Auto-Absent is automatically paused today.
            </span>
            {canAccess('holidays') && (
              <Link href="/tutor/schedule" className="font-semibold underline">
                Manage Holidays →
              </Link>
            )}
          </div>
        )}

        {/* Quick Actions Bar */}
        <div className="flex flex-wrap items-center gap-2.5">
          {canAccess('attendance') && (
            <Magnet>
              <Link
                href="/tutor/attendance"
                className="inline-flex items-center gap-2 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-4 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm"
              >
                <CalendarCheck2 className="h-4 w-4" /> Mark Attendance
              </Link>
            </Magnet>
          )}
          {canAccess('attendance') && (
            <Link
              href="/tutor/attendance?qr=1"
              className="inline-flex items-center gap-2 rounded-xl border border-[#FECDD3] dark:border-rose-300/20 bg-[#FFF1F2] dark:bg-[#BE123C]/20 px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#BE123C] dark:text-[#FDA4AF] hover:bg-rose-100 dark:hover:bg-[#BE123C]/30"
            >
              <QrCode className="h-4 w-4" /> 1-Sec QR Check-In
            </Link>
          )}
          {canAccess('students_edit') && (
            <Link
              href="/tutor/students"
              className="inline-flex items-center gap-2 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] px-4 py-2.5 text-xs sm:text-sm font-semibold hover:bg-[#FFF1F2] dark:hover:bg-[#260912]"
            >
              <UserPlus className="h-4 w-4 text-[#BE123C] dark:text-[#FDA4AF]" /> Add Student
            </Link>
          )}
          {canAccess('homework') && (
            <Link
              href="/tutor/homework"
              className="inline-flex items-center gap-2 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] px-4 py-2.5 text-xs sm:text-sm font-semibold hover:bg-[#FFF1F2] dark:hover:bg-[#260912]"
            >
              <Plus className="h-4 w-4 text-[#1B0D11] dark:text-[#FDF2F4]" /> Assign Homework
            </Link>
          )}
          {canAccess('materials') && (
            <Link
              href="/tutor/materials"
              className="inline-flex items-center gap-2 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] px-4 py-2.5 text-xs sm:text-sm font-semibold hover:bg-[#FFF1F2] dark:hover:bg-[#260912]"
            >
              <FolderOpen className="h-4 w-4 text-[#BE123C] dark:text-[#FDA4AF]" /> Notes Vault
            </Link>
          )}
          {(canAccess('schedule') || canAccess('holidays')) && (
            <Link
              href="/tutor/schedule"
              className="inline-flex items-center gap-2 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] px-4 py-2.5 text-xs sm:text-sm font-semibold hover:bg-[#FFF1F2] dark:hover:bg-[#260912]"
            >
              <CalendarDays className="h-4 w-4 text-[#059669]" /> Timetable &amp; Holidays
            </Link>
          )}
          {canViewFees && (
            <Link
              href="/tutor/fees"
              className="inline-flex items-center gap-2 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] px-4 py-2.5 text-xs sm:text-sm font-semibold hover:bg-[#FFF1F2] dark:hover:bg-[#260912]"
            >
              <IndianRupee className="h-4 w-4 text-[#059669]" /> Record Fee
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B45309] dark:text-amber-300 font-mono-num ml-1">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                {monthFeeStats.verPendingCount} to verify
              </span>
            </Link>
          )}
          {canAccess('achievements') && (
            <Link
              href="/tutor/achievements"
              className="inline-flex items-center gap-2 rounded-xl border border-[#FDE68A] dark:border-amber-800 bg-[#FFFBEB]/70 dark:bg-amber-950/30 px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#B45309] dark:text-amber-300 hover:bg-[#FFFBEB] dark:hover:bg-amber-950/50"
            >
              <Trophy className="h-4 w-4" /> Award Certificate
            </Link>
          )}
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
          {canViewFees ? (
            <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 shadow-editorial">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-base font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                    Monthly Fee Collection (UPI vs. Cash)
                  </h2>
                  <p className="text-xs text-[#5E454C] dark:text-rose-200/75">
                    Stacked breakdown by payment method
                  </p>
                </div>
                <Link
                  href="/tutor/fees"
                  className="text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF] hover:underline inline-flex items-center gap-1"
                >
                  Open Ledger <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthlyCollectionData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(190,18,60,0.16)" />
                    <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar dataKey="UPI" stackId="a" fill="#BE123C" radius={[0, 0, 4, 4]} />
                    <Bar dataKey="Cash" stackId="a" fill="#D97706" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 shadow-editorial space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                    Upcoming Schedule &amp; Holidays
                  </h2>
                  <p className="text-xs text-[#5E454C] dark:text-rose-200/75">
                    Extra classes, time changes &amp; off-days
                  </p>
                </div>
                <Link
                  href="/tutor/schedule"
                  className="text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF] hover:underline inline-flex items-center gap-1"
                >
                  Open Schedule <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
              {upcomingScheduleEvents.length === 0 && upcomingHolidays.length === 0 ? (
                <p className="text-xs text-[#5E454C] dark:text-rose-200/75 py-10 text-center">
                  No upcoming extra classes or declared holidays.
                </p>
              ) : (
                <div className="space-y-2">
                  {upcomingScheduleEvents.map((u) => (
                    <div key={u.id} className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 p-3 text-xs flex items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">{u.title}</p>
                        <p className="text-[#5E454C] dark:text-rose-200/75">{u.level} · {u.start_time || 'TBD'}</p>
                      </div>
                      <span className="font-mono-num text-[11px] font-semibold text-[#BE123C] dark:text-[#FDA4AF]">{u.event_date}</span>
                    </div>
                  ))}
                  {upcomingHolidays.map((h) => (
                    <div key={h.id} className="rounded-xl border border-[#FECDD3] dark:border-rose-300/20 bg-[#FFF1F2]/75 dark:bg-[#BE123C]/15 p-3 text-xs flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#BE123C] dark:text-[#FDA4AF]">{h.title} (Holiday)</span>
                      <span className="font-mono-num text-[11px] font-semibold text-[#BE123C] dark:text-[#FDA4AF]">{h.holiday_date}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 shadow-editorial">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                  Weekly Attendance Trend (Last 5 Days)
                </h2>
                <p className="text-xs text-[#5E454C] dark:text-rose-200/75">
                  Present vs Absent across sessions
                </p>
              </div>
              <Link
                href="/tutor/attendance"
                className="text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF] hover:underline inline-flex items-center gap-1"
              >
                Mark Today <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weeklyAttendanceData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(190,18,60,0.16)" />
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
        {(canViewFees || canViewLeads) && (
        <div className="grid gap-6 lg:grid-cols-2">
          {canViewFees && (
          <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 shadow-editorial">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                Fee Verifications Pending
              </h3>
              <Link
                href="/tutor/fees?filter=verification_pending"
                className="text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF]"
              >
                Review All →
              </Link>
            </div>
            {fees.filter((f) => f.status === 'verification_pending').length === 0 ? (
              <p className="text-xs text-[#5E454C] dark:text-rose-200/75 py-4 flex items-center gap-1.5">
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
                accentColor="#BE123C"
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
                        <p className="text-sm font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                          {stu?.full_name ?? 'Student'}
                        </p>
                        <p className="text-xs text-[#5E454C] dark:text-rose-200/80">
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
          )}

          {canViewLeads && (
          <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 shadow-editorial">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                Recent Admission Inquiries
              </h3>
              <Link
                href="/tutor/settings"
                className="text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF]"
              >
                Manage Leads →
              </Link>
            </div>
            {inquiries.length === 0 ? (
              <p className="text-xs text-[#5E454C] dark:text-rose-200/75 py-4">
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
                accentColor="#BE123C"
                gap={10}
                itemClassName="!p-0 !bg-transparent !shadow-none"
                items={inquiries.slice(0, 4).map((i) => ({ id: i.id, title: i.student_name }))}
                renderItem={(_, idx) => {
                  const inq = inquiries.slice(0, 4)[idx];
                  if (!inq) return null;
                  return (
                    <Link
                      href="/tutor/settings"
                      className="w-full flex items-center justify-between rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] p-3 hover:border-[#BE123C]"
                    >
                      <div>
                        <p className="text-sm font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                          {inq.student_name}{' '}
                          <span className="text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                            ({inq.level})
                          </span>
                        </p>
                        <p className="text-xs text-[#5E454C] dark:text-rose-200/75">
                          {inq.contact_name} · <span className="font-mono-num">{inq.phone}</span> ·{' '}
                          {inq.preferred_slot}
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-semibold capitalize ${
                          inq.status === 'new'
                            ? 'text-[#059669] dark:text-emerald-300'
                            : 'text-[#765F66] dark:text-rose-200/60'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            inq.status === 'new' ? 'bg-emerald-500' : 'bg-[#98737D]'
                          }`}
                        />
                        {inq.status}
                      </span>
                    </Link>
                  );
                }}
              />
            )}
          </div>
          )}
        </div>
        )}
      </div>

      <VoiceActionFab />
    </DashboardShell>
  );
}
