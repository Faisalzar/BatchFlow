'use client';

import React from 'react';
import { motion } from 'framer-motion';
import { ShinyText } from '@/components/reactbits/ShinyText';
import { cn } from '@/lib/utils';

interface ClassoraLogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  subtitle?: string;
}

/**
 * Dual-theme BatchFlow architectural geometric brand mark + React Bits ShinyText wordmark.
 */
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
    <div className={cn('inline-flex items-center gap-2.5 select-none group', className)}>
      <motion.div
        whileHover={{ scale: 1.05, rotate: -2 }}
        transition={{ type: 'spring', stiffness: 380, damping: 22 }}
        className={cn(
          'relative flex items-center justify-center rounded-xl border bg-white border-[#E4E4E7] shadow-xs dark:bg-[#14161D] dark:border-white/15 dark:shadow-[0_2px_12px_rgba(0,0,0,0.5)] overflow-hidden shrink-0',
          iconDims
        )}
      >
        <svg
          viewBox="0 0 40 40"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="h-full w-full p-1.5"
          aria-hidden="true"
        >
          {/* Back/lower kinetic batch ribbon — Electric Cobalt in light, Luminous Sky-Cobalt in dark */}
          <motion.path
            d="M8 22.5C8 20.5 9.6 19 11.6 19H25.8C29.4 19 32 21.3 32 24.6C32 28.1 29.2 30.8 25.4 30.8H11.6C9.6 30.8 8 29.2 8 27.2V22.5Z"
            className="fill-[#1D4ED8]/18 stroke-[#1D4ED8] dark:fill-[#3B82F6]/25 dark:stroke-[#60A5FA]"
            strokeWidth="2.4"
            strokeLinejoin="round"
            initial={{ pathLength: 0.4, opacity: 0.5 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
          />

          {/* Upper interlocking flow card forming sleek geometric 'B' silhouette */}
          <motion.path
            d="M8 12.2C8 10.2 9.6 8.8 11.6 8.8H22.6C26 8.8 28.4 10.9 28.4 13.9C28.4 16.9 26 19 22.6 19H11.6C9.6 19 8 17.6 8 15.6V12.2Z"
            className="fill-[#09090B] stroke-[#09090B] dark:fill-white dark:stroke-white"
            strokeWidth="2.2"
            strokeLinejoin="round"
            initial={{ pathLength: 0.4, opacity: 0.5 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ duration: 0.65, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
          />

          {/* Flow velocity cut accent */}
          <motion.circle
            cx="23.5"
            cy="24.9"
            r="2.3"
            className="fill-[#1D4ED8] dark:fill-[#60A5FA]"
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', stiffness: 420, damping: 20, delay: 0.28 }}
          />
        </svg>
      </motion.div>

      {showWordmark && (
        <div className="flex flex-col leading-none">
          <span
            className={cn(
              'font-bold tracking-[-0.03em] text-[#09090B] dark:text-white',
              textDims
            )}
          >
            Batch
            <ShinyText text="Flow" className="font-bold tracking-[-0.03em]" />
          </span>
          {subtitle && (
            <span className="text-[11px] font-medium text-[#52525B] dark:text-zinc-400 mt-0.5 truncate max-w-[165px]">
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
