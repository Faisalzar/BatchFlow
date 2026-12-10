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
        'inline-block bg-gradient-to-r from-[#1D4ED8] via-[#0284C7] to-[#1D4ED8] dark:from-[#3B82F6] dark:via-[#BAE6FD] dark:to-[#3B82F6] bg-clip-text text-transparent animate-shiny-text font-semibold',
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
