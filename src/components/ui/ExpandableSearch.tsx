'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface ExpandableSearchProps {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  expandedWidthClass?: string;
  alwaysOpenOnMobile?: boolean;
  className?: string;
}

/**
 * Icon-first expandable search control:
 * clicking the Search trigger smoothly unrolls the field while sliding adjacent controls aside.
 */
export function ExpandableSearch({
  value,
  onChange,
  placeholder = 'Search',
  ariaLabel = 'Search',
  expandedWidthClass = 'w-full sm:w-64',
  alwaysOpenOnMobile = false,
  className,
}: ExpandableSearchProps) {
  const [open, setOpen] = useState(Boolean(value));
  const inputRef = useRef<HTMLInputElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const isExpanded = open || Boolean(value) || alwaysOpenOnMobile;

  useEffect(() => {
    if (value) setOpen(true);
  }, [value]);

  const handleExpand = () => {
    setOpen(true);
    window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  };

  const handleCollapseIfEmpty = () => {
    if (!value && !alwaysOpenOnMobile) {
      setOpen(false);
    }
  };

  return (
    <motion.div
      ref={containerRef}
      layout
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className={cn(
        'relative flex items-center h-9 rounded-[10px] border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] shadow-2xs overflow-hidden transition-colors focus-within:border-[#BE123C] dark:focus-within:border-[#E11D48]',
        isExpanded ? expandedWidthClass : 'w-9 justify-center hover:border-[#BE123C]/40 dark:hover:border-rose-300/30',
        className
      )}
    >
      <motion.button
        layout="position"
        type="button"
        onClick={handleExpand}
        aria-label={ariaLabel}
        aria-expanded={isExpanded}
        title={ariaLabel}
        className={cn(
          'flex items-center justify-center shrink-0 text-[#765F66] dark:text-rose-200/65 hover:text-[#BE123C] dark:hover:text-[#FDA4AF] transition-colors cursor-pointer',
          isExpanded ? 'h-9 w-9 pl-0.5' : 'h-9 w-9'
        )}
      >
        <Search className="h-3.5 w-3.5" />
      </motion.button>

      <AnimatePresence initial={false}>
        {isExpanded && (
          <motion.div
            key="search-field"
            initial={{ opacity: 0, clipPath: 'inset(0 100% 0 0)' }}
            animate={{ opacity: 1, clipPath: 'inset(0 0% 0 0)' }}
            exit={{ opacity: 0, clipPath: 'inset(0 100% 0 0)' }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-1 items-center min-w-0 pr-1.5"
          >
            <input
              ref={inputRef}
              type="text"
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onBlur={handleCollapseIfEmpty}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  if (value) {
                    onChange('');
                  } else if (!alwaysOpenOnMobile) {
                    setOpen(false);
                    inputRef.current?.blur();
                  }
                }
              }}
              placeholder={placeholder}
              aria-label={ariaLabel}
              className="w-full min-w-0 bg-transparent text-xs text-[#1B0D11] dark:text-[#FDF2F4] placeholder:text-[#765F66] dark:placeholder:text-rose-200/45 outline-none"
            />
            {value ? (
              <button
                type="button"
                aria-label="Clear search"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange('');
                  inputRef.current?.focus();
                }}
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#765F66] hover:text-[#BE123C] dark:hover:text-white hover:bg-[#FFF1F2] dark:hover:bg-white/10 cursor-pointer transition-colors"
              >
                <X className="h-3 w-3" />
              </button>
            ) : !alwaysOpenOnMobile ? (
              <button
                type="button"
                aria-label="Collapse search"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setOpen(false)}
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#765F66] hover:text-[#BE123C] dark:hover:text-white hover:bg-[#FFF1F2] dark:hover:bg-white/10 cursor-pointer transition-colors"
              >
                <X className="h-3 w-3" />
              </button>
            ) : null}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
