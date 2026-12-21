'use client';

import React, { useEffect, useRef, useState } from 'react';
import Counter from '@/components/Counter';

export interface OdometerNumberProps {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  locale?: string;
  duration?: number;
  fontSize?: number | string;
  className?: string;
  startOnView?: boolean;
}

/**
 * Rolling vertical digit odometer built on Counter with Indian locale support
 * and low-overhead scroll-reveal without mobile SVG blur bottlenecks.
 */
export function OdometerNumber({
  value,
  decimals = 0,
  prefix,
  suffix,
  locale = 'en-IN',
  duration = 0.85,
  fontSize = '1em',
  className,
  startOnView = true,
}: OdometerNumberProps) {
  const hostRef = useRef<HTMLSpanElement | null>(null);
  const [engaged, setEngaged] = useState(!startOnView);

  useEffect(() => {
    if (!startOnView || engaged) return undefined;
    const node = hostRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setEngaged(true);
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setEngaged(true);
          observer.disconnect();
        }
      },
      { threshold: 0.25 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [startOnView, engaged]);

  const targetValue = engaged ? value : 0;

  return (
    <span ref={hostRef} className={className} style={{ fontVariantNumeric: 'tabular-nums' }}>
      <Counter
        value={targetValue}
        decimals={decimals}
        prefix={prefix}
        suffix={suffix}
        locale={locale}
        duration={duration}
        fontSize={fontSize}
        bounce={0.1}
        stagger={0.04}
        motionBlur={false}
        intro={false}
        fade={0.08}
        tabular
      />
    </span>
  );
}
