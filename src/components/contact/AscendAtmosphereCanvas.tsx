'use client';

import { useEffect, useRef } from 'react';

interface Star {
  x: number;
  y: number;
  r: number;
  phase: number;
  speed: number;
}

interface Mote {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  phase: number;
}

/**
 * Ambient Ruby Editorial canvas backdrop matching `/` homepage lighting, twinkling starfield,
 * and warm floating motes without mounting the heavy 3D Book WebGL geometry.
 */
export function AscendAtmosphereCanvas({ isDark }: { isDark: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const darkRef = useRef(isDark);
  const paintOnceRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    darkRef.current = isDark;
    paintOnceRef.current?.();
  }, [isDark]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let width = window.innerWidth || 1280;
    let height = window.innerHeight || 720;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth || 1280;
      height = window.innerHeight || 720;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (prefersReduced) paintOnceRef.current?.();
    };

    const stars: Star[] = Array.from({ length: 120 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 0.6 + Math.random() * 1.25,
      phase: Math.random() * Math.PI * 2,
      speed: 0.7 + Math.random() * 1.5,
    }));

    const motes: Mote[] = Array.from({ length: 42 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 1.8 + Math.random() * 3.4,
      vx: (Math.random() - 0.5) * 0.012,
      vy: -0.006 - Math.random() * 0.01,
      phase: Math.random() * Math.PI * 2,
    }));

    const start = performance.now();
    let prev = start;
    let rafId = 0;

    const renderFrame = (now: number) => {
      const dt = Math.min((now - prev) / 1000, 0.05);
      prev = now;
      const t = (now - start) / 1000;
      const dark = darkRef.current;

      ctx.clearRect(0, 0, width, height);

      // Base warm cream-stone (#EBE3E2) or deep oxblood (#0E0307)
      ctx.fillStyle = dark ? '#0E0307' : '#EBE3E2';
      ctx.fillRect(0, 0, width, height);

      // Corner-flame radial accents matching Ascend composite shader
      const gTop = ctx.createRadialGradient(
        width * 0.86,
        height * 0.08,
        0,
        width * 0.86,
        height * 0.08,
        Math.max(width, height) * 0.68
      );
      if (dark) {
        gTop.addColorStop(0, 'rgba(190, 18, 60, 0.22)');
        gTop.addColorStop(0.45, 'rgba(159, 18, 57, 0.09)');
        gTop.addColorStop(1, 'rgba(14, 3, 7, 0)');
      } else {
        gTop.addColorStop(0, 'rgba(225, 29, 72, 0.09)');
        gTop.addColorStop(0.5, 'rgba(253, 164, 175, 0.05)');
        gTop.addColorStop(1, 'rgba(235, 227, 226, 0)');
      }
      ctx.fillStyle = gTop;
      ctx.fillRect(0, 0, width, height);

      const gBot = ctx.createRadialGradient(
        width * 0.14,
        height * 0.86,
        0,
        width * 0.14,
        height * 0.86,
        Math.max(width, height) * 0.62
      );
      if (dark) {
        gBot.addColorStop(0, 'rgba(225, 29, 72, 0.14)');
        gBot.addColorStop(0.55, 'rgba(76, 15, 34, 0.1)');
        gBot.addColorStop(1, 'rgba(14, 3, 7, 0)');
      } else {
        gBot.addColorStop(0, 'rgba(190, 18, 60, 0.045)');
        gBot.addColorStop(1, 'rgba(235, 227, 226, 0)');
      }
      ctx.fillStyle = gBot;
      ctx.fillRect(0, 0, width, height);

      if (dark) {
        for (const s of stars) {
          const tw = prefersReduced ? 0.65 : 0.45 + 0.55 * Math.sin(t * s.speed + s.phase);
          ctx.fillStyle = `rgba(255, 228, 232, ${(tw * 0.52).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(s.x * width, s.y * height, s.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      for (const m of motes) {
        if (!prefersReduced) {
          m.x = (m.x + m.vx * dt + 1) % 1;
          m.y = (m.y + m.vy * dt + 1) % 1;
        }
        const px = m.x * width;
        const py = m.y * height;
        const pulse = prefersReduced ? 0.7 : 0.55 + 0.45 * Math.sin(t * 0.9 + m.phase);
        const grad = ctx.createRadialGradient(px, py, 0, px, py, m.r * 2.4);
        if (dark) {
          grad.addColorStop(0, `rgba(253, 230, 138, ${(0.32 * pulse).toFixed(3)})`);
          grad.addColorStop(1, 'rgba(253, 230, 138, 0)');
        } else {
          grad.addColorStop(0, `rgba(190, 18, 60, ${(0.12 * pulse).toFixed(3)})`);
          grad.addColorStop(1, 'rgba(190, 18, 60, 0)');
        }
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(px, py, m.r * 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    paintOnceRef.current = () => renderFrame(performance.now());
    resize();
    window.addEventListener('resize', resize);

    const loop = (now: number) => {
      renderFrame(now);
      if (!prefersReduced) {
        rafId = window.requestAnimationFrame(loop);
      }
    };

    if (prefersReduced) {
      renderFrame(performance.now());
    } else {
      rafId = window.requestAnimationFrame(loop);
    }

    return () => {
      paintOnceRef.current = null;
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 h-screen w-screen block"
    />
  );
}
