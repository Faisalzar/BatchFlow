import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifySameOriginRequest } from '@/lib/bot-protection';
import { normalizeMediaUrls } from '@/lib/media';
import {
  attachRateLimitHeaders,
  checkDistributedRateLimit,
  createRateLimitResponse,
  getClientIp,
  RATE_LIMIT_POLICIES,
} from '@/lib/rate-limit';
import { sanitizeMediaUrlList, sanitizeSafeUrl, stripControlChars } from '@/lib/sanitize';
import { getSupabaseAdminClient } from '@/lib/supabase/auto-absent-server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { STUDENT_COOKIE_NAME, verifyStudentSession } from '@/lib/student-session';

const StudentSubmitHomeworkSchema = z.object({
  action: z.literal('submit_homework'),
  homeworkId: z.string().uuid('Invalid homework identifier.'),
  photoUrl: z.string().max(400_000).nullable().optional(),
  photoUrls: z.array(z.string().max(400_000)).max(15).optional(),
  studentNote: z.string().max(1500).nullable().optional(),
});

const StudentStartQuizSchema = z.object({
  action: z.literal('start_quiz'),
  quizId: z.string().uuid('Invalid quiz identifier.'),
});

const StudentAnswerQuizSchema = z.object({
  action: z.literal('answer_quiz_question'),
  attemptId: z.string().uuid('Invalid quiz attempt identifier.'),
  questionIndex: z.number().int().min(0).max(200),
  selectedIndex: z.number().int().min(0).max(10),
});

const StudentFinishQuizSchema = z.object({
  action: z.literal('finish_quiz'),
  attemptId: z.string().uuid('Invalid quiz attempt identifier.'),
  reason: z.enum(['completed', 'timed_out']).optional(),
});

const StudentSubmitQuizSchema = z.object({
  action: z.literal('submit_quiz'),
  quizId: z.string().uuid('Invalid quiz identifier.'),
  score: z.number().int().min(0).max(200),
  totalQuestions: z.number().int().min(1).max(200),
});

const StudentActionSchema = z.discriminatedUnion('action', [
  StudentSubmitHomeworkSchema,
  StudentStartQuizSchema,
  StudentAnswerQuizSchema,
  StudentFinishQuizSchema,
  StudentSubmitQuizSchema,
]);

function isMissingRpcError(err?: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return (
    err.code === '42883' ||
    err.code === 'PGRST202' ||
    /does not exist|could not find the function/i.test(err.message ?? '')
  );
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:student_action:${ip}`,
    RATE_LIMIT_POLICIES.student_upload
  );
  if (!rl.allowed) {
    return createRateLimitResponse(rl, 'Too many actions submitted. Please pause briefly.');
  }

  const csrf = verifySameOriginRequest(req);
  if (!csrf.ok) {
    return attachRateLimitHeaders(
      NextResponse.json({ error: csrf.error }, { status: 403 }),
      rl
    );
  }

  const token = req.cookies.get(STUDENT_COOKIE_NAME)?.value;
  const session = await verifyStudentSession(token);
  if (!session) {
    return attachRateLimitHeaders(
      NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
      rl
    );
  }

  const raw = await req.json().catch(() => null);
  const parsed = StudentActionSchema.safeParse(raw);
  if (!parsed.success) {
    return attachRateLimitHeaders(
      NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid student action payload.' },
        { status: 400 }
      ),
      rl
    );
  }

  const body = parsed.data;

  if (session.mode === 'supabase' && isSupabaseConfigured()) {
    const supabase = await getSupabaseServerClient();
    if (!supabase) {
      return attachRateLimitHeaders(
        NextResponse.json({ error: 'Supabase unavailable' }, { status: 500 }),
        rl
      );
    }

    const { data: activeTuition } = await supabase
      .from('public_tuitions')
      .select('id')
      .eq('id', session.tuitionId)
      .maybeSingle();

    if (!activeTuition) {
      return attachRateLimitHeaders(
        NextResponse.json({ error: 'Student portal is temporarily paused.' }, { status: 403 }),
        rl
      );
    }

    if (body.action === 'submit_homework') {
      const adminCheck = getSupabaseAdminClient();
      if (adminCheck) {
        const { data: existingHw } = await adminCheck
          .from('homework_status')
          .select('id, status')
          .eq('homework_id', body.homeworkId)
          .eq('student_id', session.studentId)
          .maybeSingle();
        const existingStatus = (existingHw as { status?: string } | null)?.status;
        if (
          existingStatus === 'submitted' ||
          existingStatus === 'checked' ||
          existingStatus === 'needs_revision'
        ) {
          return attachRateLimitHeaders(
            NextResponse.json(
              {
                error:
                  'Homework submission is locked once submitted. Request Super Admin to reopen this assignment.',
              },
              { status: 409 }
            ),
            rl
          );
        }
      }

      const hasArrayPayload = Array.isArray(body.photoUrls);
      const safeArray = hasArrayPayload ? sanitizeMediaUrlList(body.photoUrls) : undefined;
      const safeSingle = sanitizeSafeUrl(body.photoUrl ?? null, {
        allowDataImage: true,
        allowRelative: true,
      });
      const urls = normalizeMediaUrls(safeArray, safeSingle || null);
      const primaryUrl = urls[0] ?? null;
      const cleanNote =
        body.studentNote !== undefined ? stripControlChars(body.studentNote) : null;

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

      if (error) {
        return attachRateLimitHeaders(
          NextResponse.json({ error: error.message }, { status: 400 }),
          rl
        );
      }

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
            .select('id, homework_id, student_id, status, submission_photo_url, submission_photo_urls, student_note, updated_at')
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

      // Consume any active Admin homework_reopen unlock for this student + assignment
      const adminConsume = getSupabaseAdminClient();
      if (adminConsume) {
        await adminConsume
          .from('correction_requests')
          .update({
            status: 'consumed',
            consumed_at: new Date().toISOString(),
          })
          .eq('tuition_id', session.tuitionId)
          .eq('record_type', 'homework_reopen')
          .eq('record_id', `${body.homeworkId}|${session.studentId}`)
          .eq('status', 'approved');
      }

      return attachRateLimitHeaders(
        NextResponse.json({ ok: true, data, noteSaved, needsMigration }),
        rl
      );
    }

    if (body.action === 'start_quiz') {
      const { data, error } = await supabase.rpc('start_student_quiz_attempt', {
        p_student_id: session.studentId,
        p_tuition_id: session.tuitionId,
        p_quiz_id: body.quizId,
      });
      if (isMissingRpcError(error)) {
        return attachRateLimitHeaders(
          NextResponse.json(
            { error: 'Database migration 007_quiz_attempts_timer_and_edit.sql is required.' },
            { status: 503 }
          ),
          rl
        );
      }
      if (error) {
        return attachRateLimitHeaders(
          NextResponse.json({ error: error.message }, { status: 400 }),
          rl
        );
      }
      return attachRateLimitHeaders(NextResponse.json({ ok: true, data }), rl);
    }

    if (body.action === 'answer_quiz_question') {
      const { data, error } = await supabase.rpc('save_student_quiz_answer', {
        p_student_id: session.studentId,
        p_tuition_id: session.tuitionId,
        p_attempt_id: body.attemptId,
        p_question_index: body.questionIndex,
        p_selected_index: body.selectedIndex,
      });
      if (isMissingRpcError(error)) {
        return attachRateLimitHeaders(
          NextResponse.json(
            { error: 'Database migration 007_quiz_attempts_timer_and_edit.sql is required.' },
            { status: 503 }
          ),
          rl
        );
      }
      if (error) {
        return attachRateLimitHeaders(
          NextResponse.json({ error: error.message }, { status: 400 }),
          rl
        );
      }
      return attachRateLimitHeaders(NextResponse.json({ ok: true, data }), rl);
    }

    if (body.action === 'finish_quiz') {
      const { data, error } = await supabase.rpc('finish_student_quiz_attempt', {
        p_student_id: session.studentId,
        p_tuition_id: session.tuitionId,
        p_attempt_id: body.attemptId,
        p_reason: body.reason === 'timed_out' ? 'timed_out' : 'completed',
      });
      if (isMissingRpcError(error)) {
        return attachRateLimitHeaders(
          NextResponse.json(
            { error: 'Database migration 007_quiz_attempts_timer_and_edit.sql is required.' },
            { status: 503 }
          ),
          rl
        );
      }
      if (error) {
        return attachRateLimitHeaders(
          NextResponse.json({ error: error.message }, { status: 400 }),
          rl
        );
      }
      return attachRateLimitHeaders(NextResponse.json({ ok: true, data }), rl);
    }

    if (body.action === 'submit_quiz') {
      const boundedScore = Math.min(body.score, body.totalQuestions);
      const { data, error } = await supabase.rpc('submit_student_quiz_attempt', {
        p_student_id: session.studentId,
        p_tuition_id: session.tuitionId,
        p_quiz_id: body.quizId,
        p_score: boundedScore,
        p_total_questions: body.totalQuestions,
      });
      if (error) {
        return attachRateLimitHeaders(
          NextResponse.json({ error: error.message }, { status: 400 }),
          rl
        );
      }
      return attachRateLimitHeaders(NextResponse.json({ ok: true, data }), rl);
    }
  }

  // Local fallback mode: verify session only and never expose extra internals
  return attachRateLimitHeaders(
    NextResponse.json({ ok: true, mode: session.mode, studentId: session.studentId }),
    rl
  );
}
