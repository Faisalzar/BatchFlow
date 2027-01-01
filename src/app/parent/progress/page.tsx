'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  Calendar,
  CalendarCheck2,
  FileDown,
  Flame,
  Star,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { SiblingSwitcher } from '@/components/parent/SiblingSwitcher';
import { UnlinkedParentConnectCard } from '@/components/parent/UnlinkedParentConnectCard';
import { BlurText, Counter, Magnet, SpotlightCard } from '@/components/reactbits';
import { useTheme } from '@/components/providers/ThemeProvider';
import {
  computeStudentAttendanceStats,
  getStudentJoinMonth,
  isStudentJoinedOnDate,
} from '@/lib/alphabet';
import { useClassora } from '@/lib/data-provider';
import { getStudentXpSummary, isHomeworkOverdue } from '@/lib/media';
import {
  downloadProgressReportPDF,
  ProgressReportMonthRow,
} from '@/lib/pdf-generator';
import { formatBillingMonthLabel, getCurrentBillingMonth, getTodayISO } from '@/lib/upi';

function shiftYearMonth(ym: string, deltaMonths: number): string {
  const [yStr, mStr] = ym.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m) return ym;
  const d = new Date(y, m - 1 + deltaMonths, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function buildMonthList(startYm: string, endYm: string): string[] {
  const safeStart = startYm <= endYm ? startYm : endYm;
  const out: string[] = [];
  let cursor = safeStart;
  for (let i = 0; i < 48 && cursor <= endYm; i++) {
    out.push(cursor);
    cursor = shiftYearMonth(cursor, 1);
  }
  return out.length ? out : [endYm];
}

export default function ParentProgressPage() {
  const { theme } = useTheme();
  const {
    activeTuition,
    activeChild,
    attendance,
    homework,
    homeworkStatus,
    tests,
    testScores,
    quizzes,
    quizAttempts,
  } = useClassora();

  const currMonth = getCurrentBillingMonth();
  const today = getTodayISO();

  const availableMonths = useMemo(() => {
    if (!activeChild) return [currMonth];
    const joinYm = getStudentJoinMonth(activeChild) || currMonth;
    let earliest = joinYm <= currMonth ? joinYm : currMonth;
    for (const a of attendance) {
      if (a.student_id === activeChild.id) {
        const ym = a.attendance_date.slice(0, 7);
        if (/^\d{4}-\d{2}$/.test(ym) && ym < earliest && ym >= joinYm) {
          earliest = ym;
        }
      }
    }
    return buildMonthList(earliest, currMonth);
  }, [activeChild, attendance, currMonth]);

  const [fromMonth, setFromMonth] = useState(currMonth);
  const [toMonth, setToMonth] = useState(currMonth);

  useEffect(() => {
    const earliest = availableMonths[0] ?? currMonth;
    setFromMonth((prev) => (prev < earliest ? earliest : prev > currMonth ? currMonth : prev));
    setToMonth((prev) => (prev < earliest ? currMonth : prev > currMonth ? currMonth : prev));
  }, [activeChild?.id, availableMonths, currMonth]);

  const normalizedFrom = fromMonth <= toMonth ? fromMonth : toMonth;
  const normalizedTo = toMonth >= fromMonth ? toMonth : fromMonth;

  const periodLabel = useMemo(() => {
    return normalizedFrom === normalizedTo
      ? formatBillingMonthLabel(normalizedFrom)
      : `${formatBillingMonthLabel(normalizedFrom)} – ${formatBillingMonthLabel(normalizedTo)}`;
  }, [normalizedFrom, normalizedTo]);

  const stats = useMemo(() => {
    if (!activeChild) return null;

    const allAttStats = computeStudentAttendanceStats(activeChild, attendance);
    const filteredAtt = allAttStats.records.filter((a) => {
      const ym = a.attendance_date.slice(0, 7);
      return ym >= normalizedFrom && ym <= normalizedTo;
    });
    const presentOnly = filteredAtt.filter((a) => a.status === 'present').length;
    const lateCount = filteredAtt.filter((a) => a.status === 'late').length;
    const absentCount = filteredAtt.filter((a) => a.status === 'absent').length;
    const presentCount = presentOnly + lateCount;
    const totalAttCount = filteredAtt.length;
    const attPct = totalAttCount > 0 ? Math.round((presentCount / totalAttCount) * 100) : 0;

    const childHw = homework.filter(
      (h) =>
        (h.target_type === 'level' && h.target_level === activeChild.level) ||
        (h.target_type === 'specific_students' && h.target_student_ids?.includes(activeChild.id))
    );
    const filteredHw = childHw.filter((h) => {
      const ym = (h.due_date || h.created_at || '').slice(0, 7);
      return !/^\d{4}-\d{2}$/.test(ym) || (ym >= normalizedFrom && ym <= normalizedTo);
    });
    const hwDoneCount = filteredHw.filter((h) => {
      const st = homeworkStatus.find(
        (hs) => hs.homework_id === h.id && hs.student_id === activeChild.id
      );
      return st?.status === 'checked';
    }).length;
    const hwOverdueCount = filteredHw.filter((h) => {
      const st = homeworkStatus.find(
        (hs) => hs.homework_id === h.id && hs.student_id === activeChild.id
      );
      return isHomeworkOverdue(h.due_date, st?.status ?? 'pending', today);
    }).length;

    const scores = testScores.filter((ts) => {
      if (ts.student_id !== activeChild.id) return false;
      const t = tests.find((tst) => tst.id === ts.test_id);
      if (!t) return false;
      if (t.test_date && !isStudentJoinedOnDate(activeChild, t.test_date)) return false;
      const ym = (t.test_date || '').slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(ym)) {
        return ym >= normalizedFrom && ym <= normalizedTo;
      }
      return true;
    });

    const filteredTests = tests.filter((t) => {
      if (t.level !== activeChild.level) return false;
      if (t.test_date && !isStudentJoinedOnDate(activeChild, t.test_date)) return false;
      const ym = (t.test_date || '').slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(ym)) {
        return ym >= normalizedFrom && ym <= normalizedTo;
      }
      return true;
    });

    const chartData = scores.map((sc) => {
      const t = tests.find((tst) => tst.id === sc.test_id);
      const pct = t && t.max_marks > 0 ? Math.round((sc.marks_obtained / t.max_marks) * 100) : 0;
      return {
        name: t?.subject || t?.title || 'Test',
        title: t?.title ?? 'Assessment',
        marks: sc.marks_obtained,
        max: t?.max_marks ?? 100,
        percent: pct,
        remarks: sc.remarks,
        date: t?.test_date ?? '',
      };
    });

    const selectedMonths = buildMonthList(normalizedFrom, normalizedTo);
    const monthlyBreakdown: ProgressReportMonthRow[] = selectedMonths.map((ym) => {
      const mAtt = allAttStats.records.filter((a) => a.attendance_date.slice(0, 7) === ym);
      const mPresent = mAtt.filter((a) => a.status === 'present' || a.status === 'late').length;
      const mAttPct = mAtt.length > 0 ? Math.round((mPresent / mAtt.length) * 100) : 0;

      const mHw = childHw.filter((h) => (h.due_date || h.created_at).slice(0, 7) === ym);
      const mHwDone = mHw.filter((h) => {
        const st = homeworkStatus.find(
          (hs) => hs.homework_id === h.id && hs.student_id === activeChild.id
        );
        return st?.status === 'checked';
      }).length;

      const mScores = scores.filter((sc) => {
        const t = tests.find((tst) => tst.id === sc.test_id);
        return (t?.test_date || '').slice(0, 7) === ym;
      });
      const mAvgTestPct = mScores.length
        ? Math.round(
            mScores.reduce((acc, sc) => {
              const t = tests.find((tst) => tst.id === sc.test_id);
              return acc + (t && t.max_marks > 0 ? (sc.marks_obtained / t.max_marks) * 100 : 0);
            }, 0) / mScores.length
          )
        : null;

      return {
        monthLabel: formatBillingMonthLabel(ym),
        presentCount: mPresent,
        totalAttCount: mAtt.length,
        attendancePct: mAttPct,
        hwDoneCount: mHwDone,
        hwTotalCount: mHw.length,
        testsCount: mScores.length,
        avgTestPct: mAvgTestPct,
      };
    });

    const completedQuizzes = quizAttempts.filter((qa) => {
      if (qa.student_id !== activeChild.id) return false;
      if (qa.status && qa.status === 'in_progress') return false;
      const ym = (qa.completed_at || qa.started_at || '').slice(0, 7);
      return !/^\d{4}-\d{2}$/.test(ym) || (ym >= normalizedFrom && ym <= normalizedTo);
    });
    const avgQuizPct =
      completedQuizzes.length > 0
        ? Math.round(
            completedQuizzes.reduce(
              (acc, qa) =>
                acc + (qa.total_questions > 0 ? (qa.score / qa.total_questions) * 100 : 0),
              0
            ) / completedQuizzes.length
          )
        : null;
    const totalQuizzesAvailable = quizzes.filter((q) => q.level === activeChild.level).length;

    const xp = getStudentXpSummary(activeChild.stars_count);

    return {
      attPct,
      attPresent: presentCount,
      attLate: lateCount,
      attAbsent: absentCount,
      attTotal: totalAttCount,
      hwDoneCount,
      hwTotalCount: filteredHw.length,
      hwOverdueCount,
      scores,
      filteredTests,
      chartData,
      monthlyBreakdown,
      quizSummary: {
        completedAttempts: completedQuizzes.length,
        avgQuizPct,
        totalQuizzesAvailable,
      },
      xp,
    };
  }, [
    activeChild,
    attendance,
    homework,
    homeworkStatus,
    tests,
    testScores,
    quizzes,
    quizAttempts,
    normalizedFrom,
    normalizedTo,
    today,
  ]);

  return (
    <DashboardShell role="parent">
      <div className="space-y-6">
        <SiblingSwitcher />

        {!activeChild || !stats || !activeTuition ? (
          <UnlinkedParentConnectCard />
        ) : (
          <>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <BlurText
                  as="h1"
                  text={`${activeChild.full_name} — Progress & Report Card`}
                  className="text-2xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]"
                />
                <p className="text-xs sm:text-sm text-[#5E454C] dark:text-rose-200/75">
                  {activeChild.level} · {activeTuition.name} ·{' '}
                  <strong className="text-[#BE123C] dark:text-[#FDA4AF]">{periodLabel}</strong>
                </p>
              </div>
              <Magnet>
                <button
                  type="button"
                  onClick={() => {
                    const file = downloadProgressReportPDF({
                      tuition: activeTuition,
                      student: activeChild,
                      attendancePercent: stats.attPct,
                      attendanceStats: {
                        presentCount: stats.attPresent,
                        lateCount: stats.attLate,
                        absentCount: stats.attAbsent,
                        totalCount: stats.attTotal,
                      },
                      tests: stats.filteredTests,
                      testScores: stats.scores,
                      fromMonth: normalizedFrom,
                      toMonth: normalizedTo,
                      periodLabel,
                      homeworkSummary: {
                        doneCount: stats.hwDoneCount,
                        totalCount: stats.hwTotalCount,
                        overdueCount: stats.hwOverdueCount,
                      },
                      monthlyBreakdown: stats.monthlyBreakdown,
                      quizSummary: stats.quizSummary,
                    });
                    toast.success(`Downloaded ${file} (${periodLabel})`);
                  }}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-4 py-2.5 text-sm font-semibold text-white shadow-sm cursor-pointer"
                >
                  <FileDown className="h-4 w-4" />
                  Download PDF Report ({normalizedFrom === normalizedTo ? formatBillingMonthLabel(normalizedFrom) : 'Range'})
                </button>
              </Magnet>
            </div>

            {/* Month-Range Filter Controls */}
            <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-4 shadow-editorial space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                  <Calendar className="h-4 w-4 text-[#BE123C] dark:text-[#FDA4AF]" />
                  Report Month Filter
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setFromMonth(currMonth);
                      setToMonth(currMonth);
                    }}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold border cursor-pointer ${
                      normalizedFrom === currMonth && normalizedTo === currMonth
                        ? 'border-[#BE123C] bg-[#BE123C] dark:border-[#E11D48] dark:bg-[#E11D48] text-white'
                        : 'border-rose-950/15 dark:border-rose-200/15 text-[#5E454C] dark:text-rose-200/80'
                    }`}
                  >
                    This Month
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const earliest = availableMonths[0] ?? currMonth;
                      const threeBack = shiftYearMonth(currMonth, -2);
                      setFromMonth(threeBack < earliest ? earliest : threeBack);
                      setToMonth(currMonth);
                    }}
                    className="rounded-lg border border-rose-950/15 dark:border-rose-200/15 px-2.5 py-1 text-xs font-semibold text-[#5E454C] dark:text-rose-200/80 hover:border-[#BE123C] cursor-pointer"
                  >
                    Last 3 Months
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFromMonth(availableMonths[0] ?? currMonth);
                      setToMonth(currMonth);
                    }}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold border cursor-pointer ${
                      normalizedFrom === (availableMonths[0] ?? currMonth) &&
                      normalizedTo === currMonth &&
                      availableMonths.length > 1
                        ? 'border-[#BE123C] bg-[#BE123C] dark:border-[#E11D48] dark:bg-[#E11D48] text-white'
                        : 'border-rose-950/15 dark:border-rose-200/15 text-[#5E454C] dark:text-rose-200/80'
                    }`}
                  >
                    Since Joining
                  </button>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="progress-from-month"
                    className="block text-[11px] font-semibold text-[#5E454C] dark:text-rose-200/75 mb-1"
                  >
                    From Month
                  </label>
                  <select
                    id="progress-from-month"
                    value={normalizedFrom}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFromMonth(val);
                      if (val > normalizedTo) setToMonth(val);
                    }}
                    className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm font-medium outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
                  >
                    {availableMonths.map((ym) => (
                      <option key={`from-${ym}`} value={ym}>
                        {formatBillingMonthLabel(ym)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="progress-to-month"
                    className="block text-[11px] font-semibold text-[#5E454C] dark:text-rose-200/75 mb-1"
                  >
                    To Month
                  </label>
                  <select
                    id="progress-to-month"
                    value={normalizedTo}
                    onChange={(e) => {
                      const val = e.target.value;
                      setToMonth(val);
                      if (val < normalizedFrom) setFromMonth(val);
                    }}
                    className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm font-medium outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
                  >
                    {availableMonths
                      .filter((ym) => ym >= normalizedFrom)
                      .map((ym) => (
                        <option key={`to-${ym}`} value={ym}>
                          {formatBillingMonthLabel(ym)}
                        </option>
                      ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <SpotlightCard
                theme={theme === 'dark' ? 'dark' : 'light'}
                proximity={80}
                ambient={true}
                spotlightColor="rgba(5, 150, 105, 0.12)"
                className="!p-5 !rounded-2xl border border-rose-950/15 dark:border-rose-200/15"
              >
                <div className="flex items-center justify-between text-xs font-medium text-[#5E454C] dark:text-rose-200/75">
                  <span>Attendance ({normalizedFrom === normalizedTo ? 'Month' : 'Range'})</span>
                  <CalendarCheck2 className="h-4 w-4 text-[#059669]" />
                </div>
                <div className="mt-2 font-mono-num text-3xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
                  <Counter
                    value={stats.attPct}
                    suffix="%"
                    locale="en-IN"
                    motionBlur={true}
                    fontSize={30}
                    fontWeight={700}
                  />
                </div>
                <p className="text-[11px] text-[#5E454C] dark:text-rose-200/75 mt-1 font-mono-num">
                  {stats.attTotal === 0
                    ? '0 sessions marked in this period'
                    : `${stats.attPresent} / ${stats.attTotal} sessions attended`}
                </p>
              </SpotlightCard>

              <SpotlightCard
                theme={theme === 'dark' ? 'dark' : 'light'}
                proximity={80}
                ambient={true}
                spotlightColor="rgba(180, 83, 9, 0.12)"
                className="!p-5 !rounded-2xl border border-rose-950/15 dark:border-rose-200/15"
              >
                <div className="flex items-center justify-between text-xs font-medium text-[#5E454C] dark:text-rose-200/75">
                  <span>Homework Approved &amp; Streak</span>
                  <Flame className="h-4 w-4 text-[#B45309]" />
                </div>
                <div className="mt-2 font-mono-num text-3xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
                  {stats.hwDoneCount} / {stats.hwTotalCount}
                </div>
                <p className="text-[11px] text-[#5E454C] dark:text-rose-200/75 mt-1 font-mono-num">
                  {activeChild.streak_days} Day{activeChild.streak_days === 1 ? '' : 's'} Streak ·{' '}
                  {stats.hwOverdueCount} Overdue
                </p>
              </SpotlightCard>

              <SpotlightCard
                theme={theme === 'dark' ? 'dark' : 'light'}
                proximity={80}
                ambient={true}
                spotlightColor="rgba(190, 18, 60, 0.12)"
                className="!p-5 !rounded-2xl border border-rose-950/15 dark:border-rose-200/15"
              >
                <div className="flex items-center justify-between text-xs font-medium text-[#5E454C] dark:text-rose-200/75">
                  <span>Stars &amp; XP Level</span>
                  <Star className="h-4 w-4 text-[#BE123C] dark:text-[#FDA4AF]" />
                </div>
                <div className="mt-2 font-mono-num text-3xl font-bold text-[#1B0D11] dark:text-[#FDF2F4] flex items-baseline gap-2">
                  <Counter
                    value={stats.xp.stars}
                    locale="en-IN"
                    motionBlur={true}
                    fontSize={30}
                    fontWeight={700}
                  />
                  <span className="text-sm font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                    Lv {stats.xp.level} ({stats.xp.totalXp} XP)
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full rounded-full bg-rose-950/10 dark:bg-rose-200/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#BE123C] dark:bg-[#E11D48] transition-all"
                    style={{ width: `${stats.xp.xpPercent}%` }}
                  />
                </div>
              </SpotlightCard>
            </div>

            {/* Monthly Breakdown Table */}
            <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 shadow-editorial space-y-3">
              <h2 className="text-base font-semibold flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-[#BE123C] dark:text-[#FDA4AF]" />
                Monthly Report Breakdown ({periodLabel})
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="border-b border-rose-950/15 dark:border-rose-200/15 text-[11px] uppercase text-[#5E454C] dark:text-rose-200/75">
                    <tr>
                      <th className="py-2 pr-4 font-semibold">Month</th>
                      <th className="py-2 pr-4 font-semibold">Attendance</th>
                      <th className="py-2 pr-4 font-semibold">Homework Approved</th>
                      <th className="py-2 font-semibold">Test Average</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rose-950/10 dark:divide-rose-200/10 font-mono-num">
                    {stats.monthlyBreakdown.map((m) => (
                      <tr key={m.monthLabel}>
                        <td className="py-2.5 pr-4 font-sans font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                          {m.monthLabel}
                        </td>
                        <td className="py-2.5 pr-4 text-[#5E454C] dark:text-rose-200/80">
                          {m.totalAttCount > 0
                            ? `${m.attendancePct}% (${m.presentCount}/${m.totalAttCount})`
                            : '0 marked'}
                        </td>
                        <td className="py-2.5 pr-4 text-[#5E454C] dark:text-rose-200/80">
                          {m.hwTotalCount > 0 ? `${m.hwDoneCount} / ${m.hwTotalCount}` : 'None'}
                        </td>
                        <td className="py-2.5 text-[#059669] dark:text-emerald-400 font-semibold">
                          {m.avgTestPct !== null ? `${m.avgTestPct}% (${m.testsCount})` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 shadow-editorial">
              <h2 className="text-base font-semibold mb-4 flex items-center gap-2">
                <Award className="h-5 w-5 text-[#BE123C] dark:text-[#FDA4AF]" /> Assessment Score Trend ({periodLabel})
              </h2>
              {stats.chartData.length === 0 ? (
                <p className="text-xs text-[#5E454C] dark:text-rose-200/75 py-6">
                  No graded assessments recorded in {periodLabel}.
                </p>
              ) : (
                <div className="h-60">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={stats.chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(190,18,60,0.16)" />
                      <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                      <Tooltip />
                      <Line type="monotone" dataKey="percent" stroke="#BE123C" strokeWidth={3} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {stats.chartData.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="text-base font-semibold">Detailed Test Scores ({stats.chartData.length})</h3>
                {stats.chartData.map((row, idx) => (
                  <div
                    key={idx}
                    className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-4 flex items-center justify-between shadow-editorial"
                  >
                    <div>
                      <p className="font-semibold text-sm">{row.title}</p>
                      <p className="text-xs text-[#5E454C] dark:text-rose-200/75">
                        {row.name} · <span className="font-mono-num">{row.date}</span>
                      </p>
                      {row.remarks && (
                        <p className="text-xs text-[#BE123C] dark:text-[#FDA4AF] mt-1">{row.remarks}</p>
                      )}
                    </div>
                    <div className="text-right">
                      <p className="font-mono-num font-bold text-base">
                        {row.marks} / {row.max}
                      </p>
                      <p className="text-xs font-semibold text-[#059669] font-mono-num">{row.percent}%</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </DashboardShell>
  );
}
