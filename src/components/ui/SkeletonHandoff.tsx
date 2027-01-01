'use client';

import React, { type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils';

export function ShimmerBar({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'relative overflow-hidden rounded-lg bg-rose-950/10 dark:bg-rose-200/10',
        className
      )}
    >
      <div
        className="pointer-events-none absolute inset-0 -translate-x-full animate-bf-shimmer bg-gradient-to-r from-transparent via-white/55 dark:via-white/[0.1] to-transparent"
      />
    </div>
  );
}

/**
 * Portal loading skeleton matching DashboardShell & Student portal proportions.
 */
export function PortalWorkspaceSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading workspace content"
      className="min-h-screen bg-[#EBE3E2] dark:bg-[#0E0307] flex"
    >
      <aside className="hidden md:flex w-64 shrink-0 flex-col border-r border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-4 gap-5">
        <div className="flex items-center gap-2.5">
          <ShimmerBar className="h-9 w-9 rounded-xl" />
          <div className="space-y-1.5 flex-1">
            <ShimmerBar className="h-3.5 w-24" />
            <ShimmerBar className="h-2.5 w-32" />
          </div>
        </div>
        <div className="space-y-2 pt-2">
          {Array.from({ length: 7 }).map((_, i) => (
            <ShimmerBar key={i} className="h-9 w-full rounded-xl" />
          ))}
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 border-b border-rose-950/15 dark:border-rose-200/15 bg-[#EBE3E2]/90 dark:bg-[#0E0307]/90 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="space-y-1.5">
            <ShimmerBar className="h-3 w-36" />
            <ShimmerBar className="h-2.5 w-24" />
          </div>
          <div className="flex items-center gap-2">
            <ShimmerBar className="h-9 w-9 rounded-[10px]" />
            <ShimmerBar className="h-9 w-[68px] rounded-full" />
          </div>
        </header>

        <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-2">
              <ShimmerBar className="h-7 w-56" />
              <ShimmerBar className="h-3.5 w-44" />
            </div>
            <div className="flex gap-2">
              <ShimmerBar className="h-9 w-36 rounded-xl" />
              <ShimmerBar className="h-9 w-36 rounded-xl" />
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 space-y-3"
              >
                <ShimmerBar className="h-3 w-24" />
                <ShimmerBar className="h-7 w-28" />
                <ShimmerBar className="h-2.5 w-20" />
              </div>
            ))}
          </div>

          <div className="grid lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 space-y-4">
              <ShimmerBar className="h-4 w-40" />
              <ShimmerBar className="h-48 w-full rounded-xl" />
            </div>
            <div className="lg:col-span-5 rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 space-y-3">
              <ShimmerBar className="h-4 w-32" />
              {Array.from({ length: 4 }).map((_, i) => (
                <ShimmerBar key={i} className="h-11 w-full rounded-xl" />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Shimmer handoff container: transitions smoothly from structured skeleton placeholders
 * into live content with a brief directional light reveal — never a hard swap.
 */
export function SkeletonHandoff({
  loading,
  skeleton,
  children,
  contentKey = 'content',
  className,
}: {
  loading: boolean;
  skeleton?: ReactNode;
  children: ReactNode;
  contentKey?: string;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();

  return (
    <AnimatePresence mode="wait" initial={false}>
      {loading ? (
        <motion.div
          key="handoff-skeleton"
          initial={{ opacity: 0.85 }}
          animate={{ opacity: 1 }}
          exit={prefersReduced ? { opacity: 0 } : { opacity: 0, filter: 'blur(4px)', scale: 0.995 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className={className}
        >
          {skeleton ?? <PortalWorkspaceSkeleton />}
        </motion.div>
      ) : (
        <motion.div
          key={contentKey}
          initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 6, filter: 'blur(4px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
          className={cn('relative', className)}
        >
          {!prefersReduced && (
            <motion.div
              aria-hidden="true"
              initial={{ x: '-45%', opacity: 0.65 }}
              animate={{ x: '135%', opacity: 0 }}
              transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-none fixed inset-y-0 left-0 w-1/3 z-40 bg-gradient-to-r from-transparent via-white/25 dark:via-white/[0.06] to-transparent skew-x-[-14deg]"
            />
          )}
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
