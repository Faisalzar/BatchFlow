import { NextRequest, NextResponse } from 'next/server';
import * as webpush from 'web-push';
import { z } from 'zod';
import { verifySameOriginRequest } from '@/lib/bot-protection';
import {
  attachRateLimitHeaders,
  checkDistributedRateLimit,
  createRateLimitResponse,
  getClientIp,
  RATE_LIMIT_POLICIES,
} from '@/lib/rate-limit';
import { sanitizeSameOriginPath, stripControlChars } from '@/lib/sanitize';
import { hasStaffPermission } from '@/lib/staff-permissions';
import { getSupabaseAdminClient, getSupabaseServerClient } from '@/lib/supabase/server';
import { isLocalDemoAllowed, isSupabaseConfigured } from '@/lib/supabase/config';
import type { Profile, Tuition } from '@/types/database';

export const runtime = 'nodejs';

const PushSendSchema = z.object({
  tuitionId: z.string().uuid('Invalid tuition identifier.'),
  targetUserId: z.string().uuid().nullable().optional(),
  targetRole: z.enum(['tutor', 'parent']).nullable().optional(),
  title: z.string().trim().min(1).max(80),
  messageBody: z.string().trim().min(1).max(200),
  url: z.string().trim().max(240).optional().default('/'),
  isImportant: z.boolean().optional().default(false),
});

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:push_send:${ip}`,
    RATE_LIMIT_POLICIES.push
  );
  if (!rl.allowed) return createRateLimitResponse(rl);

  const csrf = verifySameOriginRequest(req);
  if (!csrf.ok) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: csrf.error }, { status: 403 }),
      rl
    );
  }

  const publicKey = (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? '').trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY ?? '').trim();
  const subject =
    (process.env.VAPID_SUBJECT ?? '').trim() ||
    `mailto:${process.env.CONTACT_RECEIVER_EMAIL?.trim() || 'support@batchflow.in'}`;

  if (!publicKey || !privateKey) {
    return attachRateLimitHeaders(
      NextResponse.json({
        ok: true,
        configured: false,
        sent: 0,
      }),
      rl
    );
  }

  if (!isSupabaseConfigured()) {
    if (!isLocalDemoAllowed()) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: 'Database required in production.' }, { status: 503 }),
        rl
      );
    }
    return attachRateLimitHeaders(
      NextResponse.json({ ok: true, configured: true, sent: 0 }),
      rl
    );
  }

  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: 'Supabase unavailable.' }, { status: 500 }),
      rl
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: 'Authentication required.' }, { status: 401 }),
      rl
    );
  }

  const raw = await req.json().catch(() => null);
  const parsed = PushSendSchema.safeParse(raw);
  if (!parsed.success) {
    return attachRateLimitHeaders(
      NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message || 'Missing notification fields.' },
        { status: 400 }
      ),
      rl
    );
  }

  const body = parsed.data;
  const admin = getSupabaseAdminClient();
  const dbLookup = admin ?? supabase;
  const { data: callerProfData } = await dbLookup
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();
  const callerProfile = callerProfData as Profile | null;
  if (!callerProfile || (callerProfile.role !== 'super_admin' && callerProfile.tuition_id !== body.tuitionId)) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: 'Forbidden push scope.' }, { status: 403 }),
      rl
    );
  }
  if (callerProfile.role === 'tutor') {
    if (callerProfile.staff_active === false) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: 'Paused staff account cannot send push alerts.' }, { status: 403 }),
        rl
      );
    }
    const { data: tRow } = await dbLookup
      .from('tuitions')
      .select('id, owner_id, is_active')
      .eq('id', body.tuitionId)
      .maybeSingle();
    const tuition = tRow as Tuition | null;
    if (!hasStaffPermission(callerProfile, 'messages', tuition)) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: 'Messages permission required to send push alerts.' }, { status: 403 }),
        rl
      );
    }
  }

  const safeTitle = stripControlChars(body.title).slice(0, 80);
  const safeBody = stripControlChars(body.messageBody).slice(0, 200);
  const safeUrl = sanitizeSameOriginPath(body.url, '/');

  const { data: targets, error } = await supabase.rpc('get_push_targets_for_tuition_message', {
    p_tuition_id: body.tuitionId,
    p_target_user_id: body.targetUserId ?? null,
    p_target_role: body.targetRole ?? null,
  });

  if (error) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: true, configured: true, sent: 0 }),
      rl
    );
  }

  const rows = (targets as { endpoint: string; p256dh: string; auth_key: string }[]) ?? [];
  if (!rows.length) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: true, configured: true, sent: 0 }),
      rl
    );
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);

  const payload = JSON.stringify({
    title: safeTitle,
    body: safeBody,
    url: safeUrl,
    isImportant: Boolean(body.isImportant),
    tag: `batchflow-${body.isImportant ? 'important-' : ''}${Date.now()}`,
  });

  const results = await Promise.allSettled(
    rows.map((sub) =>
      webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth_key },
        },
        payload
      )
    )
  );

  const sent = results.filter((r) => r.status === 'fulfilled').length;
  return attachRateLimitHeaders(
    NextResponse.json({ ok: true, configured: true, sent, total: rows.length }),
    rl
  );
}
