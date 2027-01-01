'use client';

import React from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';

export interface DockItem {
  label: string;
  href?: string;
  onClick?: () => void;
  icon: React.ReactNode;
  active?: boolean;
  badge?: number;
}

interface DockProps {
  items: DockItem[];
  className?: string;
}

export function Dock({ items, className }: DockProps) {
  return (
    <nav
      aria-label="Mobile quick navigation"
      className={cn(
        'fixed bottom-3 left-1/2 -translate-x-1/2 z-40 flex items-end gap-1.5 rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white/92 dark:bg-[#19050B]/92 backdrop-blur-xl px-2.5 py-2 shadow-editorial',
        className
      )}
    >
      {items.map((item) => {
        const inner = (
          <motion.div
            whileTap={{ scale: 0.9 }}
            whileHover={{ scale: 1.12, y: -4 }}
            transition={{ type: 'spring', stiffness: 420, damping: 24 }}
            className={cn(
              'relative flex flex-col items-center justify-center rounded-xl px-3 py-1.5 text-[11px] font-medium transition-colors',
              item.active
                ? 'bg-[#BE123C] dark:bg-[#E11D48] text-white shadow-sm'
                : 'text-[#5E454C] dark:text-rose-200/75 hover:bg-[#FFF1F2] dark:hover:bg-[#260912]'
            )}
          >
            <div className="relative flex items-center justify-center">
              {item.icon}
            </div>
            {item.badge !== undefined && item.badge > 0 && (
              <span className="absolute -top-1 -right-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#BE123C] px-1 text-[9px] font-bold text-white shadow-sm ring-2 ring-white dark:ring-[#19050B]">
                {item.badge}
              </span>
            )}
            <span className="mt-0.5 leading-none">{item.label}</span>
            {item.active && (
              <motion.span
                layoutId="dockActiveDot"
                className="mt-1 h-1 w-1 rounded-full bg-white"
              />
            )}
          </motion.div>
        );

        if (item.href) {
          return (
            <Link key={item.label} href={item.href}>
              {inner}
            </Link>
          );
        }

        return (
          <button key={item.label} type="button" onClick={item.onClick} className="cursor-pointer">
            {inner}
          </button>
        );
      })}
    </nav>
  );
}
