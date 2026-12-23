'use client';

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import gsap from 'gsap';

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/** Smooth cubic-bezier evaluator so GSAP follows theatre-curtain acceleration & deceleration precisely. */
function createCubicBezierEase(
  x1: number,
  y1: number,
  x2: number,
  y2: number
): (progress: number) => number {
  const sampleX = (t: number) =>
    3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t;
  const sampleY = (t: number) =>
    3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t;

  return (progress: number) => {
    if (progress <= 0) return 0;
    if (progress >= 1) return 1;
    let lo = 0;
    let hi = 1;
    let t = progress;
    for (let i = 0; i < 14; i += 1) {
      t = (lo + hi) * 0.5;
      const x = sampleX(t);
      if (x < progress) lo = t;
      else hi = t;
    }
    return sampleY(t);
  };
}

export interface CurtainRevealProps {
  /** Base velvet color of the drapes */
  curtainColor?: string;
  /** Highlight tone on lit pleat crests */
  highlightColor?: string;
  /** Deep trough shadow tone between folds */
  shadowColor?: string;
  /** Subtle woven fabric grain strength (0 to 1) */
  fabricTexture?: number;
  /** Active horizontal opening duration in seconds (after initial delay) */
  duration?: number;
  /** Closed hold delay before opening begins in seconds */
  delay?: number;
  /** GSAP easing string or custom timing curve */
  ease?: string | ((progress: number) => number);
  /** Cast shadow & initial backdrop scrim darkness (0 to 1) */
  shadowIntensity?: number;
  /** Vertical pleat depth & contrast (0 to 1) */
  foldIntensity?: number;
  /** Callback invoked right after curtains clear and DOM cleanup finishes */
  onComplete?: () => void;
}

/**
 * Reusable theatre-grade horizontal split CurtainReveal.
 * Procedurally renders organic asymmetrical vertical velvet folds with subtle sheen,
 * horizontal pleat compression while retracting, stage scrim reveal, and DOM cleanup.
 */
export function CurtainReveal({
  curtainColor = '#4E091B',
  highlightColor = '#7C122D',
  shadowColor = '#140207',
  fabricTexture = 0.65,
  duration = 2.0,
  delay = 0.3,
  ease = 'theatre',
  shadowIntensity = 0.78,
  foldIntensity = 0.88,
  onComplete,
}: CurtainRevealProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const scrimRef = useRef<HTMLDivElement | null>(null);
  const leftPanelRef = useRef<HTMLDivElement | null>(null);
  const rightPanelRef = useRef<HTMLDivElement | null>(null);
  const leftFabricRef = useRef<HTMLDivElement | null>(null);
  const rightFabricRef = useRef<HTMLDivElement | null>(null);

  const completedRef = useRef(false);
  const [done, setDone] = useState(false);

  useIsomorphicLayoutEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      if (!completedRef.current) {
        completedRef.current = true;
        setDone(true);
        onComplete?.();
      }
      return undefined;
    }

    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';

    const root = rootRef.current;
    if (!root) return undefined;

    const resolvedEase =
      ease === 'theatre' ? createCubicBezierEase(0.48, 0.0, 0.24, 1.0) : ease;

    const ctx = gsap.context(() => {
      const finish = () => {
        if (completedRef.current) return;
        completedRef.current = true;
        document.documentElement.style.overflow = prevHtmlOverflow;
        document.body.style.overflow = prevBodyOverflow;
        setDone(true);
        onComplete?.();
      };

      const tl = gsap.timeline({ onComplete: finish });

      // Stage scrim starts darkened behind the meeting seam and clears as curtains retract
      if (scrimRef.current) {
        tl.fromTo(
          scrimRef.current,
          { opacity: Math.min(0.9, Math.max(0.3, shadowIntensity * 0.85)) },
          {
            opacity: 0,
            duration: duration * 0.82,
            ease: 'power2.out',
          },
          delay
        );
      }

      // Left & Right symmetric outer panel motion (0.3s start -> 0.6s ~10% -> 1.2s ~60% -> 1.8s ~95% -> 2.3s clear)
      if (leftPanelRef.current && rightPanelRef.current) {
        tl.to(
          leftPanelRef.current,
          {
            xPercent: -84,
            scaleX: 0.8,
            duration,
            ease: resolvedEase,
          },
          delay
        );
        tl.to(
          rightPanelRef.current,
          {
            xPercent: 84,
            scaleX: 0.8,
            duration,
            ease: resolvedEase,
          },
          delay
        );
      }

      // Subtle organic bottom-hem fabric sway while curtains accelerate outward (no bounce/distortion)
      if (leftFabricRef.current && rightFabricRef.current) {
        tl.to(
          leftFabricRef.current,
          {
            skewY: -0.55,
            duration: duration * 0.45,
            ease: 'sine.inOut',
            yoyo: true,
            repeat: 1,
          },
          delay + 0.06
        );
        tl.to(
          rightFabricRef.current,
          {
            skewY: 0.55,
            duration: duration * 0.45,
            ease: 'sine.inOut',
            yoyo: true,
            repeat: 1,
          },
          delay + 0.06
        );
      }
    }, root);

    return () => {
      ctx.revert();
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
    };
  }, []);

  if (done) return null;

  // Procedural multi-pleat velvet gradient simulating organic theatre drapery folds
  const buildVelvetFoldsBackground = (mirror: boolean): string => {
    const tOpacity = (0.78 * foldIntensity).toFixed(2);
    const hOpacity = (0.28 * foldIntensity).toFixed(2);
    const stops = mirror
      ? [
          `${curtainColor} 0%`,
          `${highlightColor} 6.5%`,
          `${curtainColor} 12.5%`,
          `${shadowColor} 19.5%`,
          `${curtainColor} 26%`,
          `${highlightColor} 33%`,
          `${curtainColor} 39.5%`,
          `${shadowColor} 46%`,
          `${curtainColor} 53%`,
          `${highlightColor} 60.5%`,
          `${curtainColor} 67.5%`,
          `${shadowColor} 74.5%`,
          `${curtainColor} 81.5%`,
          `${highlightColor} 88%`,
          `${curtainColor} 94%`,
          `${shadowColor} 100%`,
        ]
      : [
          `${shadowColor} 0%`,
          `${curtainColor} 6%`,
          `${highlightColor} 12%`,
          `${curtainColor} 18.5%`,
          `${shadowColor} 25.5%`,
          `${curtainColor} 32.5%`,
          `${highlightColor} 39.5%`,
          `${curtainColor} 47%`,
          `${shadowColor} 54%`,
          `${curtainColor} 60.5%`,
          `${highlightColor} 67%`,
          `${curtainColor} 74%`,
          `${shadowColor} 80.5%`,
          `${curtainColor} 87.5%`,
          `${highlightColor} 93.5%`,
          `${curtainColor} 100%`,
        ];

    const overheadStageLight = mirror
      ? `radial-gradient(125% 75% at 22% 16%, rgba(255, 224, 230, ${(0.09 * foldIntensity).toFixed(2)}) 0%, rgba(12, 2, 5, ${tOpacity}) 95%)`
      : `radial-gradient(125% 75% at 78% 16%, rgba(255, 224, 230, ${(0.09 * foldIntensity).toFixed(2)}) 0%, rgba(12, 2, 5, ${tOpacity}) 95%)`;

    const bottomHemWeight = `linear-gradient(180deg, rgba(255, 214, 222, ${hOpacity}) 0%, transparent 24%, rgba(10, 1, 4, ${(0.64 * foldIntensity).toFixed(2)}) 100%)`;

    return `${overheadStageLight}, ${bottomHemWeight}, linear-gradient(90deg, ${stops.join(', ')})`;
  };

  const fabricMicroWeaveStyle: React.CSSProperties = {
    opacity: Math.max(0, Math.min(0.24, fabricTexture * 0.2)),
    backgroundImage:
      'repeating-linear-gradient(90deg, rgba(255,255,255,0.14) 0px, rgba(255,255,255,0.14) 1px, transparent 1px, transparent 3px), repeating-linear-gradient(0deg, rgba(0,0,0,0.34) 0px, rgba(0,0,0,0.34) 1px, transparent 1px, transparent 2px)',
  };

  const castShadowWidth = `${Math.round(42 + shadowIntensity * 34)}px`;
  const castShadowAlpha = (0.4 + shadowIntensity * 0.45).toFixed(2);

  return (
    <div
      ref={rootRef}
      data-curtain-reveal="true"
      data-lenis-prevent=""
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[100] h-[100dvh] w-full overflow-hidden select-none"
    >
      {/* Progressive dark veil behind the opening seam, clearing smoothly as drapes retract */}
      <div
        ref={scrimRef}
        className="absolute inset-0 will-change-[opacity]"
        style={{ backgroundColor: shadowColor }}
      />

      {/* Left 50% Curtain Panel (+2px center overlap eliminates any subpixel seam when closed) */}
      <div
        ref={leftPanelRef}
        data-curtain-panel="left"
        className="absolute inset-y-0 left-0 w-[calc(50%+2px)] origin-left will-change-transform"
        style={{
          filter: `drop-shadow(${castShadowWidth} 0 42px rgba(8, 1, 3, ${castShadowAlpha}))`,
        }}
      >
        <div
          ref={leftFabricRef}
          className="relative h-full w-full will-change-transform"
          style={{ backgroundImage: buildVelvetFoldsBackground(false) }}
        >
          <div className="absolute inset-0 mix-blend-overlay" style={fabricMicroWeaveStyle} />
          {/* Gentle velvet rim catchlight at inner edge so closed seam looks cohesive without a dark crack */}
          <div
            className="absolute inset-y-0 right-0 w-7"
            style={{
              background:
                'linear-gradient(90deg, transparent 0%, rgba(255, 224, 228, 0.04) 75%, rgba(16, 2, 6, 0.18) 100%)',
            }}
          />
        </div>
      </div>

      {/* Right 50% Curtain Panel (+2px center overlap meets left drape flush at center) */}
      <div
        ref={rightPanelRef}
        data-curtain-panel="right"
        className="absolute inset-y-0 right-0 w-[calc(50%+2px)] origin-right will-change-transform"
        style={{
          filter: `drop-shadow(-${castShadowWidth} 0 42px rgba(8, 1, 3, ${castShadowAlpha}))`,
        }}
      >
        <div
          ref={rightFabricRef}
          className="relative h-full w-full will-change-transform"
          style={{ backgroundImage: buildVelvetFoldsBackground(true) }}
        >
          <div className="absolute inset-0 mix-blend-overlay" style={fabricMicroWeaveStyle} />
          {/* Gentle velvet rim catchlight at inner edge so closed seam looks cohesive without a dark crack */}
          <div
            className="absolute inset-y-0 left-0 w-7"
            style={{
              background:
                'linear-gradient(270deg, transparent 0%, rgba(255, 224, 228, 0.04) 75%, rgba(16, 2, 6, 0.18) 100%)',
            }}
          />
        </div>
      </div>
    </div>
  );
}
