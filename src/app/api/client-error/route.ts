import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifySameOriginRequest } from '@/lib/bot-protection';
import { isSupersededStaticChunk } from '@/lib/chunk-server-check';
import { reportSystemError } from '@/lib/error-monitor';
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
  severity: z.enum(['warning', 'error', 'critical']).optional().default('warning'),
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

  const csrf = verifySameOriginRequest(req);
  if (!csrf.ok) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: csrf.error }, { status: 403 }),
      rl
    );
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

    const safeRoute = parsed.data.route.startsWith('/') ? parsed.data.route : '/';
    const staleDeployChunk = await isSupersededStaticChunk(
      req.nextUrl.origin,
      parsed.data.message
    );
    if (staleDeployChunk) {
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

    // Clamp untrusted browser submissions: always attribute to client_error and cap severity at 'warning'
    // to prevent unauthenticated alert flooding or severity spoofing.
    const burstGuard = await checkDistributedRateLimit(`api:client_error_global`, {
      name: 'client_error_global',
      maxRequests: 30,
      windowSeconds: 3600,
    });
    if (!burstGuard.allowed) {
      return attachRateLimitHeaders(
        NextResponse.json({
          ok: true,
          alertId: null,
          notified: false,
          skippedCooldown: true,
        }),
        rl
      );
    }

    const res = await reportSystemError({
      severity: 'warning',
      source: 'client_error',
      route: safeRoute,
      message: parsed.data.message,
      stack: parsed.data.stack,
      context: {
        kind: typeof parsed.data.context?.kind === 'string' ? parsed.data.context.kind.slice(0, 80) : undefined,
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
