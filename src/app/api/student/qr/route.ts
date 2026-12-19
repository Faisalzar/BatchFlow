import { NextRequest, NextResponse } from 'next/server';
import { mintDoorQrToken } from '@/lib/qr-token';
import {
  attachRateLimitHeaders,
  checkDistributedRateLimit,
  createRateLimitResponse,
  getClientIp,
  RATE_LIMIT_POLICIES,
} from '@/lib/rate-limit';
import { STUDENT_COOKIE_NAME, verifyStudentSession } from '@/lib/student-session';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { getSupabaseAdminClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:student_qr:${ip}`,
    RATE_LIMIT_POLICIES.student_qr
  );
  if (!rl.allowed) {
    return createRateLimitResponse(rl, 'Too many QR refresh requests. Pause briefly.');
  }

  const cookieToken = req.cookies.get(STUDENT_COOKIE_NAME)?.value;
  const session = await verifyStudentSession(cookieToken);
  if (!session) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 }),
      rl
    );
  }

  if (session.mode === 'supabase' && isSupabaseConfigured()) {
    const admin = getSupabaseAdminClient();
    if (admin) {
      const { data: stu } = await admin
        .from('students')
        .select('id, is_active, student_portal_enabled, tuition:tuitions(is_active)')
        .eq('id', session.studentId)
        .eq('tuition_id', session.tuitionId)
        .maybeSingle();

      const stuTyped = stu as {
        id: string;
        is_active: boolean;
        student_portal_enabled: boolean;
        tuition?: { is_active?: boolean } | null;
      } | null;

      if (
        !stuTyped ||
        !stuTyped.is_active ||
        !stuTyped.student_portal_enabled ||
        stuTyped.tuition?.is_active === false
      ) {
        return attachRateLimitHeaders(
          NextResponse.json(
            { ok: false, error: 'Student Portal access is paused or disabled.' },
            { status: 403 }
          ),
          rl
        );
      }
    }
  }

  const minted = mintDoorQrToken({
    tuitionId: session.tuitionId,
    studentId: session.studentId,
    studentCode: session.studentCode,
  });

  const res = NextResponse.json({
    ok: true,
    token: minted.token,
    issuedAt: minted.issuedAt,
    expiresAt: minted.expiresAt,
    ttlSeconds: minted.ttlSeconds,
    serverTimeMs: Date.now(),
  });
  res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  return attachRateLimitHeaders(res, rl);
}
