import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { recordSecurityAuditLog } from '@/lib/audit-log';
import { verifySameOriginRequest } from '@/lib/bot-protection';
import {
  attachRateLimitHeaders,
  checkDistributedRateLimit,
  createRateLimitResponse,
  getClientIp,
  RATE_LIMIT_POLICIES,
} from '@/lib/rate-limit';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { getSupabaseAdminClient, getSupabaseServerClient } from '@/lib/supabase/server';
import type { Profile } from '@/types/database';

export const runtime = 'nodejs';

const AuditEventSchema = z.object({
  eventType: z.enum([
    'login_success',
    'login_failed',
    'parent_temp_passcode_issued',
    'parent_temp_passcode_reset',
    'parent_passcode_changed',
    'parent_temp_passcode_expired_logout',
    'parent_passkey_registered',
    'parent_passkey_login',
    'parent_forgot_passcode_request',
  ]),
  severity: z.enum(['info', 'warning', 'alert']).optional().default('info'),
  actorRole: z.string().trim().max(40).optional().default('unknown'),
  actorId: z.string().max(80).nullable().optional(),
  actorName: z.string().trim().max(120).optional().default(''),
  actorIdentifier: z.string().trim().max(160).optional().default(''),
  tuitionId: z.string().max(80).nullable().optional(),
  tuitionName: z.string().trim().max(160).optional().default(''),
  portal: z.string().trim().max(32).optional().default(''),
  details: z.string().trim().max(500).optional().default(''),
});

export async function POST(req: NextRequest) {
  const csrf = verifySameOriginRequest(req);
  if (!csrf.ok) {
    return NextResponse.json({ ok: false, error: csrf.error }, { status: 403 });
  }

  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:audit_event:${ip}`,
    RATE_LIMIT_POLICIES.client_error
  );
  if (!rl.allowed) {
    return createRateLimitResponse(rl);
  }

  const raw = await req.json().catch(() => null);
  const parsed = AuditEventSchema.safeParse(raw);
  if (!parsed.success) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: 'Invalid audit event.' }, { status: 400 }),
      rl
    );
  }

  const body = parsed.data;

  // In live Supabase mode, require authenticated user for non-anonymous logs so nobody forges arbitrary history
  if (isSupabaseConfigured()) {
    const supabase = await getSupabaseServerClient();
    const admin = getSupabaseAdminClient();
    const {
      data: { user },
    } = supabase ? await supabase.auth.getUser() : { data: { user: null } };

    if (!user) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: 'Authentication required.' }, { status: 401 }),
        rl
      );
    }

    const { data: profData } = admin
      ? await admin.from('profiles').select('*').eq('id', user.id).maybeSingle()
      : { data: null };
    const profile = (profData as Profile | null) ?? null;

    await recordSecurityAuditLog(
      {
        eventType: body.eventType,
        severity: body.severity,
        actorRole: profile?.role || body.actorRole,
        actorId: user.id,
        actorName: profile?.full_name || body.actorName,
        actorIdentifier: profile?.phone || profile?.email || body.actorIdentifier,
        tuitionId: profile?.tuition_id || body.tuitionId || null,
        tuitionName: body.tuitionName,
        portal: body.portal,
        details: body.details,
      },
      req
    );
    return attachRateLimitHeaders(NextResponse.json({ ok: true }), rl);
  }

  // Local workspace mode: record cleanly in server audit log store
  await recordSecurityAuditLog(
    {
      eventType: body.eventType,
      severity: body.severity,
      actorRole: body.actorRole,
      actorId: body.actorId ?? null,
      actorName: body.actorName,
      actorIdentifier: body.actorIdentifier,
      tuitionId: body.tuitionId ?? null,
      tuitionName: body.tuitionName,
      portal: body.portal,
      details: body.details,
    },
    req
  );

  return attachRateLimitHeaders(NextResponse.json({ ok: true }), rl);
}
