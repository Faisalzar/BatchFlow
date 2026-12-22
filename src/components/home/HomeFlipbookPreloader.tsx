'use client';

import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, IndianRupee, QrCode, Sparkles, Star, Users } from 'lucide-react';
import { WhatsAppIcon } from '@/components/ui/WhatsAppIcon';

let homePreloaderPlayedInSession = false;

const WORDMARK = 'BATCHFLOW';
const LETTER_COUNT = WORDMARK.length;

type Phase = 'flips' | 'outlined' | 'masked' | 'settled' | 'exiting' | 'done';

interface CharExtent {
  x: number;
  width: number;
}

const FALLBACK_EXTENTS: CharExtent[] = Array.from({ length: LETTER_COUNT }, (_, idx) => ({
  x: 65 + idx * 110,
  width: 112,
}));

interface FullSceneSpec {
  id: string;
  kind: 'video-study' | 'attendance-hover' | 'attendance-click' | 'homework-stars' | 'fees-click' | 'video-parent' | 'qr-pass' | 'portal-sync';
  cursorX: number;
  cursorY: number;
  clicking?: boolean;
}

const FLIP_SCENES: FullSceneSpec[] = [
  { id: 's1', kind: 'video-study', cursorX: 52, cursorY: 50 },
  { id: 's2', kind: 'attendance-hover', cursorX: 68, cursorY: 62 },
  { id: 's3', kind: 'attendance-click', cursorX: 68, cursorY: 62, clicking: true },
  { id: 's4', kind: 'homework-stars', cursorX: 61, cursorY: 56, clicking: true },
  { id: 's5', kind: 'fees-click', cursorX: 64, cursorY: 58, clicking: true },
  { id: 's6', kind: 'video-parent', cursorX: 48, cursorY: 52 },
  { id: 's7', kind: 'qr-pass', cursorX: 50, cursorY: 54, clicking: true },
  { id: 's8', kind: 'portal-sync', cursorX: 62, cursorY: 52 },
];

function FullBleedFlipBackdrop({
  scene,
  showCursor,
}: {
  scene: FullSceneSpec;
  showCursor: boolean;
}) {
  return (
    <div className="relative h-full w-full overflow-hidden bg-[#1D070F] text-[#FAF7F6] select-none">
      {/* Underlying live study/parent videos + high-contrast photo */}
      <video
        autoPlay
        loop
        muted
        playsInline
        preload="auto"
        src="/videos/student-books.mp4"
        className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-75 ${
          scene.kind === 'video-study' ? 'opacity-100' : 'opacity-25'
        }`}
        style={{ filter: 'contrast(1.18) saturate(1.15)' }}
      />
      <video
        autoPlay
        loop
        muted
        playsInline
        preload="auto"
        src="/videos/parent-study.mp4"
        className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-75 ${
          scene.kind === 'video-parent' ? 'opacity-100' : 'opacity-0'
        }`}
        style={{ filter: 'contrast(1.18) saturate(1.15)' }}
      />
      {scene.kind === 'homework-stars' && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#14040A]/94 text-[#FAF7F6] p-6 sm:p-12">
          <div className="w-full max-w-4xl rounded-2xl border border-rose-200/20 bg-[#260912] p-6 sm:p-8 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-rose-200/15 pb-3">
              <div>
                <p className="text-xs font-mono uppercase tracking-[0.2em] text-[#FDA4AF] font-bold">
                  HOMEWORK CHECK &amp; STAR STREAK
                </p>
                <p className="text-xl sm:text-3xl font-black tracking-tight mt-0.5">
                  Quadratic Equations · Sheet #04
                </p>
              </div>
              <span className="rounded-lg bg-[#059669] px-3.5 py-1.5 text-xs sm:text-sm font-bold text-white">
                Approved · +2 ★
              </span>
            </div>
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-xl bg-[#19050B] border border-rose-200/10 p-3.5">
                <p className="text-[11px] font-mono text-rose-200/70">STUDENT</p>
                <p className="text-sm sm:text-base font-bold mt-1">Ananya Sharma</p>
              </div>
              <div className="rounded-xl bg-[#19050B] border border-rose-200/10 p-3.5">
                <p className="text-[11px] font-mono text-rose-200/70">XP EARNED</p>
                <p className="text-sm sm:text-base font-bold font-mono text-[#FDA4AF] mt-1">+240 XP</p>
              </div>
              <div className="rounded-xl bg-[#19050B] border border-rose-200/10 p-3.5">
                <p className="text-[11px] font-mono text-rose-200/70">STREAK</p>
                <p className="text-sm sm:text-base font-bold font-mono text-emerald-400 mt-1">18 Days</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full-bleed UI collage frames for app scenes (attendance, fees, QR, portals) */}
      {(scene.kind === 'attendance-hover' || scene.kind === 'attendance-click') && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#EBE3E2]/92 dark:bg-[#19050B]/92 text-[#1B0D11] dark:text-[#FDF2F4] p-6 sm:p-12">
          <div className="w-full max-w-4xl space-y-4">
            <div className="flex items-center justify-between border-b border-rose-950/15 dark:border-rose-200/15 pb-3">
              <div>
                <p className="text-xs font-mono uppercase tracking-[0.2em] text-[#BE123C] dark:text-[#FDA4AF] font-bold">
                  LIVE ATTENDANCE REGISTER · 10TH MORNING
                </p>
                <p className="text-xl sm:text-3xl font-black tracking-tight mt-0.5">
                  Sankalp Science Academy
                </p>
              </div>
              <span className="text-lg sm:text-2xl font-mono font-black text-[#BE123C] dark:text-[#FDA4AF]">
                {scene.kind === 'attendance-click' ? '3/3 PRESENT · 100%' : '2/3 PRESENT'}
              </span>
            </div>

            <div className="grid gap-3">
              {[
                { name: 'Ananya Sharma', slot: '10th · Roll 01', present: true },
                { name: 'Rohan Kapoor', slot: '10th · Roll 02', present: true },
                {
                  name: 'Vivaan Deshmukh',
                  slot: '10th · Roll 03',
                  present: scene.kind === 'attendance-click',
                  active: true,
                },
              ].map((row) => (
                <div
                  key={row.name}
                  className={`flex items-center justify-between rounded-xl border-2 px-5 py-4 ${
                    row.active
                      ? 'border-[#BE123C] bg-[#FFF1F2] dark:bg-[#2E0916]'
                      : 'border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912]'
                  }`}
                >
                  <div>
                    <p className="text-base sm:text-xl font-bold">{row.name}</p>
                    <p className="text-xs font-mono opacity-70">{row.slot}</p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs sm:text-sm font-bold ${
                      row.present
                        ? 'bg-[#059669] text-white'
                        : 'bg-[#BE123C] text-white'
                    }`}
                  >
                    <Check className="h-4 w-4" />
                    {row.present ? 'Present ✓' : 'Mark Present'}
                  </span>
                </div>
              ))}
            </div>

            {scene.kind === 'attendance-click' && (
              <div className="flex items-center justify-between rounded-xl bg-[#059669] px-5 py-3 text-sm font-bold text-white shadow-lg">
                <span className="inline-flex items-center gap-2">
                  <WhatsAppIcon className="h-4 w-4" /> Instant WhatsApp Sync Sent to Parents
                </span>
                <span>DELIVERED ✓</span>
              </div>
            )}
          </div>
        </div>
      )}

      {scene.kind === 'fees-click' && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#260912]/94 text-[#FAF7F6] p-6 sm:p-12">
          <div className="w-full max-w-4xl grid sm:grid-cols-2 gap-6 items-center">
            <div className="space-y-2">
              <p className="text-xs font-mono uppercase tracking-[0.2em] text-[#FDA4AF] font-bold">
                DIRECT UPI COLLECTION
              </p>
              <p className="text-4xl sm:text-6xl font-black tracking-tight flex items-center">
                <IndianRupee className="h-10 w-10 sm:h-12 sm:w-12" /> 3,500
              </p>
              <p className="text-sm text-rose-200/80">
                Direct to Tutor Bank Account · Zero Middleware Cut
              </p>
            </div>
            <div className="rounded-2xl border border-rose-200/20 bg-[#3B0D1C] p-6 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono text-rose-200/75">FEE STATUS</span>
                <span className="rounded-md bg-[#059669] px-3 py-1 text-xs font-bold text-white">
                  PAID · ₹0 COMMISSION
                </span>
              </div>
              <div className="rounded-xl bg-[#19050B] p-4 flex items-center justify-between">
                <span className="text-sm font-semibold">Instant PDF Receipt #BF-408</span>
                <span className="text-emerald-400 font-bold text-sm">Sent ✓</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {scene.kind === 'qr-pass' && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#FAF7F6]/94 dark:bg-[#140309]/94 text-[#1B0D11] dark:text-[#FDF2F4] p-6 sm:p-12">
          <div className="flex flex-col sm:flex-row items-center gap-6 rounded-2xl border-2 border-[#BE123C]/35 bg-white dark:bg-[#260912] p-8 shadow-2xl">
            <div className="flex h-28 w-28 items-center justify-center rounded-2xl bg-[#9F1239] text-white">
              <QrCode className="h-16 w-16" />
            </div>
            <div className="space-y-2 text-center sm:text-left">
              <p className="text-xs font-mono uppercase tracking-[0.22em] text-[#BE123C] dark:text-[#FDA4AF] font-bold">
                20-SECOND ANTI-PROXY QR PASS
              </p>
              <p className="text-2xl sm:text-4xl font-black tracking-tight">Door Scan Confirmed ✓</p>
              <p className="text-sm opacity-75">+1 Daily Attendance Star Awarded</p>
            </div>
          </div>
        </div>
      )}

      {scene.kind === 'portal-sync' && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#3B0A18]/94 text-white p-6 sm:p-12">
          <div className="w-full max-w-4xl grid grid-cols-3 gap-4">
            {[
              { title: 'Tutor OS', stat: '94.8%', sub: 'Attendance & UPI', icon: Users },
              { title: 'Parent PIN', stat: 'Live Sync', sub: '6-Digit Protected', icon: Sparkles },
              { title: 'Student QR', stat: '+18 ★', sub: 'Notes & Streaks', icon: Star },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.title}
                  className="rounded-2xl border border-white/15 bg-white/10 p-5 text-center space-y-2"
                >
                  <Icon className="mx-auto h-7 w-7 text-[#FDA4AF]" />
                  <p className="text-sm font-bold">{card.title}</p>
                  <p className="text-2xl font-black font-mono">{card.stat}</p>
                  <p className="text-xs text-rose-200/75">{card.sub}</p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Ruby Editorial tint grade unifying all full-screen flips */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 45%, rgba(159, 18, 57, 0.22) 0%, rgba(27, 13, 17, 0.56) 100%)',
        }}
      />

      {/* Animated cursor moving & clicking UI buttons during Act 1 */}
      {showCursor && (
        <div
          className="pointer-events-none absolute z-30 transition-all duration-100 ease-out"
          style={{ left: `${scene.cursorX}%`, top: `${scene.cursorY}%` }}
        >
          {scene.clicking && (
            <span className="absolute -left-3 -top-3 h-8 w-8 rounded-full border-2 border-[#FDA4AF] animate-ping" />
          )}
          <svg
            width="24"
            height="28"
            viewBox="0 0 18 20"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className={`drop-shadow-xl transition-transform ${scene.clicking ? 'scale-90' : 'scale-100'}`}
          >
            <path
              d="M2.2 1.8L15.4 10.6L9.1 11.9L12.1 17.8L9.6 19L6.6 13.1L2.2 16.4V1.8Z"
              fill="#FFFFFF"
              stroke="#1B0D11"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      )}
    </div>
  );
}

export interface HomeFlipbookPreloaderProps {
  onComplete?: () => void;
}

/**
 * Exact Flipbook Preloader recreation for BatchFlow's homepage (/):
 * 1) Full-screen rapid flipping BatchFlow scenes & coaching video frames (`LOADING 000 -> 028`).
 * 2) Huge outlined condensed `BATCHFLOW` fades/scales in over the still-flipping full-screen canvas (`LOADING 028 -> 058`).
 * 3) Outer background snaps to solid Ruby Editorial (`#9F1239` light / `#260912` dark) while flipping
 *    video & scenes compress strictly inside the `BATCHFLOW` letter mask (`LOADING 058 -> 070`).
 * 4) Letters `B-A-T-C-H-F-L-O-W` turn solid cream-white one-by-one in a crisp Marvel stagger (`LOADING 070 -> 092`).
 * 5) Subtitle appears beneath `BATCHFLOW` and the whole Ruby curtain slides straight upward (`LOADING 100`) into the Hero.
 */
export function HomeFlipbookPreloader({ onComplete }: HomeFlipbookPreloaderProps) {
  const uid = useId().replace(/:/g, '');
  const textRef = useRef<SVGTextElement | null>(null);
  const completedRef = useRef(false);

  const [phase, setPhase] = useState<Phase>(() =>
    homePreloaderPlayedInSession ? 'done' : 'flips'
  );
  const [sceneIdx, setSceneIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const [solidCount, setSolidCount] = useState(0);
  const [charExtents, setCharExtents] = useState<CharExtent[]>(FALLBACK_EXTENTS);

  const finish = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    homePreloaderPlayedInSession = true;
    setPhase('done');
    onComplete?.();
  };

  // Measure each exact glyph bounding box so staggered cream-white letter fills match natural kerning
  useLayoutEffect(() => {
    const el = textRef.current;
    if (!el || typeof el.getExtentOfChar !== 'function') return;
    try {
      const next: CharExtent[] = [];
      for (let i = 0; i < LETTER_COUNT; i += 1) {
        const ext = el.getExtentOfChar(i);
        next.push({ x: ext.x - 1.5, width: ext.width + 3 });
      }
      if (next.length === LETTER_COUNT && next[0].width > 10) {
        setCharExtents(next);
      }
    } catch {
      // Fallback widths already cover condensed display bounds
    }
  }, [phase]);

  useEffect(() => {
    if (homePreloaderPlayedInSession) {
      finish();
      return undefined;
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      finish();
      return undefined;
    }

    let cancelled = false;
    const timers: number[] = [];

    // Smoothly drive LOADING 000 -> 100 counter across ~3.25s total timeline
    const startMs = performance.now();
    const totalCountDuration = 3050;
    let rafId = 0;
    const tickCounter = () => {
      if (cancelled) return;
      const pct = Math.min(100, Math.round(((performance.now() - startMs) / totalCountDuration) * 100));
      setProgress(pct);
      if (pct < 100) {
        rafId = window.requestAnimationFrame(tickCounter);
      }
    };
    rafId = window.requestAnimationFrame(tickCounter);

    // Rapid flipping scenes across full screen + inside letter mask (every ~125ms)
    const flipInterval = window.setInterval(() => {
      if (cancelled) return;
      setSceneIdx((prev) => (prev + 1) % FLIP_SCENES.length);
    }, 125);

    // Phase 2 (~850ms): Outlined BATCHFLOW enters over still-flipping full screen
    timers.push(
      window.setTimeout(() => {
        if (!cancelled) setPhase('outlined');
      }, 850)
    );

    // Phase 3 (~1780ms): Background snaps to solid Ruby Editorial; flipping visuals remain inside BATCHFLOW letters
    timers.push(
      window.setTimeout(() => {
        if (!cancelled) setPhase('masked');
      }, 1780)
    );

    // Phase 4 (~2150ms..2800ms): Letters B A T C H F L O W turn solid cream-white one-by-one
    for (let i = 1; i <= LETTER_COUNT; i += 1) {
      timers.push(
        window.setTimeout(() => {
          if (cancelled) return;
          setSolidCount(i);
          if (i === LETTER_COUNT) {
            setPhase('settled');
          }
        }, 2120 + (i - 1) * 75)
      );
    }

    // Phase 5 (~3180ms): Slide entire Ruby curtain straight up into Homepage Hero
    timers.push(
      window.setTimeout(() => {
        if (!cancelled) setPhase('exiting');
      }, 3180)
    );

    // Clean unmount after exit transition (~3640ms)
    timers.push(
      window.setTimeout(() => {
        if (!cancelled) finish();
      }, 3660)
    );

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      window.clearInterval(flipInterval);
      timers.forEach((t) => window.clearTimeout(t));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (phase === 'done') return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  if (phase === 'done') return null;

  const activeScene = FLIP_SCENES[sceneIdx] ?? FLIP_SCENES[0];
  const showOutlinedWord = phase !== 'flips';
  const isMaskedOrSettled = phase === 'masked' || phase === 'settled' || phase === 'exiting';
  const showSubtitle = phase === 'settled' || phase === 'exiting';

  return (
    <AnimatePresence>
      {phase !== 'exiting' ? (
        <motion.div
          key="home-flipbook-preloader"
          role="dialog"
          aria-modal="true"
          aria-label="BatchFlow homepage intro animation"
          initial={{ y: '0%' }}
          animate={{ y: '0%' }}
          exit={{ y: '-100%' }}
          transition={{ duration: 0.46, ease: [0.76, 0, 0.24, 1] }}
          className="fixed inset-0 z-[100] overflow-hidden bg-[#9F1239] dark:bg-[#19050B] text-[#FAF7F6]"
        >
          {/* Full-screen flipping visual layer (fills entire screen in Phases 1 & 2, punches into letters in Phases 3 & 4) */}
          <div className="absolute inset-0">
            <FullBleedFlipBackdrop scene={activeScene} showCursor={phase === 'flips' || phase === 'outlined'} />
          </div>

          {/* Center Giant Condensed BATCHFLOW Wordmark Overlay (Outline -> Masked Video Flip -> Staggered White Fill) */}
          <div className="relative z-10 flex h-full w-full flex-col items-center justify-center px-4 sm:px-8">
            <motion.div
              initial={false}
              animate={{
                opacity: showOutlinedWord ? 1 : 0,
                scale: showOutlinedWord ? 1 : 0.88,
              }}
              transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
              className="relative w-full max-w-6xl aspect-[1200/240]"
            >
              {/* Surrounding solid Ruby curtain extending 100vmax outside this exact 1200x240 box (zero aspect mismatch!) */}
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-[2px] shadow-[0_0_0_100vmax_currentColor] text-[#9F1239] dark:text-[#19050B] transition-opacity duration-200 ${
                  isMaskedOrSettled ? 'opacity-100' : 'opacity-0'
                }`}
              />

              <svg
                viewBox="0 0 1200 240"
                preserveAspectRatio="xMidYMid meet"
                className="relative z-10 w-full h-full block overflow-visible"
                aria-hidden="true"
              >
                <defs>
                  <mask id={`bf-box-knockout-${uid}`}>
                    <rect x="-4" y="-4" width="1208" height="248" fill="white" />
                    <text
                      x="600"
                      y="165"
                      textAnchor="middle"
                      fill="black"
                      fontSize="148"
                      fontWeight="900"
                      letterSpacing="-5"
                      transform="translate(0, -28) scale(1, 1.2)"
                      style={{ fontFamily: 'inherit' }}
                    >
                      {WORDMARK}
                    </text>
                  </mask>
                  <clipPath id={`bf-letters-clip-${uid}`}>
                    <text
                      x="600"
                      y="165"
                      textAnchor="middle"
                      fontSize="148"
                      fontWeight="900"
                      letterSpacing="-5"
                      transform="translate(0, -28) scale(1, 1.2)"
                      style={{ fontFamily: 'inherit' }}
                    >
                      {WORDMARK}
                    </text>
                  </clipPath>
                </defs>

                {/* Solid Ruby fill around the letters inside this 1200x240 frame, punching BATCHFLOW transparent */}
                <rect
                  x="-4"
                  y="-4"
                  width="1208"
                  height="248"
                  fill="currentColor"
                  mask={`url(#bf-box-knockout-${uid})`}
                  className={`text-[#9F1239] dark:text-[#19050B] transition-opacity duration-200 ${
                    isMaskedOrSettled ? 'opacity-100' : 'opacity-0'
                  }`}
                />

                {/* Staggered per-letter solid cream-white fill strictly inside letter outlines */}
                <g clipPath={`url(#bf-letters-clip-${uid})`}>
                  {charExtents.map((ext, i) => (
                    <rect
                      key={i}
                      x={ext.x}
                      y={0}
                      width={ext.width}
                      height={240}
                      fill="#FAF7F6"
                      opacity={i < solidCount ? 1 : 0}
                      style={{ transition: 'opacity 180ms ease-out' }}
                    />
                  ))}
                </g>

                {/* Crisp cream-white hairline outline matching Flipbook reference */}
                <text
                  ref={textRef}
                  x="600"
                  y="165"
                  textAnchor="middle"
                  fill="transparent"
                  stroke="#FAF7F6"
                  strokeWidth="2"
                  fontSize="148"
                  fontWeight="900"
                  letterSpacing="-5"
                  transform="translate(0, -28) scale(1, 1.2)"
                  style={{ fontFamily: 'inherit' }}
                >
                  {WORDMARK}
                </text>
              </svg>

              <span className="sr-only">BatchFlow</span>
            </motion.div>

            {/* Editorial Subtitle revealed once BATCHFLOW turns solid cream-white */}
            <motion.p
              initial={false}
              animate={{
                opacity: showSubtitle ? 1 : 0,
                y: showSubtitle ? 0 : 8,
              }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="relative z-10 mt-3 sm:mt-4 text-center text-[10px] sm:text-xs font-mono font-bold tracking-[0.26em] uppercase text-[#FAF7F6]/90"
            >
              TUITION &amp; COACHING OS · ₹0 COMMISSION
            </motion.p>
          </div>

          {/* Bottom-Left Monospace Counter (`LOADING 000` -> `LOADING 100`) & Bottom-Right Skip */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-center justify-between px-5 sm:px-8 pb-5 sm:pb-7">
            <span className="font-mono text-[10px] sm:text-[11px] font-bold tracking-[0.18em] uppercase text-[#FAF7F6] tabular-nums drop-shadow-xs">
              LOADING {String(progress).padStart(3, '0')}
            </span>

            <button
              type="button"
              onClick={finish}
              className="pointer-events-auto rounded-md border border-white/25 bg-black/25 backdrop-blur-xs px-2.5 py-1 text-[10px] sm:text-[11px] font-mono font-semibold text-white/90 hover:bg-black/45 transition-colors cursor-pointer"
            >
              Skip →
            </button>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
