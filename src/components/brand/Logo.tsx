'use client';

import React from 'react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';

interface ClassoraLogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  subtitle?: string;
}

export function ClassoraLogo({
  className,
  size = 'md',
  showWordmark = true,
  subtitle,
}: ClassoraLogoProps) {
  const iconDims =
    size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-11 w-11' : 'h-9 w-9';
  const textDims =
    size === 'sm' ? 'text-lg' : size === 'lg' ? 'text-2xl' : 'text-xl';

  return (
    <div className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <motion.div
        whileHover={{ scale: 1.04 }}
        transition={{ type: 'spring', stiffness: 400, damping: 24 }}
        className={cn(
          'relative flex items-center justify-center rounded-xl bg-brand-gradient border border-indigo-400/30 dark:border-indigo-400/40 shadow-sm shadow-indigo-500/20 overflow-hidden shrink-0',
          iconDims
        )}
      >
        <svg
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="h-full w-full p-1"
          aria-hidden="true"
        >
          {/* Animated Geometric Layered Knowledge Mark */}
          <motion.path
            d="M16 23L32 14L48 23L32 32L16 23Z"
            stroke="#FFFFFF"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0, opacity: 0.4 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
          />
          <motion.path
            d="M16 33L32 42L48 33"
            stroke="#E0E7FF"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0, opacity: 0.3 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ duration: 0.75, delay: 0.18, ease: [0.22, 1, 0.36, 1] }}
          />
          <motion.path
            d="M16 42.5L32 51.5L48 42.5"
            stroke="#FFFFFF"
            strokeOpacity="0.72"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0, opacity: 0.2 }}
            animate={{ pathLength: 1, opacity: 0.85 }}
            transition={{ duration: 0.75, delay: 0.34, ease: [0.22, 1, 0.36, 1] }}
          />
        </svg>
      </motion.div>

      {showWordmark && (
        <div className="flex flex-col leading-none">
          <span
            className={cn(
              'font-semibold tracking-[-0.03em] text-[#0F172A] dark:text-white',
              textDims
            )}
          >
            Batch<span className="text-[#4F46E5] dark:text-[#818CF8]">Flow</span>
          </span>
          {subtitle && (
            <span className="text-[11px] font-medium text-[#475569] dark:text-slate-400 mt-0.5 truncate max-w-[165px]">
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
