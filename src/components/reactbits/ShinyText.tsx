'use client';

import React from 'react';
import { cn } from '@/lib/utils';

interface ShinyTextProps {
  text: string;
  className?: string;
}

export function ShinyText({ text, className }: ShinyTextProps) {
  return (
    <span
      className={cn(
        'inline-block bg-gradient-to-r from-[#09090B] via-[#1D4ED8] to-[#09090B] dark:from-zinc-200 dark:via-[#60A5FA] dark:to-zinc-200 bg-clip-text text-transparent animate-shiny-text font-medium',
        className
      )}
    >
      {text}
    </span>
  );
}

interface GradientTextProps {
  children: React.ReactNode;
  className?: string;
}

export function GradientText({ children, className }: GradientTextProps) {
  return (
    <span className={cn('text-[#1D4ED8] dark:text-[#3B82F6] font-semibold', className)}>
      {children}
    </span>
  );
}
