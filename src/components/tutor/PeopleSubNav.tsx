'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { UserCheck, Users } from 'lucide-react';
import { useClassora } from '@/lib/data-provider';

export function PeopleSubNav({ active }: { active: 'students' | 'parents' }) {
  const { students, tuitionParents } = useClassora();

  const { activeCount, attentionCount, familyCount } = useMemo(() => {
    const activeStudents = students.filter((s) => s.is_active);
    const unlinkAlerts = activeStudents.filter((s) => Boolean(s.unlinked_by_parent_at)).length;
    const waitingParents = tuitionParents.filter(
      (p) => !activeStudents.some((s) => s.parent_id === p.id)
    ).length;

    const phoneSet = new Set<string>();
    for (const p of tuitionParents) {
      phoneSet.add(`p:${p.id}`);
    }
    for (const s of activeStudents) {
      if (s.parent_id) {
        phoneSet.add(`p:${s.parent_id}`);
      } else {
        const digits = (s.parent_phone ?? '').replace(/\D/g, '').slice(-10);
        phoneSet.add(digits ? `ph:${digits}` : `s:${s.id}`);
      }
    }

    return {
      activeCount: activeStudents.length,
      attentionCount: unlinkAlerts + waitingParents,
      familyCount: phoneSet.size,
    };
  }, [students, tuitionParents]);

  return (
    <div className="inline-flex items-center gap-1 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] p-1 shadow-xs">
      <Link
        href="/tutor/students"
        className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-semibold transition-colors ${
          active === 'students'
            ? 'bg-[#1D4ED8] dark:bg-[#3B82F6] text-white shadow-xs'
            : 'text-[#52525B] dark:text-zinc-400 hover:text-[#09090B] dark:hover:text-white'
        }`}
      >
        <Users className="h-3.5 w-3.5" />
        <span>Students ({activeCount})</span>
      </Link>

      <Link
        href="/tutor/parents"
        className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-semibold transition-colors ${
          active === 'parents'
            ? 'bg-[#1D4ED8] dark:bg-[#3B82F6] text-white shadow-xs'
            : 'text-[#52525B] dark:text-zinc-400 hover:text-[#09090B] dark:hover:text-white'
        }`}
      >
        <UserCheck className="h-3.5 w-3.5" />
        <span>Parents &amp; Families ({familyCount})</span>
        {attentionCount > 0 && (
          <span
            className={`rounded-full px-1.5 py-0.5 text-[10px] font-mono-num font-bold ${
              active === 'parents'
                ? 'bg-white/25 text-white'
                : 'bg-[#FFF1F2] text-[#BE123C] dark:bg-rose-950/70 dark:text-rose-300'
            }`}
          >
            {attentionCount}
          </span>
        )}
      </Link>
    </div>
  );
}
