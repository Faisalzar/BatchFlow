'use client';

import React from 'react';
import { motion } from 'framer-motion';
import { Users } from 'lucide-react';
import { useClassora } from '@/lib/data-provider';

export function SiblingSwitcher() {
  const { parentChildren, activeChild, setActiveChildId } = useClassora();

  if (!parentChildren.length) return null;

  return (
    <div className="rounded-2xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white dark:bg-[#121216] p-3 shadow-editorial flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2 text-xs font-semibold text-[#475569] dark:text-slate-400">
        <Users className="h-4 w-4 text-[#4F46E5] dark:text-[#818CF8]" />
        <span>
          {parentChildren.length > 1 ? 'Switch Child (Siblings):' : 'Student Profile:'}
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {parentChildren.map((child) => {
          const isSelected = activeChild?.id === child.id;
          return (
            <button
              key={child.id}
              type="button"
              onClick={() => setActiveChildId(child.id)}
              className={`relative inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                isSelected
                  ? 'text-white'
                  : 'border border-[#E2E8F0] dark:border-white/10 bg-[#F8F9FC] dark:bg-slate-900 text-[#0F172A] dark:text-slate-200 hover:bg-[#EEF2FF]/60'
              }`}
            >
              {isSelected && (
                <motion.span
                  layoutId="siblingSwitcherPill"
                  transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                  className="absolute inset-0 rounded-xl bg-brand-gradient shadow-sm"
                />
              )}
              <span className="relative z-10">{child.full_name}</span>
              <span
                className={`relative z-10 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                  isSelected
                    ? 'bg-white/20 text-white'
                    : 'bg-[#EEF2FF] dark:bg-indigo-950/60 text-[#4F46E5] dark:text-indigo-300'
                }`}
              >
                {child.level}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
