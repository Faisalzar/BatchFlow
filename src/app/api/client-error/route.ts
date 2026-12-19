import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { isSupersededStaticChunk } from '@/lib/chunk-server-check';
import { reportSystemError } from '@/lib/error-monitor';
import { getSupabaseAdminClient } from '@/lib/supabase/server';
import {
  attachRateLimitHeaders,
  checkDistributedRateLimit,
  createRateLimitResponse,
  getClientIp,
  RATE_LIMIT_POLICIES,
} from '@/lib/rate-limit';

export const runtime = 'nodejs';

const ClientErrorSchema = z.object({
  message: z.string().trim().min(1).max(1500),
  stack: z.string().trim().max(4000).optional().default(''),
  route: z.string().trim().max(180).optional().default('/'),
  severity: z.enum(['warning', 'error', 'critical']).optional().default('critical'),
  source: z
    .enum(['client_error', 'server_request', 'cron', 'health_probe', 'api_route'])
    .optional()
    .default('client_error'),
  context: z.record(z.string(), z.unknown()).optional(),
});

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:client_error:${ip}`,
    RATE_LIMIT_POLICIES.client_error
  );
  if (!rl.allowed) {
    return createRateLimitResponse(rl);
  }

  try {
    const raw = await req.json().catch(() => null);
    const parsed = ClientErrorSchema.safeParse(raw);
    if (!parsed.success) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: 'Invalid error report payload.' }, { status: 400 }),
        rl
      );
    }

    const staleDeployChunk = await isSupersededStaticChunk(
      req.nextUrl.origin,
      parsed.data.message
    );
    if (staleDeployChunk) {
      const admin = getSupabaseAdminClient();
      if (admin) {
        try {
          await admin
            .from('system_error_alerts')
            .update({ resolved: true, resolved_at: new Date().toISOString() })
            .eq('resolved', false)
            .eq('message', parsed.data.message.slice(0, 2000));
        } catch {
          // Best-effort cleanup of older deploy chunk alerts
        }
      }
      return attachRateLimitHeaders(
        NextResponse.json({
          ok: true,
          ignoredStaleChunk: true,
          alertId: null,
          notified: false,
        }),
        rl
      );
    }

    const res = await reportSystemError({
      severity: parsed.data.severity,
      source: parsed.data.source,
      route: parsed.data.route,
      message: parsed.data.message,
      stack: parsed.data.stack,
      context: {
        ...(parsed.data.context ?? {}),
        buildSha: process.env.VERCEL_GIT_COMMIT_SHA || 'local',
        userAgent: (req.headers.get('user-agent') || '').slice(0, 120),
      },
    });

    return attachRateLimitHeaders(
      NextResponse.json({
        ok: true,
        alertId: res.alertId,
        fingerprint: res.fingerprint,
        notified: res.notified,
        skippedCooldown: res.skippedCooldown,
        occurrences: res.occurrences,
        channels: res.channels,
      }),
      rl
    );
  } catch {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: 'Could not log client error.' }, { status: 500 }),
      rl
    );
  }
}
