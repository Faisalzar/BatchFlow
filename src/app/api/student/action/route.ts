import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { STUDENT_COOKIE_NAME, verifyStudentSession } from '@/lib/student-session';

export async function POST(req: NextRequest) {
  const token = req.cookies.get(STUDENT_COOKIE_NAME)?.value;
  const session = await verifyStudentSession(token);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = (await req.json()) as {
    action: 'submit_homework' | 'submit_quiz';
    homeworkId?: string;
    photoUrl?: string | null;
    quizId?: string;
    score?: number;
    totalQuestions?: number;
  };

  if (session.mode === 'supabase' && isSupabaseConfigured()) {
    const supabase = await getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ error: 'Supabase unavailable' }, { status: 500 });
    }

    const { data: activeTuition } = await supabase
      .from('public_tuitions')
      .select('id')
      .eq('id', session.tuitionId)
      .maybeSingle();

    if (!activeTuition) {
      return NextResponse.json(
        { error: 'Student portal is temporarily paused.' },
        { status: 403 }
      );
    }

    if (body.action === 'submit_homework' && body.homeworkId) {
      const { data, error } = await supabase.rpc('submit_student_homework', {
        p_student_id: session.studentId,
        p_tuition_id: session.tuitionId,
        p_homework_id: body.homeworkId,
        p_photo_url: body.photoUrl ?? null,
      });
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ ok: true, data });
    }

    if (
      body.action === 'submit_quiz' &&
      body.quizId &&
      typeof body.score === 'number' &&
      typeof body.totalQuestions === 'number'
    ) {
      const { data, error } = await supabase.rpc('submit_student_quiz_attempt', {
        p_student_id: session.studentId,
        p_tuition_id: session.tuitionId,
        p_quiz_id: body.quizId,
        p_score: body.score,
        p_total_questions: body.totalQuestions,
      });
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ ok: true, data });
    }
  }

  // In local fallback mode, client store persists non-financial student mutations after server verifies signed session
  return NextResponse.json({ ok: true, mode: session.mode, studentId: session.studentId });
}
