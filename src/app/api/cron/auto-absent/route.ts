import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { reportSystemError } from '@/lib/error-monitor';
import { finalizeAutoAbsentForAllTuitions } from '@/lib/supabase/auto-absent-server';

export const runtime = 'nodejs';

function safeBearerMatch(authHeader: string | null, secret: string): boolean {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(authHeader, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Vercel Cron endpoint running daily at 18:30 UTC (00:00 AM IST)
 * to automatically mark unmarked regular students Absent at the end of the day.
 * Fails closed when CRON_SECRET is missing or mismatched.
 */
export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) {
    await reportSystemError({
      severity: 'critical',
      source: 'cron',
      route: '/api/cron/auto-absent',
      message: 'CRON_SECRET environment variable is not configured for midnight auto-absent cron.',
    });
    return NextResponse.json(
      { ok: false, error: 'CRON_SECRET environment variable is not configured.' },
      { status: 500 }
    );
  }

  const authHeader = req.headers.get('authorization');
  if (!safeBearerMatch(authHeader, cronSecret)) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const result = await finalizeAutoAbsentForAllTuitions();
    if (result.error || result.failedTuitions.length > 0) {
      await reportSystemError({
        severity: 'critical',
        source: 'cron',
        route: '/api/cron/auto-absent',
        message: result.error || `Auto-absent failed for ${result.failedTuitions.length} tuition(s)`,
        context: {
          failedCount: result.failedTuitions.length,
          tuitionsChecked: result.tuitionsChecked,
          tuitionsSucceeded: result.tuitionsSucceeded,
        },
      });
      return NextResponse.json(
        {
          ok: false,
          ...result,
          ranAt: new Date().toISOString(),
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      ...result,
      ranAt: new Date().toISOString(),
    });
  } catch (err) {
    await reportSystemError({
      severity: 'critical',
      source: 'cron',
      route: '/api/cron/auto-absent',
      message: err instanceof Error ? err.message : 'Auto-absent cron crashed unexpectedly',
      stack: err instanceof Error ? err.stack : '',
    });
    return NextResponse.json(
      { ok: false, error: 'Auto-absent job failed unexpectedly.' },
      { status: 500 }
    );
  }
}
