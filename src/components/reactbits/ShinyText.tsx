'use client';

import React from 'react';
import { cn } from '@/lib/utils';

interface ShinyTextProps {
  text: string;
  className?: string;
}

export function ShinyText({ text, className }: ShinyTextProps) {
  return (
    <span className={cn('inline-block text-[#1D4ED8] dark:text-[#3B82F6] font-medium', className)}>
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
