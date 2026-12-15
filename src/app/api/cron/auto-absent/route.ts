import { NextRequest, NextResponse } from 'next/server';
import { finalizeAutoAbsentForAllTuitions } from '@/lib/supabase/auto-absent-server';

export const runtime = 'nodejs';

/**
 * Vercel Cron endpoint running daily at 18:30 UTC (00:00 AM IST)
 * to automatically mark unmarked regular students Absent at the end of the day.
 * Fails closed when CRON_SECRET is missing or mismatched.
 */
export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) {
    return NextResponse.json(
      { ok: false, error: 'CRON_SECRET environment variable is not configured.' },
      { status: 500 }
    );
  }

  const authHeader = req.headers.get('authorization');
  if (authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const result = await finalizeAutoAbsentForAllTuitions();
  if (result.error || result.failedTuitions.length > 0) {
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
}
