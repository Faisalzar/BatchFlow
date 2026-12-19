'use client';

import { useEffect, useRef } from 'react';

interface Stop {
  p: number;
  v: number;
}

const POSTER_SRC = '/videos/hero-book-poster.webp';
const ATLAS_SRCS = [
  '/videos/book-atlas-0.webp',
  '/videos/book-atlas-1.webp',
  '/videos/book-atlas-2.webp',
  '/videos/book-atlas-3.webp',
];
const TOTAL_FRAMES = 144;
const TILE_W = 576;
const TILE_H = 440;
const BOOK_TILE_ASPECT = TILE_W / TILE_H;
const OPEN_BOOK_WIDTH_RATIO = 804 / 880; // ~0.9136 inside cropped atlas tile

const INTRO_START_FRAME = 121;
const INTRO_END_FRAME = 143;
const INTRO_DURATION_SEC = 1.42;

// Continuous scroll choreography over 144 extracted frames (0..143)
// Notice 114 -> 60 turns smoothly back around the spine instead of hitting the raw video's 120->121 cut;
// then p ∈ [0.77, 0.82] smoothly crossfades front cover 60 -> 121 before 121 -> 143 opens wide at bottom.
const FRAME_SEGMENTS: {
  p0: number;
  p1: number;
  f0: number;
  f1: number;
  crossfade?: boolean;
}[] = [
  { p0: 0.0, p1: 0.25, f0: 0, f1: 42 },
  { p0: 0.25, p1: 0.43, f0: 42, f1: 56 },
  { p0: 0.43, p1: 0.63, f0: 56, f1: 114 },
  { p0: 0.63, p1: 0.77, f0: 114, f1: 60 },
  { p0: 0.77, p1: 0.82, f0: 60, f1: 121, crossfade: true },
  { p0: 0.82, p1: 1.0, f0: 121, f1: 143 },
];

const STOPS_CENTER_X: Stop[] = [
  { p: 0.0, v: 0.0 },
  { p: 0.24, v: -0.23 },
  { p: 0.46, v: 0.24 },
  { p: 0.72, v: -0.22 },
  { p: 0.88, v: 0.04 },
  { p: 1.0, v: 0.0 },
];

const STOPS_CENTER_Y: Stop[] = [
  { p: 0.0, v: 0.745 },
  { p: 0.24, v: 0.53 },
  { p: 0.46, v: 0.51 },
  { p: 0.72, v: 0.51 },
  { p: 1.0, v: 0.58 },
];

const STOPS_SIZE_MULT: Stop[] = [
  { p: 0.0, v: 1.0 },
  { p: 0.24, v: 0.92 },
  { p: 0.46, v: 0.94 },
  { p: 0.74, v: 0.94 },
  { p: 1.0, v: 1.02 },
];

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function sampleStops(stops: Stop[], p: number): number {
  if (p <= stops[0].p) return stops[0].v;
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (p <= b.p) {
      const span = Math.max(1e-5, b.p - a.p);
      const raw = clamp((p - a.p) / span, 0, 1);
      const smooth = raw * raw * (3 - 2 * raw);
      return lerp(a.v, b.v, smooth);
    }
  }
  return stops[stops.length - 1].v;
}

function sampleFramePair(p: number): { fA: number; fB: number; mix: number; exact: number } {
  const cp = clamp(p, 0, 1);
  for (const seg of FRAME_SEGMENTS) {
    if (cp <= seg.p1 || seg.p1 === 1.0) {
      const t = clamp((cp - seg.p0) / Math.max(1e-5, seg.p1 - seg.p0), 0, 1);
      if (seg.crossfade) {
        return {
          fA: seg.f0,
          fB: seg.f1,
          mix: t * t * (3 - 2 * t),
          exact: seg.f0,
        };
      }
      const exact = lerp(seg.f0, seg.f1, t);
      const fLo = clamp(Math.floor(exact), 0, TOTAL_FRAMES - 1);
      const fHi = clamp(fLo + (seg.f1 >= seg.f0 ? 1 : -1), 0, TOTAL_FRAMES - 1);
      const rawFrac = exact >= fLo ? exact - fLo : fLo - exact;
      return {
        fA: fLo,
        fB: fHi,
        mix: clamp(rawFrac, 0, 1),
        exact,
      };
    }
  }
  return { fA: TOTAL_FRAMES - 1, fB: TOTAL_FRAMES - 1, mix: 0, exact: TOTAL_FRAMES - 1 };
}

const VERTEX_SHADER = `
  attribute vec2 aPos;
  varying vec2 vScreenUv;
  void main() {
    vScreenUv = aPos * 0.5 + 0.5;
    gl_Position = vec4(aPos, 0.0, 1.0);
  }
`;

const FRAGMENT_SHADER = `
  precision mediump float;

  varying vec2 vScreenUv;

  uniform sampler2D uAtlas0;
  uniform sampler2D uAtlas1;
  uniform sampler2D uAtlas2;
  uniform sampler2D uAtlas3;
  uniform sampler2D uPosterTex;
  uniform float uAtlasesReady;
  uniform float uFrameA;
  uniform float uFrameB;
  uniform float uFrameMix;
  uniform vec2 uViewSize;
  uniform vec4 uBookRect; // (centerX_norm, centerY_from_bottom_norm, quadW_norm, quadH_norm)
  uniform float uIsDark;
  uniform float uTime;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  vec3 sampleAtlasTile(float frameIdx, vec2 topDownUv) {
    if (frameIdx < -0.5) {
      return texture2D(uPosterTex, topDownUv).rgb;
    }
    float clampedIdx = clamp(floor(frameIdx + 0.5), 0.0, 143.0);
    float atlasIdx = floor(clampedIdx / 36.0);
    float localIdx = clampedIdx - atlasIdx * 36.0;
    float row = floor(localIdx / 6.0);
    float col = localIdx - row * 6.0;

    // Half-texel clamp inside each 576x440 tile so linear filtering never bleeds from neighbor tiles
    vec2 safeUv = clamp(topDownUv, vec2(0.0012, 0.0015), vec2(0.9988, 0.9985));
    vec2 atlasUv = vec2((col + safeUv.x) / 6.0, (row + safeUv.y) / 6.0);

    if (atlasIdx < 0.5) return texture2D(uAtlas0, atlasUv).rgb;
    if (atlasIdx < 1.5) return texture2D(uAtlas1, atlasUv).rgb;
    if (atlasIdx < 2.5) return texture2D(uAtlas2, atlasUv).rgb;
    return texture2D(uAtlas3, atlasUv).rgb;
  }

  vec4 keyBookSample(vec2 vidUv) {
    if (vidUv.x < 0.0 || vidUv.x > 1.0 || vidUv.y < 0.0 || vidUv.y > 1.0) {
      return vec4(0.0);
    }
    vec2 topDownUv = vec2(vidUv.x, 1.0 - vidUv.y);
    vec3 col;
    if (uAtlasesReady < 0.5) {
      col = texture2D(uPosterTex, topDownUv).rgb;
    } else if (uFrameMix <= 0.001) {
      col = sampleAtlasTile(uFrameA, topDownUv);
    } else {
      vec3 cA = sampleAtlasTile(uFrameA, topDownUv);
      vec3 cB = sampleAtlasTile(uFrameB, topDownUv);
      col = mix(cA, cB, clamp(uFrameMix, 0.0, 1.0));
    }

    float maxRB = max(col.r, col.b);
    float gExcess = col.g - maxRB;
    float gRatio = gExcess / max(col.g, 0.001);

    float bgScore = gRatio * 0.72 + gExcess * 0.85;
    float alpha = 1.0 - smoothstep(0.185, 0.315, bgScore);

    float spill = smoothstep(0.02, 0.24, gExcess);
    col.g = mix(col.g, min(col.g, maxRB * 1.02 + 0.015), spill * 0.88);
    col.r += spill * 0.03 * alpha;

    // Eliminate green studio-floor bounce tint on shadowed bottom paper edges
    float oliveBounce = max(0.0, col.g - col.r * 0.97);
    if (oliveBounce > 0.0 && alpha > 0.01) {
      float warmPaperLum = col.r * 0.955;
      col.g = mix(col.g, warmPaperLum, 0.92);
      col.r += oliveBounce * 0.18;
      col.b += oliveBounce * 0.14;
    }

    return vec4(col, alpha);
  }

  void main() {
    vec2 screen = vScreenUv;

    vec3 bgBase = uIsDark > 0.5
      ? vec3(0.055, 0.012, 0.027)   // #0E0307
      : vec3(0.922, 0.890, 0.886);  // #EBE3E2

    vec2 centered = screen * 2.0 - 1.0;
    float vignette = 1.0 - (uIsDark > 0.5 ? 0.34 : 0.06) * dot(centered, centered);
    vec3 backdrop = bgBase * vignette;

    vec2 deltaBook = (screen - uBookRect.xy) * vec2(uViewSize.x / max(uViewSize.y, 1.0), 1.0);
    float distBook = length(deltaBook);
    float bookHalo = exp(-distBook * distBook * 5.2);
    vec3 haloColor = uIsDark > 0.5 ? vec3(0.62, 0.08, 0.24) : vec3(0.75, 0.07, 0.24);
    backdrop += haloColor * bookHalo * (uIsDark > 0.5 ? 0.26 : 0.075);

    if (uIsDark > 0.5) {
      vec2 gridUv = screen * vec2(uViewSize.x / 180.0, uViewSize.y / 180.0);
      vec2 cellId = floor(gridUv);
      vec2 cellLocal = fract(gridUv) - 0.5;
      float seed = hash12(cellId);
      if (seed > 0.82) {
        vec2 starOff = vec2(hash12(cellId + 7.1), hash12(cellId + 19.3)) - 0.5;
        float dStar = length(cellLocal - starOff * 0.65);
        float twinkle = 0.55 + 0.45 * sin(uTime * (1.2 + seed * 2.0) + seed * 18.0);
        float starGlow = smoothstep(0.06, 0.0, dStar) * twinkle * 0.35;
        backdrop += vec3(1.0, 0.86, 0.88) * starGlow;
      }
    }

    vec2 vidUv = (screen - uBookRect.xy) / max(uBookRect.zw, vec2(0.0001)) + 0.5;

    vec2 shadowUv = vidUv - vec2(0.0, -0.026);
    vec4 shadowSample = keyBookSample(shadowUv);
    float shadowMask = shadowSample.a * (uIsDark > 0.5 ? 0.46 : 0.26);
    backdrop *= 1.0 - shadowMask * 0.68;

    vec4 book = keyBookSample(vidUv);
    vec3 bookCol = book.rgb;
    if (uIsDark < 0.5) {
      bookCol = mix(bookCol, bookCol * 1.03, 0.5);
    }

    vec3 outCol = mix(backdrop, bookCol, book.a);
    gl_FragColor = vec4(outCol, 1.0);
  }
`;

function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export function AscendBookCanvas({
  isDark,
  startOpen = true,
  onReady,
}: {
  isDark: boolean;
  startOpen?: boolean;
  onReady?: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const darkRef = useRef(isDark);
  darkRef.current = isDark;
  const startOpenRef = useRef(startOpen);
  startOpenRef.current = startOpen;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const gl = canvas.getContext('webgl', {
      alpha: false,
      antialias: true,
      powerPreference: 'high-performance',
      premultipliedAlpha: false,
    });
    if (!gl) {
      onReady?.();
      return;
    }

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    const program = gl.createProgram();
    if (!vs || !fs || !program) {
      onReady?.();
      return;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      onReady?.();
      return;
    }
    gl.useProgram(program);

    const quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );
    const aPosLoc = gl.getAttribLocation(program, 'aPos');
    gl.enableVertexAttribArray(aPosLoc);
    gl.vertexAttribPointer(aPosLoc, 2, gl.FLOAT, false, 0, 0);

    const createSeededTex = (unit: number) => {
      const tex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array([75, 139, 90, 255])
      );
      return tex;
    };

    const atlasTextures = ATLAS_SRCS.map((_, idx) => createSeededTex(idx));
    const posterTex = createSeededTex(4);

    gl.uniform1i(gl.getUniformLocation(program, 'uAtlas0'), 0);
    gl.uniform1i(gl.getUniformLocation(program, 'uAtlas1'), 1);
    gl.uniform1i(gl.getUniformLocation(program, 'uAtlas2'), 2);
    gl.uniform1i(gl.getUniformLocation(program, 'uAtlas3'), 3);
    gl.uniform1i(gl.getUniformLocation(program, 'uPosterTex'), 4);

    const uAtlasesReadyLoc = gl.getUniformLocation(program, 'uAtlasesReady');
    const uFrameALoc = gl.getUniformLocation(program, 'uFrameA');
    const uFrameBLoc = gl.getUniformLocation(program, 'uFrameB');
    const uFrameMixLoc = gl.getUniformLocation(program, 'uFrameMix');
    const uViewSizeLoc = gl.getUniformLocation(program, 'uViewSize');
    const uBookRectLoc = gl.getUniformLocation(program, 'uBookRect');
    const uIsDarkLoc = gl.getUniformLocation(program, 'uIsDark');
    const uTimeLoc = gl.getUniformLocation(program, 'uTime');

    let disposed = false;
    const atlasLoaded = [false, false, false, false];
    let allAtlasesReady = false;

    const loadTexImage = (src: string, unit: number, tex: WebGLTexture | null, onDone: () => void) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        if (disposed || !tex) return;
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        onDone();
      };
      img.src = src;
    };

    loadTexImage(POSTER_SRC, 4, posterTex, () => {
      // Poster uploaded immediately for crisp zero-delay fallback
    });

    ATLAS_SRCS.forEach((src, idx) => {
      loadTexImage(src, idx, atlasTextures[idx], () => {
        atlasLoaded[idx] = true;
        if (atlasLoaded.every(Boolean)) {
          allAtlasesReady = true;
        }
      });
    });

    let viewW = window.innerWidth || 1280;
    let viewH = Math.max(1, window.innerHeight || 720);
    let cachedMaxScroll = Math.max(
      1,
      (document.documentElement.scrollHeight || document.body.scrollHeight) - viewH
    );

    const refreshMaxScroll = () => {
      cachedMaxScroll = Math.max(
        1,
        (document.documentElement.scrollHeight || document.body.scrollHeight) - (viewH || 1)
      );
    };

    const updateCanvasSize = () => {
      viewW = window.innerWidth || 1280;
      viewH = Math.max(1, window.innerHeight || 720);
      const dpr = Math.min(window.devicePixelRatio || 1, viewW < 768 ? 1.5 : 1.75);
      canvas.width = Math.max(1, Math.floor(viewW * dpr));
      canvas.height = Math.max(1, Math.floor(viewH * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
      refreshMaxScroll();
    };
    updateCanvasSize();
    window.addEventListener('resize', updateCanvasSize, { passive: true });
    const ro = new ResizeObserver(() => refreshMaxScroll());
    ro.observe(document.documentElement);

    let pointerX = 0;
    let pointerY = 0;
    let smoothPX = 0;
    let smoothPY = 0;
    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      pointerX = clamp((e.clientX / Math.max(viewW, 1) - 0.5) * 2, -1, 1);
      pointerY = clamp((e.clientY / Math.max(viewH, 1) - 0.5) * 2, -1, 1);
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    let curP = clamp((window.scrollY || window.pageYOffset || 0) / cachedMaxScroll, 0, 1);
    let introStartedAt: number | null = null;
    let introCompleted = prefersReduced || curP > 0.01;
    let introUserCancelled = curP > 0.01;

    let curCenterX = 0.5 + sampleStops(STOPS_CENTER_X, curP);
    let curCenterYFromTop = sampleStops(STOPS_CENTER_Y, curP);
    let curSizeMult = sampleStops(STOPS_SIZE_MULT, curP);
    let prevSampleExact = 0;

    onReady?.();

    const startTime = performance.now();
    let prev = startTime;
    let rafId = 0;

    const renderFrame = (now: number) => {
      if (disposed) return;
      const dt = clamp((now - prev) / 1000, 0.001, 0.05);
      prev = now;
      const elapsed = (now - startTime) / 1000;

      const targetP = clamp((window.scrollY || window.pageYOffset || 0) / cachedMaxScroll, 0, 1);

      if (targetP > 0.012 && !introCompleted) {
        introCompleted = true;
        introUserCancelled = true;
      }

      if (prefersReduced) {
        curP = targetP;
      } else {
        curP += (targetP - curP) * (1 - Math.exp(-10.5 * dt));
      }

      let frameA = 0;
      let frameB = 0;
      let frameMix = 0;

      if (!introCompleted && !introUserCancelled && elapsed > 1.8 && introStartedAt === null) {
        introCompleted = true;
      }

      if (!introCompleted && !introUserCancelled && allAtlasesReady && startOpenRef.current) {
        if (introStartedAt === null) {
          introStartedAt = now;
        }
        const introElapsed = (now - introStartedAt) / 1000;
        const introProgress = clamp(introElapsed / INTRO_DURATION_SEC, 0, 1);
        const eased = 1 - Math.pow(1 - introProgress, 2.5);
        const exactIntro = lerp(INTRO_START_FRAME, INTRO_END_FRAME, eased);
        frameA = clamp(Math.floor(exactIntro), INTRO_START_FRAME, INTRO_END_FRAME);
        frameB = clamp(frameA + 1, INTRO_START_FRAME, INTRO_END_FRAME);
        frameMix = clamp(exactIntro - frameA, 0, 1);

        // Smooth final micro-settle from 143 -> 0 (tile 0) cleanly with zero flash
        if (introProgress > 0.82) {
          frameA = INTRO_END_FRAME;
          frameB = 0;
          frameMix = clamp((introProgress - 0.82) / 0.18, 0, 1);
        }
        if (introProgress >= 1) {
          introCompleted = true;
          frameA = 0;
          frameB = 0;
          frameMix = 0;
        }
      } else if (!introCompleted && !startOpenRef.current && allAtlasesReady) {
        // Hold first opening cover frame behind splash screen until splash curtain clears
        frameA = INTRO_START_FRAME;
        frameB = INTRO_START_FRAME;
        frameMix = 0;
      } else {
        const pair = sampleFramePair(curP);
        frameA = pair.fA;
        frameB = pair.fB;

        // Sharp crisp resting frame when paused; silky interpolated frame blend while actively scrolling
        const frameRateSpeed = Math.abs(pair.exact - prevSampleExact) / dt;
        prevSampleExact = pair.exact;
        const isCrossfadeSeam = pair.fA === 60 && pair.fB === 121;
        if (isCrossfadeSeam) {
          frameMix = pair.mix;
        } else {
          const blendStrength = clamp(frameRateSpeed / 5.0, 0, 1);
          frameMix = pair.mix * blendStrength;
        }
      }

      const isMobile = viewW < 768;
      const damp = prefersReduced ? 1 : 1 - Math.exp(-8.5 * dt);
      const pDamp = 1 - Math.exp(-9.0 * dt);
      smoothPX += (pointerX - smoothPX) * pDamp;
      smoothPY += (pointerY - smoothPY) * pDamp;

      const xEdgeFactor = isMobile ? 0.32 : 1.0;
      const targetCenterX = 0.5 + sampleStops(STOPS_CENTER_X, curP) * xEdgeFactor;
      const targetCenterYFromTop =
        sampleStops(STOPS_CENTER_Y, curP) + (isMobile && curP < 0.12 ? 0.035 : 0.0);
      const targetMult = sampleStops(STOPS_SIZE_MULT, curP);

      curCenterX = lerp(curCenterX, targetCenterX, damp);
      curCenterYFromTop = lerp(curCenterYFromTop, targetCenterYFromTop, damp);
      curSizeMult = lerp(curSizeMult, targetMult, damp);

      const desiredOpenBookPx = isMobile
        ? Math.min(viewW * 0.94, viewH * 0.44)
        : Math.min(viewW * 0.62, viewH * 0.84);
      const quadW_px = (desiredOpenBookPx / OPEN_BOOK_WIDTH_RATIO) * curSizeMult;
      const quadH_px = quadW_px / BOOK_TILE_ASPECT;

      const bobY = prefersReduced ? 0 : Math.sin(elapsed * 1.35) * 4.5;
      const centerX_norm = curCenterX + (smoothPX * 14) / Math.max(viewW, 1);
      const centerY_fromBottom_norm =
        1.0 - curCenterYFromTop - (smoothPY * 10 + bobY) / Math.max(viewH, 1);

      gl.uniform1f(uAtlasesReadyLoc, allAtlasesReady ? 1.0 : 0.0);
      gl.uniform1f(uFrameALoc, frameA);
      gl.uniform1f(uFrameBLoc, frameB);
      gl.uniform1f(uFrameMixLoc, frameMix);
      gl.uniform2f(uViewSizeLoc, viewW, viewH);
      gl.uniform4f(
        uBookRectLoc,
        centerX_norm,
        centerY_fromBottom_norm,
        quadW_px / Math.max(viewW, 1),
        quadH_px / Math.max(viewH, 1)
      );
      gl.uniform1f(uIsDarkLoc, darkRef.current ? 1.0 : 0.0);
      gl.uniform1f(uTimeLoc, elapsed);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      disposed = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('resize', updateCanvasSize);
      window.removeEventListener('pointermove', handlePointerMove);
      atlasTextures.forEach((tex) => gl.deleteTexture(tex));
      gl.deleteTexture(posterTex);
      gl.deleteBuffer(quadBuf);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteProgram(program);
    };
  }, [onReady]);

  return <canvas ref={canvasRef} className="ascend-book-canvas" aria-hidden="true" />;
}
