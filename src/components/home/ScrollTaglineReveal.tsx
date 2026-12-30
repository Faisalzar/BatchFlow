'use client';

import React, { useEffect, useRef } from 'react';

const TAGLINE_WORDS: { text: string; highlight?: boolean }[] = [
  { text: 'Stop' },
  { text: 'chasing' },
  { text: 'paper' },
  { text: 'registers' },
  { text: 'and' },
  { text: 'manual' },
  { text: 'fee' },
  { text: 'screenshots.' },
  { text: 'Every' },
  { text: 'batch,' },
  { text: 'receipt,' },
  { text: 'and' },
  { text: 'parent' },
  { text: 'update' },
  { text: 'settles', highlight: true },
  { text: 'calmly', highlight: true },
  { text: 'inside' },
  { text: 'one' },
  { text: 'shared' },
  { text: 'register.' },
];

export function ScrollTaglineReveal() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const wordRefs = useRef<Array<HTMLSpanElement | null>>([]);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const applyImmediate = () => {
      for (const el of wordRefs.current) {
        if (!el) continue;
        el.style.opacity = '1';
        el.style.transform = 'translate3d(0, 0, 0)';
      }
    };

    if (prefersReduced) {
      applyImmediate();
      return;
    }

    let rafId = 0;

    const updateWords = () => {
      rafId = 0;
      const rect = section.getBoundingClientRect();
      const winH = window.innerHeight || 800;

      // Normalized scroll progress across the viewport travel window [0..1]
      const startTop = winH * 0.88;
      const endTop = winH * 0.24;
      const progress = Math.max(0, Math.min(1, (startTop - rect.top) / Math.max(1, startTop - endTop)));

      const count = TAGLINE_WORDS.length;
      for (let i = 0; i < count; i++) {
        const el = wordRefs.current[i];
        if (!el) continue;
        const wordStart = (i / count) * 0.78;
        const wordSpan = 0.22;
        const t = Math.max(0, Math.min(1, (progress - wordStart) / wordSpan));
        // Cubic ease-out per word matching B7 deceleration curve
        const eased = 1 - Math.pow(1 - t, 3);
        const opacity = 0.24 + eased * 0.76;
        const liftY = (1 - eased) * 5;
        el.style.opacity = opacity.toFixed(3);
        el.style.transform = `translate3d(0, ${liftY.toFixed(2)}px, 0)`;
      }
    };

    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(updateWords);
    };

    updateWords();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  return (
    <section
      ref={sectionRef}
      aria-label="Core BatchFlow coaching workflow principle"
      className="relative mx-auto max-w-4xl px-4 sm:px-6 py-12 sm:py-16"
    >
      <div className="mx-auto max-w-3xl text-center">
        <h2 className="heading-2 text-[#1B0D11] dark:text-[#FDF2F4] leading-tight">
          {TAGLINE_WORDS.map((word, idx) => (
            <span
              key={`${word.text}-${idx}`}
              ref={(el) => {
                wordRefs.current[idx] = el;
              }}
              className={`inline-block mr-[0.26em] will-change-[opacity,transform] ${
                word.highlight ? 'text-[#BE123C] dark:text-[#FDA4AF]' : ''
              }`}
              style={{ opacity: 0.24 }}
            >
              {word.text}
            </span>
          ))}
        </h2>
      </div>
    </section>
  );
}
