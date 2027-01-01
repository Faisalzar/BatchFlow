'use client';

import React from 'react';
import { cn } from '@/lib/utils';

interface ShinyTextProps {
  text: string;
  className?: string;
}

export function ShinyText({ text, className }: ShinyTextProps) {
  return (
    <span className={cn('inline-block text-[#BE123C] dark:text-[#FDA4AF] font-medium', className)}>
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
    <span className={cn('text-[#BE123C] dark:text-[#FDA4AF] font-semibold', className)}>
      {children}
    </span>
  );
}
