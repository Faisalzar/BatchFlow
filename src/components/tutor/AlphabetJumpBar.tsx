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
      className={`rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] px-3 py-2.5 shadow-editorial ${className}`}
      role="navigation"
      aria-label="Filter students by starting alphabet"
    >
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={() => onSelectLetter('All')}
          className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold transition-all whitespace-nowrap ${
            selectedLetter === 'All'
              ? 'bg-[#BE123C] dark:bg-[#E11D48] text-white shadow-xs'
              : 'bg-[#FAF5F5] dark:bg-[#260912] text-[#5E454C] dark:text-rose-200/80 hover:bg-[#FFF1F2] dark:hover:bg-[#BE123C]/25 hover:text-[#BE123C]'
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
                  ? 'bg-[#BE123C] dark:bg-[#E11D48] text-white shadow-xs ring-2 ring-[#BE123C]/25'
                  : isAvailable
                  ? 'bg-[#FAF5F5] dark:bg-[#260912]/75 text-[#1B0D11] dark:text-[#FDF2F4] border border-rose-950/15 dark:border-rose-200/15 hover:border-[#BE123C]/50 hover:text-[#BE123C] dark:hover:text-[#FDA4AF]'
                  : 'text-rose-950/25 dark:text-rose-200/20 cursor-not-allowed'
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
      <div className="h-8 w-8 rounded-xl bg-[#FFF1F2] dark:bg-[#BE123C]/20 border border-[#BE123C]/25 dark:border-rose-400/30 flex items-center justify-center text-sm font-mono font-bold text-[#BE123C] dark:text-[#FDA4AF] shrink-0 shadow-xs">
        {letter}
      </div>
      <div className="h-px flex-1 bg-gradient-to-r from-rose-950/15 dark:from-rose-200/15 to-transparent" />
      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#765F66] dark:text-rose-200/60 tabular-nums">
        {count} {count === 1 ? 'student' : 'students'}
      </span>
    </div>
  );
}
