import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { finalizeAutoAbsentForTuition, getSupabaseAdminClient } from '@/lib/supabase/auto-absent-server';
import { STUDENT_COOKIE_NAME, verifyStudentSession } from '@/lib/student-session';
import { StudentPortalBundle } from '@/types/database';

function trimStudentBundle(bundle: StudentPortalBundle): StudentPortalBundle {
  const safeStudent = {
    id: bundle.student.id,
    tuition_id: bundle.student.tuition_id,
    full_name: bundle.student.full_name,
    level: bundle.student.level,
    stream_or_board: bundle.student.stream_or_board,
    usual_slot: bundle.student.usual_slot,
    student_code: bundle.student.student_code,
    streak_days: bundle.student.streak_days,
    stars_count: bundle.student.stars_count,
    tuition_name: bundle.student.tuition_name ?? '',
    tuition_slug: bundle.student.tuition_slug ?? '',
    ...(bundle.student.joined_at ? { joined_at: bundle.student.joined_at } : {}),
  };

  return {
    ...bundle,
    student: safeStudent,
  };
}

export async function GET(req: NextRequest) {
  const token = req.cookies.get(STUDENT_COOKIE_NAME)?.value;
  const session = await verifyStudentSession(token);
  if (!session) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }

  const trimmedSession = {
    studentId: session.studentId,
    tuitionId: session.tuitionId,
    studentCode: session.studentCode,
    mode: session.mode,
  };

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

      const rpcClient = getSupabaseAdminClient() ?? supabase;
      const { data, error } = await rpcClient.rpc('get_student_portal_bundle', {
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

      return NextResponse.json({
        authenticated: true,
        mode: 'supabase',
        session: trimmedSession,
        bundle: trimStudentBundle(bundle),
      });
    }
  }

  return NextResponse.json({
    authenticated: true,
    mode: session.mode,
    session: trimmedSession,
  });
}
