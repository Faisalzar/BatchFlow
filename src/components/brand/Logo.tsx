'use client';

import React from 'react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';

interface ClassoraLogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  subtitle?: string;
  hideSubtitleOnMobile?: boolean;
  variant?: 'default' | 'ruby';
  onDark?: boolean;
}

export function ClassoraLogo({
  className,
  size = 'md',
  showWordmark = true,
  subtitle,
  hideSubtitleOnMobile = false,
  variant = 'default',
  onDark = false,
}: ClassoraLogoProps) {
  const isRuby = variant === 'ruby';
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
          'relative flex items-center justify-center rounded-xl border shadow-sm overflow-hidden shrink-0',
          isRuby
            ? 'bg-[#260912] dark:bg-[#BE123C] border-rose-500/35 dark:border-rose-400/50'
            : 'bg-[#09090B] dark:bg-[#1D4ED8] border-zinc-800 dark:border-blue-500/40',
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
            stroke={isRuby ? '#FB7185' : '#60A5FA'}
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
            strokeOpacity="0.65"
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
              'font-semibold tracking-[-0.03em]',
              onDark
                ? 'text-white'
                : isRuby
                  ? 'text-[#1B0D11] dark:text-white'
                  : 'text-[#09090B] dark:text-white',
              textDims
            )}
          >
            Batch
            <span
              className={
                onDark
                  ? isRuby
                    ? 'text-[#FB7185]'
                    : 'text-[#60A5FA]'
                  : isRuby
                    ? 'text-[#BE123C] dark:text-[#FB7185]'
                    : 'text-[#1D4ED8] dark:text-[#3B82F6]'
              }
            >
              Flow
            </span>
          </span>
          {subtitle && (
            <span
              className={cn(
                'text-[11px] font-medium mt-0.5 truncate max-w-[165px]',
                onDark ? 'text-rose-200/75' : 'text-[#52525B] dark:text-zinc-400',
                hideSubtitleOnMobile && 'hidden sm:block'
              )}
            >
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
