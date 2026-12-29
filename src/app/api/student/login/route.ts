import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { recordSecurityAuditLog } from '@/lib/audit-log';
import { verifyBotAndCsrf } from '@/lib/bot-protection';
import { verifySaltedSecret } from '@/lib/crypto';
import { reportSystemError } from '@/lib/error-monitor';
import {
  attachRateLimitHeaders,
  checkDistributedRateLimit,
  createRateLimitResponse,
  getClientIp,
  RATE_LIMIT_POLICIES,
} from '@/lib/rate-limit';
import { getSupabaseAdminClient, getSupabaseServerClient } from '@/lib/supabase/server';
import { isLocalDemoAllowed, isSupabaseConfigured } from '@/lib/supabase/config';
import {
  isSecureCookieContext,
  sha256Hex,
  signStudentSession,
  STUDENT_COOKIE_NAME,
} from '@/lib/student-session';
import { StudentPortalIdentity } from '@/types/database';

const StudentLoginSchema = z.object({
  studentCode: z.string().trim().min(2).max(32),
  pin: z.string().trim().regex(/^\d{4}$/, 'Please enter a valid 4-digit PIN.'),
  honeypot: z.string().max(120).optional(),
  botToken: z.string().max(512).optional(),
  turnstileToken: z.string().max(2048).optional(),
  localCandidate: z
    .object({
      id: z.string().max(80),
      tuition_id: z.string().max(80),
      full_name: z.string().max(120),
      level: z.string().max(80),
      stream_or_board: z.string().max(80).nullable(),
      usual_slot: z.string().max(40),
      student_code: z.string().max(32),
      student_pin_hash: z.string().max(256).nullable(),
      student_portal_enabled: z.boolean(),
      streak_days: z.number(),
      stars_count: z.number(),
      tuition_name: z.string().max(160),
      tuition_slug: z.string().max(120),
      tuition_is_active: z.boolean().optional(),
    })
    .nullable()
    .optional(),
});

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
    const raw = await req.json().catch(() => null);
    const parsed = StudentLoginSchema.safeParse(raw);
    if (!parsed.success) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { error: 'Please enter a valid Student ID and 4-digit PIN.' },
          { status: 400 }
        ),
        ipLimit
      );
    }

    const body = parsed.data;
    const botCheck = await verifyBotAndCsrf({
      req,
      honeypot: body.honeypot,
      botToken: body.botToken,
      turnstileToken: body.turnstileToken,
    });
    if (!botCheck.ok) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { error: botCheck.error, code: botCheck.code },
          { status: botCheck.status }
        ),
        ipLimit
      );
    }

    const studentCode = body.studentCode.trim().toUpperCase();
    const pin = body.pin.trim();

    // Protect each Student ID per IP + higher aggregate ceiling so external attackers cannot lock out genuine students
    const pinAccountLimit = await checkDistributedRateLimit(
      `api:student_pin_acct:${ip}:${studentCode}`,
      RATE_LIMIT_POLICIES.student_pin_account
    );
    if (!pinAccountLimit.allowed) {
      return createRateLimitResponse(
        pinAccountLimit,
        'Too many PIN attempts for this Student ID. Please wait 5 minutes or ask your tutor to reset your PIN.'
      );
    }

    const pinGlobalLimit = await checkDistributedRateLimit(
      `api:student_pin_global:${studentCode}`,
      { name: 'student_pin_global', maxRequests: 25, windowSeconds: 300 }
    );
    if (!pinGlobalLimit.allowed) {
      return createRateLimitResponse(
        pinGlobalLimit,
        'Too many PIN attempts for this Student ID across multiple devices. Wait a few minutes.'
      );
    }

    if (!isSupabaseConfigured() && !isLocalDemoAllowed()) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { error: 'Database authentication required in production.' },
          { status: 503 }
        ),
        ipLimit
      );
    }

    const pinHash = await sha256Hex(pin);
    const useSecureCookie = isSecureCookieContext(req);

    // 1. Live Supabase Auth Lookup via SECURITY DEFINER RPC (zero fees exposed)
    if (isSupabaseConfigured()) {
      const supabase = await getSupabaseServerClient();
      const admin = getSupabaseAdminClient();
      let identity: StudentPortalIdentity | null = null;

      if (admin) {
        const { data: rpcPinData, error: rpcPinErr } = await admin.rpc('verify_student_portal_pin', {
          p_student_code: studentCode,
          p_raw_pin: pin,
          p_legacy_sha256: pinHash,
        });
        if (!rpcPinErr && rpcPinData) {
          identity = rpcPinData as StudentPortalIdentity;
        }
      }

      if (!identity && (admin || supabase)) {
        const rpcClient = admin ?? supabase!;
        const { data, error } = await rpcClient.rpc('verify_student_portal_login', {
          p_student_code: studentCode,
          p_pin_hash: pinHash,
        });
        if (!error && data) {
          identity = data as StudentPortalIdentity;
        }
      }

      // Fallback check for salted scrypt/pgcrypto hashed PINs via privileged server lookup
      if (!identity && admin) {
        const { data: stuRec } = await admin
          .from('students')
          .select('id, tuition_id, full_name, level, stream_or_board, usual_slot, student_code, student_pin_hash, streak_days, stars_count, student_portal_enabled, is_active, tuitions(name, slug, is_active)')
          .eq('student_code', studentCode)
          .eq('is_active', true)
          .eq('student_portal_enabled', true)
          .maybeSingle();

        const joinedTuition = Array.isArray(stuRec?.tuitions)
          ? (stuRec.tuitions[0] as { name?: string; slug?: string; is_active?: boolean } | undefined)
          : (stuRec?.tuitions as { name?: string; slug?: string; is_active?: boolean } | null | undefined);

        if (
          stuRec &&
          joinedTuition?.is_active !== false &&
          stuRec.student_pin_hash &&
          verifySaltedSecret(pin, String(stuRec.student_pin_hash))
        ) {
          identity = {
            id: stuRec.id as string,
            tuition_id: stuRec.tuition_id as string,
            full_name: stuRec.full_name as string,
            level: stuRec.level as string,
            stream_or_board: (stuRec.stream_or_board as string | null) ?? null,
            usual_slot: stuRec.usual_slot as string,
            student_code: stuRec.student_code as string,
            streak_days: Number(stuRec.streak_days ?? 0),
            stars_count: Number(stuRec.stars_count ?? 0),
            tuition_name: joinedTuition?.name ?? 'BatchFlow Tuition',
            tuition_slug: joinedTuition?.slug ?? '',
          };
        }
      }

      if (identity) {
        const token = await signStudentSession({
          studentId: identity.id,
          tuitionId: identity.tuition_id,
          studentCode: identity.student_code,
          mode: 'supabase',
        });
        const res = NextResponse.json({ student: identity, mode: 'supabase' });
        await recordSecurityAuditLog(
          {
            eventType: 'student_login_success',
            severity: 'info',
            actorRole: 'student',
            actorId: identity.id,
            actorName: identity.full_name,
            actorIdentifier: identity.student_code,
            tuitionId: identity.tuition_id,
            tuitionName: identity.tuition_name,
            portal: 'student',
            details: `Student ${identity.full_name} (${identity.student_code}) signed in via 4-digit PIN`,
          },
          req
        );
        res.cookies.set(STUDENT_COOKIE_NAME, token, {
          httpOnly: true,
          sameSite: 'lax',
          secure: useSecureCookie,
          priority: 'high',
          path: '/',
          maxAge: 60 * 60 * 24 * 7,
        });
        return attachRateLimitHeaders(res, ipLimit);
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
        cand.student_pin_hash &&
        (cand.student_pin_hash === pinHash || verifySaltedSecret(pin, cand.student_pin_hash))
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
        await recordSecurityAuditLog(
          {
            eventType: 'student_login_success',
            severity: 'info',
            actorRole: 'student',
            actorId: identity.id,
            actorName: identity.full_name,
            actorIdentifier: identity.student_code,
            tuitionId: identity.tuition_id,
            tuitionName: identity.tuition_name,
            portal: 'student',
            details: `Student ${identity.full_name} (${identity.student_code}) signed in via 4-digit PIN (local)`,
          },
          req
        );
        res.cookies.set(STUDENT_COOKIE_NAME, token, {
          httpOnly: true,
          sameSite: 'lax',
          secure: useSecureCookie,
          priority: 'high',
          path: '/',
          maxAge: 60 * 60 * 24 * 7,
        });
        return attachRateLimitHeaders(res, ipLimit);
      }
    }

    await recordSecurityAuditLog(
      {
        eventType: 'student_login_failed',
        severity: 'warning',
        actorRole: 'student',
        actorIdentifier: studentCode,
        portal: 'student',
        details: `Invalid Student ID or 4-digit PIN attempt for ${studentCode}`,
      },
      req
    );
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
