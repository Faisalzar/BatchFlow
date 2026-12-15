import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { addDaysISO, buildMissingEndOfDayAbsentRows, getLocalISODate } from '@/lib/attendance-eod';
import { getSupabaseEnv, isSupabaseConfigured } from '@/lib/supabase/config';
import type { Attendance, Student, Tuition } from '@/types/database';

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
 * Computes and persists any missing end-of-day absent marks for a single tuition class.
 * Never overwrites existing marks (`ignoreDuplicates: true`).
 */
export async function finalizeAutoAbsentForTuition(
  tuitionId: string,
  adminClient?: SupabaseClient | null,
  timeZone = 'Asia/Kolkata'
): Promise<{ inserted: Attendance[] }> {
  const admin = adminClient ?? getSupabaseAdminClient();
  if (!admin || !tuitionId) return { inserted: [] };

  const todayStr = getLocalISODate(new Date(), timeZone);
  const floorDay = addDaysISO(todayStr, -31);

  const [tuitionRes, studentsRes, attRes] = await Promise.all([
    admin
      .from('tuitions')
      .select('id, sessions_offered, created_at, is_active')
      .eq('id', tuitionId)
      .maybeSingle(),
    admin
      .from('students')
      .select('id, is_active, joined_at, created_at, usual_slot')
      .eq('tuition_id', tuitionId)
      .eq('is_active', true),
    admin
      .from('attendance')
      .select('student_id, attendance_date, session, status')
      .eq('tuition_id', tuitionId)
      .gte('attendance_date', floorDay),
  ]);

  const tuition = tuitionRes.data as Pick<
    Tuition,
    'id' | 'sessions_offered' | 'created_at' | 'is_active'
  > | null;
  if (!tuition || !tuition.is_active) return { inserted: [] };

  const rowsToInsert = buildMissingEndOfDayAbsentRows({
    tuition,
    students: (studentsRes.data as Array<
      Pick<Student, 'id' | 'is_active' | 'joined_at' | 'created_at' | 'usual_slot'>
    >) ?? [],
    attendance: (attRes.data as Array<
      Pick<Attendance, 'student_id' | 'attendance_date' | 'session' | 'status'>
    >) ?? [],
    timeZone,
  });

  if (!rowsToInsert.length) return { inserted: [] };

  const { data: upserted } = await admin
    .from('attendance')
    .upsert(rowsToInsert, {
      onConflict: 'student_id,attendance_date,session',
      ignoreDuplicates: true,
    })
    .select('*');

  return { inserted: (upserted as Attendance[]) ?? [] };
}

/**
 * Batch finalizes all active tuitions (invoked by daily midnight IST Vercel Cron).
 */
export async function finalizeAutoAbsentForAllTuitions(): Promise<{
  tuitionsChecked: number;
  rowsInserted: number;
}> {
  const admin = getSupabaseAdminClient();
  if (!admin) return { tuitionsChecked: 0, rowsInserted: 0 };

  const { data: tuitions } = await admin
    .from('tuitions')
    .select('id')
    .eq('is_active', true);

  const ids = ((tuitions as Array<{ id: string }>) ?? []).map((t) => t.id);
  let rowsInserted = 0;

  for (const tid of ids) {
    const res = await finalizeAutoAbsentForTuition(tid, admin);
    rowsInserted += res.inserted.length;
  }

  return { tuitionsChecked: ids.length, rowsInserted };
}
