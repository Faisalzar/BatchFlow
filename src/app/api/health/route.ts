import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { reportSystemError } from '@/lib/error-monitor';
import { getEmailProviderConfig } from '@/lib/mailer';
import { getWhatsAppGatewayStatus } from '@/lib/whatsapp-gateway';
import {
  attachRateLimitHeaders,
  checkMemoryRateLimit,
  createRateLimitResponse,
  getClientIp,
  RATE_LIMIT_POLICIES,
} from '@/lib/rate-limit';
import { getSupabaseEnv, isSupabaseConfigured } from '@/lib/supabase/config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = checkMemoryRateLimit(`health:${ip}`, RATE_LIMIT_POLICIES.health);
  if (!rl.allowed) {
    return createRateLimitResponse(rl);
  }

  const startedAt = Date.now();
  const supabaseConfigured = isSupabaseConfigured();
  const emailCfg = getEmailProviderConfig();
  const waStatus = getWhatsAppGatewayStatus();

  let dbStatus: 'ok' | 'degraded' | 'local' = supabaseConfigured ? 'ok' : 'local';
  let dbLatencyMs = 0;
  let dbError: string | null = null;

  if (supabaseConfigured) {
    const { url, anonKey } = getSupabaseEnv();
    const t0 = Date.now();
    try {
      const client = createClient(url, anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { error } = await client
        .from('public_tuitions')
        .select('id', { count: 'exact', head: true })
        .limit(1);
      dbLatencyMs = Date.now() - t0;
      if (error) {
        dbStatus = 'degraded';
        dbError = error.message;
      }
    } catch (err) {
      dbLatencyMs = Date.now() - t0;
      dbStatus = 'degraded';
      dbError = err instanceof Error ? err.message : 'Database connectivity timeout';
    }
  }

  const studentSecretConfigured = Boolean(process.env.STUDENT_SESSION_SECRET?.trim());
  const cronSecretConfigured = Boolean(process.env.CRON_SECRET?.trim());
  const pushConfigured = Boolean(
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() && process.env.VAPID_PRIVATE_KEY?.trim()
  );

  const overallHealthy = dbStatus !== 'degraded';
  if (!overallHealthy) {
    await reportSystemError({
      severity: 'critical',
      source: 'health_probe',
      route: '/api/health',
      message: `Live database probe failed: ${dbError || 'Unknown DB connectivity error'}`,
      context: { dbLatencyMs },
    });
  }

  return attachRateLimitHeaders(
    NextResponse.json(
      {
        ok: overallHealthy,
        status: overallHealthy ? (supabaseConfigured ? 'healthy' : 'local_mode') : 'degraded',
        timestamp: new Date().toISOString(),
        responseTimeMs: Date.now() - startedAt,
        checks: {
          database: {
            status: dbStatus,
            latencyMs: dbLatencyMs,
            ...(dbError ? { error: dbError } : {}),
          },
          emailAlertsConfigured: emailCfg.emailConfigured,
          whatsappOtpConfigured: waStatus.configured,
          whatsappGatewayProvider: waStatus.activeProvider,
          pushAlertsConfigured: pushConfigured,
          webhookAlertsConfigured: Boolean(process.env.ALERT_WEBHOOK_URL?.trim()),
          studentSecretConfigured,
          cronSecretConfigured,
        },
      },
      { status: overallHealthy ? 200 : 503 }
    ),
    rl
  );
}
