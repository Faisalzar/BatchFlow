import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { recordSecurityAuditLog } from '@/lib/audit-log';
import { verifyBotAndCsrf } from '@/lib/bot-protection';
import { reportSystemError } from '@/lib/error-monitor';
import { getMobilePhoneError, normalizePhone10, sanitizePhoneInput } from '@/lib/phone';
import {
  attachRateLimitHeaders,
  checkDistributedRateLimit,
  createRateLimitResponse,
  getClientIp,
  RATE_LIMIT_POLICIES,
} from '@/lib/rate-limit';
import { isLocalDemoAllowed, isSupabaseConfigured } from '@/lib/supabase/config';
import { getSupabaseAdminClient } from '@/lib/supabase/server';
import type { Profile } from '@/types/database';

export const runtime = 'nodejs';

const ParentResetRequestSchema = z.object({
  phone: z.string().trim().min(10, 'Enter your registered 10-digit mobile number.').max(20),
  honeypot: z.string().max(120).optional(),
  botToken: z.string().max(512).optional(),
  turnstileToken: z.string().max(2048).optional(),
});

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:parent_reset_req:${ip}`,
    RATE_LIMIT_POLICIES.forgot_password
  );
  if (!rl.allowed) {
    return createRateLimitResponse(
      rl,
      'Too many passcode reset requests. Please wait a few minutes.'
    );
  }

  try {
    const raw = await req.json().catch(() => null);
    const parsed = ParentResetRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: parsed.error.issues[0]?.message || 'Enter a valid 10-digit mobile number.' },
          { status: 400 }
        ),
        rl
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
          { ok: false, code: botCheck.code, error: botCheck.error },
          { status: botCheck.status }
        ),
        rl
      );
    }

    const phoneErr = getMobilePhoneError(body.phone, {
      required: true,
      label: 'Registered parent mobile number',
    });
    if (phoneErr) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: phoneErr }, { status: 400 }),
        rl
      );
    }

    const clean10 = normalizePhone10(sanitizePhoneInput(body.phone));

    if (!isSupabaseConfigured()) {
      if (!isLocalDemoAllowed()) {
        return attachRateLimitHeaders(
          NextResponse.json(
            { ok: false, error: 'Database authentication required in production.' },
            { status: 503 }
          ),
          rl
        );
      }
      await recordSecurityAuditLog(
        {
          eventType: 'parent_forgot_passcode_request',
          severity: 'info',
          actorRole: 'parent',
          actorIdentifier: clean10,
          portal: 'parent',
          details: 'Parent raised Forgot Passcode request via mobile (local workspace)',
        },
        req
      );
      return attachRateLimitHeaders(
        NextResponse.json({
          ok: true,
          mode: 'local',
          phone: clean10,
          message:
            'Your Primary Tutor has been notified. Contact your tutor to receive a new 24-hour temporary passcode.',
        }),
        rl
      );
    }

    const admin = getSupabaseAdminClient();
    if (!admin) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: 'Server configuration unavailable.' },
          { status: 503 }
        ),
        rl
      );
    }

    const { data: parentMatches } = await admin
      .from('profiles')
      .select('id, tuition_id, role, full_name, phone, email')
      .eq('role', 'parent')
      .not('tuition_id', 'is', null);

    const matchedParents = ((parentMatches as Profile[] | null) ?? []).filter(
      (p) => normalizePhone10(p.phone) === clean10 && Boolean(p.tuition_id)
    );

    if (matchedParents.length === 0) {
      await recordSecurityAuditLog(
        {
          eventType: 'parent_forgot_passcode_unmatched',
          severity: 'warning',
          actorRole: 'anonymous',
          actorIdentifier: clean10,
          portal: 'parent',
          details: `Forgot Passcode submitted for unrecognized mobile (${clean10})`,
        },
        req
      );

      // Identical generic confirmation so callers cannot enumerate enrolled parent numbers
      return attachRateLimitHeaders(
        NextResponse.json({
          ok: true,
          mode: 'supabase',
          message:
            'If this 10-digit mobile number is enrolled with a BatchFlow coaching class, your Primary Tutor has been alerted to issue a temporary 24-hour passcode.',
        }),
        rl
      );
    }

    for (const parentProf of matchedParents) {
      if (!parentProf.tuition_id) continue;

      const { data: tuitionRow } = await admin
        .from('tuitions')
        .select('id, name, owner_id')
        .eq('id', parentProf.tuition_id)
        .maybeSingle();

      // Keep at most one active pending request per parent per class
      const { data: existingPending } = await admin
        .from('parent_reset_requests')
        .select('id')
        .eq('tuition_id', parentProf.tuition_id)
        .eq('parent_id', parentProf.id)
        .eq('status', 'pending')
        .maybeSingle();

      const nowIso = new Date().toISOString();
      if (existingPending?.id) {
        await admin
          .from('parent_reset_requests')
          .update({ requested_at: nowIso, parent_phone: clean10 })
          .eq('id', existingPending.id);
      } else {
        await admin.from('parent_reset_requests').insert({
          tuition_id: parentProf.tuition_id,
          parent_id: parentProf.id,
          parent_name: parentProf.full_name,
          parent_phone: clean10,
          status: 'pending',
          requested_at: nowIso,
        });
      }

      await recordSecurityAuditLog(
        {
          eventType: 'parent_forgot_passcode_request',
          severity: 'info',
          actorRole: 'parent',
          actorId: parentProf.id,
          actorName: parentProf.full_name,
          actorIdentifier: clean10,
          tuitionId: parentProf.tuition_id,
          tuitionName: (tuitionRow?.name as string) || '',
          portal: 'parent',
          details: `Parent (${parentProf.full_name}) clicked Forgot Passcode and requested a reset from Primary Tutor`,
        },
        req
      );
    }

    return attachRateLimitHeaders(
      NextResponse.json({
        ok: true,
        mode: 'supabase',
        message:
          'If this 10-digit mobile number is enrolled with a BatchFlow coaching class, your Primary Tutor has been alerted to issue a temporary 24-hour passcode.',
      }),
      rl
    );
  } catch (err) {
    await reportSystemError({
      severity: 'critical',
      source: 'api_route',
      route: '/api/auth/parent-reset-request',
      message: err instanceof Error ? err.message : 'Unexpected parent reset request error',
      stack: err instanceof Error ? err.stack : '',
    });
    return attachRateLimitHeaders(
      NextResponse.json(
        { ok: false, error: 'Unable to submit reset request right now.' },
        { status: 500 }
      ),
      rl
    );
  }
}
