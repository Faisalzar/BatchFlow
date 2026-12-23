'use client';

import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { PRELOADER_CONFIG, type PreloaderConfig } from '@/components/home/preloader.config';

let homePreloaderPlayedInSession = false;

// Fallback character X offsets (SVG viewBox 1040x280) before Anton font metrics resolve
const FALLBACK_CHAR_POS = [62, 162, 260, 352, 452, 552, 646, 738, 840];

// SVG letter box constants shared across outline, collage mask, solid fill, and zoom-through cutout
const SVG_VB_W = 1040;
const SVG_VB_H = 280;
const GLYPH_Y = 228;
const GLYPH_FONT_SIZE = 240;
const GLYPH_TRANSFORM = 'translate(0, -18) scale(1, 1.12)';
const GLYPH_FONT_FAMILY = 'var(--font-anton), Anton, Impact, sans-serif';

interface SolidAnchor {
  // Coordinates in the 1040x280 SVG viewBox (pre-glyph-transform? No: post-transform viewBox coordinates)
  x: number;
  y: number;
  radius: number;
}

/**
 * Sample-accurate inscribed circle finder inside a letter's rendered solid stroke using an offscreen canvas.
 * Guarantees the zoom camera destination lands strictly inside solid ink (never in a counter hole or gap)
 * and returns the guaranteed clear radius so we can dynamically compute a viewport-covering final scale.
 */
function findMaxInscribedSolidPoint(
  letter: string,
  x: number,
  width: number,
  fontFamily: string
): SolidAnchor {
  const fallback: SolidAnchor = {
    x: x + width * 0.22,
    y: 148,
    radius: Math.max(10, width * 0.12),
  };

  if (typeof document === 'undefined') return fallback;

  const canvas = document.createElement('canvas');
  canvas.width = SVG_VB_W;
  canvas.height = SVG_VB_H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return fallback;

  ctx.clearRect(0, 0, SVG_VB_W, SVG_VB_H);
  ctx.save();
  ctx.translate(0, -18);
  ctx.scale(1, 1.12);
  ctx.fillStyle = '#000000';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `${GLYPH_FONT_SIZE}px ${fontFamily}`;
  ctx.fillText(letter, x, GLYPH_Y);
  ctx.restore();

  const x0 = Math.max(0, Math.floor(x - 4));
  const x1 = Math.min(SVG_VB_W - 1, Math.ceil(x + width + 4));
  const y0 = 10;
  const y1 = SVG_VB_H - 10;
  const bw = x1 - x0 + 1;
  const bh = y1 - y0 + 1;
  if (bw <= 4 || bh <= 4) return fallback;

  const imgData = ctx.getImageData(x0, y0, bw, bh).data;
  const isSolid = new Uint8Array(bw * bh);
  let solidCount = 0;
  for (let i = 0; i < bw * bh; i += 1) {
    if (imgData[i * 4 + 3] > 200) {
      isSolid[i] = 1;
      solidCount += 1;
    }
  }
  if (solidCount < 20) return fallback;

  // Coarse grid search + local refinement for exact maximum inscribed radius inside solid ink
  let bestX = 0;
  let bestY = 0;
  let bestR2 = -1;

  const distSqToOutside = (cx: number, cy: number, maxSearchR: number): number => {
    let minD2 = maxSearchR * maxSearchR;
    for (let dy = -maxSearchR; dy <= maxSearchR; dy += 1) {
      const ny = cy + dy;
      const dy2 = dy * dy;
      if (dy2 >= minD2) continue;
      for (let dx = -maxSearchR; dx <= maxSearchR; dx += 1) {
        const d2 = dx * dx + dy2;
        if (d2 >= minD2) continue;
        const nx = cx + dx;
        if (nx < 0 || nx >= bw || ny < 0 || ny >= bh || isSolid[ny * bw + nx] === 0) {
          minD2 = d2;
        }
      }
    }
    return minD2;
  };

  for (let py = 2; py < bh - 2; py += 4) {
    for (let px = 2; px < bw - 2; px += 4) {
      if (isSolid[py * bw + px] === 0) continue;
      const d2 = distSqToOutside(px, py, 36);
      if (d2 > bestR2) {
        bestR2 = d2;
        bestX = px;
        bestY = py;
      }
    }
  }

  // Refine at 1px resolution around winning coarse point
  const rx0 = Math.max(1, bestX - 4);
  const rx1 = Math.min(bw - 2, bestX + 4);
  const ry0 = Math.max(1, bestY - 4);
  const ry1 = Math.min(bh - 2, bestY + 4);
  for (let py = ry0; py <= ry1; py += 1) {
    for (let px = rx0; px <= rx1; px += 1) {
      if (isSolid[py * bw + px] === 0) continue;
      const d2 = distSqToOutside(px, py, 38);
      if (d2 > bestR2) {
        bestR2 = d2;
        bestX = px;
        bestY = py;
      }
    }
  }

  const radius = Math.sqrt(Math.max(1, bestR2));
  if (radius < 4) return fallback;

  return {
    x: x0 + bestX,
    y: y0 + bestY,
    radius,
  };
}

// Waypoint exponential/log-space camera scale interpolation matching cinematic zoom-through progression:
// 0%->1, 15%->1.08, 30%->1.3, 45%->2, 60%->4, 75%->8, 90%->16, 100%->finalScale
const ZOOM_STOPS: Array<{ t: number; scale: number }> = [
  { t: 0.0, scale: 1.0 },
  { t: 0.15, scale: 1.08 },
  { t: 0.3, scale: 1.3 },
  { t: 0.45, scale: 2.0 },
  { t: 0.6, scale: 4.0 },
  { t: 0.75, scale: 8.0 },
  { t: 0.9, scale: 16.0 },
];

function evaluateZoomScale(progress: number, finalScale: number): number {
  const p = Math.max(0, Math.min(1, progress));
  const targetFinal = Math.max(24, finalScale);
  const stops = [...ZOOM_STOPS, { t: 1.0, scale: targetFinal }];

  for (let i = 0; i < stops.length - 1; i += 1) {
    const a = stops[i];
    const b = stops[i + 1];
    if (p >= a.t && p <= b.t) {
      const local = (p - a.t) / (b.t - a.t);
      // Log-linear interpolation produces smooth, accelerating optical dolly motion with no kinks
      return Math.exp(Math.log(a.scale) * (1 - local) + Math.log(b.scale) * local);
    }
  }
  return targetFinal;
}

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
 * 5.43s–5.83s : Brief 400ms final brand hold at LOADING 100
 * 5.83s–7.45s : Zoom-through-text ending: fade subtitle/counter -> melt cream fill into live homepage
 *               inverse SVG mask -> dynamically anchored camera zoom through a solid stroke of central H/F
 *               until the live website fills all four viewport edges seamlessly.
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
  const wordStageRef = useRef<HTMLDivElement | null>(null);
  const wordScaleWrapRef = useRef<HTMLDivElement | null>(null);
  const wordSvgRef = useRef<SVGSVGElement | null>(null);
  const measureTextRef = useRef<SVGTextElement | null>(null);
  const subtitleRef = useRef<HTMLParagraphElement | null>(null);
  const counterRef = useRef<HTMLSpanElement | null>(null);

  // Inverse SVG mask refs used exclusively during the Zoom-Through-Text ending
  const zoomMaskSvgRef = useRef<SVGSVGElement | null>(null);
  const zoomMaskRef = useRef<SVGMaskElement | null>(null);
  const zoomMaskBgRectRef = useRef<SVGRectElement | null>(null);
  const zoomMaskWhiteRectRef = useRef<SVGRectElement | null>(null);
  const zoomHoleGroupRef = useRef<SVGGElement | null>(null);
  const zoomCreamGroupRef = useRef<SVGGElement | null>(null);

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

  // Preload & decode all sheets + wait for Anton webfont cleanly (never block longer than 1.25s if slow)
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

  // Measure individual Anton glyph coordinates so outline, independent image mask, cream fill, and zoom cutout align to 0px
  useLayoutEffect(() => {
    if (!assetsReady) return;
    const el = measureTextRef.current;
    if (!el || typeof el.getStartPositionOfChar !== 'function') {
      setFontsMeasured(true);
      return;
    }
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

  // Master GSAP Timeline controlling Phases 1 -> 8 + Zoom-Through-Text Ending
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

      // Counter progression reaches 100 at 5.43s, holding 400ms with the complete brand composition
      const counterProxy = { val: 0 };
      master.to(
        counterProxy,
        {
          val: 100,
          duration: config.counterFinishSec,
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

      // =========================================================================
      // NEW ENDING TRANSITION: ZOOM THROUGH TEXT (Replaces upward slide entirely)
      // =========================================================================

      // STEP 2 (5.83s–6.08s): Fade out subtitle & LOADING 100 counter while keeping brand centered
      if (subtitleRef.current) {
        master.to(
          subtitleRef.current,
          { opacity: 0, duration: config.hudFadeDurationSec, ease: 'power2.out' },
          config.exitStartSec
        );
      }
      if (counterRef.current) {
        master.to(
          counterRef.current,
          { opacity: 0, duration: config.hudFadeDurationSec, ease: 'power2.out' },
          config.exitStartSec
        );
      }
      // Very subtle initial forward drift before mask swap locks geometry at maskRevealStartSec
      if (wordScaleWrapRef.current) {
        master.to(
          wordScaleWrapRef.current,
          {
            scale: 0.96,
            duration: config.maskRevealStartSec - config.exitStartSec,
            ease: 'power1.in',
          },
          config.exitStartSec
        );
      }

      // Shared runtime geometry populated seamlessly right as Step 3 switches to the inverse SVG mask
      const zoomGeom = {
        vw: 1280,
        vh: 800,
        s0: 0.7,
        tx0: 0,
        ty0: 0,
        anchorX: 640,
        anchorY: 400,
        finalScale: 64,
      };

      const applyZoomTransform = (scaleMult: number, progress: number) => {
        const currentScale = zoomGeom.s0 * scaleMult;
        // Gently ease the chosen solid stroke anchor toward exact viewport center during the zoom
        const panProgress = Math.min(1, progress * 1.45);
        const easedPan = 1 - Math.pow(1 - panProgress, 2.2);
        const targetScreenX = zoomGeom.anchorX + (zoomGeom.vw / 2 - zoomGeom.anchorX) * easedPan;
        const targetScreenY = zoomGeom.anchorY + (zoomGeom.vh / 2 - zoomGeom.anchorY) * easedPan;
        // Anchor local SVG coordinate so it maps to (targetScreenX, targetScreenY)
        const localX = (zoomGeom.anchorX - zoomGeom.tx0) / zoomGeom.s0;
        const localY = (zoomGeom.anchorY - zoomGeom.ty0) / zoomGeom.s0;
        const tx = targetScreenX - localX * currentScale;
        const ty = targetScreenY - localY * currentScale;
        const transformStr = `translate(${tx.toFixed(3)}, ${ty.toFixed(3)}) scale(${currentScale.toFixed(5)})`;

        zoomHoleGroupRef.current?.setAttribute('transform', transformStr);
        zoomCreamGroupRef.current?.setAttribute('transform', transformStr);
      };

      // STEP 3 (5.96s): Seamless 0px swap from solid crimson bg + word SVG -> inverse live homepage mask SVG
      master.call(
        () => {
          const svgEl = zoomMaskSvgRef.current;
          const maskEl = zoomMaskRef.current;
          const wordSvgEl = wordSvgRef.current;
          const bgRect = zoomMaskBgRectRef.current;
          const whiteRect = zoomMaskWhiteRectRef.current;
          if (!svgEl || !maskEl || !wordSvgEl || !bgRect || !whiteRect) return;

          const rootRect = root.getBoundingClientRect();
          const vw = Math.max(1, rootRect.width || window.innerWidth);
          const vh = Math.max(1, rootRect.height || window.innerHeight);

          const wordRect = wordSvgEl.getBoundingClientRect();
          const s0 = Math.min(wordRect.width / SVG_VB_W, wordRect.height / SVG_VB_H);
          const tx0 = wordRect.left - rootRect.left + (wordRect.width - SVG_VB_W * s0) / 2;
          const ty0 = wordRect.top - rootRect.top + (wordRect.height - SVG_VB_H * s0) / 2;

          // Match SVG mask dimensions to exact viewport CSS pixels (zero aspect mismatch on any device)
          svgEl.setAttribute('viewBox', `0 0 ${vw} ${vh}`);
          maskEl.setAttribute('x', '0');
          maskEl.setAttribute('y', '0');
          maskEl.setAttribute('width', String(vw));
          maskEl.setAttribute('height', String(vh));
          bgRect.setAttribute('x', '0');
          bgRect.setAttribute('y', '0');
          bgRect.setAttribute('width', String(vw));
          bgRect.setAttribute('height', String(vh));
          whiteRect.setAttribute('x', '0');
          whiteRect.setAttribute('y', '0');
          whiteRect.setAttribute('width', String(vw));
          whiteRect.setAttribute('height', String(vh));

          // Resolve exact loaded Anton font family string for canvas pixel inspection
          const computedFont =
            measureTextRef.current
              ? getComputedStyle(measureTextRef.current).fontFamily
              : GLYPH_FONT_FAMILY;

          // Pick central H (index 4) or fallback to F (index 5) if brand name length differs
          const targetIdx = Math.min(
            Math.max(0, config.zoomTargetLetterIndex),
            Math.max(0, letterCount - 1)
          );
          const targetLetter = letters[targetIdx] ?? 'H';
          const targetX = charX[targetIdx] ?? 452;
          const targetW = charWidths[targetIdx] ?? 112;

          const solidAnchor = findMaxInscribedSolidPoint(
            targetLetter,
            targetX,
            targetW,
            computedFont || 'Anton, Impact, sans-serif'
          );

          const anchorScreenX = tx0 + solidAnchor.x * s0;
          const anchorScreenY = ty0 + solidAnchor.y * s0;

          // Dynamic scale guaranteeing the inscribed solid disk inside H covers every viewport corner
          const maxCornerDist = Math.max(
            Math.hypot(vw / 2, vh / 2),
            Math.hypot(anchorScreenX, anchorScreenY),
            Math.hypot(vw - anchorScreenX, anchorScreenY),
            Math.hypot(anchorScreenX, vh - anchorScreenY),
            Math.hypot(vw - anchorScreenX, vh - anchorScreenY)
          );
          const minWorldRadius = Math.max(4, solidAnchor.radius);
          const finalScale = Math.max(28, Math.ceil((maxCornerDist / (minWorldRadius * s0)) * 1.24));

          zoomGeom.vw = vw;
          zoomGeom.vh = vh;
          zoomGeom.s0 = s0;
          zoomGeom.tx0 = tx0;
          zoomGeom.ty0 = ty0;
          zoomGeom.anchorX = anchorScreenX;
          zoomGeom.anchorY = anchorScreenY;
          zoomGeom.finalScale = finalScale;

          applyZoomTransform(1.0, 0);

          // Atomic 0px visual handoff: hide old solid bg/word SVG (keeping subtitle container visible to finish fade)
          if (bgDimCurtainRef.current) bgDimCurtainRef.current.style.visibility = 'hidden';
          if (flipStageRef.current) flipStageRef.current.style.visibility = 'hidden';
          if (wordScaleWrapRef.current) wordScaleWrapRef.current.style.visibility = 'hidden';
          svgEl.style.opacity = '1';
        },
        [],
        config.maskRevealStartSec
      );

      // Melt solid cream letters into transparent windows revealing the live homepage inside BATCHFLOW
      if (zoomCreamGroupRef.current) {
        master.to(
          zoomCreamGroupRef.current,
          {
            opacity: 0,
            duration: config.maskRevealDurationSec,
            ease: 'power2.inOut',
          },
          config.maskRevealStartSec
        );
      }

      // STEP 4 (6.00s–7.45s): Cinematic camera zoom straight through the solid stroke of H
      const zoomProxy = { progress: 0 };
      master.to(
        zoomProxy,
        {
          progress: 1,
          duration: config.exitDurationSec,
          ease: 'none',
          onUpdate: () => {
            const scaleMult = evaluateZoomScale(zoomProxy.progress, zoomGeom.finalScale);
            applyZoomTransform(scaleMult, zoomProxy.progress);
          },
        },
        config.zoomStartSec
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
    >
      {/* Solid Crimson Backdrop Exposed as Full-Screen Flips Retreat (hidden atomically at Step 3 handoff) */}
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
      <div
        ref={wordStageRef}
        className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center px-4"
      >
        <div
          ref={wordScaleWrapRef}
          className="w-[88vw] sm:w-[74vw] lg:w-[59vw] max-w-[1100px] -mt-[4vh] will-change-transform origin-center"
        >
          <svg
            ref={wordSvgRef}
            viewBox={`0 0 ${SVG_VB_W} ${SVG_VB_H}`}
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
                    y={GLYPH_Y}
                    textAnchor="start"
                    fontSize={GLYPH_FONT_SIZE}
                    transform={GLYPH_TRANSFORM}
                    style={{ fontFamily: GLYPH_FONT_FAMILY }}
                  >
                    {ch}
                  </text>
                </clipPath>
              ))}
            </defs>

            {/* Hidden master word element used strictly for exact glyph kerning X coordinates */}
            <text
              ref={measureTextRef}
              x={SVG_VB_W / 2}
              y={GLYPH_Y}
              textAnchor="middle"
              fontSize={GLYPH_FONT_SIZE}
              opacity={0}
              transform={GLYPH_TRANSFORM}
              style={{ fontFamily: GLYPH_FONT_FAMILY }}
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
                    height={SVG_VB_H}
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
                y={GLYPH_Y}
                textAnchor="start"
                fontSize={GLYPH_FONT_SIZE}
                fill={config.colors.cream}
                opacity={0}
                transform={GLYPH_TRANSFORM}
                style={{ fontFamily: GLYPH_FONT_FAMILY }}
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
                y={GLYPH_Y}
                textAnchor="start"
                fontSize={GLYPH_FONT_SIZE}
                fill="transparent"
                stroke={config.colors.cream}
                strokeWidth="1.45"
                opacity={0}
                transform={GLYPH_TRANSFORM}
                style={{ fontFamily: GLYPH_FONT_FAMILY }}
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

      {/*
        STEPS 3–5: Full-Viewport Inverse SVG Mask Layer (Zoom-Through-Text Ending)
        - Background rect stays completely stationary at 100vw × 100dvh in crimson.
        - Inside the mask, the exact BATCHFLOW letters punch transparent windows revealing the live homepage.
        - A matching cream typography group sits in the exact same transform space and melts to opacity 0
          while the camera accelerates straight through the solid stroke of the central H.
      */}
      <svg
        ref={zoomMaskSvgRef}
        aria-hidden="true"
        viewBox="0 0 1280 800"
        preserveAspectRatio="none"
        className="pointer-events-none fixed inset-0 z-[25] h-[100dvh] w-screen opacity-0 block"
      >
        <defs>
          <mask
            ref={zoomMaskRef}
            id={`bf-zoom-hole-${uid}`}
            maskUnits="userSpaceOnUse"
            x="0"
            y="0"
            width="1280"
            height="800"
          >
            <rect ref={zoomMaskWhiteRectRef} x="0" y="0" width="1280" height="800" fill="white" />
            <g ref={zoomHoleGroupRef}>
              {letters.map((ch, i) => (
                <text
                  key={`zoom-hole-char-${i}`}
                  x={charX[i]}
                  y={GLYPH_Y}
                  textAnchor="start"
                  fontSize={GLYPH_FONT_SIZE}
                  fill="black"
                  transform={GLYPH_TRANSFORM}
                  style={{ fontFamily: GLYPH_FONT_FAMILY }}
                >
                  {ch}
                </text>
              ))}
            </g>
          </mask>
        </defs>

        {/* Stationary full-screen crimson background with punched-out live homepage window */}
        <rect
          ref={zoomMaskBgRectRef}
          x="0"
          y="0"
          width="1280"
          height="800"
          fill={config.colors.crimson}
          mask={`url(#bf-zoom-hole-${uid})`}
        />

        {/* Matching cream letters that dissolve smoothly into the transparent window */}
        <g ref={zoomCreamGroupRef} opacity="1">
          {letters.map((ch, i) => (
            <text
              key={`zoom-cream-char-${i}`}
              x={charX[i]}
              y={GLYPH_Y}
              textAnchor="start"
              fontSize={GLYPH_FONT_SIZE}
              fill={config.colors.cream}
              transform={GLYPH_TRANSFORM}
              style={{ fontFamily: GLYPH_FONT_FAMILY }}
            >
              {ch}
            </text>
          ))}
        </g>
      </svg>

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
