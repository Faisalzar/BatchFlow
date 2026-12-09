'use client';

import React, { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';

interface WavesProps {
  className?: string;
  children?: React.ReactNode;
}

export function Waves({ className, children }: WavesProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pointerRef = useRef({ x: 0.5, y: 0.5 });

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let phase = 0;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      canvas.style.width = `${rect.width}px`;
      canvas.style.height = `${rect.height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    const draw = () => {
      phase += 0.015;
      const rect = container.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      const isDark = document.documentElement.classList.contains('dark');

      ctx.clearRect(0, 0, w, h);

      const lines = 7;
      for (let i = 0; i < lines; i++) {
        ctx.beginPath();
        const baseY = (h / (lines + 1)) * (i + 1);
        const amp = 14 + (pointerRef.current.y - 0.5) * 20;
        const freq = 0.008 + i * 0.0012;

        for (let x = 0; x <= w; x += 12) {
          const distFactor = Math.exp(-Math.pow((x / w - pointerRef.current.x) * 3, 2));
          const y =
            baseY +
            Math.sin(x * freq + phase + i * 0.7) * (amp + distFactor * 14);
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }

        ctx.strokeStyle = isDark
          ? `rgba(59, 130, 246, ${0.06 + i * 0.012})`
          : `rgba(29, 78, 216, ${0.04 + i * 0.01})`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        pointerRef.current = {
          x: (e.clientX - rect.left) / Math.max(1, rect.width),
          y: (e.clientY - rect.top) / Math.max(1, rect.height),
        };
      }}
      className={cn('relative overflow-hidden', className)}
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0"
      />
      <div className="relative z-10">{children}</div>
    </div>
  );
}
