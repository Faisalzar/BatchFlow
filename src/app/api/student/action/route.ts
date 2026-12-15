import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { getSupabaseAdminClient } from '@/lib/supabase/auto-absent-server';
import { STUDENT_COOKIE_NAME, verifyStudentSession } from '@/lib/student-session';
import { normalizeMediaUrls } from '@/lib/media';

type StudentActionBody = {
  action:
    | 'submit_homework'
    | 'start_quiz'
    | 'answer_quiz_question'
    | 'finish_quiz'
    | 'submit_quiz';
  homeworkId?: string;
  photoUrl?: string | null;
  photoUrls?: string[];
  studentNote?: string | null;
  quizId?: string;
  attemptId?: string;
  questionIndex?: number;
  selectedIndex?: number;
  reason?: 'completed' | 'timed_out';
  score?: number;
  totalQuestions?: number;
};

function isMissingRpcError(err?: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return (
    err.code === '42883' ||
    err.code === 'PGRST202' ||
    /does not exist|could not find the function/i.test(err.message ?? '')
  );
}

export async function POST(req: NextRequest) {
  const token = req.cookies.get(STUDENT_COOKIE_NAME)?.value;
  const session = await verifyStudentSession(token);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: StudentActionBody;
  try {
    body = (await req.json()) as StudentActionBody;
  } catch {
    return NextResponse.json({ error: 'Invalid request payload' }, { status: 400 });
  }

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
      const hasArrayPayload = Array.isArray(body.photoUrls);
      const urls = normalizeMediaUrls(
        hasArrayPayload ? body.photoUrls : undefined,
        body.photoUrl ?? null
      );
      const primaryUrl = urls[0] ?? null;
      const cleanNote =
        body.studentNote !== undefined ? (body.studentNote ?? '').trim() : null;

      let usedLegacyFallback = false;
      let { data, error } = await supabase.rpc('submit_student_homework', {
        p_student_id: session.studentId,
        p_tuition_id: session.tuitionId,
        p_homework_id: body.homeworkId,
        p_photo_url: primaryUrl,
        p_photo_urls: hasArrayPayload ? urls : null,
        p_student_note: cleanNote,
      });

      if (error && isMissingRpcError(error)) {
        usedLegacyFallback = true;
        const prev5 = await supabase.rpc('submit_student_homework', {
          p_student_id: session.studentId,
          p_tuition_id: session.tuitionId,
          p_homework_id: body.homeworkId,
          p_photo_url: primaryUrl,
          p_photo_urls: hasArrayPayload ? urls : null,
        });
        data = prev5.data;
        error = prev5.error;
      }

      if (error && isMissingRpcError(error)) {
        usedLegacyFallback = true;
        const legacy = await supabase.rpc('submit_student_homework', {
          p_student_id: session.studentId,
          p_tuition_id: session.tuitionId,
          p_homework_id: body.homeworkId,
          p_photo_url: primaryUrl,
        });
        data = legacy.data;
        error = legacy.error;
      }

      if (error) return NextResponse.json({ error: error.message }, { status: 400 });

      let noteSaved = true;
      let needsMigration: string | null = null;
      if (usedLegacyFallback && body.studentNote !== undefined) {
        const admin = getSupabaseAdminClient();
        if (admin) {
          const { data: noteRow, error: noteErr } = await admin
            .from('homework_status')
            .update({ student_note: cleanNote || null })
            .eq('homework_id', body.homeworkId)
            .eq('student_id', session.studentId)
            .select('*')
            .maybeSingle();

          if (noteErr) {
            if (cleanNote && cleanNote.length > 0) {
              noteSaved = false;
              needsMigration = '010';
            }
          } else if (noteRow) {
            data = noteRow;
          }
        } else if (cleanNote && cleanNote.length > 0) {
          noteSaved = false;
          needsMigration = '010';
        }
      }

      return NextResponse.json({ ok: true, data, noteSaved, needsMigration });
    }

    if (body.action === 'start_quiz' && body.quizId) {
      const { data, error } = await supabase.rpc('start_student_quiz_attempt', {
        p_student_id: session.studentId,
        p_tuition_id: session.tuitionId,
        p_quiz_id: body.quizId,
      });
      if (isMissingRpcError(error)) {
        return NextResponse.json(
          { error: 'Database migration 007_quiz_attempts_timer_and_edit.sql is required.' },
          { status: 503 }
        );
      }
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ ok: true, data });
    }

    if (
      body.action === 'answer_quiz_question' &&
      body.attemptId &&
      typeof body.questionIndex === 'number' &&
      typeof body.selectedIndex === 'number'
    ) {
      const { data, error } = await supabase.rpc('save_student_quiz_answer', {
        p_student_id: session.studentId,
        p_tuition_id: session.tuitionId,
        p_attempt_id: body.attemptId,
        p_question_index: body.questionIndex,
        p_selected_index: body.selectedIndex,
      });
      if (isMissingRpcError(error)) {
        return NextResponse.json(
          { error: 'Database migration 007_quiz_attempts_timer_and_edit.sql is required.' },
          { status: 503 }
        );
      }
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ ok: true, data });
    }

    if (body.action === 'finish_quiz' && body.attemptId) {
      const { data, error } = await supabase.rpc('finish_student_quiz_attempt', {
        p_student_id: session.studentId,
        p_tuition_id: session.tuitionId,
        p_attempt_id: body.attemptId,
        p_reason: body.reason === 'timed_out' ? 'timed_out' : 'completed',
      });
      if (isMissingRpcError(error)) {
        return NextResponse.json(
          { error: 'Database migration 007_quiz_attempts_timer_and_edit.sql is required.' },
          { status: 503 }
        );
      }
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

    return NextResponse.json({ error: 'Invalid student action.' }, { status: 400 });
  }

  // In local fallback mode, client store persists non-financial student mutations after server verifies signed session
  return NextResponse.json({ ok: true, mode: session.mode, studentId: session.studentId });
}
