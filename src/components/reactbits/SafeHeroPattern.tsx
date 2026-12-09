'use client';

import React, { useEffect, useState } from 'react';
import PatternWaves from '@/components/PatternWaves';

interface SafeHeroPatternProps {
  className?: string;
}

/**
 * Renders React Bits PatternWaves on non-reduced-motion viewports wider than 768px,
 * and falls back cleanly to a zero-JS CSS dot grid on mobile / reduced-motion screens
 * so mid-range phones sustain 60fps.
 */
export function SafeHeroPattern({ className = '' }: SafeHeroPatternProps) {
  const [enableCanvas, setEnableCanvas] = useState(false);

  useEffect(() => {
    const mqWidth = window.matchMedia('(min-width: 769px)');
    const mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const evaluate = () => {
      setEnableCanvas(mqWidth.matches && !mqReduce.matches);
    };
    evaluate();
    mqWidth.addEventListener('change', evaluate);
    mqReduce.addEventListener('change', evaluate);
    return () => {
      mqWidth.removeEventListener('change', evaluate);
      mqReduce.removeEventListener('change', evaluate);
    };
  }, []);

  if (!enableCanvas) {
    return (
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 bg-[radial-gradient(#D4D4D8_1.2px,transparent_1.2px)] dark:bg-[radial-gradient(rgba(59,130,246,0.18)_1.2px,transparent_1.2px)] [background-size:22px_22px] opacity-65 [mask-image:radial-gradient(ellipse_at_center,black_45%,transparent_85%)] ${className}`}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}
    >
      <PatternWaves
        pattern="dot"
        wave="silk"
        fade="center"
        color="#1D4ED8"
        backgroundColor="rgba(249, 249, 251, 0)"
        opacity={0.2}
        spacing={14}
        markSize={0.9}
        speed={0.32}
        interactive={true}
      />
    </div>
  );
}
