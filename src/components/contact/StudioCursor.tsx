'use client';

import { useEffect, useRef } from 'react';

type CursorVariant = 'default' | 'cta' | 'flame' | 'wa' | 'card' | 'detent' | 'text';

/**
 * Optical desktop crosshair + damped magnetic outer reticle themed in Warm Ember accents (#FF3D00 / #FF8A1F).
 * Disables cleanly on touch/coarse screens and when prefers-reduced-motion is enabled.
 */
export function StudioCursor({ isDark }: { isDark: boolean }) {
  const pipRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);
  const badgeRef = useRef<HTMLSpanElement | null>(null);
  const darkRef = useRef(isDark);

  useEffect(() => {
    darkRef.current = isDark;
  }, [isDark]);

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
    let rafId = 0;

    const applyAppearance = () => {
      const dark = darkRef.current;
      let scale = 1;
      let borderCol = dark ? 'rgba(255, 138, 31, 0.58)' : 'rgba(255, 61, 0, 0.52)';
      let bgCol = 'transparent';
      let rot = 0;

      if (variant === 'flame' || variant === 'cta') {
        scale = 1.5;
        borderCol = '#FF8A1F';
        bgCol = variant === 'flame' ? 'rgba(255, 61, 0, 0.16)' : 'rgba(255, 138, 31, 0.12)';
        rot = 45;
      } else if (variant === 'wa') {
        scale = 1.44;
        borderCol = '#16A34A';
        bgCol = 'rgba(22, 163, 74, 0.13)';
        rot = 45;
      } else if (variant === 'detent') {
        scale = 1.24;
        borderCol = '#FF8A1F';
        bgCol = 'rgba(255, 138, 31, 0.08)';
      } else if (variant === 'card') {
        scale = 1.32;
        borderCol = dark ? 'rgba(255, 255, 255, 0.34)' : 'rgba(42, 11, 2, 0.25)';
      } else if (variant === 'text') {
        scale = 0.45;
        borderCol = 'transparent';
      }

      if (pressed) scale *= 0.84;

      ring.style.borderColor = borderCol;
      ring.style.backgroundColor = bgCol;
      ring.style.opacity = visible && variant !== 'text' ? '1' : '0';
      pip.style.opacity = visible && variant !== 'text' ? '1' : '0';

      badge.textContent = labelText;
      badge.style.opacity = visible && labelText ? '1' : '0';

      return { scale, rot };
    };

    const tick = () => {
      rafId = 0;
      ringX += (targetX - ringX) * 0.17;
      ringY += (targetY - ringY) * 0.17;
      const { scale, rot } = applyAppearance();

      pip.style.transform = `translate3d(${targetX.toFixed(1)}px, ${targetY.toFixed(1)}px, 0) translate(-50%, -50%) scale(${pressed ? 0.72 : 1})`;
      ring.style.transform = `translate3d(${ringX.toFixed(1)}px, ${ringY.toFixed(1)}px, 0) translate(-50%, -50%) scale(${scale.toFixed(3)}) rotate(${rot}deg)`;

      const settling = Math.abs(targetX - ringX) > 0.2 || Math.abs(targetY - ringY) > 0.2;
      if (settling && visible) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const ensureLoop = () => {
      if (!rafId) rafId = window.requestAnimationFrame(tick);
    };

    const resolveTarget = (el: EventTarget | null) => {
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
      ensureLoop();
    };

    const handleDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      pressed = true;
      ensureLoop();

      const pulse = document.createElement('div');
      pulse.className = 'studio-click-ring';
      pulse.style.left = `${e.clientX}px`;
      pulse.style.top = `${e.clientY}px`;
      pulse.style.border =
        variant === 'wa'
          ? '1.5px solid rgba(34, 197, 94, 0.85)'
          : '1.5px solid rgba(255, 138, 31, 0.85)';
      document.body.appendChild(pulse);
      window.setTimeout(() => pulse.remove(), 580);
    };

    const handleUp = () => {
      pressed = false;
      ensureLoop();
    };

    const handleLeave = () => {
      visible = false;
      applyAppearance();
    };

    window.addEventListener('pointermove', handleMove, { passive: true });
    window.addEventListener('pointerdown', handleDown, { passive: true });
    window.addEventListener('pointerup', handleUp, { passive: true });
    document.addEventListener('mouseleave', handleLeave);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      document.body.classList.remove('has-studio-cursor');
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerdown', handleDown);
      window.removeEventListener('pointerup', handleUp);
      document.removeEventListener('mouseleave', handleLeave);
    };
  }, []);

  return (
    <div aria-hidden="true" className="hidden lg:block pointer-events-none">
      {/* Orbital Magnetic Reticle Ring */}
      <div
        ref={ringRef}
        className="fixed left-0 top-0 z-[94] h-10 w-10 rounded-full border-[1.5px] opacity-0 will-change-transform transition-[width,height,border-color,background-color,opacity] duration-200 flex items-center justify-center"
      >
        <span className="absolute -top-[3px] left-1/2 -translate-x-1/2 h-1.5 w-[1.5px] rounded-full bg-[#FF8A1F]/80" />
        <span className="absolute -bottom-[3px] left-1/2 -translate-x-1/2 h-1.5 w-[1.5px] rounded-full bg-[#FF8A1F]/80" />
        <span
          ref={badgeRef}
          className="absolute -bottom-6 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-2 py-0.5 text-[9px] font-mono-num font-semibold uppercase tracking-[0.16em] bg-[#180600] text-white border border-white/15 opacity-0 shadow-md"
        />
      </div>

      {/* Crisp Optical Center Core */}
      <div
        ref={pipRef}
        className="fixed left-0 top-0 z-[95] h-2 w-2 rounded-full opacity-0 will-change-transform transition-opacity duration-150 bg-[#FF8A1F] shadow-[0_0_12px_rgba(255,61,0,0.85)]"
      />
    </div>
  );
}
