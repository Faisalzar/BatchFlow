'use client';

import React from 'react';
import { motion } from 'framer-motion';
import { Users } from 'lucide-react';
import { useClassora } from '@/lib/data-provider';

export function SiblingSwitcher() {
  const { parentChildren, activeChild, setActiveChildId } = useClassora();

  if (!parentChildren.length) return null;

  return (
    <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-3 shadow-editorial flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2 text-xs font-semibold text-[#5E454C] dark:text-rose-200/75">
        <Users className="h-4 w-4 text-[#BE123C] dark:text-[#FDA4AF]" />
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
                  : 'border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#260912] text-[#1B0D11] dark:text-[#FDF2F4] hover:bg-[#FFF1F2]'
              }`}
            >
              {isSelected && (
                <motion.span
                  layoutId="siblingSwitcherPill"
                  transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                  className="absolute inset-0 rounded-xl bg-[#BE123C] dark:bg-[#E11D48] shadow-sm"
                />
              )}
              <span className="relative z-10">{child.full_name}</span>
              <span
                className={`relative z-10 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                  isSelected
                    ? 'bg-white/20 text-white'
                    : 'bg-[#FFF1F2] dark:bg-[#BE123C]/25 text-[#BE123C] dark:text-[#FDA4AF]'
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
