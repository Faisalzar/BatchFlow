'use client';

import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';

export interface SquashToggleProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label?: string;
  description?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
  tone?: 'brand' | 'ruby' | 'emerald';
  id?: string;
  className?: string;
}

/**
 * Tactile boolean switch with squash-and-stretch knob physics:
 * the circular thumb stretches horizontally as it slides across the track, then snaps back round.
 */
export function SquashToggle({
  checked,
  onCheckedChange,
  label,
  description,
  disabled = false,
  size = 'md',
  tone = 'brand',
  id,
  className,
}: SquashToggleProps) {
  const [animSeq, setAnimSeq] = useState(0);
  const prevCheckedRef = useRef(checked);

  useEffect(() => {
    if (prevCheckedRef.current !== checked) {
      prevCheckedRef.current = checked;
      setAnimSeq((n) => n + 1);
    }
  }, [checked]);

  const isSm = size === 'sm';
  const trackW = isSm ? 40 : 48;
  const trackH = isSm ? 22 : 26;
  const knobSize = isSm ? 16 : 20;
  const pad = 3;
  const travelX = trackW - knobSize - pad * 2;

  const activeTrackClass =
    tone === 'ruby'
      ? 'bg-[#BE123C] dark:bg-[#E11D48] border-[#9F1239] dark:border-[#FB7185]/40'
      : tone === 'emerald'
        ? 'bg-[#059669] dark:bg-emerald-600 border-[#047857] dark:border-emerald-400/40'
        : 'bg-[#1D4ED8] dark:bg-[#3B82F6] border-[#1E40AF] dark:border-blue-400/40';

  const switchControl = (
    <motion.button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      whileTap={disabled ? undefined : { scale: 0.95 }}
      onClick={() => {
        if (!disabled) onCheckedChange(!checked);
      }}
      style={{ width: trackW, height: trackH }}
      className={cn(
        'relative inline-flex shrink-0 items-center rounded-full border p-[3px] transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
        checked
          ? activeTrackClass
          : 'border-zinc-300 dark:border-white/15 bg-zinc-200 dark:bg-zinc-800'
      )}
    >
      <motion.span
        key={animSeq}
        initial={false}
        animate={{
          x: checked ? travelX : 0,
          scaleX: animSeq > 0 ? [1, 1.44, 0.92, 1] : 1,
          scaleY: animSeq > 0 ? [1, 0.82, 1.05, 1] : 1,
        }}
        transition={{
          x: { type: 'spring', stiffness: 520, damping: 32 },
          scaleX: { duration: 0.36, times: [0, 0.34, 0.72, 1], ease: [0.22, 1, 0.36, 1] },
          scaleY: { duration: 0.36, times: [0, 0.34, 0.72, 1], ease: [0.22, 1, 0.36, 1] },
        }}
        style={{
          width: knobSize,
          height: knobSize,
          transformOrigin: checked ? 'right center' : 'left center',
        }}
        className="rounded-full bg-white shadow-sm"
      />
    </motion.button>
  );

  if (!label && !description) {
    return <span className={className}>{switchControl}</span>;
  }

  return (
    <div className={cn('flex items-center justify-between gap-3', className)}>
      <div className="min-w-0">
        {label && (
          <label
            htmlFor={id}
            onClick={() => {
              if (!id && !disabled) onCheckedChange(!checked);
            }}
            className="block text-xs font-medium text-[#09090B] dark:text-zinc-100 cursor-pointer select-none"
          >
            {label}
          </label>
        )}
        {description && (
          <p className="text-[11px] text-[#52525B] dark:text-zinc-400 leading-snug mt-0.5">
            {description}
          </p>
        )}
      </div>
      {switchControl}
    </div>
  );
}
