import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  addDaysISO,
  AUTO_ABSENT_NOTE,
  buildMissingEndOfDayAbsentRows,
  getLocalISODate,
  WORKSPACE_TIMEZONE,
} from '@/lib/attendance-eod';
import { getSupabaseEnv, isSupabaseConfigured } from '@/lib/supabase/config';
import type { Attendance, Student, Tuition, TuitionHoliday } from '@/types/database';

const PAGE_SIZE = 1000;

export function getSupabaseAdminClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  const { url } = getSupabaseEnv();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceKey) return null;

  return createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

/**
 * Keyset cursor pagination ordered stably by `id`.
 * Never uses offset (preventing skipped rows on concurrent deletes) and terminates
 * strictly on an empty batch (resilient to lower API row caps).
 */
export async function fetchAllByCursor<T extends { id: string }>(
  fetchPage: (
    afterId: string | null,
    limit: number
  ) => PromiseLike<{
    data: T[] | null;
    error: { message: string; code?: string } | null;
  }>
): Promise<{ rows: T[]; error: string | null; errorCode?: string }> {
  const rows: T[] = [];
  let afterId: string | null = null;

  while (true) {
    const { data, error } = await fetchPage(afterId, PAGE_SIZE);
    if (error) {
      return { rows: [], error: error.message, errorCode: error.code };
    }
    const batch = data ?? [];
    if (batch.length === 0) break;
    rows.push(...batch);
    afterId = batch[batch.length - 1].id;
  }

  return { rows, error: null };
}

function isMissingExclusionRelationError(errorCode?: string, errMsg?: string | null): boolean {
  if (errorCode === '42P01' || errorCode === 'PGRST205') return true;
  if (!errMsg) return false;
  const lower = errMsg.toLowerCase();
  return (
    (lower.includes('42p01') || lower.includes('pgrst205')) &&
    lower.includes('attendance_eod_exclusions')
  );
}

function isMissingRpcError(err?: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return err.code === '42883' || err.code === 'PGRST202';
}

/**
 * Computes and persists any missing end-of-day absent marks for a single tuition class
 * using the fixed workspace calendar (`Asia/Kolkata`).
 * Prefers serialized Postgres RPC `finalize_tuition_eod_attendance` (checking exclusions & manual marks in one lock)
 * and uses keyset cursor pagination + repair sweep on fallback.
 */
export async function finalizeAutoAbsentForTuition(
  tuitionId: string,
  adminClient?: SupabaseClient | null
): Promise<{ inserted: Attendance[]; error?: string }> {
  const admin = adminClient ?? getSupabaseAdminClient();
  if (!admin) return { inserted: [], error: 'Admin client unavailable.' };
  if (!tuitionId) return { inserted: [], error: 'Missing tuition ID.' };

  const todayStr = getLocalISODate(new Date(), WORKSPACE_TIMEZONE);
  const floorDay = addDaysISO(todayStr, -31);

  const [tuitionRes, studentsPage, attPage, exclPage, holidaysPage] = await Promise.all([
    admin
      .from('tuitions')
      .select('id, sessions_offered, created_at, is_active, weekly_off_days')
      .eq('id', tuitionId)
      .maybeSingle(),
    fetchAllByCursor<
      Pick<Student, 'id' | 'is_active' | 'joined_at' | 'created_at' | 'usual_slot' | 'level'>
    >((afterId, limit) => {
      let q = admin
        .from('students')
        .select('id, is_active, joined_at, created_at, usual_slot, level')
        .eq('tuition_id', tuitionId)
        .eq('is_active', true)
        .order('id', { ascending: true })
        .limit(limit);
      if (afterId) q = q.gt('id', afterId);
      return q;
    }),
    fetchAllByCursor<Pick<Attendance, 'id' | 'student_id' | 'attendance_date' | 'session' | 'status' | 'notes'>>(
      (afterId, limit) => {
        let q = admin
          .from('attendance')
          .select('id, student_id, attendance_date, session, status, notes')
          .eq('tuition_id', tuitionId)
          .gte('attendance_date', floorDay)
          .order('id', { ascending: true })
          .limit(limit);
        if (afterId) q = q.gt('id', afterId);
        return q;
      }
    ),
    fetchAllByCursor<{ id: string; student_id: string; attendance_date: string }>(
      (afterId, limit) => {
        let q = admin
          .from('attendance_eod_exclusions')
          .select('id, student_id, attendance_date')
          .eq('tuition_id', tuitionId)
          .gte('attendance_date', floorDay)
          .order('id', { ascending: true })
          .limit(limit);
        if (afterId) q = q.gt('id', afterId);
        return q;
      }
    ),
    fetchAllByCursor<Pick<TuitionHoliday, 'id' | 'holiday_date' | 'title' | 'levels'>>(
      (afterId, limit) => {
        let q = admin
          .from('tuition_holidays')
          .select('id, holiday_date, title, levels')
          .eq('tuition_id', tuitionId)
          .gte('holiday_date', floorDay)
          .order('id', { ascending: true })
          .limit(limit);
        if (afterId) q = q.gt('id', afterId);
        return q;
      }
    ),
  ]);

  let finalTuitionRes = tuitionRes;
  if (finalTuitionRes.error && /weekly_off_days/i.test(finalTuitionRes.error.message)) {
    finalTuitionRes = await admin
      .from('tuitions')
      .select('id, sessions_offered, created_at, is_active')
      .eq('id', tuitionId)
      .maybeSingle();
  }

  if (finalTuitionRes.error) return { inserted: [], error: finalTuitionRes.error.message };
  if (studentsPage.error) return { inserted: [], error: studentsPage.error };
  if (attPage.error) return { inserted: [], error: attPage.error };
  if (exclPage.error && !isMissingExclusionRelationError(exclPage.errorCode, exclPage.error)) {
    return { inserted: [], error: exclPage.error };
  }

  const holidaysList = holidaysPage.error ? [] : holidaysPage.rows;

  const excludedStudentDates = new Set(
    (exclPage.error ? [] : exclPage.rows).map(
      (r) => `${r.student_id}::${r.attendance_date}`
    )
  );

  const tuition = finalTuitionRes.data as Pick<
    Tuition,
    'id' | 'sessions_offered' | 'created_at' | 'is_active' | 'weekly_off_days'
  > | null;
  if (!tuition || !tuition.is_active) return { inserted: [] };

  const rowsToInsert = buildMissingEndOfDayAbsentRows({
    tuition,
    students: studentsPage.rows,
    attendance: attPage.rows,
    holidays: holidaysList,
    excludedStudentDates,
    timeZone: WORKSPACE_TIMEZONE,
  });

  if (rowsToInsert.length > 0) {
    const rpcRes = await admin.rpc('finalize_tuition_eod_attendance', {
      p_tuition_id: tuitionId,
      p_rows: rowsToInsert,
    });

    if (!rpcRes.error) {
      return { inserted: (rpcRes.data as Attendance[]) ?? [] };
    }
    if (!isMissingRpcError(rpcRes.error)) {
      return { inserted: [], error: rpcRes.error.message };
    }
  }

  // Fallback path if SQL migration 006 hasn't been executed yet: upsert missing rows then verify against fresh reads
  let insertedRows: Attendance[] = [];
  if (rowsToInsert.length > 0) {
    const { data: upserted, error: upsertErr } = await admin
      .from('attendance')
      .upsert(rowsToInsert, {
        onConflict: 'student_id,attendance_date,session',
        ignoreDuplicates: true,
      })
      .select('*');

    if (upsertErr) {
      return { inserted: [], error: upsertErr.message };
    }
    insertedRows = (upserted as Attendance[]) ?? [];
  }

  // Re-read BOTH attendance AND fresh exclusions after write so clears/manual marks committed mid-flight are caught
  const [verifyAttPage, freshExclPage] = await Promise.all([
    fetchAllByCursor<{
      id: string;
      student_id: string;
      attendance_date: string;
      notes: string | null;
    }>((afterId, limit) => {
      let q = admin
        .from('attendance')
        .select('id, student_id, attendance_date, notes')
        .eq('tuition_id', tuitionId)
        .gte('attendance_date', floorDay)
        .order('id', { ascending: true })
        .limit(limit);
      if (afterId) q = q.gt('id', afterId);
      return q;
    }),
    fetchAllByCursor<{ id: string; student_id: string; attendance_date: string }>(
      (afterId, limit) => {
        let q = admin
          .from('attendance_eod_exclusions')
          .select('id, student_id, attendance_date')
          .eq('tuition_id', tuitionId)
          .gte('attendance_date', floorDay)
          .order('id', { ascending: true })
          .limit(limit);
        if (afterId) q = q.gt('id', afterId);
        return q;
      }
    ),
  ]);

  if (verifyAttPage.error) {
    return {
      inserted: insertedRows,
      error: `Post-upsert conflict verification failed: ${verifyAttPage.error}`,
    };
  }
  if (
    freshExclPage.error &&
    !isMissingExclusionRelationError(freshExclPage.errorCode, freshExclPage.error)
  ) {
    return {
      inserted: insertedRows,
      error: `Post-upsert exclusion verification failed: ${freshExclPage.error}`,
    };
  }

  const freshExclusions = freshExclPage.error
    ? excludedStudentDates
    : new Set(freshExclPage.rows.map((r) => `${r.student_id}::${r.attendance_date}`));

  const manualStudentDates = new Set<string>();
  for (const row of verifyAttPage.rows) {
    if (row.notes !== AUTO_ABSENT_NOTE) {
      manualStudentDates.add(`${row.student_id}::${row.attendance_date}`);
    }
  }

  const conflictingEodIds = verifyAttPage.rows
    .filter(
      (r) =>
        r.notes === AUTO_ABSENT_NOTE &&
        (manualStudentDates.has(`${r.student_id}::${r.attendance_date}`) ||
          freshExclusions.has(`${r.student_id}::${r.attendance_date}`))
    )
    .map((r) => r.id);

  if (conflictingEodIds.length > 0) {
    const { data: deletedRows, error: delErr } = await admin
      .from('attendance')
      .delete()
      .in('id', conflictingEodIds)
      .eq('notes', AUTO_ABSENT_NOTE)
      .select('id');

    if (delErr) {
      return {
        inserted: insertedRows,
        error: `Conflicting EOD cleanup failed: ${delErr.message}`,
      };
    }

    const actuallyDeleted = new Set(
      ((deletedRows as Array<{ id: string }>) ?? []).map((d) => d.id)
    );
    insertedRows = insertedRows.filter((r) => !actuallyDeleted.has(r.id));
  }

  return { inserted: insertedRows };
}

/**
 * Batch finalizes all active tuitions (invoked by daily midnight IST Vercel Cron).
 */
export async function finalizeAutoAbsentForAllTuitions(): Promise<{
  tuitionsChecked: number;
  tuitionsSucceeded: number;
  failedTuitions: Array<{ tuitionId: string; error: string }>;
  rowsInserted: number;
  error?: string;
}> {
  const admin = getSupabaseAdminClient();
  if (!admin) {
    return {
      tuitionsChecked: 0,
      tuitionsSucceeded: 0,
      failedTuitions: [],
      rowsInserted: 0,
      error: 'Supabase admin client unavailable.',
    };
  }

  const tuitionsPage = await fetchAllByCursor<{ id: string }>((afterId, limit) => {
    let q = admin
      .from('tuitions')
      .select('id')
      .eq('is_active', true)
      .order('id', { ascending: true })
      .limit(limit);
    if (afterId) q = q.gt('id', afterId);
    return q;
  });

  if (tuitionsPage.error) {
    return {
      tuitionsChecked: 0,
      tuitionsSucceeded: 0,
      failedTuitions: [],
      rowsInserted: 0,
      error: tuitionsPage.error,
    };
  }

  let tuitionsSucceeded = 0;
  let rowsInserted = 0;
  const failedTuitions: Array<{ tuitionId: string; error: string }> = [];

  for (const t of tuitionsPage.rows) {
    const res = await finalizeAutoAbsentForTuition(t.id, admin);
    rowsInserted += res.inserted.length;
    if (res.error) {
      failedTuitions.push({ tuitionId: t.id, error: res.error });
    } else {
      tuitionsSucceeded += 1;
    }
  }

  return {
    tuitionsChecked: tuitionsPage.rows.length,
    tuitionsSucceeded,
    failedTuitions,
    rowsInserted,
  };
}
