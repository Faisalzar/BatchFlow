'use client';

import React, { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';

interface DotGridProps {
  className?: string;
  children?: React.ReactNode;
}

export function DotGrid({ className, children }: DotGridProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mouseRef = useRef({ x: -1000, y: -1000, active: false });

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let time = 0;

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
      time += 0.02;
      const rect = container.getBoundingClientRect();
      const width = rect.width;
      const height = rect.height;
      const isDark = document.documentElement.classList.contains('dark');

      ctx.clearRect(0, 0, width, height);

      const gap = 28;
      const radiusBase = 1.15;
      const influenceRadius = 150;
      const mx = mouseRef.current.x;
      const my = mouseRef.current.y;
      const active = mouseRef.current.active;

      for (let x = gap / 2; x < width; x += gap) {
        for (let y = gap / 2; y < height; y += gap) {
          const dx = x - mx;
          const dy = y - my;
          const dist = Math.sqrt(dx * dx + dy * dy);

          let offsetX = 0;
          let offsetY = 0;
          let r = radiusBase;
          let alpha = isDark ? 0.14 : 0.16;
          let color = isDark ? '161, 161, 170' : '113, 113, 122';

          if (active && dist < influenceRadius) {
            const strength = 1 - dist / influenceRadius;
            const wave = Math.sin(dist * 0.06 - time * 3.5) * strength;
            const angle = Math.atan2(dy, dx);
            offsetX = Math.cos(angle) * strength * 4 + Math.cos(angle) * wave * 2;
            offsetY = Math.sin(angle) * strength * 4 + Math.sin(angle) * wave * 2;
            r = radiusBase + strength * 1.85;
            alpha = 0.22 + strength * 0.58;
            color = isDark ? '59, 130, 246' : '29, 78, 216';
          }

          ctx.beginPath();
          ctx.arc(x + offsetX, y + offsetY, r, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${color}, ${alpha.toFixed(3)})`;
          ctx.fill();
        }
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
        mouseRef.current = {
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
          active: true,
        };
      }}
      onMouseLeave={() => {
        mouseRef.current.active = false;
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
