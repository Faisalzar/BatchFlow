import { NextRequest, NextResponse } from 'next/server';
import {
  getLocalIncidentAlerts,
  reportSystemError,
  resolveLocalIncidentAlert,
  type IncidentAlertRecord,
} from '@/lib/error-monitor';
import { getEmailProviderConfig } from '@/lib/mailer';
import {
  attachRateLimitHeaders,
  checkDistributedRateLimit,
  createRateLimitResponse,
  getClientIp,
  RATE_LIMIT_POLICIES,
} from '@/lib/rate-limit';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { getSupabaseAdminClient, getSupabaseServerClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function authorizeSuperAdmin() {
  if (!isSupabaseConfigured()) {
    return { ok: true as const, mode: 'local' as const };
  }

  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return { ok: false as const, status: 500, error: 'Supabase client unavailable.' };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false as const, status: 401, error: 'Unauthorized' };
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle();

  if (profile?.role !== 'super_admin') {
    return { ok: false as const, status: 403, error: 'Forbidden' };
  }

  return { ok: true as const, mode: 'supabase' as const, supabase };
}

export async function GET(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:admin_alerts:${ip}`,
    RATE_LIMIT_POLICIES.admin_alerts
  );
  if (!rl.allowed) {
    return createRateLimitResponse(rl);
  }

  const auth = await authorizeSuperAdmin();
  if (!auth.ok) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: auth.error }, { status: auth.status }),
      rl
    );
  }

  const emailCfg = getEmailProviderConfig();
  const channels = {
    emailConfigured: emailCfg.emailConfigured,
    receiverEmail: emailCfg.receiverEmail,
    pushConfigured: Boolean(
      process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() && process.env.VAPID_PRIVATE_KEY?.trim()
    ),
    webhookConfigured: Boolean(process.env.ALERT_WEBHOOK_URL?.trim()),
    cronSecretConfigured: Boolean(process.env.CRON_SECRET?.trim()),
    serviceRoleConfigured: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()),
  };

  const localAlerts = getLocalIncidentAlerts();
  let alerts: IncidentAlertRecord[] = localAlerts;

  if (auth.mode === 'supabase') {
    const dbClient = getSupabaseAdminClient() || auth.supabase;
    const { data, error } = await dbClient
      .from('system_error_alerts')
      .select('*')
      .order('last_seen_at', { ascending: false })
      .limit(40);

    if (!error && Array.isArray(data)) {
      const dbAlerts = data as IncidentAlertRecord[];
      const seenFingerprints = new Set(dbAlerts.map((a) => a.fingerprint));
      alerts = [
        ...dbAlerts,
        ...localAlerts.filter((a) => !seenFingerprints.has(a.fingerprint)),
      ];
    }
  }

  return attachRateLimitHeaders(
    NextResponse.json({
      ok: true,
      mode: auth.mode,
      channels,
      alerts,
    }),
    rl
  );
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:admin_alerts:${ip}`,
    RATE_LIMIT_POLICIES.admin_alerts
  );
  if (!rl.allowed) {
    return createRateLimitResponse(rl);
  }

  const auth = await authorizeSuperAdmin();
  if (!auth.ok) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: auth.error }, { status: auth.status }),
      rl
    );
  }

  const body = (await req.json().catch(() => null)) as {
    action?: 'resolve' | 'send_test_alert';
    alertId?: string;
  } | null;

  if (body?.action === 'resolve' && body.alertId) {
    resolveLocalIncidentAlert(body.alertId);
    if (auth.mode === 'supabase') {
      const dbClient = getSupabaseAdminClient() || auth.supabase;
      await dbClient
        .from('system_error_alerts')
        .update({ resolved: true, resolved_at: new Date().toISOString() })
        .eq('id', body.alertId);
    }
    return attachRateLimitHeaders(NextResponse.json({ ok: true }), rl);
  }

  if (body?.action === 'send_test_alert') {
    const result = await reportSystemError({
      severity: 'warning',
      source: 'health_probe',
      route: '/admin',
      message: 'Founder Verification Test Alert — BatchFlow Real-Time Incident Monitor',
      context: { triggeredBy: 'admin_console', mode: auth.mode },
      forceNotify: true,
    });
    return attachRateLimitHeaders(NextResponse.json({ ok: true, result }), rl);
  }

  return attachRateLimitHeaders(
    NextResponse.json({ ok: false, error: 'Unsupported action.' }, { status: 400 }),
    rl
  );
}
