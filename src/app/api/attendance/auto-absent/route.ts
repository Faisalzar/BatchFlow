import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { finalizeAutoAbsentForTuition } from '@/lib/supabase/auto-absent-server';

export const runtime = 'nodejs';

/**
 * Authenticated endpoint invoked on workspace/portal load (Tutor or Parent)
 * to finalize any missing end-of-day absent marks for completed days.
 */
export async function POST(req: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: true, inserted: [] });
  }

  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ ok: true, inserted: [] });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: 'Authentication required.' }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as { timeZone?: string } | null;
  const tz = typeof body?.timeZone === 'string' && body.timeZone.trim() ? body.timeZone.trim() : 'Asia/Kolkata';

  const { data: profile } = await supabase
    .from('profiles')
    .select('tuition_id')
    .eq('id', user.id)
    .maybeSingle();

  const tuitionId = (profile as { tuition_id?: string | null } | null)?.tuition_id;
  if (!tuitionId) {
    return NextResponse.json({ ok: true, inserted: [] });
  }

  const res = await finalizeAutoAbsentForTuition(tuitionId, null, tz);
  return NextResponse.json({ ok: true, inserted: res.inserted });
}
