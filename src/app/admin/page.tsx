'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { Building2, ExternalLink, Layers, Shield, Users } from 'lucide-react';
import { toast } from 'sonner';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { useTheme } from '@/components/providers/ThemeProvider';
import { Counter, SpotlightCard } from '@/components/reactbits';
import { useClassora } from '@/lib/data-provider';
import { PlanTier } from '@/types/database';

export default function SuperAdminPage() {
  const { theme } = useTheme();
  const { allTuitions, allStudentsCountByTuition, adminUpdateTuition } = useClassora();

  const totalStudents = useMemo(
    () => Object.values(allStudentsCountByTuition).reduce((s, c) => s + c, 0),
    [allStudentsCountByTuition]
  );

  const categoryBreakdown = useMemo(() => {
    const map: Record<string, number> = {};
    for (const t of allTuitions) {
      map[t.category] = (map[t.category] ?? 0) + 1;
    }
    return Object.entries(map);
  }, [allTuitions]);

  return (
    <DashboardShell role="admin">
      <div className="space-y-6">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EEF2FF] dark:bg-indigo-950/60 border border-[#C7D2FE] dark:border-indigo-800 px-3 py-1 text-xs font-semibold text-[#4F46E5] dark:text-indigo-300">
            <Shield className="h-3.5 w-3.5" /> BatchFlow Founder Console
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0F172A] dark:text-white mt-2">
            Multi-Tenant Platform Overview
          </h1>
          <p className="text-xs sm:text-sm text-[#475569] dark:text-slate-400">
            Monitor active tuition classes, category distribution, plan tiers, and workspace access.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <SpotlightCard
            theme={theme === 'dark' ? 'dark' : 'light'}
            proximity={80}
            ambient={true}
            spotlightColor="rgba(79, 70, 229, 0.1)"
            className="!p-5 !rounded-2xl border border-[#E2E8F0] dark:border-white/[0.08]"
          >
            <div className="flex items-center justify-between text-xs font-medium text-[#475569] dark:text-slate-400">
              <span>Registered Tuition Classes</span>
              <Building2 className="h-4 w-4 text-[#4F46E5]" />
            </div>
            <div className="mt-2 font-mono-num text-3xl font-bold text-[#0F172A] dark:text-white">
              <Counter value={allTuitions.length} locale="en-IN" motionBlur={true} fontSize={30} fontWeight={700} />
            </div>
          </SpotlightCard>

          <SpotlightCard
            theme={theme === 'dark' ? 'dark' : 'light'}
            proximity={80}
            ambient={true}
            spotlightColor="rgba(5, 150, 105, 0.1)"
            className="!p-5 !rounded-2xl border border-[#E2E8F0] dark:border-white/[0.08]"
          >
            <div className="flex items-center justify-between text-xs font-medium text-[#475569] dark:text-slate-400">
              <span>Total Students on Platform</span>
              <Users className="h-4 w-4 text-[#059669]" />
            </div>
            <div className="mt-2 font-mono-num text-3xl font-bold text-[#0F172A] dark:text-white">
              <Counter value={totalStudents} locale="en-IN" motionBlur={true} fontSize={30} fontWeight={700} />
            </div>
          </SpotlightCard>

          <SpotlightCard
            theme={theme === 'dark' ? 'dark' : 'light'}
            proximity={80}
            ambient={true}
            spotlightColor="rgba(124, 58, 237, 0.1)"
            className="!p-5 !rounded-2xl border border-[#E2E8F0] dark:border-white/[0.08]"
          >
            <div className="flex items-center justify-between text-xs font-medium text-[#475569] dark:text-slate-400">
              <span>Categories Active</span>
              <Layers className="h-4 w-4 text-[#0F172A] dark:text-white" />
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {categoryBreakdown.map(([cat, count]) => (
                <span
                  key={cat}
                  className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold capitalize"
                >
                  {cat.replace('_', ' ')}: <span className="font-mono-num">{count}</span>
                </span>
              ))}
            </div>
          </SpotlightCard>
        </div>

        <div className="rounded-2xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white dark:bg-[#121216] p-5 shadow-editorial space-y-4">
          <h2 className="text-lg font-semibold">All Registered Tenants</h2>

          {allTuitions.length === 0 ? (
            <p className="text-sm text-[#52525B]">No tuition workspaces registered yet.</p>
          ) : (
            <div className="space-y-3">
              {allTuitions.map((t) => {
                const stuCount = allStudentsCountByTuition[t.id] ?? 0;
                return (
                  <div
                    key={t.id}
                    className="rounded-2xl border border-[#E2E8F0] dark:border-white/[0.08] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold">{t.name}</h3>
                        <span className="rounded-lg bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 text-[11px] font-medium capitalize">
                          {t.category.replace('_', ' ')}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            t.is_active
                              ? 'bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669]'
                              : 'bg-[#FFF1F2] border border-[#FECDD3] text-[#BE123C]'
                          }`}
                        >
                          {t.is_active ? 'Active' : 'Suspended'}
                        </span>
                      </div>
                      <p className="text-xs text-[#52525B] dark:text-zinc-400 font-mono-num">
                        /t/{t.slug} · Invite: {t.invite_code} · Students: {stuCount}/{t.max_students}
                      </p>
                      <p className="text-xs text-[#52525B] dark:text-zinc-400">
                        Levels: {t.levels_offered.slice(0, 5).join(', ')}
                        {t.levels_offered.length > 5 ? ` +${t.levels_offered.length - 5} more` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <select
                        value={t.plan_tier}
                        onChange={async (e) => {
                          const tier = e.target.value as PlanTier;
                          const maxStudents = tier === 'free' ? 20 : tier === 'pro' ? 150 : 1000;
                          await adminUpdateTuition(t.id, {
                            plan_tier: tier,
                            max_students: maxStudents,
                          });
                          toast.success(`${t.name} updated to ${tier.toUpperCase()} tier`);
                        }}
                        className="rounded-xl border border-[#E2E8F0] dark:border-white/10 bg-[#F8F9FC] dark:bg-zinc-900 px-3 py-1.5 text-xs font-semibold uppercase outline-none"
                      >
                        <option value="free">Free (20)</option>
                        <option value="pro">Pro (150)</option>
                        <option value="center">Center (1000)</option>
                      </select>

                      <button
                        type="button"
                        onClick={async () => {
                          await adminUpdateTuition(t.id, { is_active: !t.is_active });
                          toast.success(`${t.name} is now ${!t.is_active ? 'Active' : 'Suspended'}`);
                        }}
                        className={`rounded-xl px-3 py-1.5 text-xs font-semibold border cursor-pointer ${
                          t.is_active
                            ? 'border-[#FECDD3] text-[#BE123C] hover:bg-[#FFF1F2]'
                            : 'border-[#A7F3D0] text-[#059669] hover:bg-[#ECFDF5]'
                        }`}
                      >
                        {t.is_active ? 'Suspend' : 'Activate'}
                      </button>

                      <Link
                        href={`/t/${t.slug}`}
                        target="_blank"
                        className="inline-flex items-center gap-1 rounded-xl border border-[#E2E8F0] dark:border-white/10 px-3 py-1.5 text-xs font-semibold hover:bg-zinc-50 dark:hover:bg-zinc-800"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> Mini-Site
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </DashboardShell>
  );
}
