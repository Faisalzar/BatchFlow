import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifySameOriginRequest } from '@/lib/bot-protection';
import {
  attachRateLimitHeaders,
  checkDistributedRateLimit,
  createRateLimitResponse,
  getClientIp,
  RATE_LIMIT_POLICIES,
} from '@/lib/rate-limit';
import { stripControlChars } from '@/lib/sanitize';
import { isLocalDemoAllowed, isSupabaseConfigured } from '@/lib/supabase/config';
import { getSupabaseServerClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';

function isAllowedWebPushEndpoint(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'fcm.googleapis.com' ||
      host === 'android.googleapis.com' ||
      host === 'updates.push.services.mozilla.com' ||
      host.endsWith('.push.services.mozilla.com') ||
      host.endsWith('.notify.windows.com') ||
      host.endsWith('.push.apple.com') ||
      host.endsWith('.push.samsungosp.com')
    );
  } catch {
    return false;
  }
}

const PushSubscribeSchema = z.object({
  endpoint: z
    .string()
    .trim()
    .url('Invalid push endpoint URL.')
    .max(512)
    .refine(isAllowedWebPushEndpoint, 'Push endpoint must use an authorized Web Push service origin.'),
  keys: z.object({
    p256dh: z.string().trim().min(10).max(256),
    auth: z.string().trim().min(8).max(256),
  }),
  userAgent: z.string().max(220).optional().default(''),
});

const PushDeleteSchema = z.object({
  endpoint: z.string().trim().url().max(512),
});

export async function GET() {
  const publicKey = (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? '').trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY ?? '').trim();
  return NextResponse.json({
    configured: Boolean(publicKey && privateKey),
    publicKey: publicKey || null,
  });
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:push_subscribe:${ip}`,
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

  if (!isSupabaseConfigured()) {
    if (!isLocalDemoAllowed()) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: 'Database required in production.' }, { status: 503 }),
        rl
      );
    }
    return attachRateLimitHeaders(
      NextResponse.json({ ok: true, configured: false, local: true }),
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
      NextResponse.json({ ok: false, error: 'Sign in required.' }, { status: 401 }),
      rl
    );
  }

  const raw = await req.json().catch(() => null);
  const parsed = PushSubscribeSchema.safeParse(raw);
  if (!parsed.success) {
    return attachRateLimitHeaders(
      NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message || 'Invalid push subscription.' },
        { status: 400 }
      ),
      rl
    );
  }

  // Derive authoritative role & tuition_id from server DB profile (NEVER trust client role!)
  const { data: profile } = await supabase
    .from('profiles')
    .select('role, tuition_id')
    .eq('id', user.id)
    .maybeSingle();

  if (!profile) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: 'Authenticated profile required.' }, { status: 403 }),
      rl
    );
  }

  const { endpoint, keys, userAgent } = parsed.data;
  const { error } = await supabase.from('push_subscriptions').upsert(
    {
      user_id: user.id,
      tuition_id: profile.tuition_id ?? null,
      role: profile.role,
      endpoint,
      p256dh: keys.p256dh,
      auth_key: keys.auth,
      user_agent: stripControlChars(userAgent).slice(0, 220),
    },
    { onConflict: 'endpoint' }
  );

  if (error) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: error.message }, { status: 400 }),
      rl
    );
  }

  return attachRateLimitHeaders(NextResponse.json({ ok: true }), rl);
}

export async function DELETE(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:push_subscribe:${ip}`,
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

  if (!isSupabaseConfigured()) {
    return attachRateLimitHeaders(NextResponse.json({ ok: true }), rl);
  }

  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return attachRateLimitHeaders(NextResponse.json({ ok: false }, { status: 500 }), rl);
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return attachRateLimitHeaders(NextResponse.json({ ok: false }, { status: 401 }), rl);
  }

  const raw = await req.json().catch(() => null);
  const parsed = PushDeleteSchema.safeParse(raw);
  if (!parsed.success) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: 'Endpoint required.' }, { status: 400 }),
      rl
    );
  }

  await supabase
    .from('push_subscriptions')
    .delete()
    .eq('user_id', user.id)
    .eq('endpoint', parsed.data.endpoint);

  return attachRateLimitHeaders(NextResponse.json({ ok: true }), rl);
}
