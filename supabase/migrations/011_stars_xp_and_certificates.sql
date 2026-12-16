-- ============================================================================
-- BatchFlow Migration 011: Progressive Game Star Rewards (Attendance, HW,
-- Test Scores, Anti-Farming Quizzes) & Student Certificates / Memory Wall
-- Safe, idempotent migration. Run once in Supabase SQL Editor.
-- ============================================================================

-- 1. Reward tracking columns so edits/retakes never double-award stars
ALTER TABLE public.homework_status
  ADD COLUMN IF NOT EXISTS stars_awarded int NOT NULL DEFAULT 0;

UPDATE public.homework_status
SET stars_awarded = 1
WHERE star_awarded = true AND stars_awarded = 0;

ALTER TABLE public.test_scores
  ADD COLUMN IF NOT EXISTS stars_awarded int NOT NULL DEFAULT 0;

ALTER TABLE public.quiz_attempts
  ADD COLUMN IF NOT EXISTS stars_awarded int NOT NULL DEFAULT 0;

UPDATE public.quiz_attempts
SET stars_awarded = CASE
  WHEN status = 'timed_out' THEN coalesce(score, 0)
  ELSE GREATEST(1, coalesce(score, 0))
END
WHERE status IN ('completed', 'timed_out') AND stars_awarded = 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'uq_students_id_tuition'
      AND conrelid = 'public.students'::regclass
  ) THEN
    ALTER TABLE public.students
      ADD CONSTRAINT uq_students_id_tuition UNIQUE (id, tuition_id);
  END IF;
END $$;

-- 2. Daily Attendance Star Ledger (Max +1 Star per Present day per student)
CREATE TABLE IF NOT EXISTS public.attendance_star_days (
  tuition_id uuid NOT NULL REFERENCES public.tuitions(id) ON DELETE CASCADE,
  student_id uuid NOT NULL,
  attendance_date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (student_id, attendance_date),
  CONSTRAINT fk_att_star_student_tuition
    FOREIGN KEY (student_id, tuition_id)
    REFERENCES public.students(id, tuition_id)
    ON DELETE CASCADE
);

ALTER TABLE public.attendance_star_days ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "att_star_days_tutor_select" ON public.attendance_star_days;
CREATE POLICY "att_star_days_tutor_select"
  ON public.attendance_star_days
  FOR SELECT
  USING (public.get_my_role() = 'tutor' AND tuition_id = public.get_my_tuition_id());

DROP POLICY IF EXISTS "att_star_days_super_admin_all" ON public.attendance_star_days;
CREATE POLICY "att_star_days_super_admin_all"
  ON public.attendance_star_days
  FOR ALL
  USING (public.get_my_role() = 'super_admin')
  WITH CHECK (public.get_my_role() = 'super_admin');

-- Trigger: grants +1 Star once per day when student has at least 1 'present' session,
-- and reverses -1 Star cleanly if reverted/cleared/absent on that day.
CREATE OR REPLACE FUNCTION public.sync_attendance_day_star()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_student_id uuid;
  v_tuition_id uuid;
  v_date date;
  v_has_present boolean;
  v_had_star boolean;
BEGIN
  v_student_id := coalesce(NEW.student_id, OLD.student_id);
  v_tuition_id := coalesce(NEW.tuition_id, OLD.tuition_id);
  v_date := coalesce(NEW.attendance_date, OLD.attendance_date);

  IF v_student_id IS NULL OR v_date IS NULL THEN
    RETURN NULL;
  END IF;

  -- Skip if parent student row is already gone (cascade delete)
  IF NOT EXISTS (SELECT 1 FROM public.students WHERE id = v_student_id) THEN
    RETURN NULL;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('att_star:' || v_student_id::text || ':' || v_date::text));

  SELECT EXISTS (
    SELECT 1 FROM public.attendance a
    WHERE a.student_id = v_student_id
      AND a.attendance_date = v_date
      AND a.status = 'present'
  ) INTO v_has_present;

  SELECT EXISTS (
    SELECT 1 FROM public.attendance_star_days d
    WHERE d.student_id = v_student_id
      AND d.attendance_date = v_date
  ) INTO v_had_star;

  IF v_has_present AND NOT v_had_star THEN
    INSERT INTO public.attendance_star_days (tuition_id, student_id, attendance_date)
    VALUES (v_tuition_id, v_student_id, v_date)
    ON CONFLICT (student_id, attendance_date) DO NOTHING;

    IF FOUND THEN
      UPDATE public.students
      SET stars_count = stars_count + 1
      WHERE id = v_student_id;
    END IF;
  ELSIF NOT v_has_present AND v_had_star THEN
    DELETE FROM public.attendance_star_days
    WHERE student_id = v_student_id AND attendance_date = v_date;

    IF FOUND THEN
      UPDATE public.students
      SET stars_count = GREATEST(0, stars_count - 1)
      WHERE id = v_student_id;
    END IF;
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_attendance_day_star ON public.attendance;
CREATE TRIGGER trg_attendance_day_star
  AFTER INSERT OR UPDATE OR DELETE ON public.attendance
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_attendance_day_star();

-- 3. Test Score Triggers (+5 for 90%+, +3 for 75-89%, +2 for 60-74%, +1 <60%; delta-safe)
CREATE OR REPLACE FUNCTION public.before_test_score_star_calc()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_max numeric;
  v_pct numeric;
BEGIN
  SELECT t.max_marks INTO v_max
  FROM public.tests t
  WHERE t.id = NEW.test_id;

  IF coalesce(v_max, 0) > 0 THEN
    v_pct := round((coalesce(NEW.marks_obtained, 0)::numeric / v_max) * 100.0);
  ELSE
    v_pct := 0;
  END IF;

  NEW.stars_awarded := CASE
    WHEN v_pct >= 90 THEN 5
    WHEN v_pct >= 75 THEN 3
    WHEN v_pct >= 60 THEN 2
    ELSE 1
  END;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_before_test_score_stars ON public.test_scores;
CREATE TRIGGER trg_before_test_score_stars
  BEFORE INSERT OR UPDATE ON public.test_scores
  FOR EACH ROW
  EXECUTE FUNCTION public.before_test_score_star_calc();

CREATE OR REPLACE FUNCTION public.after_test_score_star_sync()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_student_id uuid;
  v_delta int;
BEGIN
  v_student_id := coalesce(NEW.student_id, OLD.student_id);
  IF v_student_id IS NULL THEN
    RETURN NULL;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_delta := coalesce(NEW.stars_awarded, 0);
  ELSIF TG_OP = 'UPDATE' THEN
    v_delta := coalesce(NEW.stars_awarded, 0) - coalesce(OLD.stars_awarded, 0);
  ELSE
    v_delta := -coalesce(OLD.stars_awarded, 0);
  END IF;

  IF v_delta <> 0 AND EXISTS (SELECT 1 FROM public.students WHERE id = v_student_id) THEN
    UPDATE public.students
    SET stars_count = GREATEST(0, stars_count + v_delta)
    WHERE id = v_student_id;
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_after_test_score_stars ON public.test_scores;
CREATE TRIGGER trg_after_test_score_stars
  AFTER INSERT OR UPDATE OR DELETE ON public.test_scores
  FOR EACH ROW
  EXECUTE FUNCTION public.after_test_score_star_sync();

-- 4. Upgrade tutor_review_homework: +3 Stars On-Time (<= due_date) or +2 Stars Late
CREATE OR REPLACE FUNCTION public.tutor_review_homework(
  p_tuition_id uuid,
  p_homework_id uuid,
  p_student_id uuid,
  p_status text,
  p_tutor_feedback text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_existing public.homework_status%ROWTYPE;
  v_row public.homework_status%ROWTYPE;
  v_student public.students%ROWTYPE;
  v_due_date date;
  v_today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_yesterday date := ((now() AT TIME ZONE 'Asia/Kolkata')::date - 1);
  v_should_award boolean := false;
  v_award_amount int := 0;
BEGIN
  IF v_uid IS NULL OR public.get_my_role() <> 'tutor' OR public.get_my_tuition_id() <> p_tuition_id THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Only the class tutor can review homework.');
  END IF;

  IF p_status NOT IN ('pending', 'submitted', 'checked', 'needs_revision') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid homework review status.');
  END IF;

  SELECT * INTO v_student
  FROM public.students
  WHERE id = p_student_id AND tuition_id = p_tuition_id
  LIMIT 1;

  IF v_student.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Student not found.');
  END IF;

  SELECT h.due_date INTO v_due_date
  FROM public.homework h
  WHERE h.id = p_homework_id AND h.tuition_id = p_tuition_id
  LIMIT 1;

  SELECT * INTO v_existing
  FROM public.homework_status
  WHERE homework_id = p_homework_id AND student_id = p_student_id
  LIMIT 1;

  v_should_award := (p_status = 'checked') AND NOT coalesce(v_existing.star_awarded, false);
  IF v_should_award THEN
    v_award_amount := CASE
      WHEN v_due_date IS NULL OR v_today <= v_due_date THEN 3
      ELSE 2
    END;
  END IF;

  INSERT INTO public.homework_status (
    tuition_id,
    homework_id,
    student_id,
    status,
    tutor_feedback,
    star_awarded,
    stars_awarded,
    updated_at
  )
  VALUES (
    p_tuition_id,
    p_homework_id,
    p_student_id,
    p_status::public.homework_status_enum,
    p_tutor_feedback,
    CASE WHEN p_status = 'checked' THEN true ELSE false END,
    CASE WHEN v_should_award THEN v_award_amount ELSE 0 END,
    now()
  )
  ON CONFLICT (homework_id, student_id)
  DO UPDATE SET
    status = p_status::public.homework_status_enum,
    tutor_feedback = p_tutor_feedback,
    star_awarded = CASE
      WHEN p_status = 'checked' THEN true
      ELSE coalesce(public.homework_status.star_awarded, false)
    END,
    stars_awarded = CASE
      WHEN v_should_award THEN v_award_amount
      ELSE coalesce(public.homework_status.stars_awarded, 0)
    END,
    updated_at = now()
  RETURNING * INTO v_row;

  IF v_should_award THEN
    UPDATE public.students
    SET
      stars_count = stars_count + v_award_amount,
      streak_days = CASE
        WHEN last_streak_date = v_today THEN greatest(streak_days, 1)
        WHEN last_streak_date = v_yesterday THEN streak_days + 1
        ELSE 1
      END,
      last_streak_date = v_today
    WHERE id = p_student_id AND tuition_id = p_tuition_id
    RETURNING * INTO v_student;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'row', to_jsonb(v_row),
    'star_awarded_now', v_should_award,
    'stars_awarded_now', v_award_amount,
    'stars_count', v_student.stars_count,
    'streak_days', v_student.streak_days,
    'last_streak_date', v_student.last_streak_date
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.tutor_review_homework(uuid, uuid, uuid, text, text) TO authenticated;

-- 5. Student Certificates & Memory Wall Table
CREATE TABLE IF NOT EXISTS public.student_certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tuition_id uuid NOT NULL REFERENCES public.tuitions(id) ON DELETE CASCADE,
  student_id uuid NOT NULL,
  title text NOT NULL,
  category text NOT NULL DEFAULT 'Academic Excellence',
  description text NOT NULL DEFAULT '',
  issued_date date NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Kolkata')::date),
  photo_url text NULL,
  photo_urls jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_cert_student_tuition
    FOREIGN KEY (student_id, tuition_id)
    REFERENCES public.students(id, tuition_id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_student_certificates_tuition_student
  ON public.student_certificates(tuition_id, student_id, issued_date DESC);

ALTER TABLE public.student_certificates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "certs_tutor_all" ON public.student_certificates;
CREATE POLICY "certs_tutor_all"
  ON public.student_certificates
  FOR ALL
  USING (public.get_my_role() = 'tutor' AND tuition_id = public.get_my_tuition_id())
  WITH CHECK (public.get_my_role() = 'tutor' AND tuition_id = public.get_my_tuition_id());

DROP POLICY IF EXISTS "certs_parent_select_own" ON public.student_certificates;
CREATE POLICY "certs_parent_select_own"
  ON public.student_certificates
  FOR SELECT
  USING (
    public.get_my_role() = 'parent'
    AND student_id IN (
      SELECT s.id FROM public.students s WHERE s.parent_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "certs_super_admin_all" ON public.student_certificates;
CREATE POLICY "certs_super_admin_all"
  ON public.student_certificates
  FOR ALL
  USING (public.get_my_role() = 'super_admin')
  WITH CHECK (public.get_my_role() = 'super_admin');

-- 6. Upgrade finish_student_quiz_attempt: Perfect score (+1 bonus) & anti-farming net delta on retakes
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
  v_attempt public.quiz_attempts;
  v_quiz_id uuid;
  v_total int;
  v_score int;
  v_final_status text;
  v_updated public.quiz_attempts;
  v_raw_stars int;
  v_prev_awarded int := 0;
  v_bonus int := 0;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.students s
    JOIN public.tuitions t ON t.id = s.tuition_id
    WHERE s.id = p_student_id AND s.tuition_id = p_tuition_id
      AND s.student_portal_enabled = true AND s.is_active = true AND t.is_active = true
  ) THEN
    RAISE EXCEPTION 'Unauthorized or paused student portal';
  END IF;

  SELECT qa.quiz_id INTO v_quiz_id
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

  SELECT coalesce(jsonb_array_length(q.questions_json), v_attempt.total_questions, 0)::int
  INTO v_total
  FROM public.quizzes q
  WHERE q.id = v_attempt.quiz_id;

  v_final_status := CASE
    WHEN (v_attempt.expires_at IS NOT NULL AND now() >= v_attempt.expires_at)
      OR p_reason = 'timed_out'
      THEN 'timed_out'
    ELSE 'completed'
  END;

  v_raw_stars := CASE
    WHEN v_final_status = 'completed' THEN GREATEST(1, v_score)
    ELSE v_score
  END + CASE
    WHEN coalesce(v_total, 0) > 0 AND v_score = v_total THEN 1
    ELSE 0
  END;

  SELECT coalesce(sum(qa.stars_awarded), 0)::int
  INTO v_prev_awarded
  FROM public.quiz_attempts qa
  WHERE qa.student_id = p_student_id
    AND qa.quiz_id = v_attempt.quiz_id
    AND qa.id <> v_attempt.id
    AND qa.status IN ('completed', 'timed_out');

  v_bonus := GREATEST(0, v_raw_stars - v_prev_awarded);

  UPDATE public.quiz_attempts
  SET status = v_final_status,
      score = v_score,
      stars_awarded = v_bonus,
      completed_at = CASE
        WHEN v_final_status = 'timed_out' AND v_attempt.expires_at IS NOT NULL
          THEN least(now(), v_attempt.expires_at)
        ELSE now()
      END
  WHERE id = v_attempt.id
  RETURNING * INTO v_updated;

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

-- 7. Upgrade get_student_portal_bundle: anti-farming timeout stars & include certificates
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
  v_certificates jsonb;
  v_level text;
  v_exp RECORD;
  v_exp_score int;
  v_exp_total int;
  v_exp_raw int;
  v_exp_prev int;
  v_exp_bonus int;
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

  -- Finalize any expired in-progress quiz attempts cleanly with net improvement delta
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

    SELECT coalesce(jsonb_array_length(q.questions_json), v_exp.total_questions, 0)::int
    INTO v_exp_total
    FROM public.quizzes q
    WHERE q.id = v_exp.quiz_id;

    v_exp_raw := v_exp_score + CASE
      WHEN coalesce(v_exp_total, 0) > 0 AND v_exp_score = v_exp_total THEN 1
      ELSE 0
    END;

    SELECT coalesce(sum(qa.stars_awarded), 0)::int
    INTO v_exp_prev
    FROM public.quiz_attempts qa
    WHERE qa.student_id = p_student_id
      AND qa.quiz_id = v_exp.quiz_id
      AND qa.id <> v_exp.id
      AND qa.status IN ('completed', 'timed_out');

    v_exp_bonus := GREATEST(0, v_exp_raw - v_exp_prev);

    UPDATE public.quiz_attempts
    SET status = 'timed_out',
        score = v_exp_score,
        stars_awarded = v_exp_bonus,
        completed_at = v_exp.expires_at
    WHERE id = v_exp.id AND status = 'in_progress';

    IF FOUND AND v_exp_bonus > 0 THEN
      UPDATE public.students
      SET stars_count = stars_count + v_exp_bonus
      WHERE id = p_student_id;
    END IF;
  END LOOP;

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

  SELECT coalesce(
    jsonb_agg(row_to_json(c) ORDER BY c.issued_date DESC, c.created_at DESC),
    '[]'::jsonb
  )
  INTO v_certificates
  FROM public.student_certificates c
  WHERE c.student_id = p_student_id AND c.tuition_id = p_tuition_id;

  RETURN jsonb_build_object(
    'student', v_student,
    'tuition', v_tuition,
    'attendance', v_attendance,
    'homework', v_homework,
    'homework_status', v_homework_status,
    'tests', v_tests,
    'test_scores', v_test_scores,
    'quizzes', v_quizzes,
    'quiz_attempts', v_quiz_attempts,
    'certificates', v_certificates
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_student_portal_bundle(uuid, uuid) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
