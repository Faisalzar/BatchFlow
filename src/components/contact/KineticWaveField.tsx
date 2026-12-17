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
uniform vec2 uVel;
uniform vec2 uPulseOrigin;
uniform float uPulseAge;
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
  float flutePhase = fract(fluteAxis * 10.5) - 0.5;
  float fluteCurve = flutePhase * 2.0;
  float fluteRefract = flutePhase * 0.034 * (0.65 + 0.35 * uEnergy);
  float ridgeHighlight = pow(max(0.0, 1.0 - abs(fluteCurve)), 4.2);

  vec2 refracted = p + vec2(ca, sa) * fluteRefract;

  // Smooth cursor parallax + velocity-driven wake + click radial optical ripple
  vec2 mousePos = vec2((uPointer.x - 0.5) * aspect, uPointer.y - 0.5);
  vec2 deltaM = p - mousePos;
  float pointerDist = length(deltaM);
  float velMag = clamp(length(uVel) * 14.0, 0.0, 1.6);
  float pointerInfluence = exp(-pointerDist * 2.5);

  vec2 pulsePos = vec2((uPulseOrigin.x - 0.5) * aspect, uPulseOrigin.y - 0.5);
  float pulseDist = length(p - pulsePos);
  float pulseRadius = uPulseAge * 1.45;
  float pulseRing = exp(-pow((pulseDist - pulseRadius) * 12.0, 2.0)) * max(0.0, 1.0 - uPulseAge * 0.95);

  // Displace fluid coordinates dynamically by pointer momentum and radial click ripple
  vec2 radialDir = pulseDist > 0.001 ? normalize(p - pulsePos) : vec2(0.0);
  vec2 wakeOffset = deltaM * pointerInfluence * (0.28 + 0.22 * velMag) + uVel * pointerInfluence * 0.45 + radialDir * pulseRing * 0.08;

  float flowT = uTime * (0.16 + uEnergy * 0.10);
  vec2 warpA = vec2(
    fbm(refracted * 1.45 + wakeOffset + vec2(flowT * 0.44, -flowT * 0.30)),
    fbm(refracted * 1.35 - wakeOffset * 0.6 + vec2(-flowT * 0.32, flowT * 0.46) + vec2(4.1, 2.3))
  );

  vec2 waveCoord = refracted * vec2(1.15, 1.85) + warpA * (0.95 + 0.38 * uEnergy) + wakeOffset;
  float field = fbm(waveCoord + vec2(flowT * 0.20, 0.0));
  float ribbon = sin(refracted.y * 4.4 + field * 5.4 - flowT * 0.92 + pulseRing * 2.2) * 0.5 + 0.5;
  float crest = pow(smoothstep(0.30, 0.96, ribbon), 2.3);
  float horizonMask = smoothstep(-0.74, 0.22, refracted.y) * smoothstep(0.94, -0.06, refracted.y);
  float beam = crest * horizonMask;

  // Fine parallax micro-star dust layer reacting gently to mouse offset
  vec2 dustGrid = (p + (mousePos * -0.06)) * 22.0;
  vec2 dustCell = floor(dustGrid);
  vec2 dustLocal = fract(dustGrid) - 0.5;
  float dustRand = hash(dustCell);
  float dustSparkle = smoothstep(0.965, 1.0, dustRand) * smoothstep(0.28, 0.0, length(dustLocal)) * (0.35 + 0.65 * pointerInfluence + 0.4 * beam);

  // Dark Obsidian Studio palette (cool cobalt, titanium, and crisp optical white-ice specular)
  vec3 darkGround = vec3(0.010, 0.014, 0.025);
  vec3 darkDeepWave = vec3(0.045, 0.120, 0.310);
  vec3 darkCobalt = vec3(0.130, 0.365, 0.920);
  vec3 darkSpecular = vec3(0.620, 0.820, 1.000);

  vec3 darkCol = mix(darkGround, darkDeepWave, smoothstep(0.14, 0.85, field) * 0.62);
  darkCol = mix(darkCol, darkCobalt, beam * (0.62 + 0.28 * uEnergy));
  darkCol += darkSpecular * pow(beam, 2.8) * (0.38 + 0.28 * pointerInfluence);
  darkCol += vec3(0.72, 0.86, 1.0) * ridgeHighlight * beam * 0.085;
  darkCol += vec3(0.18, 0.48, 0.98) * pointerInfluence * (0.16 + 0.14 * velMag);
  darkCol += vec3(0.65, 0.84, 1.0) * pulseRing * 0.36;
  darkCol += vec3(0.80, 0.90, 1.0) * dustSparkle * 0.55;

  // Light Liquid-Titanium Studio palette
  vec3 lightGround = vec3(0.935, 0.949, 0.974);
  vec3 lightMist = vec3(0.848, 0.888, 0.956);
  vec3 lightCobalt = vec3(0.114, 0.306, 0.847);
  vec3 lightFrost = vec3(0.988, 0.994, 1.000);

  vec3 lightCol = mix(lightGround, lightMist, smoothstep(0.22, 0.88, field) * 0.68);
  lightCol = mix(lightCol, lightCobalt, beam * (0.18 + 0.14 * uEnergy));
  lightCol = mix(lightCol, lightFrost, ridgeHighlight * 0.25 * (0.4 + beam));
  lightCol += vec3(0.114, 0.306, 0.847) * pointerInfluence * (0.10 + 0.09 * velMag);
  lightCol = mix(lightCol, vec3(0.15, 0.38, 0.92), pulseRing * 0.18);

  vec3 col = mix(lightCol, darkCol, clamp(uDark, 0.0, 1.0));

  // Crisp micro film-grain anti-banding
  float grain = (hash(gl_FragCoord.xy + fract(uTime * 17.3)) - 0.5) * 0.022;
  col = clamp(col + grain, 0.0, 1.0);

  gl_FragColor = vec4(col, 1.0);
}
`;

/**
 * Interactive OGL WebGL shader stage responding smoothly to cursor trajectory,
 * pointer velocity wakes, click radial shockwaves, and selected tier energy.
 */
export function KineticWaveField({
  intensity = 0.64,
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
      uVel: { value: [0, 0] as [number, number] },
      uPulseOrigin: { value: [0.5, 0.5] as [number, number] },
      uPulseAge: { value: 2.0 },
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
    const pointerVel = { x: 0, y: 0 };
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
        if (uniforms.uPulseAge.value < 2.0) {
          uniforms.uPulseAge.value = Math.min(2.0, uniforms.uPulseAge.value + dtSeconds * 1.15);
        }
      }

      const prevX = pointerSmooth.x;
      const prevY = pointerSmooth.y;
      pointerSmooth.x += (pointerTarget.x - pointerSmooth.x) * 0.07;
      pointerSmooth.y += (pointerTarget.y - pointerSmooth.y) * 0.07;
      pointerVel.x = pointerVel.x * 0.84 + (pointerSmooth.x - prevX) * 0.65;
      pointerVel.y = pointerVel.y * 0.84 + (pointerSmooth.y - prevY) * 0.65;

      energySmooth += (targetIntensityRef.current - energySmooth) * 0.08;
      darkSmooth += (targetDarkRef.current - darkSmooth) * 0.14;

      uniforms.uPointer.value = [pointerSmooth.x, pointerSmooth.y];
      uniforms.uVel.value = [pointerVel.x, pointerVel.y];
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

    const handlePointerDown = (e: PointerEvent) => {
      if (reducedMotion) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      uniforms.uPulseOrigin.value = [
        Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
        Math.min(1, Math.max(0, 1 - (e.clientY - rect.top) / rect.height)),
      ];
      uniforms.uPulseAge.value = 0;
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

    const settleProbe = window.setInterval(() => {
      const needsTheme = Math.abs(targetDarkRef.current - darkSmooth) > 0.004;
      const needsEnergy = Math.abs(targetIntensityRef.current - energySmooth) > 0.004;
      if ((needsTheme || needsEnergy) && visible && !document.hidden) {
        ensureLoop();
      }
    }, 180);

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerdown', handlePointerDown, { passive: true });
    document.addEventListener('visibilitychange', handleVisibility);
    reduceQuery?.addEventListener?.('change', handleReduceChange);

    return () => {
      window.clearInterval(settleProbe);
      if (rafId) window.cancelAnimationFrame(rafId);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerdown', handlePointerDown);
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
        isDark ? 'bg-[#020307]' : 'bg-[#EEF2F7]'
      } ${className}`}
    />
  );
}
