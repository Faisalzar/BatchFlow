-- Upgrade Quizzes & Quiz Attempts for:
-- 1. Tutor-configurable attempt limits (`max_attempts`) and time limits (`time_limit_minutes`)
-- 2. Persistent `in_progress` server-side quiz sessions with anti-reload answer locking,
--    per-question grading (`answers_json`), server-enforced deadline (`expires_at`),
--    and partial scoring on timeout (`timed_out`).

ALTER TABLE public.quizzes
  ADD COLUMN IF NOT EXISTS max_attempts int NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS time_limit_minutes int NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_quizzes_max_attempts'
      AND conrelid = 'public.quizzes'::regclass
  ) THEN
    ALTER TABLE public.quizzes
      ADD CONSTRAINT chk_quizzes_max_attempts
      CHECK (max_attempts >= 1 AND max_attempts <= 50);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_quizzes_time_limit_minutes'
      AND conrelid = 'public.quizzes'::regclass
  ) THEN
    ALTER TABLE public.quizzes
      ADD CONSTRAINT chk_quizzes_time_limit_minutes
      CHECK (time_limit_minutes IS NULL OR (time_limit_minutes >= 1 AND time_limit_minutes <= 360));
  END IF;
END $$;

ALTER TABLE public.quiz_attempts
  ADD COLUMN IF NOT EXISTS attempt_number int NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'completed',
  ADD COLUMN IF NOT EXISTS started_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS expires_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS answers_json jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.quiz_attempts
  ALTER COLUMN completed_at DROP NOT NULL;

UPDATE public.quiz_attempts
SET started_at = coalesce(started_at, completed_at, now()),
    status = coalesce(status, 'completed')
WHERE status IS NULL OR started_at IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_quiz_attempts_status'
      AND conrelid = 'public.quiz_attempts'::regclass
  ) THEN
    ALTER TABLE public.quiz_attempts
      ADD CONSTRAINT chk_quiz_attempts_status
      CHECK (status IN ('in_progress', 'completed', 'timed_out'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_quiz_attempt_in_progress
  ON public.quiz_attempts(quiz_id, student_id)
  WHERE status = 'in_progress';

-- Upgrade Student Portal bundle RPC:
-- 1) Automatically finalizes any expired in-progress quiz attempt from server-recorded answers
-- 2) Redacts `correctIndex` and `explanation` from `quizzes` returned on initial load so DevTools cannot leak answer keys before answering
CREATE OR REPLACE FUNCTION public.get_student_portal_bundle(
  p_student_id uuid,
  p_tuition_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_student jsonb;
  v_tuition jsonb;
  v_attendance jsonb;
  v_homework jsonb;
  v_homework_status jsonb;
  v_tests jsonb;
  v_test_scores jsonb;
  v_quizzes jsonb;
  v_quiz_attempts jsonb;
  v_level text;
  v_exp RECORD;
  v_exp_score int;
BEGIN
  SELECT jsonb_build_object(
    'id', s.id,
    'tuition_id', s.tuition_id,
    'full_name', s.full_name,
    'level', s.level,
    'stream_or_board', s.stream_or_board,
    'usual_slot', s.usual_slot,
    'student_code', s.student_code,
    'streak_days', s.streak_days,
    'stars_count', s.stars_count,
    'joined_at', s.joined_at,
    'tuition_name', t.name,
    'tuition_slug', t.slug
  ), s.level
  INTO v_student, v_level
  FROM public.students s
  JOIN public.tuitions t ON t.id = s.tuition_id
  WHERE s.id = p_student_id
    AND s.tuition_id = p_tuition_id
    AND s.student_portal_enabled = true
    AND s.is_active = true
    AND t.is_active = true;

  IF v_student IS NULL THEN
    RETURN NULL;
  END IF;

  -- Finalize any timed-out in-progress attempts before returning bundle
  FOR v_exp IN
    SELECT qa.*
    FROM public.quiz_attempts qa
    WHERE qa.student_id = p_student_id
      AND qa.tuition_id = p_tuition_id
      AND qa.status = 'in_progress'
      AND qa.expires_at IS NOT NULL
      AND now() >= qa.expires_at
    FOR UPDATE
  LOOP
    SELECT coalesce(count(*), 0)::int
    INTO v_exp_score
    FROM jsonb_array_elements(v_exp.answers_json) elem
    WHERE (elem->>'isCorrect')::boolean = true;

    UPDATE public.quiz_attempts
    SET status = 'timed_out',
        score = v_exp_score,
        completed_at = v_exp.expires_at
    WHERE id = v_exp.id AND status = 'in_progress';

    IF FOUND AND v_exp_score > 0 THEN
      UPDATE public.students
      SET stars_count = stars_count + v_exp_score
      WHERE id = p_student_id;
    END IF;
  END LOOP;

  -- Refresh student stars after any timeout finalization
  SELECT jsonb_set(v_student, '{stars_count}', to_jsonb(s.stars_count))
  INTO v_student
  FROM public.students s
  WHERE s.id = p_student_id;

  SELECT jsonb_build_object(
    'id', t.id,
    'name', t.name,
    'slug', t.slug,
    'logo_url', t.logo_url,
    'sessions_offered', t.sessions_offered,
    'subjects', t.subjects
  )
  INTO v_tuition
  FROM public.tuitions t
  WHERE t.id = p_tuition_id;

  SELECT coalesce(jsonb_agg(row_to_json(a) ORDER BY a.attendance_date DESC), '[]'::jsonb)
  INTO v_attendance
  FROM public.attendance a
  WHERE a.student_id = p_student_id AND a.tuition_id = p_tuition_id;

  SELECT coalesce(jsonb_agg(row_to_json(h) ORDER BY h.due_date DESC), '[]'::jsonb)
  INTO v_homework
  FROM public.homework h
  WHERE h.tuition_id = p_tuition_id
    AND (
      (h.target_type = 'level' AND h.target_level = v_level)
      OR (h.target_type = 'specific_students' AND p_student_id = ANY(h.target_student_ids))
    );

  SELECT coalesce(jsonb_agg(row_to_json(hs)), '[]'::jsonb)
  INTO v_homework_status
  FROM public.homework_status hs
  WHERE hs.student_id = p_student_id AND hs.tuition_id = p_tuition_id;

  SELECT coalesce(jsonb_agg(row_to_json(tst) ORDER BY tst.test_date DESC), '[]'::jsonb)
  INTO v_tests
  FROM public.tests tst
  WHERE tst.tuition_id = p_tuition_id AND tst.level = v_level;

  SELECT coalesce(jsonb_agg(row_to_json(ts)), '[]'::jsonb)
  INTO v_test_scores
  FROM public.test_scores ts
  WHERE ts.student_id = p_student_id AND ts.tuition_id = p_tuition_id;

  -- Strip correctIndex & explanation from unanswered questions delivered to the student bundle
  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', q.id,
        'tuition_id', q.tuition_id,
        'title', q.title,
        'subject', q.subject,
        'level', q.level,
        'is_active', q.is_active,
        'max_attempts', q.max_attempts,
        'time_limit_minutes', q.time_limit_minutes,
        'created_at', q.created_at,
        'questions_json', coalesce((
          SELECT jsonb_agg(
            jsonb_build_object(
              'question', elem->>'question',
              'options', elem->'options',
              'correctIndex', -1,
              'explanation', ''
            )
            ORDER BY ord
          )
          FROM jsonb_array_elements(q.questions_json) WITH ORDINALITY AS t(elem, ord)
        ), '[]'::jsonb)
      )
      ORDER BY q.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_quizzes
  FROM public.quizzes q
  WHERE q.tuition_id = p_tuition_id
    AND (
      (q.level = v_level AND q.is_active = true)
      OR EXISTS (
        SELECT 1 FROM public.quiz_attempts qa
        WHERE qa.quiz_id = q.id
          AND qa.student_id = p_student_id
          AND qa.status = 'in_progress'
      )
    );

  SELECT coalesce(
    jsonb_agg(row_to_json(qa) ORDER BY coalesce(qa.completed_at, qa.started_at) DESC),
    '[]'::jsonb
  )
  INTO v_quiz_attempts
  FROM public.quiz_attempts qa
  WHERE qa.student_id = p_student_id AND qa.tuition_id = p_tuition_id;

  RETURN jsonb_build_object(
    'student', v_student,
    'tuition', v_tuition,
    'attendance', v_attendance,
    'homework', v_homework,
    'homework_status', v_homework_status,
    'tests', v_tests,
    'test_scores', v_test_scores,
    'quizzes', v_quizzes,
    'quiz_attempts', v_quiz_attempts
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_student_portal_bundle(uuid, uuid) TO anon, authenticated;

-- Start or resume an in-progress quiz attempt on the server
CREATE OR REPLACE FUNCTION public.start_student_quiz_attempt(
  p_student_id uuid,
  p_tuition_id uuid,
  p_quiz_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_quiz public.quizzes;
  v_student_level text;
  v_existing public.quiz_attempts;
  v_done_count int;
  v_exp_score int;
  v_total int;
  v_expires timestamptz;
  v_created public.quiz_attempts;
BEGIN
  SELECT s.level
  INTO v_student_level
  FROM public.students s
  JOIN public.tuitions t ON t.id = s.tuition_id
  WHERE s.id = p_student_id
    AND s.tuition_id = p_tuition_id
    AND s.student_portal_enabled = true
    AND s.is_active = true
    AND t.is_active = true;

  IF v_student_level IS NULL THEN
    RAISE EXCEPTION 'Unauthorized or paused student portal';
  END IF;

  SELECT *
  INTO v_quiz
  FROM public.quizzes q
  WHERE q.id = p_quiz_id AND q.tuition_id = p_tuition_id;

  IF v_quiz.id IS NULL THEN
    RAISE EXCEPTION 'Quiz not found';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('quiz_att:' || p_quiz_id::text || ':' || p_student_id::text));

  -- Check if an active in-progress attempt already exists
  SELECT *
  INTO v_existing
  FROM public.quiz_attempts qa
  WHERE qa.quiz_id = p_quiz_id
    AND qa.student_id = p_student_id
    AND qa.tuition_id = p_tuition_id
    AND qa.status = 'in_progress'
  FOR UPDATE;

  IF v_existing.id IS NOT NULL THEN
    IF v_existing.expires_at IS NOT NULL AND now() >= v_existing.expires_at THEN
      SELECT coalesce(count(*), 0)::int
      INTO v_exp_score
      FROM jsonb_array_elements(v_existing.answers_json) elem
      WHERE (elem->>'isCorrect')::boolean = true;

      UPDATE public.quiz_attempts
      SET status = 'timed_out',
          score = v_exp_score,
          completed_at = v_existing.expires_at
      WHERE id = v_existing.id AND status = 'in_progress';

      IF FOUND AND v_exp_score > 0 THEN
        UPDATE public.students
        SET stars_count = stars_count + v_exp_score
        WHERE id = p_student_id;
      END IF;
    ELSE
      RETURN jsonb_build_object(
        'resumed', true,
        'attempt', to_jsonb(v_existing)
      );
    END IF;
  END IF;

  IF NOT v_quiz.is_active OR v_quiz.level <> v_student_level THEN
    RAISE EXCEPTION 'This quiz is not currently active for your level';
  END IF;

  SELECT count(*)::int
  INTO v_done_count
  FROM public.quiz_attempts qa
  WHERE qa.quiz_id = p_quiz_id
    AND qa.student_id = p_student_id
    AND qa.tuition_id = p_tuition_id
    AND qa.status IN ('completed', 'timed_out');

  IF v_done_count >= coalesce(v_quiz.max_attempts, 1) THEN
    RAISE EXCEPTION 'Maximum attempts reached (% of %)', v_done_count, coalesce(v_quiz.max_attempts, 1);
  END IF;

  v_total := coalesce(jsonb_array_length(v_quiz.questions_json), 0);
  IF v_total <= 0 THEN
    RAISE EXCEPTION 'Quiz has no questions configured';
  END IF;

  v_expires := CASE
    WHEN v_quiz.time_limit_minutes IS NOT NULL AND v_quiz.time_limit_minutes > 0
      THEN now() + make_interval(mins => v_quiz.time_limit_minutes)
    ELSE NULL
  END;

  INSERT INTO public.quiz_attempts (
    tuition_id,
    quiz_id,
    student_id,
    score,
    total_questions,
    attempt_number,
    status,
    started_at,
    expires_at,
    completed_at,
    answers_json
  )
  VALUES (
    p_tuition_id,
    p_quiz_id,
    p_student_id,
    0,
    v_total,
    v_done_count + 1,
    'in_progress',
    now(),
    v_expires,
    NULL,
    '[]'::jsonb
  )
  RETURNING * INTO v_created;

  RETURN jsonb_build_object(
    'resumed', false,
    'attempt', to_jsonb(v_created)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.start_student_quiz_attempt(uuid, uuid, uuid) TO anon, authenticated;

-- Lock & grade a single question response on the server so reloads cannot reset answered questions
CREATE OR REPLACE FUNCTION public.save_student_quiz_answer(
  p_student_id uuid,
  p_tuition_id uuid,
  p_attempt_id uuid,
  p_question_index int,
  p_selected_index int
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_quiz_id uuid;
  v_attempt public.quiz_attempts;
  v_quiz public.quizzes;
  v_total int;
  v_q jsonb;
  v_correct_idx int;
  v_expl text;
  v_is_correct boolean;
  v_existing_ans jsonb;
  v_new_ans jsonb;
  v_new_answers jsonb;
  v_new_score int;
  v_updated public.quiz_attempts;
  v_exp_score int;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.students s
    JOIN public.tuitions t ON t.id = s.tuition_id
    WHERE s.id = p_student_id AND s.tuition_id = p_tuition_id
      AND s.student_portal_enabled = true AND s.is_active = true AND t.is_active = true
  ) THEN
    RAISE EXCEPTION 'Unauthorized or paused student portal';
  END IF;

  SELECT qa.quiz_id
  INTO v_quiz_id
  FROM public.quiz_attempts qa
  WHERE qa.id = p_attempt_id
    AND qa.student_id = p_student_id
    AND qa.tuition_id = p_tuition_id;

  IF v_quiz_id IS NULL THEN
    RAISE EXCEPTION 'Quiz attempt not found';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('quiz_att:' || v_quiz_id::text || ':' || p_student_id::text));

  SELECT *
  INTO v_attempt
  FROM public.quiz_attempts qa
  WHERE qa.id = p_attempt_id
    AND qa.student_id = p_student_id
    AND qa.tuition_id = p_tuition_id
  FOR UPDATE;

  IF v_attempt.id IS NULL THEN
    RAISE EXCEPTION 'Quiz attempt not found';
  END IF;

  SELECT *
  INTO v_quiz
  FROM public.quizzes q
  WHERE q.id = v_attempt.quiz_id AND q.tuition_id = p_tuition_id;

  IF v_quiz.id IS NULL THEN
    RAISE EXCEPTION 'Quiz not found';
  END IF;

  IF v_attempt.status <> 'in_progress' THEN
    RETURN jsonb_build_object(
      'alreadyFinalized', true,
      'timedOut', v_attempt.status = 'timed_out',
      'attempt', to_jsonb(v_attempt)
    );
  END IF;

  -- Enforce server deadline strictly
  IF v_attempt.expires_at IS NOT NULL AND now() > v_attempt.expires_at THEN
    SELECT coalesce(count(*), 0)::int
    INTO v_exp_score
    FROM jsonb_array_elements(v_attempt.answers_json) elem
    WHERE (elem->>'isCorrect')::boolean = true;

    UPDATE public.quiz_attempts
    SET status = 'timed_out',
        score = v_exp_score,
        completed_at = v_attempt.expires_at
    WHERE id = v_attempt.id AND status = 'in_progress'
    RETURNING * INTO v_updated;

    IF v_updated.id IS NOT NULL AND v_exp_score > 0 THEN
      UPDATE public.students
      SET stars_count = stars_count + v_exp_score
      WHERE id = p_student_id;
    END IF;

    RETURN jsonb_build_object(
      'timedOut', true,
      'attempt', to_jsonb(coalesce(v_updated, v_attempt))
    );
  END IF;

  v_total := coalesce(jsonb_array_length(v_quiz.questions_json), 0);
  IF p_question_index < 0 OR p_question_index >= v_total THEN
    RAISE EXCEPTION 'Invalid question index';
  END IF;
  IF p_selected_index < 0 OR p_selected_index > 3 THEN
    RAISE EXCEPTION 'Invalid option index';
  END IF;

  v_q := v_quiz.questions_json -> p_question_index;
  v_correct_idx := (v_q->>'correctIndex')::int;
  v_expl := coalesce(v_q->>'explanation', '');

  -- Never allow overwriting an already-recorded question answer
  SELECT elem
  INTO v_existing_ans
  FROM jsonb_array_elements(v_attempt.answers_json) elem
  WHERE (elem->>'questionIndex')::int = p_question_index
  LIMIT 1;

  IF v_existing_ans IS NOT NULL THEN
    RETURN jsonb_build_object(
      'timedOut', false,
      'alreadyAnswered', true,
      'isCorrect', (v_existing_ans->>'isCorrect')::boolean,
      'correctIndex', v_correct_idx,
      'explanation', v_expl,
      'answer', v_existing_ans,
      'attempt', to_jsonb(v_attempt)
    );
  END IF;

  v_is_correct := (p_selected_index = v_correct_idx);
  v_new_ans := jsonb_build_object(
    'questionIndex', p_question_index,
    'selectedIndex', p_selected_index,
    'isCorrect', v_is_correct,
    'answeredAt', now()
  );

  v_new_answers := v_attempt.answers_json || jsonb_build_array(v_new_ans);

  SELECT coalesce(count(*), 0)::int
  INTO v_new_score
  FROM jsonb_array_elements(v_new_answers) elem
  WHERE (elem->>'isCorrect')::boolean = true;

  UPDATE public.quiz_attempts
  SET answers_json = v_new_answers,
      score = v_new_score
  WHERE id = v_attempt.id
  RETURNING * INTO v_updated;

  RETURN jsonb_build_object(
    'timedOut', false,
    'alreadyAnswered', false,
    'isCorrect', v_is_correct,
    'correctIndex', v_correct_idx,
    'explanation', v_expl,
    'answer', v_new_ans,
    'attempt', to_jsonb(v_updated)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.save_student_quiz_answer(uuid, uuid, uuid, int, int) TO anon, authenticated;

-- Idempotently finalize a quiz attempt (either completed or timed_out) and score strictly from recorded answers
CREATE OR REPLACE FUNCTION public.finish_student_quiz_attempt(
  p_student_id uuid,
  p_tuition_id uuid,
  p_attempt_id uuid,
  p_reason text DEFAULT 'completed'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_quiz_id uuid;
  v_attempt public.quiz_attempts;
  v_final_status text;
  v_score int;
  v_bonus int;
  v_updated public.quiz_attempts;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.students s
    JOIN public.tuitions t ON t.id = s.tuition_id
    WHERE s.id = p_student_id AND s.tuition_id = p_tuition_id
      AND s.student_portal_enabled = true AND s.is_active = true AND t.is_active = true
  ) THEN
    RAISE EXCEPTION 'Unauthorized or paused student portal';
  END IF;

  SELECT qa.quiz_id
  INTO v_quiz_id
  FROM public.quiz_attempts qa
  WHERE qa.id = p_attempt_id
    AND qa.student_id = p_student_id
    AND qa.tuition_id = p_tuition_id;

  IF v_quiz_id IS NULL THEN
    RAISE EXCEPTION 'Quiz attempt not found';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('quiz_att:' || v_quiz_id::text || ':' || p_student_id::text));

  SELECT *
  INTO v_attempt
  FROM public.quiz_attempts qa
  WHERE qa.id = p_attempt_id
    AND qa.student_id = p_student_id
    AND qa.tuition_id = p_tuition_id
  FOR UPDATE;

  IF v_attempt.id IS NULL THEN
    RAISE EXCEPTION 'Quiz attempt not found';
  END IF;

  IF v_attempt.status IN ('completed', 'timed_out') THEN
    RETURN jsonb_build_object(
      'alreadyFinalized', true,
      'attempt', to_jsonb(v_attempt),
      'starsEarned', 0
    );
  END IF;

  SELECT coalesce(count(*), 0)::int
  INTO v_score
  FROM jsonb_array_elements(v_attempt.answers_json) elem
  WHERE (elem->>'isCorrect')::boolean = true;

  v_final_status := CASE
    WHEN (v_attempt.expires_at IS NOT NULL AND now() >= v_attempt.expires_at)
      OR p_reason = 'timed_out'
      THEN 'timed_out'
    ELSE 'completed'
  END;

  UPDATE public.quiz_attempts
  SET status = v_final_status,
      score = v_score,
      completed_at = CASE
        WHEN v_final_status = 'timed_out' AND v_attempt.expires_at IS NOT NULL
          THEN least(now(), v_attempt.expires_at)
        ELSE now()
      END
  WHERE id = v_attempt.id
  RETURNING * INTO v_updated;

  v_bonus := CASE
    WHEN v_final_status = 'completed' THEN GREATEST(1, v_score)
    ELSE v_score
  END;

  IF v_bonus > 0 THEN
    UPDATE public.students
    SET stars_count = stars_count + v_bonus
    WHERE id = p_student_id;
  END IF;

  RETURN jsonb_build_object(
    'alreadyFinalized', false,
    'attempt', to_jsonb(v_updated),
    'starsEarned', v_bonus
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.finish_student_quiz_attempt(uuid, uuid, uuid, text) TO anon, authenticated;
