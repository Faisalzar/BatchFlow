'use client';

import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { motion } from 'framer-motion';
import { Moon, Sun } from 'lucide-react';
import { cn } from '@/lib/utils';

type Theme = 'light' | 'dark';

interface ThemeRipple {
  id: number;
  x: number;
  y: number;
  size: number;
  toDark: boolean;
}

interface ThemeContextValue {
  theme: Theme;
  toggleTheme: (origin?: { x: number; y: number }) => void;
  setTheme: (theme: Theme) => void;
}

type ViewTransitionDoc = Document & {
  startViewTransition?: (updateCallback: () => void) => {
    ready: Promise<void>;
    finished: Promise<void>;
  };
};

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'light',
  toggleTheme: () => {},
  setTheme: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>('light');
  const [inkWash, setInkWash] = useState<ThemeRipple | null>(null);
  const rippleTimerRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      const stored = localStorage.getItem('classora_theme');
      const initial: Theme = stored === 'dark' ? 'dark' : 'light';
      setThemeState(initial);
      document.documentElement.classList.toggle('dark', initial === 'dark');
    } catch {
      document.documentElement.classList.remove('dark');
    }
    return () => {
      if (rippleTimerRef.current) window.clearTimeout(rippleTimerRef.current);
    };
  }, []);

  const applyTheme = (next: Theme) => {
    setThemeState(next);
    try {
      localStorage.setItem('classora_theme', next);
    } catch {
      // Ignore storage errors
    }
    document.documentElement.classList.toggle('dark', next === 'dark');
  };

  const setTheme = (next: Theme) => {
    applyTheme(next);
  };

  const toggleTheme = (origin?: { x: number; y: number }) => {
    const next: Theme = theme === 'light' ? 'dark' : 'light';
    const w = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const h = typeof window !== 'undefined' ? window.innerHeight : 720;
    const cx = origin?.x ?? w / 2;
    const cy = origin?.y ?? h / 2;
    const maxRadius = Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy)) * 1.06;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion) {
      applyTheme(next);
      return;
    }

    // Ink bleed meniscus advancing along the View Transition wipe from toggle origin
    setInkWash({
      id: Date.now(),
      x: cx,
      y: cy,
      size: maxRadius * 2,
      toDark: next === 'dark',
    });
    if (rippleTimerRef.current) window.clearTimeout(rippleTimerRef.current);
    rippleTimerRef.current = window.setTimeout(() => setInkWash(null), 740);

    const doc = document as ViewTransitionDoc;
    if (typeof doc.startViewTransition === 'function') {
      const transition = doc.startViewTransition(() => {
        flushSync(() => {
          applyTheme(next);
        });
      });

      void transition.ready
        .then(() => {
          document.documentElement.animate(
            {
              clipPath: [
                `circle(0px at ${cx}px ${cy}px)`,
                `circle(${maxRadius}px at ${cx}px ${cy}px)`,
              ],
            },
            {
              duration: 680,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
              pseudoElement: '::view-transition-new(root)',
            }
          );
        })
        .catch(() => {
          // Graceful fallback if View Transition aborts mid-switch
        });
      return;
    }

    applyTheme(next);
  };

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, setTheme }}>
      {children}
      {inkWash && (
        <div
          key={inkWash.id}
          aria-hidden="true"
          className="pointer-events-none fixed z-[99999] rounded-full animate-theme-ink-wipe"
          style={{
            left: `${inkWash.x}px`,
            top: `${inkWash.y}px`,
            width: `${inkWash.size}px`,
            height: `${inkWash.size}px`,
            background: inkWash.toDark
              ? 'radial-gradient(circle, transparent 84%, rgba(14, 3, 7, 0.36) 94%, rgba(136, 19, 55, 0.14) 98%, transparent 100%)'
              : 'radial-gradient(circle, transparent 84%, rgba(235, 227, 226, 0.42) 94%, rgba(190, 18, 60, 0.08) 98%, transparent 100%)',
          }}
        />
      )}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}

/**
 * Tactile Sun/Moon switch with squash-and-stretch knob physics triggering an ink wipe from click origin.
 */
export function ThemeToggle({
  className,
  variant = 'default',
}: {
  className?: string;
  variant?: 'default' | 'ruby';
}) {
  const { theme, toggleTheme } = useTheme();
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const isDark = theme === 'dark';
  const isRuby = variant === 'ruby';
  const [squashKey, setSquashKey] = useState(0);
  const prevDarkRef = useRef(isDark);

  useEffect(() => {
    if (prevDarkRef.current !== isDark) {
      prevDarkRef.current = isDark;
      setSquashKey((n) => n + 1);
    }
  }, [isDark]);

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = btnRef.current?.getBoundingClientRect();
    const x = e.clientX > 0 ? e.clientX : rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
    const y = e.clientY > 0 ? e.clientY : rect ? rect.top + rect.height / 2 : window.innerHeight / 2;
    toggleTheme({ x, y });
  };

  return (
    <motion.button
      ref={btnRef}
      type="button"
      role="switch"
      aria-checked={isDark}
      onClick={handleClick}
      whileTap={{ scale: 0.94 }}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={cn(
        'relative inline-flex h-9 w-[68px] shrink-0 items-center justify-between rounded-full border p-1 transition-colors duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2',
        isRuby
          ? isDark
            ? 'border-rose-200/20 bg-[#260912] shadow-inner focus-visible:outline-[#FDA4AF]'
            : 'border-rose-950/15 bg-white/90 shadow-inner focus-visible:outline-[#BE123C]'
          : isDark
            ? 'border-white/12 bg-[#14161D] shadow-inner focus-visible:outline-[#1D4ED8]'
            : 'border-[#E4E4E7] bg-[#F4F4F5] shadow-inner focus-visible:outline-[#1D4ED8]',
        className
      )}
    >
      {/* Squash & Stretch Sliding Circular Knob */}
      <motion.span
        key={squashKey}
        initial={false}
        animate={{
          x: isDark ? 32 : 0,
          scaleX: squashKey > 0 ? [1, 1.48, 0.9, 1] : 1,
          scaleY: squashKey > 0 ? [1, 0.8, 1.06, 1] : 1,
        }}
        transition={{
          x: { type: 'spring', stiffness: 490, damping: 32 },
          scaleX: { duration: 0.4, times: [0, 0.34, 0.72, 1], ease: [0.22, 1, 0.36, 1] },
          scaleY: { duration: 0.4, times: [0, 0.34, 0.72, 1], ease: [0.22, 1, 0.36, 1] },
        }}
        style={{ transformOrigin: isDark ? 'right center' : 'left center' }}
        className={cn(
          'absolute top-1 left-1 h-[26px] w-[26px] rounded-full shadow-sm transition-colors duration-200',
          isDark
            ? isRuby
              ? 'bg-[#E11D48] ring-1 ring-[#FDA4AF]/60'
              : 'bg-[#1D4ED8] ring-1 ring-[#60A5FA]/50'
            : 'bg-white ring-1 ring-black/5'
        )}
      />

      {/* Sun Side */}
      <span
        className={cn(
          'relative z-10 flex h-[26px] w-[26px] items-center justify-center transition-colors duration-200',
          !isDark ? 'text-amber-600' : 'text-zinc-400 hover:text-white'
        )}
      >
        <motion.span
          animate={{ rotate: isDark ? -32 : 0, scale: isDark ? 0.82 : 1 }}
          transition={{ type: 'spring', stiffness: 320, damping: 20 }}
          className="flex items-center justify-center"
        >
          <Sun className="h-3.5 w-3.5" strokeWidth={2.2} />
        </motion.span>
      </span>

      {/* Moon Side */}
      <span
        className={cn(
          'relative z-10 flex h-[26px] w-[26px] items-center justify-center transition-colors duration-200',
          isDark ? 'text-white' : 'text-zinc-400 hover:text-[#BE123C]'
        )}
      >
        <motion.span
          animate={{ rotate: isDark ? 0 : 32, scale: isDark ? 1 : 0.82 }}
          transition={{ type: 'spring', stiffness: 320, damping: 20 }}
          className="flex items-center justify-center"
        >
          <Moon className="h-3.5 w-3.5" strokeWidth={2.2} />
        </motion.span>
      </span>
    </motion.button>
  );
}
