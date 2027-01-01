'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChromaHandPen } from '@/components/home/ChromaHandPen';
import { cn } from '@/lib/utils';

interface CharBox {
  char: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
  isSpace: boolean;
}

interface StrokeSample {
  x: number;
  y: number;
  tiltDeg: number;
  lift: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - clamp(t, 0, 1), 3);
}

function easeInOutQuad(t: number): number {
  const c = clamp(t, 0, 1);
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

/**
 * Generates authentic calligraphic nib coordinates across the full A-Z / a-z / digit
 * character set inside each character's actual DOM glyph bounding box.
 */
function samplePortalCharGesture(ch: string, u: number, box: CharBox): StrokeSample {
  const w = Math.max(box.right - box.left, 4);
  const h = Math.max(box.bottom - box.top, 12);
  const cx = (uVal: number) => box.left + w * clamp(uVal, 0.04, 1.02);
  const cy = (yFrac: number) => box.top + h * clamp(yFrac, 0.1, 0.94);

  if (box.isSpace) {
    const hop = Math.sin(u * Math.PI);
    return {
      x: lerp(box.left, box.right, u),
      y: box.top + h * 0.52 - hop * h * 0.22,
      tiltDeg: -3.2 * hop,
      lift: 1,
    };
  }

  let fx = u;
  let fy = 0.58;
  let tilt = 0;

  switch (ch) {
    case 'W':
    case 'M':
    case 'w':
    case 'm': {
      // Multi-valley / multi-arch strokes
      const isUpperValley = ch === 'W' || ch === 'w';
      const peaks = ch === 'w' || ch === 'W' ? 2 : 3;
      const wave = Math.abs(Math.sin(u * Math.PI * peaks));
      fx = u;
      fy = isUpperValley ? 0.26 + wave * 0.44 : 0.7 - wave * 0.34;
      tilt = Math.cos(u * Math.PI * peaks * 2) * 2.8;
      break;
    }
    case 'S':
    case 's': {
      fx = u + Math.sin(u * Math.PI * 2) * 0.2;
      fy = 0.3 + u * 0.4 - Math.sin(u * Math.PI * 2) * 0.11;
      tilt = Math.cos(u * Math.PI * 2) * 3.4;
      break;
    }
    case 'C':
    case 'G':
    case 'O':
    case 'Q': {
      const ang = lerp(-0.35, Math.PI * 1.25, u);
      fx = 0.54 + Math.cos(ang) * 0.42;
      fy = 0.5 + Math.sin(ang) * 0.24;
      tilt = Math.sin(ang) * 3.0;
      break;
    }
    case 'A':
    case 'R':
    case 'K':
    case 'B':
    case 'D':
    case 'P': {
      if (u < 0.36) {
        const k = u / 0.36;
        fx = lerp(0.18, 0.34, k);
        fy = lerp(0.24, 0.72, k);
        tilt = -2.4;
      } else {
        const k = (u - 0.36) / 0.64;
        fx = lerp(0.28, 0.94, k);
        fy = 0.46 + Math.sin(k * Math.PI * 1.5) * 0.22;
        tilt = Math.cos(k * Math.PI * 2) * 2.8;
      }
      break;
    }
    case 'b':
    case 'd':
    case 'h':
    case 'k':
    case 'l': {
      // Tall ascender entry into lowercase bowl/loop
      if (u < 0.45) {
        const k = u / 0.45;
        fx = lerp(0.24, 0.56, k);
        fy = lerp(0.16, 0.68, k);
        tilt = -2.8;
      } else {
        const k = (u - 0.45) / 0.55;
        fx = lerp(0.5, 0.96, k);
        fy = 0.62 - Math.sin(k * Math.PI) * 0.22;
        tilt = 2.4;
      }
      break;
    }
    case 't':
    case 'f': {
      if (u < 0.66) {
        const k = u / 0.66;
        fx = lerp(0.35, 0.55, k);
        fy = k < 0.3 ? lerp(0.5, 0.16, k / 0.3) : lerp(0.16, 0.74, (k - 0.3) / 0.7);
        tilt = k < 0.3 ? -3.2 : 2.6;
      } else {
        const k = (u - 0.66) / 0.34;
        fx = lerp(0.16, 0.96, k);
        fy = 0.42 - Math.sin(k * Math.PI) * 0.04;
        tilt = 1.5;
      }
      break;
    }
    case 'i':
    case 'j': {
      if (u < 0.66) {
        const k = u / 0.66;
        fx = lerp(0.25, 0.72, k);
        fy = 0.45 + Math.sin(k * Math.PI) * (ch === 'j' ? 0.38 : 0.24);
        tilt = 2.0;
      } else {
        const k = (u - 0.66) / 0.34;
        fx = lerp(0.5, 0.9, k);
        fy = lerp(0.28, 0.6, k);
        tilt = -2.0;
      }
      break;
    }
    case 'g':
    case 'p':
    case 'q':
    case 'y': {
      // Lower bowl + descender tail loop
      if (u < 0.46) {
        const k = u / 0.46;
        fx = 0.5 + Math.cos(k * Math.PI * 1.8) * 0.35;
        fy = 0.52 + Math.sin(k * Math.PI * 1.8) * 0.14;
        tilt = -1.8;
      } else {
        const k = (u - 0.46) / 0.54;
        fx = lerp(0.68, 0.96, k) - Math.sin(k * Math.PI) * 0.26;
        fy = lerp(0.46, 0.88, Math.sin(k * Math.PI * 0.68));
        tilt = 3.2;
      }
      break;
    }
    case 'a':
    case 'c':
    case 'e':
    case 'o':
    case 'n':
    case 'r':
    case 'u':
    case 'v': {
      const theta = u * Math.PI * 2;
      fx = lerp(0.14, 0.96, u) - Math.sin(theta) * 0.16;
      fy = 0.56 - Math.cos(theta) * 0.15;
      tilt = Math.sin(theta) * 2.3;
      break;
    }
    case ',':
    case '.':
    case '!':
    case '?': {
      fx = lerp(0.25, 0.72, u);
      fy = ch === ',' || ch === '.' ? lerp(0.64, 0.82, u) : lerp(0.28, 0.72, u);
      tilt = 1.8;
      break;
    }
    default: {
      fx = u;
      fy = 0.54 - Math.sin(u * Math.PI * 2) * 0.14;
      tilt = Math.cos(u * Math.PI * 2) * 2.0;
      break;
    }
  }

  return {
    x: cx(fx),
    y: cy(fy),
    tiltDeg: tilt,
    lift: 0,
  };
}

function measureLineBoxes(lineEl: HTMLElement | null, containerRect: DOMRect): CharBox[] {
  if (!lineEl) return [];
  const textNode = lineEl.firstChild;
  if (!textNode || textNode.nodeType !== Node.TEXT_NODE) return [];
  const text = textNode.textContent ?? '';
  const boxes: CharBox[] = [];
  const range = document.createRange();

  for (let i = 0; i < text.length; i++) {
    range.setStart(textNode, i);
    range.setEnd(textNode, i + 1);
    const rect = range.getBoundingClientRect();
    boxes.push({
      char: text[i],
      left: rect.left - containerRect.left,
      right: Math.max(rect.right - containerRect.left, rect.left - containerRect.left + 6),
      top: rect.top - containerRect.top,
      bottom: Math.max(rect.bottom - containerRect.top, rect.top - containerRect.top + 20),
      isSpace: text[i] === ' ',
    });
  }
  range.detach();
  return boxes;
}

export interface PortalHandwritingWelcomeProps {
  /** First calligraphic line (defaults to "Welcome,") */
  greeting?: string;
  /** Second highlighted user/institute name line with animated flourish */
  name: string;
  /** Heading level for semantic hierarchy */
  as?: 'h1' | 'h2';
  /** Ink color utility class for Line 2 (defaults to BatchFlow portal Cobalt) */
  accentClassName?: string;
  /** Wet-ink tip color for dark/light portal harmonization */
  inkTipClassName?: string;
  /** Optional alignment ('left' for dashboard headers, 'center' for cards) */
  align?: 'left' | 'center';
  className?: string;
}

/**
 * Replicates the homepage photographic hand + fountain-pen handwriting reveal
 * for personalized post-login portal greetings across Admin, Tutor, Parent, and Student.
 */
export function PortalHandwritingWelcome({
  greeting = 'Welcome,',
  name,
  as = 'h1',
  accentClassName = 'text-[#BE123C] dark:text-[#FB7185]',
  inkTipClassName = 'from-[#FDA4AF] via-[#E11D48] to-transparent',
  align = 'left',
  className,
}: PortalHandwritingWelcomeProps) {
  const safeGreeting = greeting.trim() || 'Welcome,';
  const safeName = name.trim() || 'Friend';

  const containerRef = useRef<HTMLDivElement | null>(null);
  const line1Ref = useRef<HTMLSpanElement | null>(null);
  const line2Ref = useRef<HTMLSpanElement | null>(null);
  const clip1Ref = useRef<HTMLSpanElement | null>(null);
  const clip2Ref = useRef<HTMLSpanElement | null>(null);
  const flourishRef = useRef<SVGPathElement | null>(null);
  const handOuterRef = useRef<HTMLDivElement | null>(null);
  const inkTipRef = useRef<HTMLSpanElement | null>(null);

  const [handImgReady, setHandImgReady] = useState(false);
  const [phase, setPhase] = useState<'waiting' | 'writing' | 'done'>('waiting');
  const [reducedMotion, setReducedMotion] = useState(false);
  const [fitFontPx, setFitFontPx] = useState<number | null>(null);

  const applyCompletedVisual = useCallback(() => {
    if (clip1Ref.current) clip1Ref.current.style.clipPath = 'none';
    if (clip2Ref.current) clip2Ref.current.style.clipPath = 'none';
    if (flourishRef.current) {
      flourishRef.current.style.strokeDashoffset = '0';
      flourishRef.current.style.opacity = '1';
    }
    if (handOuterRef.current) {
      handOuterRef.current.style.opacity = '0';
    }
    if (inkTipRef.current) {
      inkTipRef.current.style.opacity = '0';
    }
    setPhase('done');
  }, []);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    setReducedMotion(Boolean(prefersReduced));
    if (prefersReduced) {
      applyCompletedVisual();
    }
  }, [applyCompletedVisual]);

  useEffect(() => {
    if (reducedMotion || handImgReady) return undefined;
    const fallbackTimer = window.setTimeout(() => {
      applyCompletedVisual();
    }, 1150);
    return () => window.clearTimeout(fallbackTimer);
  }, [reducedMotion, handImgReady, applyCompletedVisual]);

  useEffect(() => {
    if (reducedMotion || !handImgReady) return undefined;

    let cancelled = false;
    let rafId = 0;

    const startAnimation = async () => {
      if (typeof document !== 'undefined' && document.fonts?.ready) {
        try {
          await document.fonts.ready;
        } catch {
          // Proceed safely even if fonts promise rejects
        }
      }
      if (cancelled) return;

      const container = containerRef.current;
      const l1El = line1Ref.current;
      const l2El = line2Ref.current;
      if (!container || !l1El || !l2El) {
        applyCompletedVisual();
        return;
      }

      // Auto-shrink Line 2 slightly on very narrow phones so long names stay 1 horizontal stroke with zero overflow
      const availWidth = Math.max(container.clientWidth - 20, 220);
      const curL2Width = l2El.getBoundingClientRect().width;
      if (curL2Width > availWidth && curL2Width > 0) {
        const computedPx = parseFloat(window.getComputedStyle(l2El).fontSize || '36');
        const nextPx = Math.max(21, Math.floor(computedPx * (availWidth / curL2Width)));
        setFitFontPx(nextPx);
        await new Promise<void>((resolve) =>
          window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve()))
        );
      }
      if (cancelled) return;

      const activeContainer = containerRef.current;
      const activeL1 = line1Ref.current;
      const activeL2 = line2Ref.current;
      if (!activeContainer || !activeL1 || !activeL2) {
        applyCompletedVisual();
        return;
      }

      const cRect = activeContainer.getBoundingClientRect();
      const clip1OffsetX = (clip1Ref.current?.getBoundingClientRect().left ?? cRect.left) - cRect.left;
      const clip2OffsetX = (clip2Ref.current?.getBoundingClientRect().left ?? cRect.left) - cRect.left;
      const l1Boxes = measureLineBoxes(activeL1, cRect);
      const l2Boxes = measureLineBoxes(activeL2, cRect);
      const l2Rect = activeL2.getBoundingClientRect();

      if (l1Boxes.length === 0 || l2Boxes.length === 0) {
        applyCompletedVisual();
        return;
      }

      setPhase('writing');

      const uStartX = l2Rect.left - cRect.left - 3;
      const uEndX = l2Rect.right - cRect.left + 6;
      const uY = l2Rect.bottom - cRect.top - 3;

      const setClip = (
        el: HTMLSpanElement | null,
        clipOffsetX: number,
        containerMaxX: number | null
      ) => {
        if (!el) return;
        if (containerMaxX === null) {
          el.style.clipPath = 'none';
          return;
        }
        const localX = containerMaxX - clipOffsetX;
        const topX = localX + 6;
        const botX = localX - 6;
        el.style.clipPath = `polygon(-60px -25%, ${topX.toFixed(1)}px -25%, ${botX.toFixed(1)}px 125%, -60px 125%)`;
      };

      setClip(clip1Ref.current, clip1OffsetX, clip1OffsetX - 36);
      setClip(clip2Ref.current, clip2OffsetX, clip2OffsetX - 36);
      if (flourishRef.current) {
        flourishRef.current.style.strokeDashoffset = '1';
        flourishRef.current.style.opacity = '0.9';
      }

      // Dynamic duration scaled naturally to character count (~1.85s to 2.75s)
      const l1Dur = clamp(0.42 + l1Boxes.length * 0.042, 0.55, 0.92);
      const l2Dur = clamp(0.46 + l2Boxes.length * 0.05, 0.62, 1.18);

      const L1_START = 0.14;
      const L1_END = L1_START + l1Dur;
      const GAP_END = L1_END + 0.18;
      const L2_END = GAP_END + l2Dur;
      const SWASH_END = L2_END + 0.3;
      const EXIT_END = SWASH_END + 0.34;

      let l1MaxX = l1Boxes[0].left - 6;
      let l2MaxX = l2Boxes[0].left - 6;
      const l1FirstX = l1Boxes[0].left;
      const l1FirstY = l1Boxes[0].top + (l1Boxes[0].bottom - l1Boxes[0].top) * 0.34;
      const l1Last = l1Boxes[l1Boxes.length - 1];
      const l2First = l2Boxes[0];
      const l2Last = l2Boxes[l2Boxes.length - 1];

      const startTime = performance.now();

      const tick = (now: number) => {
        if (cancelled) return;
        const t = (now - startTime) / 1000;

        let nibX = l1FirstX;
        let nibY = l1FirstY;
        let tiltDeg = -3;
        let liftFactor = 0;
        let handOpacity = 1;
        let scale = 1;

        if (t < L1_START) {
          const k = easeOutCubic(t / L1_START);
          nibX = lerp(l1FirstX - 38, l1FirstX + 3, k);
          nibY = lerp(l1FirstY - 34, l1FirstY, k);
          tiltDeg = lerp(-7, -2, k);
          liftFactor = 1 - k;
          handOpacity = clamp(k * 1.45, 0, 1);
          setClip(clip1Ref.current, clip1OffsetX, l1Boxes[0].left - 6);
          setClip(clip2Ref.current, clip2OffsetX, clip2OffsetX - 36);
        } else if (t < L1_END) {
          const p = clamp((t - L1_START) / (L1_END - L1_START), 0, 1);
          const fIdx = Math.min(p * l1Boxes.length, l1Boxes.length - 0.0001);
          const i = Math.floor(fIdx);
          const u = fIdx - i;
          const sample = samplePortalCharGesture(l1Boxes[i].char, u, l1Boxes[i]);
          nibX = sample.x;
          nibY = sample.y;
          tiltDeg = sample.tiltDeg;
          liftFactor = sample.lift;
          l1MaxX = Math.max(l1MaxX, sample.x);
          setClip(clip1Ref.current, clip1OffsetX, l1MaxX + 2);
          setClip(clip2Ref.current, clip2OffsetX, clip2OffsetX - 36);
        } else if (t < GAP_END) {
          setClip(clip1Ref.current, clip1OffsetX, null);
          const k = easeInOutQuad((t - L1_END) / (GAP_END - L1_END));
          const sx = l1Last.right;
          const sy = l1Last.top + (l1Last.bottom - l1Last.top) * 0.56;
          const ex = l2First.left + (l2First.right - l2First.left) * 0.14;
          const ey = l2First.top + (l2First.bottom - l2First.top) * 0.66;
          const arc = Math.sin(k * Math.PI);
          nibX = lerp(sx, ex, k);
          nibY = lerp(sy, ey, k) - arc * 20;
          tiltDeg = lerp(1.5, -5.0, arc);
          liftFactor = arc;
          setClip(clip2Ref.current, clip2OffsetX, clip2OffsetX - 36);
        } else if (t < L2_END) {
          setClip(clip1Ref.current, clip1OffsetX, null);
          const p = clamp((t - GAP_END) / (L2_END - GAP_END), 0, 1);
          const fIdx = Math.min(p * l2Boxes.length, l2Boxes.length - 0.0001);
          const i = Math.floor(fIdx);
          const u = fIdx - i;
          const sample = samplePortalCharGesture(l2Boxes[i].char, u, l2Boxes[i]);
          nibX = sample.x;
          nibY = sample.y;
          tiltDeg = sample.tiltDeg;
          liftFactor = sample.lift;
          l2MaxX = Math.max(l2MaxX, sample.x);
          setClip(clip2Ref.current, clip2OffsetX, l2MaxX + 2);
        } else if (t < SWASH_END) {
          setClip(clip1Ref.current, clip1OffsetX, null);
          setClip(clip2Ref.current, clip2OffsetX, null);
          const k = clamp((t - L2_END) / (SWASH_END - L2_END), 0, 1);
          if (k < 0.24) {
            const r = easeInOutQuad(k / 0.24);
            const sx = l2Last.right;
            const sy = l2Last.top + (l2Last.bottom - l2Last.top) * 0.5;
            nibX = lerp(sx, uStartX, r);
            nibY = lerp(sy, uY, r) - Math.sin(r * Math.PI) * 12;
            liftFactor = Math.sin(r * Math.PI);
            tiltDeg = -4.0 * liftFactor;
            if (flourishRef.current) flourishRef.current.style.strokeDashoffset = '1';
          } else {
            const r = easeOutCubic((k - 0.24) / 0.76);
            nibX = lerp(uStartX, uEndX, r);
            nibY = uY - Math.sin(r * Math.PI) * 4;
            tiltDeg = lerp(-2.2, 3.8, r);
            liftFactor = 0;
            if (flourishRef.current) {
              flourishRef.current.style.strokeDashoffset = String(clamp(1 - r, 0, 1));
            }
          }
        } else if (t < EXIT_END) {
          if (flourishRef.current) flourishRef.current.style.strokeDashoffset = '0';
          const k = easeOutCubic((t - SWASH_END) / (EXIT_END - SWASH_END));
          nibX = uEndX + k * 42;
          nibY = uY + k * 32;
          tiltDeg = 4 + k * 7;
          liftFactor = 1;
          scale = 1 + k * 0.04;
          handOpacity = 1 - k;
        } else {
          applyCompletedVisual();
          return;
        }

        if (handOuterRef.current) {
          const liftPx = -liftFactor * 10;
          handOuterRef.current.style.opacity = String(clamp(handOpacity, 0, 1));
          handOuterRef.current.style.transform = `translate3d(${nibX.toFixed(1)}px, ${(nibY + liftPx).toFixed(1)}px, 0) rotate(${tiltDeg.toFixed(2)}deg) scale(${scale.toFixed(3)})`;
        }
        if (inkTipRef.current) {
          const dotAlpha = handOpacity * (1 - liftFactor);
          inkTipRef.current.style.opacity = String(clamp(dotAlpha, 0, 1));
          inkTipRef.current.style.transform = `translate3d(${nibX.toFixed(1)}px, ${nibY.toFixed(1)}px, 0) translate(-50%, -50%)`;
        }

        rafId = window.requestAnimationFrame(tick);
      };

      rafId = window.requestAnimationFrame(tick);
    };

    void startAnimation();

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [handImgReady, reducedMotion, safeGreeting, safeName, applyCompletedVisual]);

  const isPending = phase === 'waiting' && !reducedMotion;
  const HeadingTag = as;
  const isCentered = align === 'center';

  return (
    <div
      ref={containerRef}
      data-portal-handwriting-welcome="true"
      className={cn('relative select-none', isCentered ? 'text-center' : 'text-left', className)}
    >
      <HeadingTag
        aria-label={`${safeGreeting} ${safeName}`}
        className="font-portal-hand font-bold leading-[1.02] tracking-[-0.01em]"
      >
        {/* Line 1: Greeting */}
        <span
          ref={clip1Ref}
          className={cn(
            'block text-[clamp(1.6rem,3vw,2.35rem)] text-[#1B0D11] dark:text-[#FDF2F4]',
            isPending && 'hw-ink-pending'
          )}
        >
          <span ref={line1Ref} className="inline-block whitespace-nowrap">
            {safeGreeting}
          </span>
        </span>

        {/* Line 2: Highlighted User / Class Name + Flourish Swash */}
        <span
          ref={clip2Ref}
          className={cn(
            'relative inline-block pb-2 pr-2 text-[clamp(2.05rem,4.3vw,3.15rem)]',
            accentClassName,
            isPending && 'hw-ink-pending'
          )}
          style={fitFontPx ? { fontSize: `${fitFontPx}px` } : undefined}
        >
          <span ref={line2Ref} className="inline-block whitespace-nowrap">
            {safeName}
          </span>
          <svg
            viewBox="0 0 320 20"
            fill="none"
            preserveAspectRatio="none"
            aria-hidden="true"
            className="pointer-events-none absolute left-0 right-1 bottom-0.5 h-2.5 sm:h-3 w-[calc(100%-4px)] overflow-visible"
          >
            <path
              ref={flourishRef}
              d="M 4 14 Q 156 2 316 11"
              pathLength={1}
              stroke="currentColor"
              strokeWidth="4"
              strokeLinecap="round"
              strokeDasharray="1"
              strokeDashoffset="1"
            />
          </svg>
        </span>
      </HeadingTag>

      {/* Subtle wet-ink bead tracking exact fountain nib point */}
      <span
        ref={inkTipRef}
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute left-0 top-0 z-20 h-2.5 w-2.5 rounded-full opacity-0 bg-radial blur-[1px]',
          inkTipClassName
        )}
      />

      {/* Synchronized Photographic Hand Holding Burgundy & Rose-Gold Fountain Pen */}
      <div
        ref={handOuterRef}
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 z-30 w-[clamp(145px,15vw,210px)] aspect-[3/4] origin-top-left opacity-0 will-change-transform"
        style={{ filter: 'drop-shadow(0 16px 24px rgba(15, 15, 22, 0.24))' }}
      >
        {/* Exact measured offset aligns nib pixel (28.82% X, 21.70% Y) to (0, 0) */}
        <div
          className="h-full w-full"
          style={{
            transform: 'translate3d(-28.82%, -21.70%, 0)',
            maskImage:
              'linear-gradient(to top, transparent 0%, rgba(0, 0, 0, 0.85) 12%, black 24%, black 100%)',
            WebkitMaskImage:
              'linear-gradient(to top, transparent 0%, rgba(0, 0, 0, 0.85) 12%, black 24%, black 100%)',
          }}
        >
          <ChromaHandPen
            className="h-full w-full block"
            onReady={() => setHandImgReady(true)}
          />
        </div>
      </div>
    </div>
  );
}
