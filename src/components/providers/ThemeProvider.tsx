'use client';

import React, { createContext, useContext, useEffect, useId, useState } from 'react';
import { motion } from 'framer-motion';
import { Moon, Sun } from 'lucide-react';
import { cn } from '@/lib/utils';

type Theme = 'light' | 'dark';

interface ThemeContextValue {
  theme: Theme;
  toggleTheme: () => void;
  setTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'light',
  toggleTheme: () => {},
  setTheme: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>('light');

  useEffect(() => {
    try {
      const stored = localStorage.getItem('classora_theme');
      const initial: Theme = stored === 'dark' ? 'dark' : 'light';
      setThemeState(initial);
      document.documentElement.classList.toggle('dark', initial === 'dark');
    } catch {
      document.documentElement.classList.remove('dark');
    }
  }, []);

  const setTheme = (next: Theme) => {
    setThemeState(next);
    try {
      localStorage.setItem('classora_theme', next);
    } catch {
      // Ignore storage errors
    }
    document.documentElement.classList.toggle('dark', next === 'dark');
  };

  const toggleTheme = () => {
    setTheme(theme === 'light' ? 'dark' : 'light');
  };

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}

/**
 * Tactile spring-animated segmented Sun/Moon theme switch.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const { theme, toggleTheme } = useTheme();
  const switchId = useId();
  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      onClick={toggleTheme}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={cn(
        'relative inline-flex h-9 w-[68px] shrink-0 items-center justify-between rounded-full border p-1 transition-colors duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8]',
        isDark
          ? 'border-white/12 bg-[#14161D] shadow-inner'
          : 'border-[#E4E4E7] bg-[#F4F4F5] shadow-inner',
        className
      )}
    >
      {/* Active Pill Knob */}
      <motion.span
        layout
        layoutId={`theme-switch-knob-${switchId}`}
        transition={{ type: 'spring', stiffness: 460, damping: 30 }}
        className={cn(
          'absolute top-1 h-[26px] w-[28px] rounded-full shadow-sm',
          isDark
            ? 'left-[34px] bg-[#1D4ED8] ring-1 ring-[#60A5FA]/50'
            : 'left-1 bg-white ring-1 ring-black/5'
        )}
      />

      {/* Sun Side */}
      <span
        className={cn(
          'relative z-10 flex h-[26px] w-[28px] items-center justify-center transition-colors duration-200',
          !isDark ? 'text-amber-500' : 'text-zinc-500 hover:text-zinc-300'
        )}
      >
        <motion.span
          animate={{ rotate: isDark ? -25 : 0, scale: isDark ? 0.85 : 1 }}
          transition={{ type: 'spring', stiffness: 320, damping: 22 }}
          className="flex items-center justify-center"
        >
          <Sun className="h-3.5 w-3.5" strokeWidth={2.2} />
        </motion.span>
      </span>

      {/* Moon Side */}
      <span
        className={cn(
          'relative z-10 flex h-[26px] w-[28px] items-center justify-center transition-colors duration-200',
          isDark ? 'text-white' : 'text-zinc-400 hover:text-[#1D4ED8]'
        )}
      >
        <motion.span
          animate={{ rotate: isDark ? 0 : 25, scale: isDark ? 1 : 0.85 }}
          transition={{ type: 'spring', stiffness: 320, damping: 22 }}
          className="flex items-center justify-center"
        >
          <Moon className="h-3.5 w-3.5" strokeWidth={2.2} />
        </motion.span>
      </span>
    </button>
  );
}
