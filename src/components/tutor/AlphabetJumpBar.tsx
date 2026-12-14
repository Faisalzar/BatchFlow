'use client';

import { useMemo } from 'react';
import { ALPHABET_LETTERS, getStudentAlphabetLetter } from '@/lib/alphabet';

interface AlphabetJumpBarProps {
  /** All currently level/search-matched students BEFORE letter filtering */
  students: Array<{ full_name: string }>;
  /** Currently selected letter (`'All'` or `'A'..'Z'` or `'#'`) */
  selectedLetter: string;
  onSelectLetter: (letter: string) => void;
  className?: string;
}

export function AlphabetJumpBar({
  students,
  selectedLetter,
  onSelectLetter,
  className = '',
}: AlphabetJumpBarProps) {
  const countsByLetter = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of students) {
      const l = getStudentAlphabetLetter(s.full_name);
      map[l] = (map[l] || 0) + 1;
    }
    return map;
  }, [students]);

  const hasNumericOrSymbol = (countsByLetter['#'] || 0) > 0;
  const displayLetters = hasNumericOrSymbol
    ? [...ALPHABET_LETTERS, '#']
    : ALPHABET_LETTERS;

  return (
    <div
      className={`rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] px-3 py-2.5 shadow-editorial ${className}`}
      role="navigation"
      aria-label="Filter students by starting alphabet"
    >
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={() => onSelectLetter('All')}
          className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold transition-all whitespace-nowrap ${
            selectedLetter === 'All'
              ? 'bg-[#1D4ED8] text-white shadow-xs'
              : 'bg-zinc-100 dark:bg-white/[0.06] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-white/[0.1]'
          }`}
        >
          All ({students.length})
        </button>

        {displayLetters.map((letter) => {
          const count = countsByLetter[letter] || 0;
          const isSelected = selectedLetter === letter;
          const isAvailable = count > 0;
          return (
            <button
              key={letter}
              type="button"
              disabled={!isAvailable && !isSelected}
              onClick={() => onSelectLetter(isSelected ? 'All' : letter)}
              title={isAvailable ? `${count} student${count === 1 ? '' : 's'} starting with ${letter}` : `No students under ${letter}`}
              className={`min-w-[26px] h-7 px-1 rounded-lg text-[11px] font-mono font-semibold transition-all flex items-center justify-center ${
                isSelected
                  ? 'bg-[#1D4ED8] text-white shadow-xs ring-2 ring-[#1D4ED8]/20'
                  : isAvailable
                  ? 'bg-zinc-50 dark:bg-white/[0.04] text-zinc-800 dark:text-zinc-200 border border-[#E4E4E7] dark:border-white/[0.08] hover:border-[#1D4ED8]/50 hover:text-[#1D4ED8] dark:hover:text-blue-400'
                  : 'text-zinc-300 dark:text-zinc-700 cursor-not-allowed'
              }`}
            >
              {letter}
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface AlphabetSectionHeaderProps {
  letter: string;
  count: number;
  className?: string;
}

/**
 * Sticky-friendly editorial section header displayed directly above each A–Z group of student cards.
 */
export function AlphabetSectionHeader({
  letter,
  count,
  className = '',
}: AlphabetSectionHeaderProps) {
  return (
    <div
      className={`flex items-center gap-3 px-1 pt-2 pb-1 ${className}`}
      aria-label={`Section ${letter}`}
    >
      <div className="h-8 w-8 rounded-xl bg-[#1D4ED8]/10 dark:bg-blue-500/15 border border-[#1D4ED8]/25 dark:border-blue-500/30 flex items-center justify-center text-sm font-mono font-bold text-[#1D4ED8] dark:text-blue-400 shrink-0 shadow-xs">
        {letter}
      </div>
      <div className="h-px flex-1 bg-gradient-to-r from-[#E4E4E7] dark:from-white/[0.1] to-transparent" />
      <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 tabular-nums">
        {count} {count === 1 ? 'student' : 'students'}
      </span>
    </div>
  );
}
