'use client';

import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { PRELOADER_CONFIG, type PreloaderConfig } from '@/components/home/preloader.config';

let homePreloaderPlayedInSession = false;

// Fallback character X offsets (SVG viewBox 1040x280) before Anton font metrics resolve
const FALLBACK_CHAR_POS = [62, 162, 260, 352, 452, 552, 646, 738, 840];

export interface HomeFlipbookPreloaderProps {
  config?: PreloaderConfig;
  onComplete?: () => void;
}

/**
 * High-precision GSAP Flipbook Preloader (Homepage `/` only):
 * 0.00s–0.45s : Near-black intro -> first dark-crimson full-screen editorial illustration + LOADING 000
 * 0.20s–3.40s : Accelerating full-screen 3D magazine page folds (right-to-left rotateY + scaleX + fold shadow)
 * 1.75s–2.35s : Outlined condensed brand typography reveals left-to-right over still-flipping sheets
 * 3.00s–3.50s : Independent image masks activate inside every letter while backdrop settles to solid crimson
 * 3.50s–4.05s : Staggered editorial image collage inside letters + subtle 59% -> 55% scale reduction
 * 4.05s–4.60s : Solid warm cream fill sweeps left-to-right across individual characters
 * 4.62s–4.96s : Uppercase tracked subtitle masked upward reveal
 * 4.96s–5.83s : Brief composed brand hold as LOADING hits 100
 * 5.83s–6.45s : Smooth upward curtain reveal (yPercent 0 -> -100) exposing the rendered site underneath
 */
export function HomeFlipbookPreloader({
  config = PRELOADER_CONFIG,
  onComplete,
}: HomeFlipbookPreloaderProps) {
  const uid = useId().replace(/:/g, '');
  const letters = config.brandName.split('');
  const letterCount = letters.length;

  const rootRef = useRef<HTMLDivElement | null>(null);
  const blackIntroRef = useRef<HTMLDivElement | null>(null);
  const flipStageRef = useRef<HTMLDivElement | null>(null);
  const backImgRef = useRef<HTMLImageElement | null>(null);
  const backTintRef = useRef<HTMLDivElement | null>(null);
  const frontSheetRef = useRef<HTMLDivElement | null>(null);
  const frontImgRef = useRef<HTMLImageElement | null>(null);
  const frontTintRef = useRef<HTMLDivElement | null>(null);
  const foldShadowRef = useRef<HTMLDivElement | null>(null);
  const bgDimCurtainRef = useRef<HTMLDivElement | null>(null);
  const wordScaleWrapRef = useRef<HTMLDivElement | null>(null);
  const measureTextRef = useRef<SVGTextElement | null>(null);
  const subtitleRef = useRef<HTMLParagraphElement | null>(null);
  const counterRef = useRef<HTMLSpanElement | null>(null);

  const outlineLetterRefs = useRef<(SVGTextElement | null)[]>([]);
  const maskGroupRefs = useRef<(SVGGElement | null)[]>([]);
  const letterImgRefs = useRef<(SVGImageElement | null)[]>([]);
  const solidLetterRefs = useRef<(SVGTextElement | null)[]>([]);

  const completedRef = useRef(false);
  const [done, setDone] = useState(() => homePreloaderPlayedInSession);
  const [assetsReady, setAssetsReady] = useState(false);
  const [fontsMeasured, setFontsMeasured] = useState(false);
  const [charX, setCharX] = useState<number[]>(FALLBACK_CHAR_POS.slice(0, letterCount));
  const [charWidths, setCharWidths] = useState<number[]>(Array(letterCount).fill(112));

  const finishPreloader = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    homePreloaderPlayedInSession = true;
    if (typeof document !== 'undefined') {
      document.documentElement.style.overflow = '';
      document.body.style.overflow = '';
    }
    setDone(true);
    onComplete?.();
  };

  // Preload & decode all sheets + wait for Anton webfont cleanly (never block longer than 1.4s if slow)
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

    if (typeof document !== 'undefined') {
      document.documentElement.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';
    }

    let alive = true;
    const hardTimeout = window.setTimeout(() => {
      if (alive) setAssetsReady(true);
    }, 1250);

    const fontPromise =
      typeof document !== 'undefined' && document.fonts?.ready
        ? document.fonts.ready.catch(() => {})
        : Promise.resolve();

    const imagePromises = config.images.map(
      (item) =>
        new Promise<void>((resolve) => {
          const img = new window.Image();
          img.decoding = 'async';
          img.src = item.src;
          if (typeof img.decode === 'function') {
            img.decode().then(() => resolve()).catch(() => resolve());
          } else {
            img.onload = () => resolve();
            img.onerror = () => resolve();
          }
        })
    );

    Promise.all([fontPromise, ...imagePromises]).then(() => {
      window.clearTimeout(hardTimeout);
      if (alive) setAssetsReady(true);
    });

    return () => {
      alive = false;
      window.clearTimeout(hardTimeout);
      if (typeof document !== 'undefined') {
        document.documentElement.style.overflow = '';
        document.body.style.overflow = '';
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Measure individual Anton glyph coordinates so outline, independent image mask, and cream fill align to 0px
  useLayoutEffect(() => {
    if (!assetsReady) return;
    const el = measureTextRef.current;
    if (!el || typeof el.getStartPositionOfChar !== 'function') return;
    try {
      const xs: number[] = [];
      const ws: number[] = [];
      for (let i = 0; i < letterCount; i += 1) {
        const pt = el.getStartPositionOfChar(i);
        const ext = el.getExtentOfChar(i);
        xs.push(pt.x);
        ws.push(Math.max(48, ext.width));
      }
      if (xs.length === letterCount) {
        setCharX(xs);
        setCharWidths(ws);
      }
    } catch {
      // Retain balanced condensed fallback coordinates
    }
    setFontsMeasured(true);
  }, [assetsReady, letterCount]);

  // Master GSAP Timeline controlling Phases 1 -> 9 at 60fps
  useEffect(() => {
    if (!assetsReady || !fontsMeasured || done || completedRef.current) return undefined;
    const root = rootRef.current;
    if (!root) return undefined;

    const totalImgs = config.images.length;
    const getTreatmentOverlay = (treatment: PreloaderConfig['images'][number]['treatment']) => {
      if (treatment === 'crimson-mono') return 'rgba(152, 2, 27, 0.26)';
      if (treatment === 'rose-duotone') return 'rgba(152, 2, 27, 0.14)';
      return 'rgba(16, 16, 16, 0.08)';
    };

    const applySheetToElements = (
      imgEl: HTMLImageElement | null,
      tintEl: HTMLDivElement | null,
      idx: number
    ) => {
      const spec = config.images[idx % totalImgs];
      if (imgEl && spec) {
        if (imgEl.getAttribute('src') !== spec.src) {
          imgEl.src = spec.src;
        }
        imgEl.style.objectPosition = spec.objectPosition;
      }
      if (tintEl && spec) {
        tintEl.style.backgroundColor = getTreatmentOverlay(spec.treatment);
      }
    };

    const ctx = gsap.context(() => {
      // Initial visual setup (sheet 0 front, sheet 1 back)
      applySheetToElements(frontImgRef.current, frontTintRef.current, 0);
      applySheetToElements(backImgRef.current, backTintRef.current, 1);

      const master = gsap.timeline({
        onComplete: () => {
          finishPreloader();
        },
      });

      // Counter progression synchronized to 100 immediately before upward exit
      const counterProxy = { val: 0 };
      master.to(
        counterProxy,
        {
          val: 100,
          duration: config.exitStartSec - 0.04,
          ease: 'none',
          onUpdate: () => {
            if (counterRef.current) {
              counterRef.current.textContent = `LOADING ${String(Math.round(counterProxy.val)).padStart(3, '0')}`;
            }
          },
        },
        0
      );

      // PHASE 1 (0.00s–0.45s): Near-black reveal into first dramatic dark-crimson portrait
      if (blackIntroRef.current) {
        master.to(
          blackIntroRef.current,
          { opacity: 0, duration: 0.24, ease: 'power2.out' },
          0.08
        );
      }

      // PHASE 2 (0.20s–3.40s): Accelerating full-screen 3D magazine page folds (right-to-left)
      let cursorTime = config.flipStartSec;
      const numFlips = config.flipIntervalsMs.length;
      for (let step = 0; step < numFlips; step += 1) {
        const intervalSec = config.flipIntervalsMs[step] / 1000;
        const holdSec = intervalSec * 0.28;
        const foldSec = Math.max(0.048, intervalSec * 0.72);
        const currentSheetIdx = step % totalImgs;
        const nextSheetIdx = (step + 1) % totalImgs;
        const foldAt = cursorTime + holdSec;

        if (frontSheetRef.current && foldShadowRef.current) {
          master.call(
            () => {
              applySheetToElements(frontImgRef.current, frontTintRef.current, currentSheetIdx);
              applySheetToElements(backImgRef.current, backTintRef.current, nextSheetIdx);
              gsap.set(frontSheetRef.current, {
                rotateY: 0,
                scaleX: 1,
                clipPath: 'inset(0% 0% 0% 0%)',
                filter: 'brightness(1)',
              });
              gsap.set(foldShadowRef.current, { opacity: 0, xPercent: 0 });
            },
            [],
            cursorTime
          );

          // Outgoing page folds right-to-left, compresses horizontally, leaving narrow left strip
          master.to(
            frontSheetRef.current,
            {
              rotateY: -108,
              scaleX: 0.14,
              clipPath: 'inset(0% 78% 0% 0%)',
              filter: 'brightness(0.68)',
              duration: foldSec,
              ease: 'power2.inOut',
            },
            foldAt
          );

          master.to(
            foldShadowRef.current,
            {
              opacity: 0.65,
              xPercent: -68,
              duration: foldSec,
              ease: 'power2.inOut',
            },
            foldAt
          );
        }

        cursorTime += intervalSec;
      }

      // PHASE 3 (1.75s–2.35s): Outlined condensed typography reveals letter-by-letter while flips continue
      const outlineEls = outlineLetterRefs.current.filter(Boolean) as SVGTextElement[];
      if (outlineEls.length > 0) {
        master.fromTo(
          outlineEls,
          { opacity: 0 },
          {
            opacity: 1,
            duration: 0.12,
            stagger: config.letterRevealStaggerSec,
            ease: 'power2.out',
          },
          config.outlineStartSec
        );
      }

      // PHASE 4 (3.00s–3.50s): Independent colorful images appear inside every letter while BG settles crimson
      const maskGroups = maskGroupRefs.current.filter(Boolean) as SVGGElement[];
      if (maskGroups.length > 0) {
        master.to(
          maskGroups,
          {
            opacity: 1,
            duration: 0.24,
            stagger: 0.032,
            ease: 'power2.out',
          },
          config.maskPhaseStartSec
        );
      }

      // Cross-fade full-screen flip stage behind text into solid crimson background
      if (flipStageRef.current && bgDimCurtainRef.current) {
        master.to(
          bgDimCurtainRef.current,
          {
            opacity: 1,
            duration: config.bgTransitionDurationSec,
            ease: 'power2.inOut',
          },
          config.bgTransitionStartSec
        );
        master.to(
          flipStageRef.current,
          {
            opacity: 0,
            duration: config.bgTransitionDurationSec,
            ease: 'power2.inOut',
          },
          config.bgTransitionStartSec
        );
      }

      // Gently fade out thin cream outline once solid-background image collage takes center stage
      if (outlineEls.length > 0) {
        master.to(
          outlineEls,
          {
            opacity: 0,
            duration: 0.26,
            ease: 'power1.out',
          },
          config.bgTransitionStartSec + 0.34
        );
      }

      // Staggered independent collage image cycling inside individual letters (3.00s–4.55s)
      const letterLoopOffsets = Array.from({ length: letterCount }, (_, i) => (11 + i) % totalImgs);
      const lockedSolid = Array(letterCount).fill(false);

      letters.forEach((_, letterIdx) => {
        // Stagger start slightly so letters update organically as an animated editorial collage
        const startLoop = config.maskPhaseStartSec + letterIdx * 0.028;
        const stopAt =
          config.creamFillStartSec +
          letterIdx * config.creamFillStaggerSec +
          config.creamFillDurationSec;
        const tickStep = 0.135;

        for (let t = startLoop; t < stopAt; t += tickStep) {
          master.call(
            () => {
              if (lockedSolid[letterIdx]) return;
              const imgEl = letterImgRefs.current[letterIdx];
              if (!imgEl) return;
              letterLoopOffsets[letterIdx] = (letterLoopOffsets[letterIdx] + 1) % totalImgs;
              // Emphasize colorful mid/late illustrations inside the letter collage
              const mappedIdx = 8 + (letterLoopOffsets[letterIdx] % (totalImgs - 8));
              const spec = config.images[mappedIdx];
              if (spec) {
                imgEl.setAttribute('href', spec.src);
              }
            },
            [],
            t
          );
        }

        // Mark letter completed once its solid cream fill arrives
        master.call(
          () => {
            lockedSolid[letterIdx] = true;
          },
          [],
          stopAt
        );
      });

      // PHASE 5 (3.50s–4.05s): Subtle typography scale reduction (~59% -> ~55% viewport width, centered)
      if (wordScaleWrapRef.current) {
        master.to(
          wordScaleWrapRef.current,
          {
            scale: 0.932,
            duration: config.scaleDownEndSec - config.scaleDownStartSec,
            ease: 'power2.inOut',
          },
          config.scaleDownStartSec
        );
      }

      // PHASE 6 (4.05s–4.60s): Solid warm cream fill sweeps left-to-right across B A T C H F L O W
      const solidEls = solidLetterRefs.current.filter(Boolean) as SVGTextElement[];
      if (solidEls.length > 0) {
        master.to(
          solidEls,
          {
            opacity: 1,
            duration: config.creamFillDurationSec,
            stagger: config.creamFillStaggerSec,
            ease: 'power2.out',
          },
          config.creamFillStartSec
        );
      }

      // PHASE 7 (4.62s–4.96s): Small tracked subtitle masked upward reveal
      if (subtitleRef.current) {
        master.fromTo(
          subtitleRef.current,
          { y: 8, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: config.subtitleRevealDurationSec,
            ease: 'power3.out',
          },
          config.subtitleRevealStartSec
        );
      }

      // PHASE 9 (5.83s–6.45s): Entire preloader panel moves smoothly upward as one solid slab
      master.to(
        root,
        {
          yPercent: -100,
          duration: config.exitDurationSec,
          ease: 'power3.inOut',
        },
        config.exitStartSec
      );
    }, root);

    return () => {
      ctx.revert();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assetsReady, fontsMeasured, done]);

  if (done) return null;

  return (
    <div
      ref={rootRef}
      data-lenis-prevent=""
      role="dialog"
      aria-modal="true"
      aria-label="BatchFlow homepage preloader"
      className="fixed inset-0 z-[100] w-screen h-[100dvh] overflow-hidden touch-none overscroll-none select-none"
      style={{ backgroundColor: config.colors.crimson }}
    >
      {/* Solid Crimson Backdrop Exposed as Full-Screen Flips Retreat in Phase 4 */}
      <div
        ref={bgDimCurtainRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-0"
        style={{ backgroundColor: config.colors.crimson }}
      />

      {/* PHASE 1 & 2: Full-Screen Accelerating Magazine Page Flip Stage */}
      <div
        ref={flipStageRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
        style={{ perspective: '1600px' }}
      >
        {/* Underneath Incoming Sheet */}
        <div className="absolute inset-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={backImgRef}
            src={config.images[1]?.src}
            alt=""
            className="h-full w-full object-cover"
            style={{ objectPosition: config.images[1]?.objectPosition }}
          />
          <div ref={backTintRef} className="absolute inset-0" />
        </div>

        {/* Outgoing Top Sheet Folding Right-to-Left */}
        <div
          ref={frontSheetRef}
          className="absolute inset-0 will-change-transform"
          style={{
            transformOrigin: 'left center',
            transformStyle: 'preserve-3d',
            backfaceVisibility: 'hidden',
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={frontImgRef}
            src={config.images[0]?.src}
            alt=""
            className="h-full w-full object-cover"
            style={{ objectPosition: config.images[0]?.objectPosition }}
          />
          <div ref={frontTintRef} className="absolute inset-0" />

          {/* Moving Fold Crease Shadow */}
          <div
            ref={foldShadowRef}
            className="pointer-events-none absolute inset-y-0 right-0 w-[34vw] opacity-0"
            style={{
              background:
                'linear-gradient(270deg, rgba(16,16,16,0.72) 0%, rgba(16,16,16,0.22) 55%, transparent 100%)',
            }}
          />
        </div>

        {/* Subtle Paper Grain Overlay */}
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07] mix-blend-overlay"
          style={{
            backgroundImage:
              'radial-gradient(rgba(255,255,255,0.7) 0.65px, transparent 0.65px), radial-gradient(rgba(16,16,16,0.85) 0.65px, transparent 0.65px)',
            backgroundSize: '4px 4px',
            backgroundPosition: '0 0, 2px 2px',
          }}
        />
      </div>

      {/* PHASE 1 Initial Near-Black Screen Reveal */}
      <div
        ref={blackIntroRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10"
        style={{ backgroundColor: config.colors.nearBlack }}
      />

      {/* PHASES 3–8: Centered Giant Condensed Editorial Typography Stack (~47% from top) */}
      <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center px-4">
        <div
          ref={wordScaleWrapRef}
          className="w-[88vw] sm:w-[74vw] lg:w-[59vw] max-w-[1100px] -mt-[4vh] will-change-transform origin-center"
        >
          <svg
            viewBox="0 0 1040 280"
            preserveAspectRatio="xMidYMid meet"
            className="w-full h-auto block overflow-visible"
            aria-hidden="true"
          >
            <defs>
              {/* Individual independent clipPath per character */}
              {letters.map((ch, i) => (
                <clipPath key={`clip-${i}`} id={`bf-char-clip-${uid}-${i}`}>
                  <text
                    x={charX[i]}
                    y="228"
                    textAnchor="start"
                    fontSize="240"
                    transform="translate(0, -18) scale(1, 1.12)"
                    style={{ fontFamily: 'var(--font-anton), Anton, Impact, sans-serif' }}
                  >
                    {ch}
                  </text>
                </clipPath>
              ))}
            </defs>

            {/* Hidden master word element used strictly for exact glyph kerning X coordinates */}
            <text
              ref={measureTextRef}
              x="520"
              y="228"
              textAnchor="middle"
              fontSize="240"
              opacity={0}
              transform="translate(0, -18) scale(1, 1.12)"
              style={{ fontFamily: 'var(--font-anton), Anton, Impact, sans-serif' }}
            >
              {config.brandName}
            </text>

            {/* Layer A (Phase 4 & 5): Independent image collage inside each individual letter mask */}
            {letters.map((_, i) => {
              const imgSpec = config.images[(7 + i * 2) % config.images.length];
              const w = Math.max(charWidths[i] ?? 112, 125);
              return (
                <g
                  key={`mask-group-${i}`}
                  ref={(el) => {
                    maskGroupRefs.current[i] = el;
                  }}
                  clipPath={`url(#bf-char-clip-${uid}-${i})`}
                  opacity={0}
                >
                  <image
                    ref={(el) => {
                      letterImgRefs.current[i] = el;
                    }}
                    href={imgSpec.src}
                    x={(charX[i] ?? 62) - w * (0.3 + (i % 3) * 0.25)}
                    y={0}
                    width={w * 2.6}
                    height={280}
                    preserveAspectRatio="xMidYMid slice"
                  />
                </g>
              );
            })}

            {/* Layer B (Phase 6): Individual cream solid text fills sweeping left-to-right */}
            {letters.map((ch, i) => (
              <text
                key={`solid-${i}`}
                ref={(el) => {
                  solidLetterRefs.current[i] = el;
                }}
                x={charX[i]}
                y="228"
                textAnchor="start"
                fontSize="240"
                fill={config.colors.cream}
                opacity={0}
                transform="translate(0, -18) scale(1, 1.12)"
                style={{ fontFamily: 'var(--font-anton), Anton, Impact, sans-serif' }}
              >
                {ch}
              </text>
            ))}

            {/* Layer C (Phase 3): Individual thin cream outlined letters over flipping background */}
            {letters.map((ch, i) => (
              <text
                key={`outline-${i}`}
                ref={(el) => {
                  outlineLetterRefs.current[i] = el;
                }}
                x={charX[i]}
                y="228"
                textAnchor="start"
                fontSize="240"
                fill="transparent"
                stroke={config.colors.cream}
                strokeWidth="1.45"
                opacity={0}
                transform="translate(0, -18) scale(1, 1.12)"
                style={{ fontFamily: 'var(--font-anton), Anton, Impact, sans-serif' }}
              >
                {ch}
              </text>
            ))}
          </svg>

          <span className="sr-only">{config.brandName}</span>
        </div>

        {/* PHASE 7: Masked Small Tracked Subtitle Below Brand Name */}
        <div className="mt-[4.5vh] overflow-hidden">
          <p
            ref={subtitleRef}
            className="text-center text-[10px] sm:text-xs font-semibold uppercase tracking-[0.3em] opacity-0 will-change-transform"
            style={{ color: config.colors.cream }}
          >
            {config.subtitle}
          </p>
        </div>
      </div>

      {/* Bottom-Left 3-Digit Monospace Loading Counter (`LOADING 000` -> `LOADING 100`) */}
      <span
        ref={counterRef}
        className="pointer-events-none fixed left-[2.2vw] bottom-[3vh] z-30 font-mono text-[9px] sm:text-[10px] font-bold uppercase tracking-[0.18em] tabular-nums"
        style={{ color: config.colors.cream }}
      >
        LOADING 000
      </span>
    </div>
  );
}
