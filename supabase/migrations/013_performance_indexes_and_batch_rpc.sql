-- ============================================================================
-- BatchFlow Migration 013:
--   1. Search, Filter & Sort Performance Indexes across Core & Add-on Tables
--   2. Set-Based Batch Attendance RPC (removes PL/pgSQL per-row loop)
--   3. Batch Student Removal RPC (eliminates N+1 deletes from Parents tab)
-- Safe & idempotent. Run once in Supabase SQL Editor.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. CORE MULTI-TENANT SEARCH & SORT INDEXES
-- ----------------------------------------------------------------------------

-- tuitions: invite code (case-insensitive), slug, cron active scan, admin sort
CREATE INDEX IF NOT EXISTS idx_tuitions_upper_invite
  ON public.tuitions (upper(invite_code));

CREATE INDEX IF NOT EXISTS idx_tuitions_lower_slug
  ON public.tuitions (lower(slug));

CREATE INDEX IF NOT EXISTS idx_tuitions_active_id
  ON public.tuitions (is_active, id);

CREATE INDEX IF NOT EXISTS idx_tuitions_created_desc
  ON public.tuitions (created_at DESC);

-- profiles: forgot-password email lookup, normalized phone lookup, tuition roster
CREATE INDEX IF NOT EXISTS idx_profiles_lower_email
  ON public.profiles (lower(email));

CREATE INDEX IF NOT EXISTS idx_profiles_tuition_role
  ON public.profiles (tuition_id, role, created_at);

CREATE INDEX IF NOT EXISTS idx_profiles_phone_norm
  ON public.profiles (public.normalize_phone(phone));

-- students: workspace created sort, alphabetical directory, level filter, student code login
CREATE INDEX IF NOT EXISTS idx_students_tuition_created
  ON public.students (tuition_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_students_tuition_active_name
  ON public.students (tuition_id, is_active, full_name ASC);

CREATE INDEX IF NOT EXISTS idx_students_tuition_level
  ON public.students (tuition_id, level);

CREATE INDEX IF NOT EXISTS idx_students_upper_code
  ON public.students (upper(trim(student_code)));

-- attendance: workspace reverse-date list, cron keyset scan, per-student history
CREATE INDEX IF NOT EXISTS idx_attendance_tuition_date_desc
  ON public.attendance (tuition_id, attendance_date DESC, id ASC);

CREATE INDEX IF NOT EXISTS idx_attendance_tuition_student_date
  ON public.attendance (tuition_id, student_id, attendance_date DESC);

-- homework & homework_status
CREATE INDEX IF NOT EXISTS idx_homework_tuition_created
  ON public.homework (tuition_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_homework_tuition_due
  ON public.homework (tuition_id, due_date);

CREATE INDEX IF NOT EXISTS idx_homework_status_hw_status
  ON public.homework_status (homework_id, status);

CREATE INDEX IF NOT EXISTS idx_homework_status_student_status
  ON public.homework_status (student_id, status);

-- fees: monthly ledger filter + sort + mode breakdown
CREATE INDEX IF NOT EXISTS idx_fees_tuition_month_desc
  ON public.fees (tuition_id, billing_month DESC, status, payment_mode);

-- tests & test_scores
CREATE INDEX IF NOT EXISTS idx_tests_tuition_date_desc
  ON public.tests (tuition_id, test_date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_test_scores_test_student
  ON public.test_scores (test_id, student_id);

-- quizzes & quiz_attempts
CREATE INDEX IF NOT EXISTS idx_quizzes_tuition_active_created
  ON public.quizzes (tuition_id, is_active, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_quiz_attempts_quiz_student_status
  ON public.quiz_attempts (quiz_id, student_id, status);

-- inquiries
CREATE INDEX IF NOT EXISTS idx_inquiries_tuition_status_created
  ON public.inquiries (tuition_id, status, created_at DESC);

-- Conditional indexes for tables added in migrations 003–012
DO $$
BEGIN
  IF to_regclass('public.password_reset_otps') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_password_reset_otps_email_active
      ON public.password_reset_otps (email, used_at, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_password_reset_otps_expires
      ON public.password_reset_otps (expires_at);
  END IF;

  IF to_regclass('public.contact_messages') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_contact_messages_status_created
      ON public.contact_messages (status, created_at DESC);
  END IF;

  IF to_regclass('public.student_certificates') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_student_certificates_tuition_issued
      ON public.student_certificates (tuition_id, issued_date DESC, created_at DESC);
  END IF;

  IF to_regclass('public.study_materials') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_study_materials_tuition_level_cat
      ON public.study_materials (tuition_id, level, category);
  END IF;

  IF to_regclass('public.fee_plans') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_fee_plans_tuition_created
      ON public.fee_plans (tuition_id, created_at DESC);
  END IF;

  IF to_regclass('public.fee_installments') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_fee_installments_tuition_status_due
      ON public.fee_installments (tuition_id, status, due_date ASC);
  END IF;

  IF to_regclass('public.tuition_expenses') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_tuition_expenses_tuition_date_desc
      ON public.tuition_expenses (tuition_id, expense_date DESC);
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2. SET-BASED BATCH ATTENDANCE RPC (eliminates PL/pgSQL per-row loop)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tutor_mark_attendance_batch(
  p_tuition_id uuid,
  p_rows jsonb
)
RETURNS SETOF public.attendance
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_allowed boolean := false;
BEGIN
  IF p_tuition_id IS NULL OR public.get_my_tuition_id() IS DISTINCT FROM p_tuition_id THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  -- Compatible whether or not migration 012 staff permission helper is installed yet
  IF EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'has_staff_permission'
  ) THEN
    EXECUTE 'SELECT public.has_staff_permission(''attendance'')' INTO v_allowed;
  ELSE
    v_allowed := (public.get_my_role() = 'tutor');
  END IF;

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) = 0 THEN
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_rows) AS elem
    WHERE NOT EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = (elem->>'student_id')::uuid
        AND s.tuition_id = p_tuition_id
    )
  ) THEN
    RAISE EXCEPTION 'Student does not belong to authorized tuition';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('eod:' || p_tuition_id::text));

  CREATE TEMP TABLE IF NOT EXISTS _tmp_att_batch (
    student_id uuid,
    attendance_date date,
    session text,
    status public.attendance_status_enum,
    marked_at timestamptz,
    notes text
  ) ON COMMIT DROP;

  TRUNCATE TABLE _tmp_att_batch;

  INSERT INTO _tmp_att_batch (student_id, attendance_date, session, status, marked_at, notes)
  SELECT DISTINCT ON ((elem->>'student_id')::uuid, (elem->>'attendance_date')::date, coalesce(elem->>'session', 'Morning'))
    (elem->>'student_id')::uuid,
    (elem->>'attendance_date')::date,
    coalesce(elem->>'session', 'Morning'),
    (elem->>'status')::public.attendance_status_enum,
    coalesce((elem->>'marked_at')::timestamptz, now()),
    coalesce(elem->>'notes', '')
  FROM jsonb_array_elements(p_rows) AS elem
  ORDER BY (elem->>'student_id')::uuid, (elem->>'attendance_date')::date, coalesce(elem->>'session', 'Morning');

  DELETE FROM public.attendance_eod_exclusions ex
  USING _tmp_att_batch b
  WHERE ex.tuition_id = p_tuition_id
    AND ex.student_id = b.student_id
    AND ex.attendance_date = b.attendance_date;

  DELETE FROM public.attendance a
  USING _tmp_att_batch b
  WHERE a.tuition_id = p_tuition_id
    AND a.student_id = b.student_id
    AND a.attendance_date = b.attendance_date
    AND a.session <> b.session
    AND a.is_auto_eod = true;

  RETURN QUERY
  INSERT INTO public.attendance (
    tuition_id, student_id, attendance_date, session, status, marked_at, notes, is_auto_eod
  )
  SELECT
    p_tuition_id,
    b.student_id,
    b.attendance_date,
    b.session,
    b.status,
    b.marked_at,
    b.notes,
    false
  FROM _tmp_att_batch b
  ON CONFLICT (student_id, attendance_date, session)
  DO UPDATE SET
    status = EXCLUDED.status,
    marked_at = EXCLUDED.marked_at,
    notes = EXCLUDED.notes,
    is_auto_eod = false
  WHERE public.attendance.tuition_id = p_tuition_id
  RETURNING *;
END;
$$;

GRANT EXECUTE ON FUNCTION public.tutor_mark_attendance_batch(uuid, jsonb) TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. SET-BASED EOD ATTENDANCE FINALIZER (eliminates per-row PL/pgSQL loop)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.finalize_tuition_eod_attendance(
  p_tuition_id uuid,
  p_rows jsonb
)
RETURNS SETOF public.attendance
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_weekly_offs int[] := ARRAY[]::int[];
  v_has_holidays boolean := (to_regclass('public.tuition_holidays') IS NOT NULL);
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('eod:' || p_tuition_id::text));

  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) = 0 THEN
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'tuitions' AND column_name = 'weekly_off_days'
  ) THEN
    EXECUTE 'SELECT coalesce(weekly_off_days, ARRAY[]::int[]) FROM public.tuitions WHERE id = $1'
      INTO v_weekly_offs
      USING p_tuition_id;
  END IF;

  CREATE TEMP TABLE IF NOT EXISTS _tmp_eod_candidates (
    student_id uuid,
    attendance_date date,
    session text,
    marked_at timestamptz,
    notes text
  ) ON COMMIT DROP;

  TRUNCATE TABLE _tmp_eod_candidates;

  INSERT INTO _tmp_eod_candidates (student_id, attendance_date, session, marked_at, notes)
  SELECT DISTINCT ON ((elem->>'student_id')::uuid, (elem->>'attendance_date')::date, coalesce(elem->>'session', 'Morning'))
    (elem->>'student_id')::uuid,
    (elem->>'attendance_date')::date,
    coalesce(elem->>'session', 'Morning'),
    coalesce((elem->>'marked_at')::timestamptz, now()),
    coalesce(elem->>'notes', 'Auto-marked Absent (end of day)')
  FROM jsonb_array_elements(p_rows) AS elem
  WHERE NOT (EXTRACT(DOW FROM (elem->>'attendance_date')::date)::int = ANY(coalesce(v_weekly_offs, ARRAY[]::int[])))
  ORDER BY (elem->>'student_id')::uuid, (elem->>'attendance_date')::date, coalesce(elem->>'session', 'Morning');

  IF v_has_holidays THEN
    RETURN QUERY
    INSERT INTO public.attendance (
      tuition_id, student_id, attendance_date, session, status, marked_at, notes, is_auto_eod
    )
    SELECT
      p_tuition_id,
      c.student_id,
      c.attendance_date,
      c.session,
      'absent'::public.attendance_status_enum,
      c.marked_at,
      c.notes,
      true
    FROM _tmp_eod_candidates c
    JOIN public.students s
      ON s.id = c.student_id
     AND s.tuition_id = p_tuition_id
     AND s.is_active = true
    WHERE NOT EXISTS (
      SELECT 1 FROM public.tuition_holidays h
      WHERE h.tuition_id = p_tuition_id
        AND h.holiday_date = c.attendance_date
        AND (coalesce(array_length(h.levels, 1), 0) = 0 OR s.level = ANY(h.levels))
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.attendance_eod_exclusions ex
      WHERE ex.tuition_id = p_tuition_id
        AND ex.student_id = c.student_id
        AND ex.attendance_date = c.attendance_date
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.attendance a
      WHERE a.tuition_id = p_tuition_id
        AND a.student_id = c.student_id
        AND a.attendance_date = c.attendance_date
    )
    ON CONFLICT (student_id, attendance_date, session) DO NOTHING
    RETURNING *;
  ELSE
    RETURN QUERY
    INSERT INTO public.attendance (
      tuition_id, student_id, attendance_date, session, status, marked_at, notes, is_auto_eod
    )
    SELECT
      p_tuition_id,
      c.student_id,
      c.attendance_date,
      c.session,
      'absent'::public.attendance_status_enum,
      c.marked_at,
      c.notes,
      true
    FROM _tmp_eod_candidates c
    JOIN public.students s
      ON s.id = c.student_id
     AND s.tuition_id = p_tuition_id
     AND s.is_active = true
    WHERE NOT EXISTS (
      SELECT 1 FROM public.attendance_eod_exclusions ex
      WHERE ex.tuition_id = p_tuition_id
        AND ex.student_id = c.student_id
        AND ex.attendance_date = c.attendance_date
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.attendance a
      WHERE a.tuition_id = p_tuition_id
        AND a.student_id = c.student_id
        AND a.attendance_date = c.attendance_date
    )
    ON CONFLICT (student_id, attendance_date, session) DO NOTHING
    RETURNING *;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.finalize_tuition_eod_attendance(uuid, jsonb) TO service_role;

-- ----------------------------------------------------------------------------
-- 4. BATCH STUDENT REMOVAL RPC (replaces per-child N+1 deletes)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tutor_remove_students_batch(
  p_tuition_id uuid,
  p_student_ids uuid[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_allowed boolean := false;
  v_removed_ids uuid[];
BEGIN
  IF auth.uid() IS NULL OR public.get_my_tuition_id() IS DISTINCT FROM p_tuition_id THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Only an authorized class tutor can remove students.');
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'has_staff_permission'
  ) THEN
    EXECUTE 'SELECT public.has_staff_permission(''students'')' INTO v_allowed;
  ELSE
    v_allowed := (public.get_my_role() = 'tutor');
  END IF;

  IF NOT v_allowed THEN
    RETURN jsonb_build_object('ok', false, 'error', 'You do not have permission to remove students.');
  END IF;

  IF p_student_ids IS NULL OR coalesce(array_length(p_student_ids, 1), 0) = 0 THEN
    RETURN jsonb_build_object('ok', true, 'removed_count', 0, 'removed_ids', '[]'::jsonb);
  END IF;

  WITH deleted_rows AS (
    DELETE FROM public.students
    WHERE tuition_id = p_tuition_id
      AND id = ANY(p_student_ids)
    RETURNING id
  )
  SELECT coalesce(array_agg(id), ARRAY[]::uuid[])
  INTO v_removed_ids
  FROM deleted_rows;

  IF coalesce(array_length(v_removed_ids, 1), 0) > 0 THEN
    UPDATE public.homework
    SET target_student_ids = ARRAY(
      SELECT elem
      FROM unnest(target_student_ids) AS elem
      WHERE NOT (elem = ANY(v_removed_ids))
    )
    WHERE tuition_id = p_tuition_id
      AND target_student_ids IS NOT NULL
      AND target_student_ids && v_removed_ids;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'removed_count', coalesce(array_length(v_removed_ids, 1), 0),
    'removed_ids', to_jsonb(coalesce(v_removed_ids, ARRAY[]::uuid[]))
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.tutor_remove_students_batch(uuid, uuid[]) TO authenticated;
