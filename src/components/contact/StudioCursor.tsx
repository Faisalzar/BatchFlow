'use client';

import { useEffect, useRef } from 'react';

type CursorVariant = 'default' | 'cta' | 'flame' | 'wa' | 'card' | 'detent' | 'text';

/**
 * Low-latency desktop optical cursor:
 * - Center pip snaps directly inside pointermove (0-frame hardware lag).
 * - Outer magnetic reticle tracks via frame-rate-independent exponential damping.
 * - Style properties update ONLY when cursor variant/state actually changes.
 */
export function StudioCursor({
  isDark,
  accent = 'ember',
}: {
  isDark: boolean;
  accent?: 'ember' | 'ruby';
}) {
  const pipRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);
  const badgeRef = useRef<HTMLSpanElement | null>(null);
  const darkRef = useRef(isDark);
  const accentRef = useRef(accent);
  const syncThemeRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    darkRef.current = isDark;
    syncThemeRef.current?.();
  }, [isDark]);

  useEffect(() => {
    accentRef.current = accent;
    syncThemeRef.current?.();
  }, [accent]);

  useEffect(() => {
    const canRun = window.matchMedia?.(
      '(hover: hover) and (pointer: fine) and (min-width: 1024px) and (prefers-reduced-motion: no-preference)'
    );
    if (!canRun?.matches) return undefined;

    const pip = pipRef.current;
    const ring = ringRef.current;
    const badge = badgeRef.current;
    if (!pip || !ring || !badge) return undefined;

    document.body.classList.add('has-studio-cursor');

    let targetX = -100;
    let targetY = -100;
    let ringX = -100;
    let ringY = -100;
    let seeded = false;
    let visible = false;
    let pressed = false;
    let variant: CursorVariant = 'default';
    let labelText = '';
    let lastTarget: EventTarget | null = null;
    let lastAppearanceKey = '';
    let curScale = 1;
    let curRot = 0;
    let rafId = 0;
    let lastTime = 0;

    const computeAppearance = (force = false) => {
      const dark = darkRef.current;
      const isRuby = accentRef.current === 'ruby';
      const key = `${dark ? 1 : 0}|${isRuby ? 1 : 0}|${visible ? 1 : 0}|${pressed ? 1 : 0}|${variant}|${labelText}`;
      if (!force && key === lastAppearanceKey) return;
      lastAppearanceKey = key;

      let scale = 1;
      let borderCol = isRuby
        ? dark
          ? 'rgba(251, 113, 133, 0.62)'
          : 'rgba(190, 18, 60, 0.54)'
        : dark
          ? 'rgba(255, 138, 31, 0.58)'
          : 'rgba(255, 61, 0, 0.52)';
      let bgCol = 'transparent';
      let rot = 0;

      if (variant === 'flame' || variant === 'cta') {
        scale = 1.46;
        borderCol = isRuby ? '#E11D48' : '#FF8A1F';
        bgCol = isRuby
          ? variant === 'flame'
            ? 'rgba(225, 29, 72, 0.14)'
            : 'rgba(190, 18, 60, 0.1)'
          : variant === 'flame'
            ? 'rgba(255, 61, 0, 0.16)'
            : 'rgba(255, 138, 31, 0.12)';
        rot = 45;
      } else if (variant === 'wa') {
        scale = 1.42;
        borderCol = '#16A34A';
        bgCol = 'rgba(22, 163, 74, 0.13)';
        rot = 45;
      } else if (variant === 'detent') {
        scale = 1.22;
        borderCol = isRuby ? '#FB7185' : '#FF8A1F';
        bgCol = isRuby ? 'rgba(251, 113, 133, 0.09)' : 'rgba(255, 138, 31, 0.08)';
      } else if (variant === 'card') {
        scale = 1.3;
        borderCol = isRuby
          ? dark
            ? 'rgba(253, 164, 175, 0.45)'
            : 'rgba(136, 19, 55, 0.34)'
          : dark
            ? 'rgba(255, 255, 255, 0.34)'
            : 'rgba(42, 11, 2, 0.25)';
      } else if (variant === 'text') {
        scale = 0.45;
        borderCol = 'transparent';
      }

      if (pressed) scale *= 0.84;
      curScale = scale;
      curRot = rot;

      ring.style.borderColor = borderCol;
      ring.style.backgroundColor = bgCol;
      ring.style.opacity = visible && variant !== 'text' ? '1' : '0';
      pip.style.opacity = visible && variant !== 'text' ? '1' : '0';

      if (badge.textContent !== labelText) badge.textContent = labelText;
      badge.style.opacity = visible && labelText ? '1' : '0';
    };

    syncThemeRef.current = () => {
      computeAppearance(true);
    };

    const writePip = () => {
      pip.style.transform = `translate3d(${targetX}px, ${targetY}px, 0) translate(-50%, -50%) scale(${pressed ? 0.72 : 1})`;
    };

    const tick = (now: number) => {
      rafId = 0;
      const dt = lastTime ? Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000)) : 1 / 60;
      lastTime = now;

      // Frame-rate-independent smooth exponential follow (snappy 60/120/144Hz tracking)
      const factor = 1 - Math.exp(-20 * dt);
      ringX += (targetX - ringX) * factor;
      ringY += (targetY - ringY) * factor;

      ring.style.transform = `translate3d(${ringX.toFixed(2)}px, ${ringY.toFixed(2)}px, 0) translate(-50%, -50%) scale(${curScale.toFixed(3)}) rotate(${curRot}deg)`;

      const settling = Math.abs(targetX - ringX) > 0.15 || Math.abs(targetY - ringY) > 0.15;
      if (settling && visible) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        lastTime = 0;
      }
    };

    const ensureLoop = () => {
      if (!rafId) rafId = window.requestAnimationFrame(tick);
    };

    const resolveTarget = (el: EventTarget | null) => {
      if (el === lastTarget) return;
      lastTarget = el;

      if (!(el instanceof Element)) {
        variant = 'default';
        labelText = '';
        return;
      }

      if (el.closest('input, textarea, select')) {
        variant = 'text';
        labelText = '';
        return;
      }

      const explicit = el.closest('[data-cursor]');
      if (explicit) {
        const mode = explicit.getAttribute('data-cursor') as CursorVariant | null;
        variant = mode || 'default';
        labelText = explicit.getAttribute('data-cursor-label') || '';
        return;
      }

      if (el.closest('a[href*="wa.me"]')) {
        variant = 'wa';
        labelText = 'WHATSAPP';
        return;
      }

      if (el.closest('a, button, [role="button"], [role="radio"]')) {
        variant = 'cta';
        labelText = '';
        return;
      }

      variant = 'default';
      labelText = '';
    };

    const handleMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      targetX = e.clientX;
      targetY = e.clientY;
      if (!seeded) {
        ringX = targetX;
        ringY = targetY;
        seeded = true;
      }
      visible = true;
      resolveTarget(e.target);
      computeAppearance();
      writePip();
      ensureLoop();
    };

    const handleDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      pressed = true;
      computeAppearance();
      writePip();
      ensureLoop();

      const isRuby = accentRef.current === 'ruby';
      const pulse = document.createElement('div');
      pulse.className = 'studio-click-ring';
      pulse.style.left = `${e.clientX}px`;
      pulse.style.top = `${e.clientY}px`;
      pulse.style.border =
        variant === 'wa'
          ? '1.5px solid rgba(34, 197, 94, 0.85)'
          : isRuby
            ? '1.5px solid rgba(225, 29, 72, 0.85)'
            : '1.5px solid rgba(255, 138, 31, 0.85)';
      document.body.appendChild(pulse);
      window.setTimeout(() => pulse.remove(), 560);
    };

    const handleUp = () => {
      pressed = false;
      computeAppearance();
      writePip();
      ensureLoop();
    };

    const handleLeave = () => {
      visible = false;
      lastTarget = null;
      computeAppearance();
    };

    window.addEventListener('pointermove', handleMove, { passive: true });
    window.addEventListener('pointerdown', handleDown, { passive: true });
    window.addEventListener('pointerup', handleUp, { passive: true });
    document.addEventListener('mouseleave', handleLeave);

    return () => {
      syncThemeRef.current = null;
      if (rafId) window.cancelAnimationFrame(rafId);
      document.body.classList.remove('has-studio-cursor');
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerdown', handleDown);
      window.removeEventListener('pointerup', handleUp);
      document.removeEventListener('mouseleave', handleLeave);
    };
  }, []);

  const tickClass = accent === 'ruby' ? 'bg-[#E11D48]/80' : 'bg-[#FF8A1F]/80';
  const badgeBgClass = accent === 'ruby' ? 'bg-[#260912]' : 'bg-[#180600]';
  const pipColorClass = accent === 'ruby' ? 'bg-[#E11D48]' : 'bg-[#FF8A1F]';

  return (
    <div aria-hidden="true" className="hidden lg:block pointer-events-none">
      {/* Orbital Magnetic Reticle Ring */}
      <div
        ref={ringRef}
        className="fixed left-0 top-0 z-[94] h-10 w-10 rounded-full border-[1.5px] opacity-0 will-change-transform transition-[border-color,background-color,opacity] duration-150 flex items-center justify-center"
        style={{ contain: 'layout style' }}
      >
        <span className={`absolute -top-[3px] left-1/2 -translate-x-1/2 h-1.5 w-[1.5px] rounded-full ${tickClass}`} />
        <span className={`absolute -bottom-[3px] left-1/2 -translate-x-1/2 h-1.5 w-[1.5px] rounded-full ${tickClass}`} />
        <span
          ref={badgeRef}
          className={`absolute -bottom-6 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-2 py-0.5 text-[9px] font-mono-num font-semibold uppercase tracking-[0.16em] text-white border border-white/15 opacity-0 shadow-md ${badgeBgClass}`}
        />
      </div>

      {/* Crisp Optical Center Core (0-frame direct pointer tracking) */}
      <div
        ref={pipRef}
        className={`fixed left-0 top-0 z-[95] h-2 w-2 rounded-full opacity-0 will-change-transform ${pipColorClass}`}
        style={{ contain: 'layout style' }}
      />
    </div>
  );
}
