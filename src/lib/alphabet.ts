import type { Student } from '@/types/database';

export const ALPHABET_LETTERS: readonly string[] = Array.from({ length: 26 }, (_, idx) =>
  String.fromCharCode(65 + idx)
);

/**
 * Extracts normalized `YYYY-MM` enrollment month from a student's `joined_at` or `created_at`.
 */
export function getStudentJoinMonth(
  student: Pick<Student, 'joined_at' | 'created_at'>
): string {
  const raw = (student.joined_at || student.created_at || '').trim();
  const ym = raw.slice(0, 7);
  return /^\d{4}-\d{2}$/.test(ym) ? ym : '';
}

/**
 * Returns true if the student joined on or before `billingMonth` (`YYYY-MM`).
 * Students whose `joined_at` falls in a later month (e.g., joined in Aug for a July cycle)
 * are excluded from fee generation for earlier months.
 */
export function isStudentEligibleForBillingMonth(
  student: Pick<Student, 'joined_at' | 'created_at'>,
  billingMonth: string
): boolean {
  const ym = billingMonth.trim().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(ym)) return true;
  const joinMonth = getStudentJoinMonth(student);
  if (!joinMonth) return true;
  return joinMonth <= ym;
}

/**
 * Extracts the uppercase A–Z initial letter for a student's name (or `#` for non-alpha).
 */
export function getStudentAlphabetLetter(fullName: string): string {
  const first = fullName.trim().charAt(0).toUpperCase();
  return /^[A-Z]$/.test(first) ? first : '#';
}

/**
 * Returns a new array sorted in strict case-insensitive A -> Z sequence by `full_name`.
 */
export function sortStudentsAlphabetically<T extends { full_name: string }>(items: T[]): T[] {
  return [...items].sort((a, b) =>
    a.full_name.trim().localeCompare(b.full_name.trim(), undefined, { sensitivity: 'base' })
  );
}

export interface AlphabetStudentGroup<T> {
  letter: string;
  items: T[];
}

/**
 * Sorts students A -> Z and groups them under uppercase letter headers (`A`, `B`, ...).
 */
export function groupStudentsByAlphabet<T extends { full_name: string }>(
  items: T[]
): AlphabetStudentGroup<T>[] {
  const sorted = sortStudentsAlphabetically(items);
  const groups: AlphabetStudentGroup<T>[] = [];

  for (const item of sorted) {
    const letter = getStudentAlphabetLetter(item.full_name);
    const last = groups[groups.length - 1];
    if (last && last.letter === letter) {
      last.items.push(item);
    } else {
      groups.push({ letter, items: [item] });
    }
  }

  return groups;
}

/**
 * Formats a `YYYY-MM-DD` date into a compact `DD MMM YYYY` label for badges.
 */
export function formatJoinDateShort(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const normalized = dateStr.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return dateStr;
  const [y, m, d] = normalized.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}
