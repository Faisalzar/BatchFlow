import type { Attendance, Student } from '@/types/database';

export const ALPHABET_LETTERS: readonly string[] = Array.from({ length: 26 }, (_, idx) =>
  String.fromCharCode(65 + idx)
);

/**
 * Extracts normalized `YYYY-MM-DD` enrollment date from a student's `joined_at` or `created_at`.
 */
export function getStudentJoinDate(
  student: { joined_at?: string | null; created_at?: string | null }
): string {
  const raw = (student.joined_at || student.created_at || '').trim();
  const ymd = raw.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(ymd) ? ymd : '';
}

/**
 * Extracts normalized `YYYY-MM` enrollment month from a student's `joined_at` or `created_at`.
 */
export function getStudentJoinMonth(
  student: { joined_at?: string | null; created_at?: string | null }
): string {
  const joinDate = getStudentJoinDate(student);
  return joinDate ? joinDate.slice(0, 7) : '';
}

/**
 * Returns true if the student had already joined on or before `dateStr` (`YYYY-MM-DD`).
 */
export function isStudentJoinedOnDate(
  student: { joined_at?: string | null; created_at?: string | null },
  dateStr: string
): boolean {
  const ymd = dateStr.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return true;
  const joinDate = getStudentJoinDate(student);
  if (!joinDate) return true;
  return ymd >= joinDate;
}

export interface StudentAttendanceStats {
  records: Attendance[];
  presentCount: number;
  lateCount: number;
  absentCount: number;
  totalCount: number;
  percent: number;
}

/**
 * Computes attendance logs and rate strictly from the student's `joined_at` date onward.
 * Returns `0%` (never a misleading `100%`) when zero sessions have been marked yet.
 */
export function computeStudentAttendanceStats(
  student: { id: string; joined_at?: string | null; created_at?: string | null },
  attendanceRecords: Attendance[]
): StudentAttendanceStats {
  const records = attendanceRecords
    .filter(
      (a) => a.student_id === student.id && isStudentJoinedOnDate(student, a.attendance_date)
    )
    .sort((a, b) => b.attendance_date.localeCompare(a.attendance_date));

  const presentOnly = records.filter((a) => a.status === 'present').length;
  const lateCount = records.filter((a) => a.status === 'late').length;
  const presentCount = presentOnly + lateCount;
  const absentCount = records.filter((a) => a.status === 'absent').length;
  const totalCount = records.length;
  const percent = totalCount > 0 ? Math.round((presentCount / totalCount) * 100) : 0;

  return {
    records,
    presentCount,
    lateCount,
    absentCount,
    totalCount,
    percent,
  };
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
 * Extracts the uppercase A–Z initial letter for a student's name (or `#` for non-alpha),
 * folding Latin diacritics so names like Ábel stay grouped cleanly under A.
 */
export function getStudentAlphabetLetter(fullName: string): string {
  const folded = fullName
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const first = folded.charAt(0).toUpperCase();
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
  const buckets = new Map<string, T[]>();

  for (const item of sorted) {
    const letter = getStudentAlphabetLetter(item.full_name);
    const arr = buckets.get(letter);
    if (arr) {
      arr.push(item);
    } else {
      buckets.set(letter, [item]);
    }
  }

  const orderedKeys = [...ALPHABET_LETTERS, '#'];
  const groups: AlphabetStudentGroup<T>[] = [];
  for (const key of orderedKeys) {
    const arr = buckets.get(key);
    if (arr && arr.length > 0) {
      groups.push({ letter: key, items: arr });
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
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return dt.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
}
