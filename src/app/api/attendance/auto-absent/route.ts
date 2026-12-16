import { NextRequest, NextResponse } from 'next/server';
import { verifySameOriginRequest } from '@/lib/bot-protection';
import { addDaysISO, getLocalISODate, WORKSPACE_TIMEZONE } from '@/lib/attendance-eod';
import {
  attachRateLimitHeaders,
  checkDistributedRateLimit,
  createRateLimitResponse,
  getClientIp,
  RATE_LIMIT_POLICIES,
} from '@/lib/rate-limit';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import {
  fetchAllByCursor,
  finalizeAutoAbsentForTuition,
} from '@/lib/supabase/auto-absent-server';
import type { Attendance } from '@/types/database';

export const runtime = 'nodejs';

/**
 * Authenticated endpoint invoked on workspace/portal load (Tutor or Parent)
 * to finalize any missing end-of-day absent marks in `Asia/Kolkata`.
 * Uses keyset cursor reads through the caller's own RLS-enforced Supabase session
 * so parents strictly receive ONLY rows belonging to their linked children (`parent_id = auth.uid()`).
 */
export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:auto_absent:${ip}`,
    RATE_LIMIT_POLICIES.api_global
  );
  if (!rl.allowed) return createRateLimitResponse(rl);

  const csrf = verifySameOriginRequest(req);
  if (!csrf.ok) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: csrf.error }, { status: 403 }),
      rl
    );
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { ok: false, error: 'Supabase not configured.' },
      { status: 503 }
    );
  }

  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: 'Supabase client unavailable.' },
      { status: 503 }
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: 'Authentication required.' }, { status: 401 });
  }

  const { data: profileRow, error: profileErr } = await supabase
    .from('profiles')
    .select('tuition_id, role')
    .eq('id', user.id)
    .maybeSingle();

  if (profileErr || !profileRow) {
    return NextResponse.json({ ok: false, error: 'Profile unavailable.' }, { status: 403 });
  }

  const profile = profileRow as { tuition_id?: string | null; role?: string };
  if (!profile.tuition_id || (profile.role !== 'tutor' && profile.role !== 'parent')) {
    return NextResponse.json({ ok: false, error: 'Unauthorized role.' }, { status: 403 });
  }

  const tuitionId = profile.tuition_id;
  const finalization = await finalizeAutoAbsentForTuition(tuitionId);
  if (finalization.error) {
    return NextResponse.json({ ok: false, error: finalization.error }, { status: 500 });
  }

  const todayStr = getLocalISODate(new Date(), WORKSPACE_TIMEZONE);
  const floorDay = addDaysISO(todayStr, -31);

  const [allowedStudentsPage, recentAttPage] = await Promise.all([
    profile.role === 'parent'
      ? fetchAllByCursor<{ id: string }>((afterId, limit) => {
          let q = supabase
            .from('students')
            .select('id')
            .eq('tuition_id', tuitionId)
            .eq('parent_id', user.id)
            .eq('is_active', true)
            .order('id', { ascending: true })
            .limit(limit);
          if (afterId) q = q.gt('id', afterId);
          return q;
        })
      : Promise.resolve({ rows: [] as Array<{ id: string }>, error: null }),
    fetchAllByCursor<Attendance>((afterId, limit) => {
      let q = supabase
        .from('attendance')
        .select('*')
        .eq('tuition_id', tuitionId)
        .gte('attendance_date', floorDay)
        .order('id', { ascending: true })
        .limit(limit);
      if (afterId) q = q.gt('id', afterId);
      return q;
    }),
  ]);

  if (allowedStudentsPage.error) {
    return NextResponse.json({ ok: false, error: allowedStudentsPage.error }, { status: 500 });
  }
  if (recentAttPage.error) {
    return NextResponse.json({ ok: false, error: recentAttPage.error }, { status: 500 });
  }

  const allowedIds =
    profile.role === 'parent'
      ? new Set(allowedStudentsPage.rows.map((s) => s.id))
      : null;

  const filteredInserted = allowedIds
    ? finalization.inserted.filter((r) => allowedIds.has(r.student_id))
    : finalization.inserted;

  return attachRateLimitHeaders(
    NextResponse.json({
      ok: true,
      windowStart: floorDay,
      inserted: filteredInserted,
      recentAttendance: recentAttPage.rows.sort((a, b) =>
        b.attendance_date.localeCompare(a.attendance_date)
      ),
    }),
    rl
  );
}
