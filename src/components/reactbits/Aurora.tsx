'use client';

import React from 'react';
import { DotGrid } from './DotGrid';

interface AuroraProps {
  className?: string;
  children?: React.ReactNode;
}

/**
 * Editorial architectural surface canvas (uses interactive DotGrid with restrained Cobalt tint).
 */
export function Aurora({ className, children }: AuroraProps) {
  return <DotGrid className={className}>{children}</DotGrid>;
}
