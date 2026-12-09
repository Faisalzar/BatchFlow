'use client';

import React, { useMemo } from 'react';
import { Award, CalendarCheck2, FileDown, Flame, Star } from 'lucide-react';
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
import { CountUp, Magnet, SpotlightCard } from '@/components/reactbits';
import { useClassora } from '@/lib/data-provider';
import { downloadProgressReportPDF } from '@/lib/pdf-generator';

export default function ParentProgressPage() {
  const { activeTuition, activeChild, attendance, tests, testScores } = useClassora();

  const stats = useMemo(() => {
    if (!activeChild) return null;
    const stuAtt = attendance.filter((a) => a.student_id === activeChild.id);
    const present = stuAtt.filter((a) => a.status === 'present' || a.status === 'late').length;
    const attPct = stuAtt.length ? Math.round((present / stuAtt.length) * 100) : 100;

    const scores = testScores.filter((ts) => ts.student_id === activeChild.id);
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

    return { attPct, scores, chartData };
  }, [activeChild, attendance, tests, testScores]);

  return (
    <DashboardShell role="parent">
      <div className="space-y-6">
        <SiblingSwitcher />

        {!activeChild || !stats || !activeTuition ? (
          <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-8 text-center text-sm text-[#52525B]">
            Select a child above to view academic progress.
          </div>
        ) : (
          <>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-[#09090B] dark:text-white">
                  {activeChild.full_name} — Progress &amp; Report Card
                </h1>
                <p className="text-xs sm:text-sm text-[#52525B] dark:text-zinc-400">
                  {activeChild.level} · {activeTuition.name}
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
                      tests,
                      testScores: stats.scores,
                    });
                    toast.success(`Downloaded ${file}`);
                  }}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] px-4 py-2.5 text-sm font-semibold text-white shadow-sm cursor-pointer"
                >
                  <FileDown className="h-4 w-4" />
                  Download PDF Report Card
                </button>
              </Magnet>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <SpotlightCard className="p-5" spotlightColor="rgba(5, 150, 105, 0.08)">
                <div className="flex items-center justify-between text-xs font-medium text-[#52525B] dark:text-zinc-400">
                  <span>Attendance Rate</span>
                  <CalendarCheck2 className="h-4 w-4 text-[#059669]" />
                </div>
                <p className="mt-2 text-3xl font-bold">
                  <CountUp to={stats.attPct} suffix="%" />
                </p>
              </SpotlightCard>

              <SpotlightCard className="p-5" spotlightColor="rgba(180, 83, 9, 0.08)">
                <div className="flex items-center justify-between text-xs font-medium text-[#52525B] dark:text-zinc-400">
                  <span>Homework Streak</span>
                  <Flame className="h-4 w-4 text-[#B45309]" />
                </div>
                <p className="mt-2 text-3xl font-bold">
                  <CountUp to={activeChild.streak_days} suffix="d" />
                </p>
              </SpotlightCard>

              <SpotlightCard className="p-5">
                <div className="flex items-center justify-between text-xs font-medium text-[#52525B] dark:text-zinc-400">
                  <span>Stars Earned</span>
                  <Star className="h-4 w-4 text-[#1D4ED8]" />
                </div>
                <p className="mt-2 text-3xl font-bold">
                  <CountUp to={activeChild.stars_count} />
                </p>
              </SpotlightCard>
            </div>

            <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-5 shadow-editorial">
              <h2 className="text-base font-semibold mb-4 flex items-center gap-2">
                <Award className="h-5 w-5 text-[#1D4ED8]" /> Assessment Score Trend (%)
              </h2>
              {stats.chartData.length === 0 ? (
                <p className="text-xs text-[#52525B] py-6">No graded assessments yet.</p>
              ) : (
                <div className="h-60">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={stats.chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(161,161,170,0.2)" />
                      <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                      <Tooltip />
                      <Line type="monotone" dataKey="percent" stroke="#1D4ED8" strokeWidth={3} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {stats.chartData.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="text-base font-semibold">Detailed Test Scores</h3>
                {stats.chartData.map((row, idx) => (
                  <div
                    key={idx}
                    className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-4 flex items-center justify-between shadow-editorial"
                  >
                    <div>
                      <p className="font-semibold text-sm">{row.title}</p>
                      <p className="text-xs text-[#52525B] dark:text-zinc-400">
                        {row.name} · <span className="font-mono-num">{row.date}</span>
                      </p>
                      {row.remarks && (
                        <p className="text-xs text-[#1D4ED8] dark:text-[#3B82F6] mt-1">{row.remarks}</p>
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
