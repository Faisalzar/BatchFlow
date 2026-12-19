'use client';

import { useEffect, useRef } from 'react';

interface Stop {
  p: number;
  v: number;
}

const BOOK_VIDEO_SRC = '/videos/hero-book.mp4';
const BOOK_POSTER_SRC = '/videos/hero-book-poster.jpg';
const VIDEO_DURATION = 10.0;
const INTRO_START_TIME = 8.45;
const INTRO_END_TIME = 9.96;
const INTRO_DURATION_SEC = 1.48;
const VIDEO_ASPECT = 1280 / 720;

// Timeline inside hero-book.mp4 (0s -> 10s):
//   0.00s - 3.35s : Wide-open BatchFlow coaching ledger spread with natural page turn
//   3.35s - 4.25s : Hardcover book smoothly closes onto embossed BatchFlow front cover
//   4.25s - 8.35s : Continuous 360° turntable rotation showing Front -> Spine -> Back -> Front
//   8.35s - 9.96s : Book swings back wide open onto crisp ledger spread at page end
const STOPS_VIDEO_TIME: Stop[] = [
  { p: 0.0, v: 0.0 },
  { p: 0.24, v: 3.3 },
  { p: 0.44, v: 4.25 },
  { p: 0.78, v: 8.35 },
  { p: 1.0, v: 9.96 },
];

// Normalized viewport center X offset (-0.5..+0.5 of viewW; scaled cleanly on mobile)
const STOPS_CENTER_X: Stop[] = [
  { p: 0.0, v: 0.0 },
  { p: 0.24, v: -0.23 },
  { p: 0.46, v: 0.24 },
  { p: 0.72, v: -0.22 },
  { p: 0.88, v: 0.04 },
  { p: 1.0, v: 0.0 },
];

// Normalized viewport center Y (0 = top, 1 = bottom)
const STOPS_CENTER_Y: Stop[] = [
  { p: 0.0, v: 0.77 },
  { p: 0.24, v: 0.54 },
  { p: 0.46, v: 0.52 },
  { p: 0.72, v: 0.52 },
  { p: 1.0, v: 0.6 },
];

// Visible open/closed book width factor relative to viewport dimensions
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

  uniform sampler2D uVideoTex;
  uniform sampler2D uPosterTex;
  uniform float uPosterMix;
  uniform float uUseVideo;
  uniform vec2 uViewSize;
  uniform vec4 uBookRect; // (centerX_norm, centerY_from_bottom_norm, quadW_norm, quadH_norm)
  uniform float uIsDark;
  uniform float uTime;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  vec4 keyBookSample(vec2 vidUv) {
    if (vidUv.x < 0.0 || vidUv.x > 1.0 || vidUv.y < 0.0 || vidUv.y > 1.0) {
      return vec4(0.0);
    }
    // WebGL Y=0 is bottom; images/videos draw top-down -> flip Y cleanly
    vec2 texUv = vec2(vidUv.x, 1.0 - vidUv.y);
    vec3 posterCol = texture2D(uPosterTex, texUv).rgb;
    vec3 vidCol = uUseVideo > 0.5 ? texture2D(uVideoTex, texUv).rgb : posterCol;
    vec3 col = mix(vidCol, posterCol, clamp(uPosterMix, 0.0, 1.0));

    float maxRB = max(col.r, col.b);
    float gExcess = col.g - maxRB;
    float gRatio = gExcess / max(col.g, 0.001);

    // Tuned chroma threshold: removes studio green & AA halo cleanly while keeping leather/cream solid
    float bgScore = gRatio * 0.72 + gExcess * 0.85;
    float alpha = 1.0 - smoothstep(0.185, 0.315, bgScore);

    // Subtle green-spill suppression on outer 1px anti-aliased fringe
    float spill = smoothstep(0.02, 0.24, gExcess);
    col.g = mix(col.g, min(col.g, maxRB * 1.02 + 0.015), spill * 0.88);
    col.r += spill * 0.03 * alpha;

    // Eliminate olive studio-floor bounce tint on shadowed curved page edges without touching warm cream/leather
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

    // 1. Ruby Editorial Background + Subtle Ambient Bloom
    vec3 bgBase = uIsDark > 0.5
      ? vec3(0.055, 0.012, 0.027)   // #0E0307
      : vec3(0.922, 0.890, 0.886);  // #EBE3E2

    vec2 centered = screen * 2.0 - 1.0;
    float vignette = 1.0 - (uIsDark > 0.5 ? 0.34 : 0.06) * dot(centered, centered);
    vec3 backdrop = bgBase * vignette;

    // Ambient ruby halo tracks behind the floating book
    vec2 deltaBook = (screen - uBookRect.xy) * vec2(uViewSize.x / max(uViewSize.y, 1.0), 1.0);
    float distBook = length(deltaBook);
    float bookHalo = exp(-distBook * distBook * 5.2);
    vec3 haloColor = uIsDark > 0.5 ? vec3(0.62, 0.08, 0.24) : vec3(0.75, 0.07, 0.24);
    backdrop += haloColor * bookHalo * (uIsDark > 0.5 ? 0.26 : 0.075);

    // Subtle twinkling warm motes in dark mode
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

    // 2. Book Video UV Mapping
    vec2 vidUv = (screen - uBookRect.xy) / max(uBookRect.zw, vec2(0.0001)) + 0.5;

    // Soft grounded shadow / depth separation directly beneath the book
    vec2 shadowUv = vidUv - vec2(0.0, -0.026);
    vec4 shadowSample = keyBookSample(shadowUv);
    float shadowMask = shadowSample.a * (uIsDark > 0.5 ? 0.46 : 0.26);
    backdrop *= 1.0 - shadowMask * 0.68;

    // Crisp keyed real book foreground
    vec4 book = keyBookSample(vidUv);

    // Gentle contrast harmonization in dark mode so highlights glow richly without clipping
    vec3 bookCol = book.rgb;
    if (uIsDark < 0.5) {
      // Keep light-mode contrast natural and bright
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

    const createTex = (unit: number) => {
      const tex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      // Seed 1x1 transparent-green pixel so WebGL never logs texture-incomplete warnings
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

    const posterTex = createTex(0);
    const videoTex = createTex(1);

    const uVideoTexLoc = gl.getUniformLocation(program, 'uVideoTex');
    const uPosterTexLoc = gl.getUniformLocation(program, 'uPosterTex');
    const uPosterMixLoc = gl.getUniformLocation(program, 'uPosterMix');
    const uUseVideoLoc = gl.getUniformLocation(program, 'uUseVideo');
    const uViewSizeLoc = gl.getUniformLocation(program, 'uViewSize');
    const uBookRectLoc = gl.getUniformLocation(program, 'uBookRect');
    const uIsDarkLoc = gl.getUniformLocation(program, 'uIsDark');
    const uTimeLoc = gl.getUniformLocation(program, 'uTime');

    gl.uniform1i(uPosterTexLoc, 0);
    gl.uniform1i(uVideoTexLoc, 1);

    let disposed = false;
    let posterReady = false;
    let videoFrameAvailable = false;
    let lastUploadedVideoTime = -1;

    // Immediate crisp poster frame before the MP4 buffers
    const posterImg = new Image();
    posterImg.decoding = 'async';
    posterImg.onload = () => {
      if (disposed) return;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, posterTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, posterImg);
      posterReady = true;
    };
    posterImg.src = BOOK_POSTER_SRC;

    // Hidden HTML5 video for GPU chroma-key scrubbing
    const video = document.createElement('video');
    video.src = BOOK_VIDEO_SRC;
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.crossOrigin = 'anonymous';
    video.load();

    let desiredVideoTime = prefersReduced ? 0 : INTRO_START_TIME;
    let introStartedAt: number | null = null;
    let introCompleted = prefersReduced;
    let introUserCancelled = false;

    const pushVideoFrameIfReady = () => {
      if (disposed || video.readyState < 2) return;
      const vt = video.currentTime;
      if (Math.abs(vt - lastUploadedVideoTime) > 0.002 || !videoFrameAvailable) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, videoTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
        lastUploadedVideoTime = vt;
        videoFrameAvailable = true;
      }
    };

    const handleLoadedData = () => {
      if (disposed) return;
      if (!prefersReduced) {
        try {
          video.currentTime = INTRO_START_TIME;
        } catch {
          // Ignore initial seek race
        }
      }
      pushVideoFrameIfReady();
    };

    const handleSeeked = () => {
      pushVideoFrameIfReady();
      // If target drifted while previous seek was decoding, chase cleanly right away
      if (!disposed && video.readyState >= 2 && Math.abs(video.currentTime - desiredVideoTime) > 0.025) {
        try {
          video.currentTime = clamp(desiredVideoTime, 0, VIDEO_DURATION - 0.02);
        } catch {
          // Ignore
        }
      }
    };

    video.addEventListener('loadeddata', handleLoadedData);
    video.addEventListener('seeked', handleSeeked);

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
    if (curP > 0.01) {
      introCompleted = true;
      introUserCancelled = true;
    }

    let curCenterX = 0.5 + sampleStops(STOPS_CENTER_X, curP);
    let curCenterYFromTop = sampleStops(STOPS_CENTER_Y, curP);
    let curSizeMult = sampleStops(STOPS_SIZE_MULT, curP);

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
        curP += (targetP - curP) * (1 - Math.exp(-9.5 * dt));
      }

      // Compute desired video timestamp & seamless intro-open-to-scroll settle blend
      let posterMix = 0.0;
      let targetTime = sampleStops(STOPS_VIDEO_TIME, curP);

      if (!introCompleted && !introUserCancelled && startOpenRef.current && video.readyState >= 2) {
        if (introStartedAt === null) {
          introStartedAt = now;
        }
        const introElapsed = (now - introStartedAt) / 1000;
        const introProgress = clamp(introElapsed / INTRO_DURATION_SEC, 0, 1);
        const eased = 1 - Math.pow(1 - introProgress, 2.6);
        targetTime = lerp(INTRO_START_TIME, INTRO_END_TIME, eased);

        // Gently blend into clean open frame 0 during final 22% of opening so scroll start has zero jump
        if (introProgress > 0.78 && posterReady) {
          posterMix = clamp((introProgress - 0.78) / 0.22, 0, 1);
        }
        if (introProgress >= 1) {
          introCompleted = true;
          targetTime = 0.0;
          if (posterReady) posterMix = 1.0;
        }
      } else if (!introCompleted && !startOpenRef.current) {
        // Hold crisp closed-to-opening start behind splash screen until splash lifts
        targetTime = INTRO_START_TIME;
      }

      // While seeking back from 9.96s -> 0.0s right after intro ends, hold poster frame 0 cleanly
      if (introCompleted && !introUserCancelled && curP < 0.03 && video.currentTime > 5.0 && posterReady) {
        posterMix = 1.0;
      }

      desiredVideoTime = clamp(targetTime, 0, VIDEO_DURATION - 0.02);

      // Smooth guarded seek: never stack seeks while browser is actively decoding
      if (video.readyState >= 2) {
        const diff = Math.abs(video.currentTime - desiredVideoTime);
        const minDelta = !introCompleted ? 0.016 : 0.018;
        if (!video.seeking && diff > minDelta) {
          try {
            video.currentTime = desiredVideoTime;
          } catch {
            // Ignore transient decode seek error
          }
        }
        pushVideoFrameIfReady();
      } else if (posterReady) {
        posterMix = 1.0;
      }

      // Compute responsive Book Size & Placement
      const isMobile = viewW < 768;
      const damp = prefersReduced ? 1 : 1 - Math.exp(-8.0 * dt);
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

      // Size quad so the book itself appears bold & generous without clipping its leather corners:
      // Inside 16:9 frame, open book spans ~62.8% of quadW, upright closed book spans ~79.2% of quadH.
      const desiredOpenBookPx = isMobile
        ? Math.min(viewW * 0.94, viewH * 0.44)
        : Math.min(viewW * 0.62, viewH * 0.88);
      const quadW_px = (desiredOpenBookPx / 0.628) * curSizeMult;
      const quadH_px = quadW_px / VIDEO_ASPECT;

      const bobY = prefersReduced ? 0 : Math.sin(elapsed * 1.35) * 4.5;
      const centerX_norm = curCenterX + (smoothPX * 14) / Math.max(viewW, 1);
      const centerY_fromBottom_norm =
        1.0 - curCenterYFromTop - (smoothPY * 10 + bobY) / Math.max(viewH, 1);

      gl.uniform1f(uPosterMixLoc, posterMix);
      gl.uniform1f(uUseVideoLoc, videoFrameAvailable ? 1.0 : 0.0);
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
      video.removeEventListener('loadeddata', handleLoadedData);
      video.removeEventListener('seeked', handleSeeked);
      video.pause();
      video.removeAttribute('src');
      video.load();
      gl.deleteTexture(posterTex);
      gl.deleteTexture(videoTex);
      gl.deleteBuffer(quadBuf);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteProgram(program);
    };
  }, [onReady]);

  return <canvas ref={canvasRef} className="ascend-book-canvas" aria-hidden="true" />;
}
