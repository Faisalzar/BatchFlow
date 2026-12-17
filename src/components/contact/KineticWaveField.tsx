'use client';

import { useEffect, useRef } from 'react';
import { Mesh, Program, Renderer, Triangle } from 'ogl';

interface KineticWaveFieldProps {
  /** Normalized shader wave amplitude/speed driver coupled to selected tier calibration (0.35 - 1.0). */
  intensity?: number;
  /** Matches site Light / Dark architectural ground seamlessly. */
  isDark: boolean;
  className?: string;
}

const VERTEX_SHADER = `
attribute vec2 position;
void main() {
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

uniform vec2 uRes;
uniform float uTime;
uniform vec2 uPointer;
uniform float uEnergy;
uniform float uDark;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float value = 0.0;
  float amp = 0.5;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    value += amp * noise(p);
    p = rot * p * 2.03 + vec2(1.7, 9.2);
    amp *= 0.5;
  }
  return value;
}

void main() {
  vec2 uv = gl_FragCoord.xy / max(uRes, vec2(1.0));
  float aspect = uRes.x / max(uRes.y, 1.0);
  vec2 p = vec2((uv.x - 0.5) * aspect, uv.y - 0.5);

  // Optical vertical reeded glass dispersion tilted slightly for architectural depth
  float angle = 0.19;
  float ca = cos(angle);
  float sa = sin(angle);
  float fluteAxis = p.x * ca - p.y * sa;
  float flutePhase = fract(fluteAxis * 9.5) - 0.5;
  float fluteCurve = flutePhase * 2.0;
  float fluteRefract = flutePhase * 0.032 * (0.65 + 0.35 * uEnergy);
  float ridgeHighlight = pow(max(0.0, 1.0 - abs(fluteCurve)), 4.5);

  vec2 refracted = p + vec2(ca, sa) * fluteRefract;

  // Smooth cursor parallax & calm dispersion disturbance
  vec2 mousePos = vec2((uPointer.x - 0.5) * aspect, uPointer.y - 0.5);
  float pointerDist = length(p - mousePos);
  float pointerInfluence = exp(-pointerDist * 2.8);

  float flowT = uTime * (0.14 + uEnergy * 0.08);
  vec2 warpA = vec2(
    fbm(refracted * 1.45 + vec2(flowT * 0.42, -flowT * 0.28)),
    fbm(refracted * 1.35 + vec2(-flowT * 0.31, flowT * 0.44) + vec2(4.1, 2.3))
  );

  // Agent Wave fluid volumetric strata pushed gently by the cursor field
  vec2 waveCoord = refracted * vec2(1.15, 1.85) + warpA * (0.9 + 0.35 * uEnergy);
  waveCoord += (p - mousePos) * pointerInfluence * 0.28;

  float field = fbm(waveCoord + vec2(flowT * 0.18, 0.0));
  float ribbon = sin(refracted.y * 4.2 + field * 5.2 - flowT * 0.85) * 0.5 + 0.5;
  float crest = pow(smoothstep(0.32, 0.96, ribbon), 2.4);
  float horizonMask = smoothstep(-0.72, 0.22, refracted.y) * smoothstep(0.92, -0.08, refracted.y);
  float beam = crest * horizonMask;

  // Dark Obsidian Studio palette (no neon purple/pink slop — cool cobalt, titanium & ice)
  vec3 darkGround = vec3(0.012, 0.016, 0.028);
  vec3 darkDeepWave = vec3(0.045, 0.115, 0.285);
  vec3 darkCobalt = vec3(0.118, 0.335, 0.865);
  vec3 darkSpecular = vec3(0.560, 0.775, 0.985);

  vec3 darkCol = mix(darkGround, darkDeepWave, smoothstep(0.15, 0.85, field) * 0.55);
  darkCol = mix(darkCol, darkCobalt, beam * (0.58 + 0.26 * uEnergy));
  darkCol += darkSpecular * pow(beam, 3.0) * (0.34 + 0.24 * pointerInfluence);
  darkCol += vec3(0.68, 0.82, 0.98) * ridgeHighlight * beam * 0.075;
  darkCol += vec3(0.12, 0.36, 0.88) * pointerInfluence * 0.14;

  // Light Liquid-Titanium Studio palette (architectural alabaster, cool sapphire silk & glass ridge)
  vec3 lightGround = vec3(0.935, 0.949, 0.972);
  vec3 lightMist = vec3(0.855, 0.892, 0.955);
  vec3 lightCobalt = vec3(0.114, 0.306, 0.847);
  vec3 lightFrost = vec3(0.985, 0.992, 1.000);

  vec3 lightCol = mix(lightGround, lightMist, smoothstep(0.22, 0.88, field) * 0.65);
  lightCol = mix(lightCol, lightCobalt, beam * (0.16 + 0.12 * uEnergy));
  lightCol = mix(lightCol, lightFrost, ridgeHighlight * 0.22 * (0.4 + beam));
  lightCol += vec3(0.114, 0.306, 0.847) * pointerInfluence * 0.085;

  vec3 col = mix(lightCol, darkCol, clamp(uDark, 0.0, 1.0));

  // Crisp micro film-grain anti-banding
  float grain = (hash(gl_FragCoord.xy + fract(uTime * 17.3)) - 0.5) * 0.022;
  col = clamp(col + grain, 0.0, 1.0);

  gl_FragColor = vec4(col, 1.0);
}
`;

/**
 * Full-bleed OGL fragment shader surface rendering smooth caustic wave strata,
 * fluted optical refraction, and damped cursor parallax without React frame re-renders.
 */
export function KineticWaveField({
  intensity = 0.62,
  isDark,
  className = '',
}: KineticWaveFieldProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const targetIntensityRef = useRef(intensity);
  const targetDarkRef = useRef(isDark ? 1 : 0);

  useEffect(() => {
    targetIntensityRef.current = intensity;
  }, [intensity]);

  useEffect(() => {
    targetDarkRef.current = isDark ? 1 : 0;
  }, [isDark]);

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return undefined;

    let renderer: Renderer;
    try {
      renderer = new Renderer({
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: 'high-performance',
      });
    } catch {
      return undefined;
    }

    const gl = renderer.gl;
    if (!gl) return undefined;

    const canvas = gl.canvas;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.setAttribute('aria-hidden', 'true');
    container.appendChild(canvas);

    const geometry = new Triangle(gl);
    const uniforms = {
      uRes: { value: [1, 1] as [number, number] },
      uTime: { value: 0 },
      uPointer: { value: [0.62, 0.55] as [number, number] },
      uEnergy: { value: targetIntensityRef.current },
      uDark: { value: targetDarkRef.current },
    };

    let program: Program;
    try {
      program = new Program(gl, {
        vertex: VERTEX_SHADER,
        fragment: FRAGMENT_SHADER,
        uniforms,
        depthTest: false,
        depthWrite: false,
      });
    } catch {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      if (canvas.parentElement === container) container.removeChild(canvas);
      return undefined;
    }

    const mesh = new Mesh(gl, { geometry, program });
    const reduceQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    let reducedMotion = reduceQuery?.matches ?? false;

    const pointerTarget = { x: 0.62, y: 0.55 };
    const pointerSmooth = { x: 0.62, y: 0.55 };
    let energySmooth = targetIntensityRef.current;
    let darkSmooth = targetDarkRef.current;

    let width = Math.max(1, container.clientWidth);
    let height = Math.max(1, container.clientHeight);
    let visible = true;
    let rafId = 0;
    let lastNow = performance.now();

    const syncSize = () => {
      width = Math.max(1, container.clientWidth);
      height = Math.max(1, container.clientHeight);
      const pixelCap = Math.sqrt(2_200_000 / Math.max(1, width * height));
      renderer.dpr = Math.min(window.devicePixelRatio || 1, 1.5, pixelCap);
      renderer.setSize(width, height);
      uniforms.uRes.value = [gl.drawingBufferWidth, gl.drawingBufferHeight];
    };

    const drawSingleFrame = (dtSeconds: number) => {
      if (!reducedMotion) {
        uniforms.uTime.value += dtSeconds;
      }
      pointerSmooth.x += (pointerTarget.x - pointerSmooth.x) * 0.055;
      pointerSmooth.y += (pointerTarget.y - pointerSmooth.y) * 0.055;
      energySmooth += (targetIntensityRef.current - energySmooth) * 0.08;
      darkSmooth += (targetDarkRef.current - darkSmooth) * 0.14;

      uniforms.uPointer.value = [pointerSmooth.x, pointerSmooth.y];
      uniforms.uEnergy.value = energySmooth;
      uniforms.uDark.value = darkSmooth;
      renderer.render({ scene: mesh });
    };

    const tick = (now: number) => {
      rafId = 0;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) * 0.001));
      lastNow = now;
      drawSingleFrame(dt);

      const themeSettling = Math.abs(targetDarkRef.current - darkSmooth) > 0.002;
      const energySettling = Math.abs(targetIntensityRef.current - energySmooth) > 0.002;
      if (visible && !document.hidden && (!reducedMotion || themeSettling || energySettling)) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const ensureLoop = () => {
      if (!rafId && visible && !document.hidden) {
        lastNow = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointerTarget.x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      pointerTarget.y = Math.min(1, Math.max(0, 1 - (e.clientY - rect.top) / rect.height));
      if (reducedMotion) {
        pointerSmooth.x = pointerTarget.x;
        pointerSmooth.y = pointerTarget.y;
        drawSingleFrame(0);
      }
    };

    const handleVisibility = () => {
      if (!document.hidden && visible) {
        ensureLoop();
      } else if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const handleReduceChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
      if (reducedMotion && rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
        drawSingleFrame(0);
      } else if (!reducedMotion) {
        ensureLoop();
      }
    };

    const ro = new ResizeObserver(() => {
      syncSize();
      drawSingleFrame(0);
    });
    ro.observe(container);

    const io = new IntersectionObserver(
      ([entry]) => {
        visible = Boolean(entry?.isIntersecting);
        if (visible && !document.hidden) {
          if (reducedMotion) {
            drawSingleFrame(0);
          } else {
            ensureLoop();
          }
        } else if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      },
      { threshold: 0.01 }
    );
    io.observe(container);

    syncSize();
    drawSingleFrame(0);
    if (!reducedMotion) {
      ensureLoop();
    }

    // Wake shader briefly whenever props settle under reduced motion
    const settleProbe = window.setInterval(() => {
      const needsTheme = Math.abs(targetDarkRef.current - darkSmooth) > 0.004;
      const needsEnergy = Math.abs(targetIntensityRef.current - energySmooth) > 0.004;
      if ((needsTheme || needsEnergy) && visible && !document.hidden) {
        ensureLoop();
      }
    }, 180);

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('visibilitychange', handleVisibility);
    reduceQuery?.addEventListener?.('change', handleReduceChange);

    return () => {
      window.clearInterval(settleProbe);
      if (rafId) window.cancelAnimationFrame(rafId);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('visibilitychange', handleVisibility);
      reduceQuery?.removeEventListener?.('change', handleReduceChange);
      if (canvas.parentElement === container) {
        container.removeChild(canvas);
      }
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    };
  }, []);

  return (
    <div
      ref={hostRef}
      aria-hidden="true"
      className={`pointer-events-none select-none overflow-hidden ${
        isDark ? 'bg-[#030508]' : 'bg-[#EEF2F7]'
      } ${className}`}
    />
  );
}
