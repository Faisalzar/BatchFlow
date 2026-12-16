import { getStudentJoinDate } from '@/lib/alphabet';
import type { Attendance, Student, Tuition, TuitionHoliday } from '@/types/database';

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
 * Returns 24-hour `HH:MM` (`00:00`–`23:59`) in the target IANA time zone (defaults to IST `Asia/Kolkata`).
 */
export function getLocalTimeHHMM(date: Date = new Date(), timeZone = WORKSPACE_TIMEZONE): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date);
    const hourRaw = parts.find((p) => p.type === 'hour')?.value;
    const minRaw = parts.find((p) => p.type === 'minute')?.value;
    if (hourRaw !== undefined && minRaw !== undefined) {
      const hourNorm = String(Number(hourRaw) % 24).padStart(2, '0');
      const minNorm = minRaw.padStart(2, '0');
      return `${hourNorm}:${minNorm}`;
    }
  } catch {
    // Fallback below
  }
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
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
 * Returns the day-of-week index (`0` = Sunday .. `6` = Saturday) for a `YYYY-MM-DD` date string.
 */
export function getDayOfWeekFromISO(ymd: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/**
 * Checks whether a calendar date is marked as a Tuition Weekly Off or Declared Holiday
 * (either tuition-wide `levels = []` or matching `studentLevel`).
 */
export function isHolidayOrWeeklyOffDate(params: {
  dateStr: string;
  studentLevel?: string | null;
  weeklyOffDays?: number[] | null;
  holidays?: Array<Pick<TuitionHoliday, 'holiday_date' | 'title' | 'levels'>> | null;
}): { isOff: boolean; reason: string | null } {
  const { dateStr, studentLevel, weeklyOffDays, holidays } = params;
  const cleanDate = dateStr.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) return { isOff: false, reason: null };

  const holidayMatch = (holidays ?? []).find((h) => {
    if (h.holiday_date !== cleanDate) return false;
    if (!h.levels || h.levels.length === 0) return true;
    if (!studentLevel) return true;
    return h.levels.includes(studentLevel);
  });

  if (holidayMatch) {
    return { isOff: true, reason: `Holiday: ${holidayMatch.title}` };
  }

  const dow = getDayOfWeekFromISO(cleanDate);
  if (dow !== null && (weeklyOffDays ?? []).includes(dow)) {
    const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    return { isOff: true, reason: `Weekly Off (${names[dow]})` };
  }

  return { isOff: false, reason: null };
}

/**
 * Determines which ended days still lack attendance for active enrolled students and returns
 * idempotent `'absent'` rows strictly for completed calendar days (`< today` in IST).
 * Automatically skips Weekly Offs and declared Tuition Holidays so students are never
 * marked Absent on Sundays/festivals.
 * Today's attendance is NEVER auto-marked absent during Morning, Afternoon, or Evening.
 * Existing marks on a date in ANY session (Morning, Evening, etc.) prevent auto-absent for that day.
 * Only 1 absent row per forgotten day is recorded (in the student's primary regular slot).
 */
export function buildMissingEndOfDayAbsentRows(params: {
  tuition: Pick<Tuition, 'id' | 'sessions_offered' | 'created_at' | 'is_active' | 'weekly_off_days'>;
  students: Array<
    Pick<Student, 'id' | 'is_active' | 'joined_at' | 'created_at' | 'usual_slot' | 'level'>
  >;
  attendance: Array<Pick<Attendance, 'student_id' | 'attendance_date' | 'session' | 'status'>>;
  holidays?: Array<Pick<TuitionHoliday, 'holiday_date' | 'title' | 'levels'>>;
  excludedStudentDates?: Set<string>;
  now?: Date;
  timeZone?: string;
  maxLookbackDays?: number;
}): AutoAbsentInsertRow[] {
  const {
    tuition,
    students,
    attendance,
    holidays,
    excludedStudentDates,
    now = new Date(),
    timeZone = WORKSPACE_TIMEZONE,
    maxLookbackDays = 30,
  } = params;

  if (!tuition.is_active) return [];

  const todayStr = getLocalISODate(now, timeZone);
  // Strictly finalized calendar days only (< today): today is never auto-marked before midnight 00:00 IST.
  const endDay = addDaysISO(todayStr, -1);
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

    // Assign at most 1 auto-absent mark per completely unmarked day (primary slot; never duplicate across Morning + Evening for 'Both').
    const primarySlot = (() => {
      const slot = (stu.usual_slot || '').trim();
      if (!slot || slot.toLowerCase() === 'both') return sessionsOffered[0];
      const exact = sessionsOffered.find((s) => s.toLowerCase() === slot.toLowerCase());
      return exact ?? sessionsOffered[0];
    })();

    const scanFrom = stuJoinDay > floorDay ? stuJoinDay : floorDay;
    for (let d = scanFrom; d <= endDay; d = addDaysISO(d, 1)) {
      const shouldCheckDay = d >= trackingStart || activeDatesWithAnyMark.has(d);
      if (!shouldCheckDay) continue;
      if (excludedStudentDates?.has(`${stu.id}::${d}`)) continue;
      if (markedStudentDates.has(`${stu.id}::${d}`)) continue;
      const offCheck = isHolidayOrWeeklyOffDate({
        dateStr: d,
        studentLevel: stu.level,
        weeklyOffDays: tuition.weekly_off_days,
        holidays,
      });
      if (offCheck.isOff) continue;

      inserts.push({
        tuition_id: tuition.id,
        student_id: stu.id,
        attendance_date: d,
        session: primarySlot,
        status: 'absent',
        marked_at: nowIso,
        notes: AUTO_ABSENT_NOTE,
      });
    }
  }

  return inserts;
}
