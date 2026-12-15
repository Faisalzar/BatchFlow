import { NextRequest, NextResponse } from 'next/server';
import { finalizeAutoAbsentForAllTuitions } from '@/lib/supabase/auto-absent-server';

export const runtime = 'nodejs';

/**
 * Vercel Cron endpoint running daily at 18:30 UTC (00:00 AM IST)
 * to automatically mark unmarked regular students Absent at the end of the day.
 */
export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (cronSecret) {
    const authHeader = req.headers.get('authorization');
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }
  }

  const result = await finalizeAutoAbsentForAllTuitions();
  return NextResponse.json({
    ok: true,
    ...result,
    ranAt: new Date().toISOString(),
  });
}
