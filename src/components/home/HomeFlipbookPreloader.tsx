'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUpRight, Check, IndianRupee, QrCode, Sparkles, Star, Users } from 'lucide-react';
import { WhatsAppIcon } from '@/components/ui/WhatsAppIcon';

let homePreloaderPlayedInSession = false;

type FlipbookPhase = 'flipping' | 'wordmark' | 'settled' | 'exiting' | 'done';

interface FlipFrameSpec {
  id: string;
  pageLabel: string;
  title: string;
  cursorX: number;
  cursorY: number;
  clicking?: boolean;
  scene: 'hero' | 'att-hover' | 'att-click' | 'att-whatsapp' | 'fees-hover' | 'fees-click' | 'qr-scan' | 'homework-sync';
}

const FLIPBOOK_FRAMES: FlipFrameSpec[] = [
  {
    id: 'hero-cta',
    pageLabel: '01 · SETUP',
    title: 'Create Coaching Class',
    cursorX: 66,
    cursorY: 64,
    clicking: false,
    scene: 'hero',
  },
  {
    id: 'att-hover',
    pageLabel: '02 · ROLL CALL',
    title: '10th Morning Attendance',
    cursorX: 77,
    cursorY: 68,
    clicking: false,
    scene: 'att-hover',
  },
  {
    id: 'att-click',
    pageLabel: '03 · MARKED',
    title: 'Present Marked Live',
    cursorX: 77,
    cursorY: 68,
    clicking: true,
    scene: 'att-click',
  },
  {
    id: 'att-wa',
    pageLabel: '04 · PARENT SYNC',
    title: 'Auto WhatsApp Update',
    cursorX: 74,
    cursorY: 75,
    clicking: true,
    scene: 'att-whatsapp',
  },
  {
    id: 'fees-hover',
    pageLabel: '05 · UPI LEDGER',
    title: 'Zero-Cut Fee Collection',
    cursorX: 73,
    cursorY: 69,
    clicking: false,
    scene: 'fees-hover',
  },
  {
    id: 'fees-click',
    pageLabel: '06 · ₹0 CUT',
    title: 'Direct Bank Settlement',
    cursorX: 73,
    cursorY: 69,
    clicking: true,
    scene: 'fees-click',
  },
  {
    id: 'qr-scan',
    pageLabel: '07 · DOOR PASS',
    title: '20s Rotating Student QR',
    cursorX: 54,
    cursorY: 54,
    clicking: true,
    scene: 'qr-scan',
  },
  {
    id: 'hw-sync',
    pageLabel: '08 · 3 PORTALS',
    title: 'Tutor · Parent · Student',
    cursorX: 64,
    cursorY: 58,
    clicking: false,
    scene: 'homework-sync',
  },
];

// Accelerating flip durations (ms) so the consecutive pages read like a flipbook film
const FRAME_INTERVALS_MS = [210, 175, 150, 130, 115, 105, 95, 95];

function DummyPointer({
  x,
  y,
  clicking,
}: {
  x: number;
  y: number;
  clicking?: boolean;
}) {
  return (
    <div
      className="pointer-events-none absolute z-30 transition-all duration-150 ease-out"
      style={{ left: `${x}%`, top: `${y}%`, transform: 'translate(-20%, -15%)' }}
    >
      {clicking && (
        <span className="absolute -left-2 -top-2 h-6 w-6 rounded-full border-2 border-[#BE123C] dark:border-[#FDA4AF] animate-ping" />
      )}
      <svg
        width="18"
        height="20"
        viewBox="0 0 18 20"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`drop-shadow-md transition-transform duration-100 ${clicking ? 'scale-90' : 'scale-100'}`}
      >
        <path
          d="M2.2 1.8L15.4 10.6L9.1 11.9L12.1 17.8L9.6 19L6.6 13.1L2.2 16.4V1.8Z"
          fill="#1B0D11"
          stroke="#FFFFFF"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

function FlipPageScene({ frame }: { frame: FlipFrameSpec }) {
  const attendanceRows = [
    { name: 'Ananya Sharma', slot: '10th', present: true },
    { name: 'Rohan Kapoor', slot: '10th', present: true },
    {
      name: 'Vivaan Deshmukh',
      slot: '10th',
      present: frame.scene === 'att-click' || frame.scene === 'att-whatsapp',
      highlight: frame.scene === 'att-hover' || frame.scene === 'att-click',
    },
  ];

  return (
    <div className="relative flex h-full w-full flex-col justify-between overflow-hidden rounded-r-xl bg-[#FAF7F6] dark:bg-[#19050B] p-3 sm:p-4 text-[#1B0D11] dark:text-[#FDF2F4] select-none">
      {/* Page Header */}
      <div className="flex items-center justify-between border-b border-rose-950/10 dark:border-rose-200/10 pb-2">
        <div>
          <p className="text-[9px] font-mono uppercase tracking-[0.16em] text-[#BE123C] dark:text-[#FDA4AF] font-bold">
            {frame.pageLabel}
          </p>
          <p className="text-xs sm:text-sm font-bold tracking-tight">{frame.title}</p>
        </div>
        <span className="h-2 w-2 rounded-full bg-[#BE123C] dark:bg-[#E11D48]" />
      </div>

      {/* Scene Body */}
      <div className="relative my-2 flex-1 flex flex-col justify-center">
        {frame.scene === 'hero' && (
          <div className="space-y-2.5">
            <div className="rounded-lg border border-rose-950/10 dark:border-rose-200/10 bg-white dark:bg-[#260912] p-2.5">
              <p className="text-[10px] text-[#765F66] dark:text-rose-200/70">Academy Workspace</p>
              <p className="text-xs font-bold mt-0.5">Sankalp Science Academy · 10th &amp; JEE</p>
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="rounded-lg border border-rose-950/10 dark:border-rose-200/10 bg-white/80 dark:bg-[#260912]/70 px-2.5 py-1.5 text-[10px] font-mono">
                42 Students · 3 Batches
              </div>
              <div className="inline-flex items-center gap-1 rounded-lg bg-[#BE123C] px-2.5 py-1.5 text-[10px] font-semibold text-white shadow-sm">
                Launch Free <ArrowUpRight className="h-3 w-3" />
              </div>
            </div>
          </div>
        )}

        {(frame.scene === 'att-hover' || frame.scene === 'att-click' || frame.scene === 'att-whatsapp') && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-semibold px-0.5">
              <span className="text-[#765F66] dark:text-rose-200/75">Morning Batch Register</span>
              <span className="font-mono text-[#BE123C] dark:text-[#FDA4AF]">
                {frame.scene === 'att-hover' ? '2/3 Present (67%)' : '3/3 Present (100%)'}
              </span>
            </div>
            {attendanceRows.map((row) => (
              <div
                key={row.name}
                className={`flex items-center justify-between rounded-lg border px-2 py-1.5 text-[10px] ${
                  row.highlight
                    ? 'border-[#BE123C]/45 bg-[#FFF1F2] dark:border-[#FB7185]/45 dark:bg-[#BE123C]/20'
                    : 'border-rose-950/10 dark:border-rose-200/10 bg-white dark:bg-[#260912]'
                }`}
              >
                <span className="font-semibold truncate">{row.name}</span>
                <span
                  className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[9px] font-bold ${
                    row.present
                      ? 'bg-[#ECFDF5] text-[#059669] dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300'
                  }`}
                >
                  {row.present ? (
                    <>
                      <Check className="h-2.5 w-2.5" /> Present
                    </>
                  ) : (
                    'Mark Present'
                  )}
                </span>
              </div>
            ))}
            {frame.scene === 'att-whatsapp' && (
              <div className="flex items-center justify-between rounded-lg bg-[#059669] px-2.5 py-1.5 text-[10px] font-semibold text-white shadow-sm">
                <span className="inline-flex items-center gap-1">
                  <WhatsAppIcon className="h-3 w-3" /> Attendance Synced to Parents
                </span>
                <span>Sent ✓</span>
              </div>
            )}
          </div>
        )}

        {(frame.scene === 'fees-hover' || frame.scene === 'fees-click') && (
          <div className="space-y-2">
            <div className="rounded-lg border border-rose-950/10 dark:border-rose-200/10 bg-white dark:bg-[#260912] p-2.5 flex items-center justify-between">
              <div>
                <p className="text-[10px] text-[#765F66] dark:text-rose-200/70">Monthly Tuition Fee</p>
                <p className="text-sm font-bold font-mono flex items-center">
                  <IndianRupee className="h-3.5 w-3.5" /> 3,500
                </p>
              </div>
              <span
                className={`rounded-md px-2 py-1 text-[10px] font-bold ${
                  frame.scene === 'fees-click'
                    ? 'bg-[#ECFDF5] text-[#059669] dark:bg-emerald-950/70 dark:text-emerald-300'
                    : 'bg-[#FFF1F2] text-[#BE123C] dark:bg-rose-950/70 dark:text-rose-300'
                }`}
              >
                {frame.scene === 'fees-click' ? 'UPI Paid · ₹0 Cut' : 'Pending'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-mono text-[#765F66] dark:text-rose-200/75">
                Direct Tutor UPI
              </span>
              <span
                className={`rounded-lg px-2.5 py-1 text-[10px] font-semibold text-white ${
                  frame.scene === 'fees-click' ? 'bg-[#059669]' : 'bg-[#BE123C]'
                }`}
              >
                {frame.scene === 'fees-click' ? 'Receipt Issued ✓' : 'Send UPI Link'}
              </span>
            </div>
          </div>
        )}

        {frame.scene === 'qr-scan' && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912] p-2.5">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-[#260912] dark:bg-[#BE123C] text-white">
              <QrCode className="h-9 w-9" />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-[10px] font-mono text-[#BE123C] dark:text-[#FDA4AF] font-bold">
                LIVE DOOR CHECK-IN · 19s
              </p>
              <p className="text-xs font-bold truncate">Scan Verified · +1 Star</p>
              <p className="text-[10px] text-[#765F66] dark:text-rose-200/70">
                Single-use rotating pass
              </p>
            </div>
          </div>
        )}

        {frame.scene === 'homework-sync' && (
          <div className="grid grid-cols-3 gap-1.5 text-center">
            {[
              { role: 'Tutor', stat: '94.8%', icon: Users },
              { role: 'Parent', stat: 'PIN Live', icon: Sparkles },
              { role: 'Student', stat: '+2 ★', icon: Star },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.role}
                  className="rounded-lg border border-rose-950/10 dark:border-rose-200/10 bg-white dark:bg-[#260912] p-2"
                >
                  <Icon className="mx-auto h-3.5 w-3.5 text-[#BE123C] dark:text-[#FDA4AF]" />
                  <p className="mt-1 text-[10px] font-bold">{item.role}</p>
                  <p className="text-[9px] font-mono text-[#765F66] dark:text-rose-200/70">
                    {item.stat}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Page Footer */}
      <div className="flex items-center justify-between border-t border-rose-950/10 dark:border-rose-200/10 pt-1.5 text-[9px] font-mono text-[#765F66] dark:text-rose-200/65">
        <span>BATCHFLOW · EDITORIAL REGISTER</span>
        <span>0{FLIPBOOK_FRAMES.indexOf(frame) + 1} / 08</span>
      </div>

      <DummyPointer x={frame.cursorX} y={frame.cursorY} clicking={frame.clicking} />
    </div>
  );
}

export interface HomeFlipbookPreloaderProps {
  onComplete?: () => void;
}

/**
 * Homepage-only Marvel-style Flipbook Preloader:
 * 1) Rapid physical 3D book-page flips showing animated dummy BatchFlow UI interactions
 *    (cursor gliding & clicking attendance, direct UPI fees, Door QR, and 3-portal sync).
 * 2) Collapses into the bold BATCHFLOW wordmark with real coaching video & photo reel playing inside the letters.
 * 3) Settles into solid Ruby Editorial typography and wipes upward into the Hero.
 */
export function HomeFlipbookPreloader({ onComplete }: HomeFlipbookPreloaderProps) {
  const maskId = useId().replace(/:/g, '');
  const [phase, setPhase] = useState<FlipbookPhase>(() =>
    homePreloaderPlayedInSession ? 'done' : 'flipping'
  );
  const [frameIdx, setFrameIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const completedRef = useRef(false);

  const finishPreloader = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    homePreloaderPlayedInSession = true;
    setPhase('done');
    onComplete?.();
  };

  useEffect(() => {
    if (homePreloaderPlayedInSession) {
      finishPreloader();
      return undefined;
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      finishPreloader();
      return undefined;
    }

    let cancelled = false;
    const timers: number[] = [];

    // Schedule rapid accelerating page flips
    let elapsed = 0;
    FLIPBOOK_FRAMES.forEach((_, idx) => {
      if (idx === 0) {
        elapsed += FRAME_INTERVALS_MS[0];
        return;
      }
      const id = window.setTimeout(() => {
        if (cancelled) return;
        setFrameIdx(idx);
        setProgress(Math.round(((idx + 1) / FLIPBOOK_FRAMES.length) * 58));
      }, elapsed);
      timers.push(id);
      elapsed += FRAME_INTERVALS_MS[idx] ?? 100;
    });

    // Enter Marvel-style BATCHFLOW video-masked wordmark phase
    const wordmarkAt = elapsed + 80;
    timers.push(
      window.setTimeout(() => {
        if (cancelled) return;
        setPhase('wordmark');
        setProgress(78);
      }, wordmarkAt)
    );

    // Mid-wordmark progress bump
    timers.push(
      window.setTimeout(() => {
        if (cancelled) return;
        setProgress(92);
      }, wordmarkAt + 420)
    );

    // Settle into crisp solid Ruby Editorial fill
    const settleAt = wordmarkAt + 860;
    timers.push(
      window.setTimeout(() => {
        if (cancelled) return;
        setPhase('settled');
        setProgress(100);
      }, settleAt)
    );

    // Slide curtain upward into Hero + HandwritingHeroTitle
    const exitAt = settleAt + 340;
    timers.push(
      window.setTimeout(() => {
        if (cancelled) return;
        setPhase('exiting');
      }, exitAt)
    );

    const doneAt = exitAt + 430;
    timers.push(
      window.setTimeout(() => {
        if (cancelled) return;
        finishPreloader();
      }, doneAt)
    );

    return () => {
      cancelled = true;
      timers.forEach((t) => window.clearTimeout(t));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (phase === 'done') return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        finishPreloader();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  if (phase === 'done') return null;

  const activeFrame = FLIPBOOK_FRAMES[frameIdx] ?? FLIPBOOK_FRAMES[0];
  const prevFrame = FLIPBOOK_FRAMES[Math.max(0, frameIdx - 1)] ?? activeFrame;

  return (
    <AnimatePresence>
      {phase !== 'exiting' ? (
        <motion.div
          key="home-flipbook-preloader"
          role="dialog"
          aria-modal="true"
          aria-label="BatchFlow homepage intro animation"
          initial={{ y: '0%', opacity: 1 }}
          animate={{ y: '0%', opacity: 1 }}
          exit={{ y: '-100%', opacity: 0.96 }}
          transition={{ duration: 0.44, ease: [0.76, 0, 0.24, 1] }}
          className="fixed inset-0 z-[100] flex flex-col justify-between overflow-hidden bg-[#EBE3E2] dark:bg-[#0E0307] text-[#1B0D11] dark:text-[#FDF2F4]"
        >
          {/* Top hairline progress track */}
          <div className="relative h-[3px] w-full bg-rose-950/10 dark:bg-white/10">
            <motion.div
              className="h-full bg-[#BE123C] dark:bg-[#E11D48]"
              initial={{ width: '6%' }}
              animate={{ width: `${Math.max(8, progress)}%` }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
            />
          </div>

          {/* Subtle corner radial bloom (away from center SVG mask seam) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -left-24 h-72 w-72 rounded-full blur-3xl opacity-35"
            style={{ background: 'radial-gradient(circle, rgba(190,18,60,0.22), transparent 70%)' }}
          />

          {/* Top Bar HUD */}
          <div className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between px-4 sm:px-6 pt-3 sm:pt-4 text-[11px] font-mono">
            <span className="inline-flex items-center gap-2 font-semibold tracking-wider text-[#5E454C] dark:text-rose-200/80">
              <span className="h-1.5 w-1.5 rounded-full bg-[#BE123C] dark:bg-[#FB7185]" />
              BATCHFLOW · COACHING OS
            </span>
            <span className="tabular-nums font-bold text-[#1B0D11] dark:text-white">
              {String(progress).padStart(2, '0')}%
            </span>
          </div>

          {/* Pre-warm wordmark video & fallback image silently behind Act 1 so Act 2 plays at frame 1 without stutter */}
          <div
            aria-hidden="true"
            className="pointer-events-none fixed opacity-0 h-px w-px overflow-hidden"
          >
            <video autoPlay loop muted playsInline preload="auto" src="/videos/student-books.mp4" />
          </div>

          {/* Center Stage */}
          <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-center px-4 sm:px-6">
            <AnimatePresence mode="wait">
              {phase === 'flipping' ? (
                <motion.div
                  key="stage-flipbook"
                  initial={{ opacity: 0, scale: 0.94, y: 12 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.88, y: -12 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  className="w-full max-w-[540px] flex flex-col items-center gap-4"
                >
                  {/* Physical 3D Open Book Container */}
                  <div
                    className="relative w-full aspect-[16/10] rounded-2xl border-2 border-[#3D101D] dark:border-[#7B1E38] bg-[#260912] p-1.5 sm:p-2 shadow-[0_28px_70px_-20px_rgba(38,9,18,0.55)]"
                    style={{ perspective: '1400px' }}
                  >
                    <div className="relative grid h-full w-full grid-cols-12 overflow-hidden rounded-xl bg-[#EFE6E4] dark:bg-[#130409]">
                      {/* Left Book Page (Register Spine & Context) */}
                      <div className="relative col-span-4 hidden sm:flex flex-col justify-between border-r border-rose-950/15 dark:border-rose-200/12 bg-gradient-to-l from-[#E2D6D3] to-[#F6F1F0] dark:from-[#120408] dark:to-[#1C070E] p-3.5 text-left">
                        <div className="space-y-1">
                          <p className="text-[9px] font-mono uppercase tracking-[0.18em] text-[#BE123C] dark:text-[#FDA4AF]">
                            REGISTER
                          </p>
                          <p className="text-xs font-bold leading-snug text-[#1B0D11] dark:text-white">
                            Paperless Class Ledger
                          </p>
                        </div>

                        {/* Faint notebook rules */}
                        <div className="space-y-2 opacity-40" aria-hidden="true">
                          <div className="h-px w-full bg-rose-950/20 dark:bg-rose-200/20" />
                          <div className="h-px w-4/5 bg-rose-950/20 dark:bg-rose-200/20" />
                          <div className="h-px w-full bg-rose-950/20 dark:bg-rose-200/20" />
                          <div className="h-px w-3/4 bg-rose-950/20 dark:bg-rose-200/20" />
                        </div>

                        <div className="text-[9px] font-mono text-[#765F66] dark:text-rose-200/65">
                          <p>₹0 UPI Cut</p>
                          <p className="mt-0.5">3 Live Portals</p>
                        </div>
                      </div>

                      {/* Right Book Page (Current Flipbook Scene + Rapid Turning Leaf) */}
                      <div className="relative col-span-12 sm:col-span-8 h-full overflow-hidden">
                        {/* Base active scene underneath */}
                        <FlipPageScene frame={activeFrame} />

                        {/* Rapid 3D flipping page leaf turning across the spine */}
                        <motion.div
                          key={activeFrame.id}
                          initial={{ rotateY: 0, opacity: 1 }}
                          animate={{ rotateY: -172, opacity: 0.15 }}
                          transition={{
                            duration: Math.max(0.08, (FRAME_INTERVALS_MS[frameIdx] ?? 110) / 1000),
                            ease: [0.42, 0, 0.58, 1],
                          }}
                          style={{
                            transformOrigin: 'left center',
                            transformStyle: 'preserve-3d',
                            backfaceVisibility: 'hidden',
                          }}
                          className="pointer-events-none absolute inset-0 z-20 rounded-r-xl border-l border-rose-950/20 shadow-[-12px_0_24px_rgba(27,13,17,0.22)]"
                        >
                          <FlipPageScene frame={prevFrame} />
                        </motion.div>
                      </div>

                      {/* Center book spine shadow */}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-y-0 left-1/3 hidden sm:block w-5 -translate-x-1/2 bg-gradient-to-r from-transparent via-black/15 to-transparent z-30"
                      />
                    </div>
                  </div>

                  <p className="text-center text-xs sm:text-sm font-medium text-[#5E454C] dark:text-rose-200/80">
                    Flipping through attendance, direct UPI fees &amp; live portal checks…
                  </p>
                </motion.div>
              ) : (
                <motion.div
                  key="stage-wordmark"
                  initial={{ opacity: 0, scale: 0.92 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
                  className="w-full max-w-5xl flex flex-col items-center gap-4"
                >
                  {/* Marvel-style video-filled BATCHFLOW wordmark */}
                  <div className="relative w-full max-w-5xl aspect-[1120/190] overflow-hidden select-none">
                    {/* Layer 1: Inset inside the SVG mask margin so zero subpixel edge hairline ever bleeds past the mask */}
                    <div className="absolute inset-2 sm:inset-3 overflow-hidden bg-[#260912]">
                      {/* Instant photographic hand-pen fallback underneath so no black flash while buffering */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src="/images/ostrel-hand-pen.jpg"
                        alt=""
                        aria-hidden="true"
                        className="absolute inset-0 h-full w-full object-cover opacity-70 scale-110"
                        style={{ filter: 'contrast(1.2) saturate(1.25)' }}
                      />
                      {/* Primary coaching study video */}
                      <video
                        autoPlay
                        loop
                        muted
                        playsInline
                        preload="auto"
                        className="absolute inset-0 h-full w-full object-cover"
                        style={{ filter: 'contrast(1.18) saturate(1.3)' }}
                        src="/videos/student-books.mp4"
                      />
                      {/* Ruby Editorial color grade over the masked video */}
                      <div
                        aria-hidden="true"
                        className="absolute inset-0"
                        style={{
                          background:
                            'linear-gradient(115deg, rgba(190,18,60,0.48) 0%, rgba(27,13,17,0.34) 55%, rgba(225,29,72,0.48) 100%)',
                          mixBlendMode: 'multiply',
                        }}
                      />
                    </div>

                    {/* Layer 2: Inline SVG knockout mask (pixel-locked to page font & theme CSS vars) + outline + ruby settle fill */}
                    <svg
                      viewBox="0 0 1120 190"
                      preserveAspectRatio="xMidYMid meet"
                      className="relative z-10 h-full w-full block"
                      aria-hidden="true"
                    >
                      <defs>
                        <mask id={`bf-knockout-${maskId}`}>
                          <rect width="1120" height="190" fill="white" />
                          <text
                            x="560"
                            y="142"
                            textAnchor="middle"
                            fill="black"
                            fontSize="134"
                            fontWeight="900"
                            letterSpacing="-4"
                            style={{ fontFamily: 'inherit' }}
                          >
                            BATCHFLOW
                          </text>
                        </mask>
                      </defs>

                      {/* Matches preloader canvas background outside letters so video shines strictly inside BATCHFLOW */}
                      <rect
                        width="1120"
                        height="190"
                        fill="currentColor"
                        mask={`url(#bf-knockout-${maskId})`}
                        className="text-[#EBE3E2] dark:text-[#0E0307]"
                      />

                      {/* Solid Ruby Editorial settle fill + crisp theme-synced letter outline */}
                      <text
                        x="560"
                        y="142"
                        textAnchor="middle"
                        fill="currentColor"
                        fillOpacity={phase === 'settled' ? 1 : 0}
                        strokeWidth="3"
                        fontSize="134"
                        fontWeight="900"
                        letterSpacing="-4"
                        className="text-[#BE123C] dark:text-[#E11D48] stroke-[#1B0D11] dark:stroke-[#FDF2F4]"
                        style={{
                          fontFamily: 'inherit',
                          transition: 'fill-opacity 320ms cubic-bezier(0.22, 1, 0.36, 1)',
                        }}
                      >
                        BATCHFLOW
                      </text>
                    </svg>

                    <span className="sr-only">BatchFlow</span>
                  </div>

                  <motion.p
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.28, delay: 0.12 }}
                    className="text-center text-[11px] sm:text-xs font-mono tracking-[0.24em] uppercase text-[#5E454C] dark:text-rose-200/80"
                  >
                    Tuition &amp; Coaching Management OS · ₹0 Commission
                  </motion.p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Bottom Bar with discreet Skip action */}
          <div className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between px-4 sm:px-6 pb-4 sm:pb-5">
            <span className="text-[11px] text-[#765F66] dark:text-rose-200/65">
              3D Register &amp; Handwritten Workspace
            </span>
            <button
              type="button"
              onClick={finishPreloader}
              className="rounded-lg border border-rose-950/15 dark:border-rose-200/15 bg-white/80 dark:bg-[#260912]/80 px-3 py-1.5 text-[11px] font-semibold text-[#1B0D11] dark:text-rose-100 hover:bg-white dark:hover:bg-[#350D1A] transition-colors cursor-pointer"
            >
              Skip intro →
            </button>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
