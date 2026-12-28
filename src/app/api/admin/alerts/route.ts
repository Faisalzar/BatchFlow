import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifySameOriginRequest } from '@/lib/bot-protection';
import { isSupersededStaticChunk } from '@/lib/chunk-server-check';
import {
  getLocalIncidentAlerts,
  reportSystemError,
  resolveLocalIncidentAlert,
  type IncidentAlertRecord,
} from '@/lib/error-monitor';
import { getEmailProviderConfig } from '@/lib/mailer';
import { getWhatsAppGatewayStatus } from '@/lib/whatsapp-gateway';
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

  const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aalData?.currentLevel !== 'aal2') {
    return {
      ok: false as const,
      status: 403,
      error: 'Authenticator MFA verification required.',
    };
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
  const waStatus = getWhatsAppGatewayStatus();
  const channels = {
    emailConfigured: emailCfg.emailConfigured,
    receiverEmail: emailCfg.receiverEmail,
    whatsappConfigured: waStatus.configured,
    whatsappProvider: waStatus.activeProvider,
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
      .select('id, fingerprint, severity, source, route, message, occurrences, resolved, last_notified_at, last_seen_at, created_at')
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

  // Automatically resolve superseded deployment ChunkLoadError alerts whose old chunk hash now 404s
  const unresolvedChunkCandidates = alerts.filter((a) => !a.resolved && /chunk/i.test(a.message));
  if (unresolvedChunkCandidates.length > 0) {
    const staleChecks = await Promise.all(
      unresolvedChunkCandidates.map(async (a) => ({
        id: a.id,
        isStale: await isSupersededStaticChunk(req.nextUrl.origin, a.message),
      }))
    );
    const staleIds = staleChecks.filter((c) => c.isStale).map((c) => c.id);
    if (staleIds.length > 0) {
      const staleIdSet = new Set(staleIds);
      for (const id of staleIds) {
        resolveLocalIncidentAlert(id);
      }
      if (auth.mode === 'supabase') {
        const dbClient = getSupabaseAdminClient() || auth.supabase;
        try {
          await dbClient
            .from('system_error_alerts')
            .update({ resolved: true, resolved_at: new Date().toISOString() })
            .in('id', staleIds);
        } catch {
          // Best-effort auto-resolve
        }
      }
      alerts = alerts.map((a) => (staleIdSet.has(a.id) ? { ...a, resolved: true } : a));
    }
  }

  const trimmedAlerts = alerts.map((a) => ({
    id: a.id,
    fingerprint: a.fingerprint,
    severity: a.severity,
    source: a.source,
    route: a.route,
    message: a.message,
    occurrences: a.occurrences,
    resolved: a.resolved,
    last_notified_at: a.last_notified_at,
    last_seen_at: a.last_seen_at,
    created_at: a.created_at,
  }));

  return attachRateLimitHeaders(
    NextResponse.json({
      ok: true,
      mode: auth.mode,
      channels: {
        emailConfigured: channels.emailConfigured,
        pushConfigured: channels.pushConfigured,
        webhookConfigured: channels.webhookConfigured,
        cronSecretConfigured: channels.cronSecretConfigured,
        serviceRoleConfigured: channels.serviceRoleConfigured,
      },
      alerts: trimmedAlerts,
    }),
    rl
  );
}

const AdminAlertActionSchema = z.object({
  action: z.enum(['resolve', 'send_test_alert']),
  alertId: z.string().uuid().optional(),
});

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:admin_alerts:${ip}`,
    RATE_LIMIT_POLICIES.admin_alerts
  );
  if (!rl.allowed) {
    return createRateLimitResponse(rl);
  }

  const csrf = verifySameOriginRequest(req);
  if (!csrf.ok) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: csrf.error }, { status: 403 }),
      rl
    );
  }

  const auth = await authorizeSuperAdmin();
  if (!auth.ok) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: auth.error }, { status: auth.status }),
      rl
    );
  }

  const raw = await req.json().catch(() => null);
  const parsed = AdminAlertActionSchema.safeParse(raw);
  if (!parsed.success) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: 'Unsupported or invalid action.' }, { status: 400 }),
      rl
    );
  }

  const body = parsed.data;

  if (body.action === 'resolve' && body.alertId) {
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
