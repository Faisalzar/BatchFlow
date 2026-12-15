import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { finalizeAutoAbsentForTuition, getSupabaseAdminClient } from '@/lib/supabase/auto-absent-server';
import { STUDENT_COOKIE_NAME, verifyStudentSession } from '@/lib/student-session';
import { StudentPortalBundle } from '@/types/database';

export async function GET(req: NextRequest) {
  const token = req.cookies.get(STUDENT_COOKIE_NAME)?.value;
  const session = await verifyStudentSession(token);
  if (!session) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }

  if (session.mode === 'supabase' && isSupabaseConfigured()) {
    const supabase = await getSupabaseServerClient();
    if (supabase) {
      const { data: activeTuition } = await supabase
        .from('public_tuitions')
        .select('id')
        .eq('id', session.tuitionId)
        .maybeSingle();

      if (!activeTuition) {
        return NextResponse.json({ authenticated: false, paused: true }, { status: 403 });
      }

      try {
        await finalizeAutoAbsentForTuition(session.tuitionId);
      } catch {
        // Best-effort end-of-day sync; never blocks student portal load
      }

      const { data, error } = await supabase.rpc('get_student_portal_bundle', {
        p_student_id: session.studentId,
        p_tuition_id: session.tuitionId,
      });
      if (error || !data) {
        return NextResponse.json({ authenticated: false }, { status: 401 });
      }
      const bundle = data as StudentPortalBundle;
      try {
        const admin = getSupabaseAdminClient();
        if (admin && bundle?.student && !bundle.student.joined_at) {
          const { data: stuRow } = await admin
            .from('students')
            .select('joined_at')
            .eq('id', session.studentId)
            .maybeSingle();
          if (stuRow && (stuRow as { joined_at?: string }).joined_at) {
            bundle.student.joined_at = (stuRow as { joined_at: string }).joined_at;
          }
        }
      } catch {
        // Optional enrichment only
      }
      // Defensive guarantee: strictly return non-financial fields only
      return NextResponse.json({
        authenticated: true,
        mode: 'supabase',
        session,
        bundle,
      });
    }
  }

  return NextResponse.json({
    authenticated: true,
    mode: session.mode,
    session,
  });
}
