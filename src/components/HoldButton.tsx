'use client';

import React, {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';

export type HoldButtonSize = 'xs' | 'sm' | 'md' | 'lg';
export type HoldButtonDirection = 'right' | 'up';

export interface HoldButtonProps {
  children?: ReactNode;
  doneLabel?: ReactNode;
  icon?: ReactNode;
  doneIcon?: ReactNode;
  backgroundColor?: string;
  fillColor?: string;
  textColor?: string;
  fillTextColor?: string;
  size?: HoldButtonSize;
  radius?: number;
  fillDirection?: HoldButtonDirection;
  holdTime?: number;
  releaseTime?: number;
  pressScale?: number;
  wave?: boolean;
  waveAmplitude?: number;
  glow?: boolean;
  resetAfter?: number;
  disabled?: boolean;
  stopPropagation?: boolean;
  title?: string;
  ariaLabel?: string;
  onHold?: () => void;
  onTap?: () => void;
  className?: string;
}

type HoldPhase = 'idle' | 'holding' | 'done';
type InputKind = 'pointer' | 'key' | null;

const TAP_THRESHOLD_MS = 240;
const POINTER_DRIFT_PAD = 12;

const SIZE_STYLES: Record<HoldButtonSize, string> = {
  xs: 'h-7 px-2.5 text-[11px]',
  sm: 'h-8 px-3 text-xs',
  md: 'h-10 px-4 text-[13px]',
  lg: 'h-11 px-5 text-sm',
};

const LABEL_BASE =
  '[grid-area:1/1] inline-flex items-center justify-center gap-1.5 whitespace-nowrap [transition:transform_220ms_var(--hb-ease),opacity_180ms_ease,filter_180ms_ease]';

const HOLD_CSS = `
.bf-hb{--hb-w:0px;--hb-h:0px;--hb-cycles:2;--hb-p:0}
.bf-hb-fill{clip-path:inset(0 calc((1 - var(--hb-p)) * (100% + 0.75 * var(--hb-wave)) - var(--hb-p) * 0.25 * var(--hb-wave)) 0 0)}
.bf-hb[data-direction=up] .bf-hb-fill{clip-path:inset(calc((1 - var(--hb-p)) * (100% + 0.75 * var(--hb-wave)) - var(--hb-p) * 0.25 * var(--hb-wave)) 0 0 0)}
.bf-hb-crest{
  -webkit-mask-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='200' viewBox='0 0 20 200' preserveAspectRatio='none'%3E%3Cpath d='M0 0H10C18 8 18 25.3 10 33.3S2 58.7 10 66.7S18 92 10 100S2 125.3 10 133.3S18 158.7 10 166.7S2 192 10 200H0Z'/%3E%3C/svg%3E");
  mask-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='200' viewBox='0 0 20 200' preserveAspectRatio='none'%3E%3Cpath d='M0 0H10C18 8 18 25.3 10 33.3S2 58.7 10 66.7S18 92 10 100S2 125.3 10 133.3S18 158.7 10 166.7S2 192 10 200H0Z'/%3E%3C/svg%3E");
  -webkit-mask-repeat:repeat-y;
  mask-repeat:repeat-y;
  -webkit-mask-size:var(--hb-wave) calc(var(--hb-h) * 2);
  mask-size:var(--hb-wave) calc(var(--hb-h) * 2);
  -webkit-mask-position-x:calc(-1 * var(--hb-wave) + var(--hb-p) * (var(--hb-w) + var(--hb-wave)));
  mask-position-x:calc(-1 * var(--hb-wave) + var(--hb-p) * (var(--hb-w) + var(--hb-wave)));
  -webkit-mask-position-y:calc(-1 * var(--hb-p) * var(--hb-cycles) * var(--hb-h));
  mask-position-y:calc(-1 * var(--hb-p) * var(--hb-cycles) * var(--hb-h));
}
.bf-hb[data-direction=up] .bf-hb-crest{
  -webkit-mask-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='20' viewBox='0 0 200 20' preserveAspectRatio='none'%3E%3Cpath d='M0 20V10C12 2 38 2 50 10S88 18 100 10S138 2 150 10S188 18 200 10V20Z'/%3E%3C/svg%3E");
  mask-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='20' viewBox='0 0 200 20' preserveAspectRatio='none'%3E%3Cpath d='M0 20V10C12 2 38 2 50 10S88 18 100 10S138 2 150 10S188 18 200 10V20Z'/%3E%3C/svg%3E");
  -webkit-mask-repeat:repeat-x;
  mask-repeat:repeat-x;
  -webkit-mask-size:calc(var(--hb-w) * 2) var(--hb-wave);
  mask-size:calc(var(--hb-w) * 2) var(--hb-wave);
  -webkit-mask-position-x:calc(-1 * var(--hb-p) * var(--hb-cycles) * var(--hb-w));
  mask-position-x:calc(-1 * var(--hb-p) * var(--hb-cycles) * var(--hb-w));
  -webkit-mask-position-y:calc(var(--hb-h) - var(--hb-p) * (var(--hb-h) + var(--hb-wave)));
  mask-position-y:calc(var(--hb-h) - var(--hb-p) * (var(--hb-h) + var(--hb-wave)));
}
@keyframes bf-hb-pulse{
  from{opacity:1;box-shadow:0 0 0 0 color-mix(in srgb,var(--hb-fill) 55%,transparent)}
  to{opacity:0;box-shadow:0 0 0 12px color-mix(in srgb,var(--hb-fill) 0%,transparent)}
}
@media (prefers-reduced-motion:reduce){
  .bf-hb{transform:none!important}
  .bf-hb-fill{clip-path:inset(0)!important;opacity:0;transition:opacity var(--hb-release) ease!important}
  .bf-hb-crest{display:none}
  .bf-hb[data-phase=holding] .bf-hb-fill,.bf-hb[data-phase=done] .bf-hb-fill{opacity:1;transition:opacity var(--hb-hold) linear!important}
  .bf-hb-pulse{animation:none!important}
}
`;

export default function HoldButton({
  children = 'Hold to delete',
  doneLabel = 'Deleted',
  icon = null,
  doneIcon = null,
  backgroundColor = '#fff1f2',
  fillColor = '#be123c',
  textColor = '#be123c',
  fillTextColor = '#ffffff',
  size = 'sm',
  radius = 12,
  fillDirection = 'right',
  holdTime = 1000,
  releaseTime = 200,
  pressScale = 0.97,
  wave = true,
  waveAmplitude = 6,
  glow = true,
  resetAfter = 1000,
  disabled = false,
  stopPropagation = false,
  title,
  ariaLabel,
  onHold,
  onTap,
  className = '',
}: HoldButtonProps) {
  const [phase, setPhase] = useState<HoldPhase>('idle');
  const [input, setInput] = useState<InputKind>(null);
  const phaseRef = useRef<HoldPhase>('idle');
  const inputRef = useRef<InputKind>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const gestureRef = useRef<{ pointerId: number | null; start: number; rect: DOMRect | null }>({
    pointerId: null,
    start: 0,
    rect: null,
  });
  const timersRef = useRef<{ complete: number; reset: number }>({ complete: 0, reset: 0 });
  const animRef = useRef({ raf: 0, p: 0, from: 0, to: 0, start: 0 });
  const hintId = useId();

  const updatePhase = (next: HoldPhase, kind: InputKind = null) => {
    phaseRef.current = next;
    inputRef.current = kind;
    setPhase(next);
    setInput(kind);
  };

  const clearPendingTimers = () => {
    window.clearTimeout(timersRef.current.complete);
    window.clearTimeout(timersRef.current.reset);
  };

  const animateProgress = (target: number, duration: number, easeFn: (t: number) => number) => {
    const m = animRef.current;
    cancelAnimationFrame(m.raf);
    m.from = m.p;
    m.to = target;
    m.start = performance.now();

    const frame = (now: number) => {
      const t = duration > 0 ? Math.min(1, (now - m.start) / duration) : 1;
      m.p = m.from + (m.to - m.from) * easeFn(t);
      btnRef.current?.style.setProperty('--hb-p', m.p.toFixed(4));
      if (t < 1) {
        m.raf = requestAnimationFrame(frame);
        return;
      }
      m.raf = 0;
      if (m.to === 1) finishHold();
    };
    m.raf = requestAnimationFrame(frame);
  };

  const finishHold = () => {
    if (phaseRef.current !== 'holding') return;
    if (performance.now() - gestureRef.current.start < holdTime - 50) return;
    clearPendingTimers();
    updatePhase('done', inputRef.current);
    onHold?.();
    if (resetAfter > 0) {
      timersRef.current.reset = window.setTimeout(() => {
        updatePhase('idle');
        animateProgress(0, releaseTime, (t) => 1 - Math.pow(1 - t, 3));
      }, resetAfter);
    }
  };

  const beginHold = (kind: InputKind) => {
    if (disabled || phaseRef.current !== 'idle') return false;
    const btn = btnRef.current;
    if (!btn) return false;
    if (kind === 'pointer') btn.focus({ preventScroll: true });
    gestureRef.current.start = performance.now();
    gestureRef.current.rect = btn.getBoundingClientRect();
    updatePhase('holding', kind);
    animateProgress(1, holdTime, (t) => t);
    timersRef.current.complete = window.setTimeout(finishHold, holdTime + 90);
    return true;
  };

  const releaseHold = (drifted = false) => {
    if (phaseRef.current !== 'holding') return;
    clearPendingTimers();
    gestureRef.current.pointerId = null;
    const elapsed = performance.now() - gestureRef.current.start;
    updatePhase('idle');
    animateProgress(0, releaseTime, (t) => 1 - Math.pow(1 - t, 3));
    if (!drifted && elapsed < TAP_THRESHOLD_MS) {
      onTap?.();
    }
  };

  const releaseRef = useRef(releaseHold);
  releaseRef.current = releaseHold;

  useEffect(() => {
    if (typeof document !== 'undefined' && !document.getElementById('bf-hold-button-css')) {
      const tag = document.createElement('style');
      tag.id = 'bf-hold-button-css';
      tag.textContent = HOLD_CSS;
      document.head.appendChild(tag);
    }
  }, []);

  useLayoutEffect(() => {
    const btn = btnRef.current;
    if (!btn) return undefined;
    const syncSize = () => {
      btn.style.setProperty('--hb-w', `${btn.offsetWidth}px`);
      btn.style.setProperty('--hb-h', `${btn.offsetHeight}px`);
    };
    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(btn);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (disabled) releaseRef.current(true);
  }, [disabled]);

  useEffect(() => {
    if (phase !== 'holding') return undefined;
    const abort = () => releaseRef.current(true);
    const onHidden = () => {
      if (document.hidden) abort();
    };
    window.addEventListener('blur', abort);
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      window.removeEventListener('blur', abort);
      document.removeEventListener('visibilitychange', onHidden);
    };
  }, [phase]);

  useEffect(() => {
    const timers = timersRef.current;
    const anim = animRef.current;
    return () => {
      window.clearTimeout(timers.complete);
      window.clearTimeout(timers.reset);
      cancelAnimationFrame(anim.raf);
    };
  }, []);

  const direction: HoldButtonDirection = fillDirection === 'up' ? 'up' : 'right';

  const labelLayers = (
    <>
      <span
        className={`${LABEL_BASE} group-data-[phase=done]:opacity-0 group-data-[phase=done]:blur-[2px]`}
        aria-hidden={phase === 'done'}
      >
        {icon ? <span className="inline-flex shrink-0 [&>svg]:block">{icon}</span> : null}
        {children}
      </span>
      <span
        className={`${LABEL_BASE} opacity-0 blur-[2px] [transform:translateY(3px)] group-data-[phase=done]:[transform:translateY(0)] group-data-[phase=done]:opacity-100 group-data-[phase=done]:blur-0`}
        aria-hidden={phase !== 'done'}
      >
        {doneIcon ? <span className="inline-flex shrink-0 [&>svg]:block">{doneIcon}</span> : null}
        {doneLabel}
      </span>
    </>
  );

  const vars = {
    '--hb-radius': `${radius}px`,
    '--hb-bg': backgroundColor,
    '--hb-fill': fillColor,
    '--hb-text': textColor,
    '--hb-fill-text': fillTextColor,
    '--hb-hold': `${holdTime}ms`,
    '--hb-cycles': holdTime / 1100,
    '--hb-release': `${releaseTime}ms`,
    '--hb-press': pressScale,
    '--hb-wave': `${wave ? waveAmplitude : 0}px`,
    '--hb-ease': 'cubic-bezier(0.23, 1, 0.32, 1)',
    '--hb-shadow': 'inset 0 0 0 1px color-mix(in srgb, var(--hb-fill) 24%, transparent)',
    '--hb-glow':
      'var(--hb-shadow), 0 6px 18px -4px color-mix(in srgb, var(--hb-fill) 42%, transparent)',
  } as CSSProperties;

  return (
    <button
      ref={btnRef}
      type="button"
      disabled={disabled}
      title={title}
      aria-label={ariaLabel}
      aria-describedby={hintId}
      aria-live="polite"
      data-phase={phase}
      data-input={input ?? undefined}
      data-direction={direction}
      data-glow={glow ? 'true' : undefined}
      style={vars}
      onClick={(e) => {
        if (stopPropagation) e.stopPropagation();
      }}
      onPointerDown={(e) => {
        if (stopPropagation) e.stopPropagation();
        if (e.button !== 0 || !e.isPrimary || gestureRef.current.pointerId !== null) return;
        if (!beginHold('pointer')) return;
        gestureRef.current.pointerId = e.pointerId;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore environments without pointer capture
        }
      }}
      onPointerMove={(e) => {
        if (e.pointerId !== gestureRef.current.pointerId) return;
        const r = gestureRef.current.rect;
        if (!r) return;
        const out =
          e.clientX < r.left - POINTER_DRIFT_PAD ||
          e.clientX > r.right + POINTER_DRIFT_PAD ||
          e.clientY < r.top - POINTER_DRIFT_PAD ||
          e.clientY > r.bottom + POINTER_DRIFT_PAD;
        if (out) {
          gestureRef.current.pointerId = null;
          releaseHold(true);
        }
      }}
      onPointerUp={(e) => {
        if (e.pointerId !== gestureRef.current.pointerId) return;
        gestureRef.current.pointerId = null;
        try {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore
        }
        releaseHold(false);
      }}
      onPointerCancel={(e) => {
        if (e.pointerId !== gestureRef.current.pointerId) return;
        gestureRef.current.pointerId = null;
        releaseHold(true);
      }}
      onLostPointerCapture={(e) => {
        if (e.pointerId !== gestureRef.current.pointerId) return;
        gestureRef.current.pointerId = null;
        releaseHold(true);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== 'touch' && e.pointerId === gestureRef.current.pointerId) {
          gestureRef.current.pointerId = null;
          releaseHold(true);
        }
      }}
      onBlur={() => releaseHold(true)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          releaseHold(true);
          return;
        }
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          if (!e.repeat) beginHold('key');
        }
      }}
      onKeyUp={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          if (inputRef.current === 'key') releaseHold(false);
        }
      }}
      onContextMenu={(e) => e.preventDefault()}
      className={`bf-hb group relative isolate m-0 inline-grid cursor-pointer touch-manipulation select-none place-items-center border-0 font-semibold leading-none tracking-[-0.01em] outline-none [-webkit-tap-highlight-color:transparent] [-webkit-touch-callout:none] [background:var(--hb-bg)] [border-radius:var(--hb-radius)] [color:var(--hb-text)] [box-shadow:var(--hb-shadow)] [transition:transform_160ms_var(--hb-ease),background-color_160ms_ease,box-shadow_var(--hb-release)_var(--hb-ease)] data-[phase=holding]:[transform:scale(var(--hb-press))] data-[glow=true]:data-[phase=holding]:[box-shadow:var(--hb-glow)] data-[glow=true]:data-[phase=done]:[box-shadow:var(--hb-glow)] focus-visible:ring-2 focus-visible:ring-[#E11D48]/50 disabled:pointer-events-none disabled:cursor-default disabled:opacity-50 ${SIZE_STYLES[size]} ${className}`}
    >
      <span
        className="bf-hb-pulse pointer-events-none absolute inset-0 z-0 opacity-0 [border-radius:var(--hb-radius)] group-data-[glow=true]:group-data-[phase=done]:[animation:bf-hb-pulse_600ms_var(--hb-ease)_forwards]"
        aria-hidden="true"
      />
      <span className="relative z-[2] grid place-items-center">{labelLayers}</span>
      <span
        className="pointer-events-none absolute inset-0 z-[3] [clip-path:inset(0_round_var(--hb-radius))]"
        aria-hidden="true"
      >
        <span className="bf-hb-fill absolute inset-0 grid place-items-center [background:var(--hb-fill)] [color:var(--hb-fill-text)]">
          <span className="grid place-items-center">{labelLayers}</span>
        </span>
        <span className="bf-hb-crest absolute inset-0 grid place-items-center [background:var(--hb-fill)] [color:var(--hb-fill-text)]">
          <span className="grid place-items-center">{labelLayers}</span>
        </span>
      </span>
      <span id={hintId} className="sr-only">
        Press and hold to confirm action
      </span>
    </button>
  );
}
