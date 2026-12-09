'use client';

import React, { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

interface CountUpProps {
  to: number;
  from?: number;
  durationMs?: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  formatIndian?: boolean;
  className?: string;
}

export function CountUp({
  to,
  from = 0,
  durationMs = 700,
  prefix = '',
  suffix = '',
  decimals = 0,
  formatIndian = true,
  className,
}: CountUpProps) {
  const [value, setValue] = useState(to);

  useEffect(() => {
    let frameId: number;
    const start = performance.now();
    const diff = to - from;
    if (diff === 0) {
      setValue(to);
      return;
    }

    const tick = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(from + diff * eased);
      if (t < 1) {
        frameId = requestAnimationFrame(tick);
      } else {
        setValue(to);
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [to, from, durationMs]);

  const rounded = decimals > 0 ? Number(value.toFixed(decimals)) : Math.round(value);
  const formatted = formatIndian
    ? new Intl.NumberFormat('en-IN', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      }).format(rounded)
    : rounded.toString();

  return (
    <span className={cn('font-mono-num', className)}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}
