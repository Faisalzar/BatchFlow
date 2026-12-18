'use client';

import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

interface BatchFlowLoaderProps {
  label?: string;
  fullScreen?: boolean;
}

/**
 * Branded Ruby Editorial logo loading screen featuring the BatchFlow geometric emblem,
 * concentric crimson aura rings, and smooth zoom-in entrance animation.
 */
export function BatchFlowLoader({
  label = 'Preparing your BatchFlow workspace',
  fullScreen = true,
}: BatchFlowLoaderProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      className={`${
        fullScreen ? 'min-h-screen' : 'min-h-[360px]'
      } relative flex flex-col items-center justify-center overflow-hidden bg-[#EBE3E2] dark:bg-[#0E0307] px-6 text-[#1B0D11] dark:text-[#FDF2F4] transition-colors duration-300`}
    >
      {/* Subtle Ruby Corner Bloom */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(60% 55% at 50% 44%, rgba(190, 18, 60, 0.14) 0%, rgba(253, 164, 175, 0.05) 45%, transparent 72%)',
        }}
      />

      <div className="relative z-10 flex flex-col items-center animate-bf-logo-zoom">
        {/* Expanding Ambient Halos */}
        <div className="relative flex items-center justify-center">
          <span
            aria-hidden="true"
            className="absolute h-28 w-28 rounded-[28px] border border-[#BE123C]/20 dark:border-[#FDA4AF]/20 animate-ping"
            style={{ animationDuration: '2.1s' }}
          />
          <span
            aria-hidden="true"
            className="absolute h-24 w-24 rounded-[24px] bg-[#BE123C]/12 dark:bg-[#E11D48]/22 blur-xl"
          />

          {/* Flagship Brand Mark Tile */}
          <div className="relative flex h-20 w-20 items-center justify-center rounded-2xl border border-rose-500/35 dark:border-rose-400/50 bg-[#260912] dark:bg-[#BE123C] shadow-2xl">
            <svg
              viewBox="0 0 64 64"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="h-14 w-14"
              aria-hidden="true"
            >
              <path
                d="M16 23L32 14L48 23L32 32L16 23Z"
                stroke="#FFFFFF"
                strokeWidth="3.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M16 33L32 42L48 33"
                stroke="#FDA4AF"
                strokeWidth="3.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M16 42.5L32 51.5L48 42.5"
                stroke="#FFFFFF"
                strokeOpacity="0.7"
                strokeWidth="3.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
        </div>

        <p className="mt-5 text-2xl font-bold tracking-[-0.03em] text-[#1B0D11] dark:text-white">
          Batch<span className="text-[#BE123C] dark:text-[#FB7185]">Flow</span>
        </p>

        {/* Crisp Ruby Shimmer Track */}
        <div className="mt-3.5 h-1 w-36 overflow-hidden rounded-full bg-rose-950/12 dark:bg-white/12">
          <div className="h-full w-16 rounded-full bg-gradient-to-r from-[#BE123C] via-[#FDA4AF] to-[#E11D48] animate-bf-shimmer" />
        </div>

        <p className="mt-2.5 text-xs font-medium text-[#5E454C] dark:text-rose-200/75">{label}</p>
      </div>
    </div>
  );
}

/**
 * Initial zoom-in brand curtain shown briefly on initial arrival that scales toward the viewer
 * and clears seamlessly into the active Hero or Contact view.
 */
export function BatchFlowBootSplash({
  onComplete,
  durationMs = 540,
}: {
  onComplete?: () => void;
  durationMs?: number;
}) {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setVisible(false);
      onComplete?.();
      return undefined;
    }

    const timer = window.setTimeout(() => {
      setVisible(false);
      onComplete?.();
    }, durationMs);

    return () => window.clearTimeout(timer);
  }, [durationMs, onComplete]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="batchflow-boot-splash"
          initial={{ opacity: 1, scale: 1 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 1.18 }}
          transition={{ duration: 0.44, ease: [0.22, 1, 0.36, 1] }}
          className="pointer-events-none fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#EBE3E2] dark:bg-[#0E0307] text-[#1B0D11] dark:text-[#FDF2F4]"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.72 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-col items-center"
          >
            <div className="relative flex items-center justify-center">
              <span
                aria-hidden="true"
                className="absolute h-28 w-28 rounded-[28px] bg-[#BE123C]/16 dark:bg-[#E11D48]/28 blur-xl"
              />
              <div className="relative flex h-20 w-20 items-center justify-center rounded-2xl border border-rose-500/35 dark:border-rose-400/50 bg-[#260912] dark:bg-[#BE123C] shadow-2xl">
                <svg
                  viewBox="0 0 64 64"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  className="h-14 w-14"
                  aria-hidden="true"
                >
                  <path
                    d="M16 23L32 14L48 23L32 32L16 23Z"
                    stroke="#FFFFFF"
                    strokeWidth="3.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M16 33L32 42L48 33"
                    stroke="#FDA4AF"
                    strokeWidth="3.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M16 42.5L32 51.5L48 42.5"
                    stroke="#FFFFFF"
                    strokeOpacity="0.7"
                    strokeWidth="3.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
            </div>
            <p className="mt-4 text-2xl font-bold tracking-[-0.03em] text-[#1B0D11] dark:text-white">
              Batch<span className="text-[#BE123C] dark:text-[#FB7185]">Flow</span>
            </p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
