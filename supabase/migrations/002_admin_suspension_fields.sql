-- ============================================================================
-- Optional Incremental Migration: Suspension Reasons, Strict Lock & Student Portal Enforcement
-- Safe to run multiple times (idempotent).
-- ============================================================================

ALTER TABLE public.tuitions
  ADD COLUMN IF NOT EXISTS suspension_reason text DEFAULT '',
  ADD COLUMN IF NOT EXISTS suspended_strict boolean NOT NULL DEFAULT false;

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
BEGIN
  SELECT
    jsonb_build_object(
      'id', s.id,
      'tuition_id', s.tuition_id,
      'full_name', s.full_name,
      'level', s.level,
      'stream_or_board', s.stream_or_board,
      'usual_slot', s.usual_slot,
      'student_code', s.student_code,
      'streak_days', s.streak_days,
      'stars_count', s.stars_count
    ),
    s.level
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

  SELECT jsonb_build_object(
    'id', id,
    'name', name,
    'slug', slug,
    'logo_url', logo_url,
    'sessions_offered', sessions_offered,
    'subjects', subjects
  ) INTO v_tuition
  FROM public.tuitions
  WHERE id = p_tuition_id AND is_active = true;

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
      OR (h.target_type = 'specific_students' AND p_student_id = ANY(coalesce(h.target_student_ids, '{}')))
    );

  SELECT coalesce(jsonb_agg(row_to_json(hs)), '[]'::jsonb)
  INTO v_homework_status
  FROM public.homework_status hs
  WHERE hs.student_id = p_student_id AND hs.tuition_id = p_tuition_id;

  SELECT coalesce(jsonb_agg(row_to_json(t) ORDER BY t.test_date DESC), '[]'::jsonb)
  INTO v_tests
  FROM public.tests t
  WHERE t.tuition_id = p_tuition_id AND t.level = v_level;

  SELECT coalesce(jsonb_agg(row_to_json(ts)), '[]'::jsonb)
  INTO v_test_scores
  FROM public.test_scores ts
  WHERE ts.student_id = p_student_id AND ts.tuition_id = p_tuition_id;

  SELECT coalesce(jsonb_agg(row_to_json(q) ORDER BY q.created_at DESC), '[]'::jsonb)
  INTO v_quizzes
  FROM public.quizzes q
  WHERE q.tuition_id = p_tuition_id AND q.level = v_level AND q.is_active = true;

  SELECT coalesce(jsonb_agg(row_to_json(qa) ORDER BY qa.completed_at DESC), '[]'::jsonb)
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

CREATE OR REPLACE FUNCTION public.submit_student_homework(
  p_student_id uuid,
  p_tuition_id uuid,
  p_homework_id uuid,
  p_photo_url text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.homework_status;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.students s
    JOIN public.tuitions t ON t.id = s.tuition_id
    WHERE s.id = p_student_id AND s.tuition_id = p_tuition_id
      AND s.student_portal_enabled = true AND s.is_active = true AND t.is_active = true
  ) THEN
    RAISE EXCEPTION 'Unauthorized or paused student portal';
  END IF;

  INSERT INTO public.homework_status (tuition_id, homework_id, student_id, status, submission_photo_url, updated_at)
  VALUES (p_tuition_id, p_homework_id, p_student_id, 'submitted', p_photo_url, now())
  ON CONFLICT (homework_id, student_id)
  DO UPDATE SET
    status = 'submitted',
    submission_photo_url = coalesce(EXCLUDED.submission_photo_url, public.homework_status.submission_photo_url),
    updated_at = now()
  RETURNING * INTO v_row;

  UPDATE public.students
  SET streak_days = streak_days + 1,
      stars_count = stars_count + 1
  WHERE id = p_student_id;

  RETURN to_jsonb(v_row);
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_student_quiz_attempt(
  p_student_id uuid,
  p_tuition_id uuid,
  p_quiz_id uuid,
  p_score int,
  p_total_questions int
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.quiz_attempts;
  v_bonus int;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.students s
    JOIN public.tuitions t ON t.id = s.tuition_id
    WHERE s.id = p_student_id AND s.tuition_id = p_tuition_id
      AND s.student_portal_enabled = true AND s.is_active = true AND t.is_active = true
  ) THEN
    RAISE EXCEPTION 'Unauthorized or paused student portal';
  END IF;

  INSERT INTO public.quiz_attempts (tuition_id, quiz_id, student_id, score, total_questions)
  VALUES (p_tuition_id, p_quiz_id, p_student_id, p_score, p_total_questions)
  RETURNING * INTO v_row;

  v_bonus := GREATEST(1, p_score);
  UPDATE public.students
  SET stars_count = stars_count + v_bonus
  WHERE id = p_student_id;

  RETURN to_jsonb(v_row);
END;
$$;
