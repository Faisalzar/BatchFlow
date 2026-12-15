import { getStudentJoinDate } from '@/lib/alphabet';
import type { Attendance, Student, Tuition } from '@/types/database';

export const AUTO_ABSENT_NOTE = 'Auto-marked Absent (end of day)';

export const WORKSPACE_TIMEZONE = 'Asia/Kolkata';

function extractDateParts(date: Date, timeZone: string): { year: string; month: string; day: string } | null {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    if (year && month && day) return { year, month, day };
  } catch {
    // Fallback below
  }
  return null;
}

/**
 * Returns `YYYY-MM-DD` in the target IANA time zone (defaults to IST `Asia/Kolkata`)
 * built strictly from numeric parts (independent of runtime locale patterns).
 */
export function getLocalISODate(date: Date = new Date(), timeZone = WORKSPACE_TIMEZONE): string {
  const parts = extractDateParts(date, timeZone);
  if (parts) {
    return `${parts.year}-${parts.month}-${parts.day}`;
  }
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Returns 24-hour `HH:MM` in the target IANA time zone (defaults to IST `Asia/Kolkata`).
 */
export function getLocalTimeHHMM(date: Date = new Date(), timeZone = 'Asia/Kolkata'): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  }
}

export function addDaysISO(ymd: string, deltaDays: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd;
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Prunes local `${studentId}::${YYYY-MM-DD}` exclusion keys older than the 31-day EOD lookback.
 */
export function pruneEodExclusionKeys(keys: string[], floorDay: string): string[] {
  return keys.filter((k) => {
    const datePart = k.split('::').pop() ?? '';
    return /^\d{4}-\d{2}-\d{2}$/.test(datePart) && datePart >= floorDay;
  });
}

export interface AutoAbsentInsertRow {
  tuition_id: string;
  student_id: string;
  attendance_date: string;
  session: string;
  status: 'absent';
  marked_at: string;
  notes: string;
}

/**
 * Determines which ended days still lack attendance for active enrolled students and returns
 * idempotent `'absent'` rows strictly for dates whose day has ended (`< today` or `today >= 23:55`).
 * Existing tutor-marked records on a date (Present, Late, or Absent in any session) are never touched.
 */
export function buildMissingEndOfDayAbsentRows(params: {
  tuition: Pick<Tuition, 'id' | 'sessions_offered' | 'created_at' | 'is_active'>;
  students: Array<Pick<Student, 'id' | 'is_active' | 'joined_at' | 'created_at' | 'usual_slot'>>;
  attendance: Array<Pick<Attendance, 'student_id' | 'attendance_date' | 'session' | 'status'>>;
  excludedStudentDates?: Set<string>;
  now?: Date;
  timeZone?: string;
  maxLookbackDays?: number;
}): AutoAbsentInsertRow[] {
  const {
    tuition,
    students,
    attendance,
    excludedStudentDates,
    now = new Date(),
    timeZone = WORKSPACE_TIMEZONE,
    maxLookbackDays = 30,
  } = params;

  if (!tuition.is_active) return [];

  const todayStr = getLocalISODate(now, timeZone);
  const hhmm = getLocalTimeHHMM(now, timeZone);
  const eodReachedToday = hhmm >= '23:55';
  const endDay = eodReachedToday ? todayStr : addDaysISO(todayStr, -1);
  const floorDay = addDaysISO(todayStr, -Math.max(1, maxLookbackDays));

  if (endDay < floorDay) return [];

  const createdParsed = tuition.created_at ? new Date(tuition.created_at) : null;
  const tuitionCreatedDay =
    createdParsed && !Number.isNaN(createdParsed.getTime())
      ? getLocalISODate(createdParsed, timeZone)
      : todayStr;
  const trackingStart =
    tuitionCreatedDay > floorDay ? tuitionCreatedDay : floorDay;

  const sessionsOffered =
    tuition.sessions_offered && tuition.sessions_offered.length > 0
      ? tuition.sessions_offered
      : ['Morning', 'Evening'];

  // Map student_id + date -> has at least one recorded mark in any session
  const markedStudentDates = new Set<string>();
  const activeDatesWithAnyMark = new Set<string>();
  for (const a of attendance) {
    markedStudentDates.add(`${a.student_id}::${a.attendance_date}`);
    if (a.attendance_date >= floorDay && a.attendance_date <= endDay) {
      activeDatesWithAnyMark.add(a.attendance_date);
    }
  }

  const nowIso = now.toISOString();
  const inserts: AutoAbsentInsertRow[] = [];

  for (const stu of students) {
    if (!stu.is_active) continue;
    const stuJoinDay = getStudentJoinDate(stu) || trackingStart;
    if (stuJoinDay > endDay) continue;

    // Auto-finalize every ended date since max(stuJoinDay, trackingStart), AND any earlier
    // date (>= stuJoinDay) where the tutor actively marked at least one other student.
    const regularSessions = (() => {
      const slot = (stu.usual_slot || '').trim();
      if (!slot) return [sessionsOffered[0]];
      if (slot.toLowerCase() === 'both') return sessionsOffered;
      const exact = sessionsOffered.find((s) => s.toLowerCase() === slot.toLowerCase());
      return [exact ?? sessionsOffered[0]];
    })();

    const scanFrom = stuJoinDay > floorDay ? stuJoinDay : floorDay;
    for (let d = scanFrom; d <= endDay; d = addDaysISO(d, 1)) {
      const shouldCheckDay = d >= trackingStart || activeDatesWithAnyMark.has(d);
      if (!shouldCheckDay) continue;
      if (excludedStudentDates?.has(`${stu.id}::${d}`)) continue;
      if (markedStudentDates.has(`${stu.id}::${d}`)) continue;

      for (const sessionName of regularSessions) {
        inserts.push({
          tuition_id: tuition.id,
          student_id: stu.id,
          attendance_date: d,
          session: sessionName,
          status: 'absent',
          marked_at: nowIso,
          notes: AUTO_ABSENT_NOTE,
        });
      }
    }
  }

  return inserts;
}
