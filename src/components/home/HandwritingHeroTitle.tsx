'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { ChromaHandPen } from '@/components/home/ChromaHandPen';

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

const LINE_1 = 'Smarter Coaching';
const LINE_2 = 'Management';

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
 * Generates realistic calligraphic pen coordinates (normalized within each character's
 * actual DOM bounding box) so the pen nib follows authentic up-strokes, loops, descenders,
 * and cross-strokes matching the letter being revealed.
 */
function sampleCharGesture(ch: string, u: number, box: CharBox): StrokeSample {
  const w = Math.max(box.right - box.left, 4);
  const h = Math.max(box.bottom - box.top, 12);
  const cx = (uVal: number) => box.left + w * clamp(uVal, 0.04, 1.02);
  const cy = (yFrac: number) => box.top + h * clamp(yFrac, 0.1, 0.94);

  if (box.isSpace) {
    // Swift aerial pen-hop across word space
    const hop = Math.sin(u * Math.PI);
    return {
      x: lerp(box.left, box.right, u),
      y: box.top + h * 0.52 - hop * h * 0.24,
      tiltDeg: -3.5 * hop,
      lift: 1,
    };
  }

  let fx = u;
  let fy = 0.62;
  let tilt = 0;

  switch (ch) {
    case 'S': {
      // Sweeping capital S: top-right entry -> upper curve -> diagonal center -> lower bowl
      fx = u + Math.sin(u * Math.PI * 2) * 0.22;
      fy = 0.28 + u * 0.42 - Math.sin(u * Math.PI * 2) * 0.12;
      tilt = Math.cos(u * Math.PI * 2) * 3.8;
      break;
    }
    case 'C': {
      // Arch counter-clockwise around C bowl
      const ang = lerp(-0.35, Math.PI * 1.15, u);
      fx = 0.54 + Math.cos(ang) * 0.42;
      fy = 0.5 + Math.sin(ang) * 0.24;
      tilt = Math.sin(ang) * 3.2;
      break;
    }
    case 'M': {
      // Sharp 4-stroke cursive peaks matching the letter M
      if (u < 0.25) {
        const k = u / 0.25;
        fx = lerp(0.1, 0.34, k);
        fy = lerp(0.7, 0.22, k);
        tilt = -3.8;
      } else if (u < 0.5) {
        const k = (u - 0.25) / 0.25;
        fx = lerp(0.34, 0.56, k);
        fy = lerp(0.22, 0.64, k);
        tilt = 3.2;
      } else if (u < 0.75) {
        const k = (u - 0.5) / 0.25;
        fx = lerp(0.56, 0.78, k);
        fy = lerp(0.64, 0.24, k);
        tilt = -3.4;
      } else {
        const k = (u - 0.75) / 0.25;
        fx = lerp(0.78, 0.98, k);
        fy = lerp(0.24, 0.72, k);
        tilt = 3.6;
      }
      break;
    }
    case 'm': {
      // Three rapid arches for cursive 'm'
      const wave = Math.abs(Math.sin(u * Math.PI * 3));
      fx = u;
      fy = 0.68 - wave * 0.26;
      tilt = Math.cos(u * Math.PI * 6) * 2.4;
      break;
    }
    case 'n':
    case 'r':
    case 'h': {
      const peak = ch === 'h' ? 0.44 : 0.26;
      const bounce = Math.abs(Math.sin(u * Math.PI * (ch === 'h' ? 2 : 1.5)));
      fx = u;
      fy = 0.68 - bounce * peak;
      tilt = -Math.sin(u * Math.PI * 3) * 2.6;
      break;
    }
    case 't': {
      // Tall ascender stroke then quick horizontal crossbar flick
      if (u < 0.68) {
        const k = u / 0.68;
        fx = lerp(0.35, 0.55, k);
        fy = k < 0.3 ? lerp(0.52, 0.18, k / 0.3) : lerp(0.18, 0.72, (k - 0.3) / 0.7);
        tilt = k < 0.3 ? -3.4 : 2.8;
      } else {
        const k = (u - 0.68) / 0.32;
        fx = lerp(0.15, 0.98, k);
        fy = 0.42 - Math.sin(k * Math.PI) * 0.04;
        tilt = 1.6;
      }
      break;
    }
    case 'i': {
      // Downstem + snappy dot flick
      if (u < 0.66) {
        const k = u / 0.66;
        fx = lerp(0.25, 0.72, k);
        fy = 0.44 + Math.sin(k * Math.PI) * 0.26;
        tilt = 2.0;
      } else {
        const k = (u - 0.66) / 0.34;
        fx = lerp(0.5, 0.92, k);
        fy = lerp(0.28, 0.64, k);
        tilt = -2.2;
      }
      break;
    }
    case 'g': {
      // Round top bowl then deep descender loop below baseline!
      if (u < 0.46) {
        const k = u / 0.46;
        fx = 0.5 + Math.cos(k * Math.PI * 1.8) * 0.36;
        fy = 0.54 + Math.sin(k * Math.PI * 1.8) * 0.14;
        tilt = -1.8;
      } else {
        const k = (u - 0.46) / 0.54;
        fx = lerp(0.7, 0.95, k) - Math.sin(k * Math.PI) * 0.28;
        fy = lerp(0.46, 0.88, Math.sin(k * Math.PI * 0.65));
        tilt = 3.5;
      }
      break;
    }
    case 'a':
    case 'o':
    case 'e':
    case 'c': {
      // Curved vowel loop
      const theta = u * Math.PI * 2;
      fx = lerp(0.14, 0.96, u) - Math.sin(theta) * 0.18;
      fy = 0.56 - Math.cos(theta) * 0.15;
      tilt = Math.sin(theta) * 2.4;
      break;
    }
    default: {
      fx = u;
      fy = 0.56 - Math.sin(u * Math.PI * 2) * 0.13;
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
      bottom: Math.max(rect.bottom - containerRect.top, rect.top - containerRect.top + 24),
      isSpace: text[i] === ' ',
    });
  }
  range.detach();
  return boxes;
}

export function HandwritingHeroTitle() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const line1Ref = useRef<HTMLSpanElement | null>(null);
  const line2Ref = useRef<HTMLSpanElement | null>(null);
  const flourishRef = useRef<SVGPathElement | null>(null);

  const [handImgReady, setHandImgReady] = useState(false);
  const [replayNonce, setReplayNonce] = useState(0);
  const [phase, setPhase] = useState<'waiting' | 'writing' | 'done'>('waiting');
  const [reducedMotion, setReducedMotion] = useState(false);

  // Real-time animated state driven inside rAF without touching React state on every tick
  const handOuterRef = useRef<HTMLDivElement | null>(null);
  const inkTipRef = useRef<HTMLSpanElement | null>(null);
  const clip1Ref = useRef<HTMLSpanElement | null>(null);
  const clip2Ref = useRef<HTMLSpanElement | null>(null);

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
    // Safety net: never leave headline hidden if portrait image stalls over slow mobile network
    const fallbackTimer = window.setTimeout(() => {
      applyCompletedVisual();
    }, 1100);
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
          // Proceed cleanly if font readiness promise rejects
        }
      }
      if (cancelled) return;

      const container = containerRef.current;
      if (!container || !line1Ref.current || !line2Ref.current) {
        applyCompletedVisual();
        return;
      }

      const cRect = container.getBoundingClientRect();
      const clip1OffsetX = (clip1Ref.current?.getBoundingClientRect().left ?? cRect.left) - cRect.left;
      const clip2OffsetX = (clip2Ref.current?.getBoundingClientRect().left ?? cRect.left) - cRect.left;
      const l1Boxes = measureLineBoxes(line1Ref.current, cRect);
      const l2Boxes = measureLineBoxes(line2Ref.current, cRect);
      const l2Rect = line2Ref.current.getBoundingClientRect();

      if (l1Boxes.length === 0 || l2Boxes.length === 0) {
        applyCompletedVisual();
        return;
      }

      setPhase('writing');

      // Underline coordinates aligned below Line 2 ("Management")
      const uStartX = l2Rect.left - cRect.left - 4;
      const uEndX = l2Rect.right - cRect.left + 8;
      const uY = l2Rect.bottom - cRect.top - 4;

      const setClip = (el: HTMLSpanElement | null, clipOffsetX: number, containerMaxX: number | null) => {
        if (!el) return;
        if (containerMaxX === null) {
          el.style.clipPath = 'none';
          return;
        }
        // Convert container-relative nib X into clipEl's own local X coordinate space
        const localX = containerMaxX - clipOffsetX;
        const topX = localX + 6;
        const botX = localX - 6;
        el.style.clipPath = `polygon(-60px -25%, ${topX.toFixed(1)}px -25%, ${botX.toFixed(1)}px 125%, -60px 125%)`;
      };

      // Initialize concealed state cleanly (cuts at -36px local so zero letters peek ahead)
      setClip(clip1Ref.current, clip1OffsetX, clip1OffsetX - 36);
      setClip(clip2Ref.current, clip2OffsetX, clip2OffsetX - 36);
      if (flourishRef.current) {
        flourishRef.current.style.strokeDashoffset = '1';
        flourishRef.current.style.opacity = '0.9';
      }

      const L1_START = 0.16;
      const L1_END = 1.48;
      const GAP_END = 1.68;
      const L2_END = 2.48;
      const SWASH_END = 2.82;
      const EXIT_END = 3.24;

      let l1MaxX = l1Boxes[0].left - 6;
      let l2MaxX = l2Boxes[0].left - 6;
      const l1FirstX = l1Boxes[0].left;
      const l1FirstY = l1Boxes[0].top + (l1Boxes[0].bottom - l1Boxes[0].top) * 0.3;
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
          // Stage 1: Hand sweeps onto top-left of "S" and lowers fountain nib
          const k = easeOutCubic(t / L1_START);
          nibX = lerp(l1FirstX - 52, l1FirstX + 4, k);
          nibY = lerp(l1FirstY - 46, l1FirstY, k);
          tiltDeg = lerp(-8, -2, k);
          liftFactor = 1 - k;
          handOpacity = clamp(k * 1.4, 0, 1);
          setClip(clip1Ref.current, clip1OffsetX, l1Boxes[0].left - 6);
          setClip(clip2Ref.current, clip2OffsetX, clip2OffsetX - 36);
        } else if (t < L1_END) {
          // Stage 2: Write "Smarter Coaching" char-by-char matching glyph curves
          const p = clamp((t - L1_START) / (L1_END - L1_START), 0, 1);
          const fIdx = Math.min(p * l1Boxes.length, l1Boxes.length - 0.0001);
          const i = Math.floor(fIdx);
          const u = fIdx - i;
          const sample = sampleCharGesture(l1Boxes[i].char, u, l1Boxes[i]);
          nibX = sample.x;
          nibY = sample.y;
          tiltDeg = sample.tiltDeg;
          liftFactor = sample.lift;
          l1MaxX = Math.max(l1MaxX, sample.x);
          setClip(clip1Ref.current, clip1OffsetX, l1MaxX + 2);
          setClip(clip2Ref.current, clip2OffsetX, clip2OffsetX - 36);
        } else if (t < GAP_END) {
          // Stage 3: Complete Line 1 & natural carriage-return arc down-left to "M"
          setClip(clip1Ref.current, clip1OffsetX, null);
          const k = easeInOutQuad((t - L1_END) / (GAP_END - L1_END));
          const sx = l1Last.right;
          const sy = l1Last.top + (l1Last.bottom - l1Last.top) * 0.56;
          const ex = l2First.left + (l2First.right - l2First.left) * 0.14;
          const ey = l2First.top + (l2First.bottom - l2First.top) * 0.7;
          const arc = Math.sin(k * Math.PI);
          nibX = lerp(sx, ex, k);
          nibY = lerp(sy, ey, k) - arc * 26;
          tiltDeg = lerp(1.5, -5.5, arc);
          liftFactor = arc;
          setClip(clip2Ref.current, clip2OffsetX, clip2OffsetX - 36);
        } else if (t < L2_END) {
          // Stage 4: Write "Management" in ruby fountain-pen ink
          setClip(clip1Ref.current, clip1OffsetX, null);
          const p = clamp((t - GAP_END) / (L2_END - GAP_END), 0, 1);
          const fIdx = Math.min(p * l2Boxes.length, l2Boxes.length - 0.0001);
          const i = Math.floor(fIdx);
          const u = fIdx - i;
          const sample = sampleCharGesture(l2Boxes[i].char, u, l2Boxes[i]);
          nibX = sample.x;
          nibY = sample.y;
          tiltDeg = sample.tiltDeg;
          liftFactor = sample.lift;
          l2MaxX = Math.max(l2MaxX, sample.x);
          setClip(clip2Ref.current, clip2OffsetX, l2MaxX + 2);
        } else if (t < SWASH_END) {
          // Stage 5: Sweep smoothly under "Management" to draw signature flourish
          setClip(clip1Ref.current, clip1OffsetX, null);
          setClip(clip2Ref.current, clip2OffsetX, null);
          const k = clamp((t - L2_END) / (SWASH_END - L2_END), 0, 1);
          if (k < 0.24) {
            // Swift hop from end of 't' down-left to start of underline
            const r = easeInOutQuad(k / 0.24);
            const sx = l2Last.right;
            const sy = l2Last.top + (l2Last.bottom - l2Last.top) * 0.5;
            nibX = lerp(sx, uStartX, r);
            nibY = lerp(sy, uY, r) - Math.sin(r * Math.PI) * 14;
            liftFactor = Math.sin(r * Math.PI);
            tiltDeg = -4.5 * liftFactor;
            if (flourishRef.current) flourishRef.current.style.strokeDashoffset = '1';
          } else {
            // Sweep underline smoothly left -> right matching SVG strokeDashoffset!
            const r = easeOutCubic((k - 0.24) / 0.76);
            nibX = lerp(uStartX, uEndX, r);
            nibY = uY - Math.sin(r * Math.PI) * 5;
            tiltDeg = lerp(-2.5, 4.0, r);
            liftFactor = 0;
            if (flourishRef.current) {
              flourishRef.current.style.strokeDashoffset = String(clamp(1 - r, 0, 1));
            }
          }
        } else if (t < EXIT_END) {
          // Stage 6: Graceful nib lift & exit off to bottom-right
          if (flourishRef.current) flourishRef.current.style.strokeDashoffset = '0';
          const k = easeOutCubic((t - SWASH_END) / (EXIT_END - SWASH_END));
          nibX = uEndX + k * 54;
          nibY = uY + k * 42;
          tiltDeg = 4 + k * 8;
          liftFactor = 1;
          scale = 1 + k * 0.04;
          handOpacity = 1 - k;
        } else {
          applyCompletedVisual();
          return;
        }

        if (handOuterRef.current) {
          const liftPx = -liftFactor * 12;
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
  }, [handImgReady, replayNonce, reducedMotion, applyCompletedVisual]);

  const isPending = phase === 'waiting' && !reducedMotion;

  return (
    <div ref={containerRef} className="relative mt-4 sm:mt-5 select-none">
      <h1
        aria-label="Smarter Coaching Management"
        className="font-asc-hand text-[clamp(2.55rem,6.5vw,5.4rem)] font-bold leading-[0.98] tracking-[-0.015em] text-center"
      >
        {/* Line 1: Smarter Coaching (deep editorial ink) */}
        <span
          ref={clip1Ref}
          className={`block px-2 text-[#1B0D11] dark:text-[#FDF2F4] ${isPending ? 'hw-ink-pending' : ''}`}
        >
          <span ref={line1Ref} className="inline-block whitespace-nowrap">
            {LINE_1}
          </span>
        </span>

        {/* Line 2: Management (ruby fountain-pen ink + calligraphy underline) */}
        <span
          ref={clip2Ref}
          className={`relative inline-block px-3 pb-2 text-[#BE123C] dark:text-[#FDA4AF] ${isPending ? 'hw-ink-pending' : ''}`}
        >
          <span ref={line2Ref} className="inline-block whitespace-nowrap">
            {LINE_2}
          </span>
          <svg
            viewBox="0 0 320 22"
            fill="none"
            preserveAspectRatio="none"
            aria-hidden="true"
            className="pointer-events-none absolute left-1 right-1 bottom-0.5 h-3.5 sm:h-4 w-[calc(100%-8px)] overflow-visible"
          >
            <path
              ref={flourishRef}
              d="M 4 15 Q 158 2 316 12"
              pathLength={1}
              stroke="currentColor"
              strokeWidth="4.2"
              strokeLinecap="round"
              strokeDasharray="1"
              strokeDashoffset="1"
            />
          </svg>
        </span>
      </h1>

      {/* Subtle wet-ink bead tracking exact golden nib contact point */}
      <span
        ref={inkTipRef}
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 z-20 h-3 w-3 rounded-full opacity-0 bg-radial from-[#FDA4AF] via-[#E11D48] to-transparent blur-[1px]"
      />

      {/* Synchronized Photographic Hand Holding Burgundy & Rose-Gold Fountain Pen */}
      <div
        ref={handOuterRef}
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 z-30 w-[clamp(185px,25vw,296px)] aspect-[3/4] origin-top-left opacity-0 will-change-transform"
        style={{ filter: 'drop-shadow(0 18px 28px rgba(27, 13, 17, 0.24))' }}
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

      {/* Discreet replay button visible once handwriting finishes */}
      {phase === 'done' && !reducedMotion && (
        <div className="mt-1 flex justify-center">
          <button
            type="button"
            onClick={() => {
              clip1Ref.current?.style.removeProperty('clip-path');
              clip2Ref.current?.style.removeProperty('clip-path');
              if (flourishRef.current) {
                flourishRef.current.style.strokeDashoffset = '1';
              }
              setPhase('waiting');
              setReplayNonce((n) => n + 1);
            }}
            aria-label="Replay fountain pen signature animation"
            data-cursor="cta"
            className="inline-flex items-center gap-1.5 rounded-full border border-rose-950/10 dark:border-rose-200/15 bg-white/70 dark:bg-[#260912]/70 px-2.5 py-1 text-[11px] font-medium text-[#765F66] dark:text-rose-200/75 hover:text-[#BE123C] dark:hover:text-white transition-colors cursor-pointer backdrop-blur-xs"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Replay pen writing</span>
          </button>
        </div>
      )}
    </div>
  );
}
