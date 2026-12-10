import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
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

      const { data, error } = await supabase.rpc('get_student_portal_bundle', {
        p_student_id: session.studentId,
        p_tuition_id: session.tuitionId,
      });
      if (error || !data) {
        return NextResponse.json({ authenticated: false }, { status: 401 });
      }
      const bundle = data as StudentPortalBundle;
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
