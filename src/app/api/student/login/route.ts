import { NextRequest, NextResponse } from 'next/server';
import { reportSystemError } from '@/lib/error-monitor';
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
  sha256Hex,
  signStudentSession,
  STUDENT_COOKIE_NAME,
} from '@/lib/student-session';
import { StudentPortalIdentity } from '@/types/database';

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const ipLimit = await checkDistributedRateLimit(
    `api:student_login:${ip}`,
    RATE_LIMIT_POLICIES.student_login
  );
  if (!ipLimit.allowed) {
    return createRateLimitResponse(
      ipLimit,
      'Too many Student Portal login attempts. Please wait a minute before trying again.'
    );
  }

  try {
    const body = (await req.json()) as {
      studentCode?: string;
      pin?: string;
      localCandidate?: {
        id: string;
        tuition_id: string;
        full_name: string;
        level: string;
        stream_or_board: string | null;
        usual_slot: string;
        student_code: string;
        student_pin_hash: string | null;
        student_portal_enabled: boolean;
        streak_days: number;
        stars_count: number;
        tuition_name: string;
        tuition_slug: string;
        tuition_is_active?: boolean;
      } | null;
    };

    const studentCode = (body.studentCode ?? '').trim().toUpperCase();
    const pin = (body.pin ?? '').trim();

    if (!studentCode || !/^\d{4}$/.test(pin)) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { error: 'Please enter a valid Student ID and 4-digit PIN.' },
          { status: 400 }
        ),
        ipLimit
      );
    }

    // Account-level PIN brute-force protection across all IPs (max 6 tries / 5 mins per Student ID)
    const pinAccountLimit = await checkDistributedRateLimit(
      `api:student_pin_acct:${studentCode}`,
      RATE_LIMIT_POLICIES.student_pin_account
    );
    if (!pinAccountLimit.allowed) {
      return createRateLimitResponse(
        pinAccountLimit,
        'Too many PIN attempts for this Student ID. Please wait 5 minutes or ask your tutor to reset your PIN.'
      );
    }

    const pinHash = await sha256Hex(pin);

    // 1. Live Supabase Auth Lookup via SECURITY DEFINER RPC (zero fees exposed)
    if (isSupabaseConfigured()) {
      const supabase = await getSupabaseServerClient();
      if (supabase) {
        const { data, error } = await supabase.rpc('verify_student_portal_login', {
          p_student_code: studentCode,
          p_pin_hash: pinHash,
        });

        if (!error && data) {
          const identity = data as StudentPortalIdentity;
          const token = await signStudentSession({
            studentId: identity.id,
            tuitionId: identity.tuition_id,
            studentCode: identity.student_code,
            mode: 'supabase',
          });
          const res = NextResponse.json({ student: identity, mode: 'supabase' });
          res.cookies.set(STUDENT_COOKIE_NAME, token, {
            httpOnly: true,
            sameSite: 'lax',
            path: '/',
            maxAge: 60 * 60 * 24 * 7,
          });
          return attachRateLimitHeaders(res, ipLimit);
        }
      }
    }

    // 2. Local Workspace candidate (only when Supabase is NOT configured)
    if (!isSupabaseConfigured() && body.localCandidate) {
      const cand = body.localCandidate;
      if (cand.tuition_is_active === false) {
        return NextResponse.json(
          { error: 'Your coaching institute’s Student Portal is currently paused. Contact your tutor.' },
          { status: 403 }
        );
      }
      if (
        cand.student_code.toUpperCase() === studentCode &&
        cand.student_portal_enabled &&
        cand.student_pin_hash === pinHash
      ) {
        const identity: StudentPortalIdentity = {
          id: cand.id,
          tuition_id: cand.tuition_id,
          full_name: cand.full_name,
          level: cand.level,
          stream_or_board: cand.stream_or_board,
          usual_slot: cand.usual_slot,
          student_code: cand.student_code,
          streak_days: cand.streak_days,
          stars_count: cand.stars_count,
          tuition_name: cand.tuition_name,
          tuition_slug: cand.tuition_slug,
        };
        const token = await signStudentSession({
          studentId: identity.id,
          tuitionId: identity.tuition_id,
          studentCode: identity.student_code,
          mode: 'local',
        });
        const res = NextResponse.json({ student: identity, mode: 'local' });
        res.cookies.set(STUDENT_COOKIE_NAME, token, {
          httpOnly: true,
          sameSite: 'lax',
          path: '/',
          maxAge: 60 * 60 * 24 * 7,
        });
        return attachRateLimitHeaders(res, ipLimit);
      }
    }

    return attachRateLimitHeaders(
      NextResponse.json(
        { error: 'Invalid Student ID or 4-digit PIN, or Student Portal is disabled.' },
        { status: 401 }
      ),
      ipLimit
    );
  } catch (err) {
    await reportSystemError({
      severity: 'critical',
      source: 'api_route',
      route: '/api/student/login',
      message: err instanceof Error ? err.message : 'Student login failed unexpectedly',
      stack: err instanceof Error ? err.stack : '',
    });
    return NextResponse.json({ error: 'Unable to sign in right now.' }, { status: 500 });
  }
}
