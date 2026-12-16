-- ============================================================================
-- BatchFlow Migration 012:
--   1. Tuition Holiday & Weekly-Off Calendar (Auto-Skips EOD Absent)
--   2. Permanent Study Material & Notes Vault (PYQs / Formula Sheets)
--   3. Co-Teacher / Assistant Accounts & Privacy-Protected Permissions
--   4. Installment / Package Fee Plans + Monthly Expense Book
--   5. Weekly Timetable, Extra Class & Reschedule Alerts
--   6. Student Portal Non-Financial Bundle Upgrade (Notes, Timetable, Holidays)
-- Safe, idempotent migration. Run once in Supabase SQL Editor.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. CO-TEACHER / ASSISTANT PROFILE FIELDS & PERMISSION HELPERS
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_staff boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS staff_title text DEFAULT '',
  ADD COLUMN IF NOT EXISTS staff_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS staff_permissions jsonb DEFAULT NULL;

CREATE TABLE IF NOT EXISTS public.staff_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tuition_id uuid NOT NULL REFERENCES public.tuitions(id) ON DELETE CASCADE,
  email text NOT NULL DEFAULT '',
  full_name text NOT NULL DEFAULT '',
  staff_title text NOT NULL DEFAULT 'Co-Teacher',
  permissions jsonb NOT NULL DEFAULT '{}'::jsonb,
  invite_token text UNIQUE NOT NULL,
  accepted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  accepted_at timestamptz,
  is_revoked boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_staff_invites_tuition ON public.staff_invites(tuition_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_staff_invites_token ON public.staff_invites(invite_token);

CREATE OR REPLACE FUNCTION public.is_tuition_owner()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    LEFT JOIN public.tuitions t ON t.id = p.tuition_id
    WHERE p.id = auth.uid()
      AND p.role = 'tutor'
      AND coalesce(p.staff_active, true) = true
      AND (coalesce(p.is_staff, false) = false OR t.owner_id = auth.uid())
  );
$$;

CREATE OR REPLACE FUNCTION public.has_staff_permission(p_perm text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prof public.profiles%ROWTYPE;
  v_owner_id uuid;
BEGIN
  SELECT * INTO v_prof FROM public.profiles WHERE id = auth.uid() LIMIT 1;
  IF NOT FOUND THEN RETURN false; END IF;
  IF v_prof.role = 'super_admin' THEN RETURN true; END IF;
  IF v_prof.role <> 'tutor' OR v_prof.tuition_id IS NULL THEN RETURN false; END IF;
  IF coalesce(v_prof.staff_active, true) = false THEN RETURN false; END IF;

  SELECT t.owner_id INTO v_owner_id FROM public.tuitions t WHERE t.id = v_prof.tuition_id;
  IF coalesce(v_prof.is_staff, false) = false OR v_owner_id = auth.uid() THEN
    RETURN true;
  END IF;

  RETURN coalesce((v_prof.staff_permissions ->> p_perm)::boolean, false);
END;
$$;

CREATE OR REPLACE FUNCTION public.is_active_tutor_member()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.role = 'tutor'
      AND p.tuition_id IS NOT NULL
      AND coalesce(p.staff_active, true) = true
  );
$$;

-- Prevent co-teachers from elevating their own role, tuition_id, or staff_permissions directly
CREATE OR REPLACE FUNCTION public.trg_guard_profile_staff_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
BEGIN
  IF v_jwt_role = 'service_role' OR current_user IN ('postgres', 'supabase_admin') THEN
    RETURN NEW;
  END IF;

  IF public.get_my_role() = 'super_admin' THEN
    RETURN NEW;
  END IF;

  IF public.is_tuition_owner() AND OLD.id <> auth.uid() AND OLD.tuition_id = public.get_my_tuition_id() THEN
    RETURN NEW;
  END IF;

  IF auth.uid() = OLD.id THEN
    NEW.role := OLD.role;
    NEW.tuition_id := OLD.tuition_id;
    NEW.is_staff := OLD.is_staff;
    NEW.staff_active := OLD.staff_active;
    NEW.staff_title := OLD.staff_title;
    NEW.staff_permissions := OLD.staff_permissions;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_profile_guard_staff_escalation ON public.profiles;
CREATE TRIGGER on_profile_guard_staff_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_guard_profile_staff_escalation();

ALTER TABLE public.staff_invites ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_invites_super_admin_all" ON public.staff_invites;
CREATE POLICY "staff_invites_super_admin_all" ON public.staff_invites
  FOR ALL USING (public.get_my_role() = 'super_admin')
  WITH CHECK (public.get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "staff_invites_owner_all" ON public.staff_invites;
CREATE POLICY "staff_invites_owner_all" ON public.staff_invites
  FOR ALL USING (tuition_id = public.get_my_tuition_id() AND public.is_tuition_owner())
  WITH CHECK (tuition_id = public.get_my_tuition_id() AND public.is_tuition_owner());

DROP POLICY IF EXISTS "profiles_owner_update_staff" ON public.profiles;
CREATE POLICY "profiles_owner_update_staff" ON public.profiles
  FOR UPDATE
  USING (
    public.is_tuition_owner()
    AND tuition_id = public.get_my_tuition_id()
    AND is_staff = true
    AND id <> auth.uid()
  )
  WITH CHECK (
    public.is_tuition_owner()
    AND (tuition_id = public.get_my_tuition_id() OR tuition_id IS NULL)
    AND role = 'tutor'
    AND id <> auth.uid()
  );

-- ----------------------------------------------------------------------------
-- 2. HARDEN EXISTING RLS FOR STAFF PERMISSIONS (FEES PRIVACY & DEACTIVATED STAFF)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "fees_tutor_all" ON public.fees;
CREATE POLICY "fees_tutor_all" ON public.fees
  FOR ALL USING (tuition_id = public.get_my_tuition_id() AND public.has_staff_permission('fees'))
  WITH CHECK (tuition_id = public.get_my_tuition_id() AND public.has_staff_permission('fees'));

DROP POLICY IF EXISTS "tuitions_tutor_update_own" ON public.tuitions;
CREATE POLICY "tuitions_tutor_update_own" ON public.tuitions
  FOR UPDATE USING (
    owner_id = auth.uid()
    OR (id = public.get_my_tuition_id() AND public.has_staff_permission('settings'))
  )
  WITH CHECK (
    owner_id = auth.uid()
    OR (id = public.get_my_tuition_id() AND public.has_staff_permission('settings'))
  );

DROP POLICY IF EXISTS "students_tutor_all" ON public.students;
CREATE POLICY "students_tutor_select_active" ON public.students
  FOR SELECT USING (
    tuition_id = public.get_my_tuition_id()
    AND public.is_active_tutor_member()
  );
CREATE POLICY "students_tutor_write_permitted" ON public.students
  FOR ALL USING (
    tuition_id = public.get_my_tuition_id()
    AND public.has_staff_permission('students_edit')
  )
  WITH CHECK (
    tuition_id = public.get_my_tuition_id()
    AND public.has_staff_permission('students_edit')
  );

DROP POLICY IF EXISTS "attendance_tutor_all" ON public.attendance;
CREATE POLICY "attendance_tutor_select_active" ON public.attendance
  FOR SELECT USING (
    tuition_id = public.get_my_tuition_id()
    AND public.is_active_tutor_member()
  );
CREATE POLICY "attendance_tutor_write_permitted" ON public.attendance
  FOR ALL USING (
    tuition_id = public.get_my_tuition_id()
    AND public.has_staff_permission('attendance')
  )
  WITH CHECK (
    tuition_id = public.get_my_tuition_id()
    AND public.has_staff_permission('attendance')
  );

DROP POLICY IF EXISTS "eod_exclusions_tutor_all" ON public.attendance_eod_exclusions;
CREATE POLICY "eod_exclusions_tutor_all" ON public.attendance_eod_exclusions
  FOR ALL USING (
    tuition_id = public.get_my_tuition_id()
    AND public.has_staff_permission('attendance')
  )
  WITH CHECK (
    tuition_id = public.get_my_tuition_id()
    AND public.has_staff_permission('attendance')
  );

DROP POLICY IF EXISTS "homework_tutor_all" ON public.homework;
CREATE POLICY "homework_tutor_select_active" ON public.homework
  FOR SELECT USING (
    tuition_id = public.get_my_tuition_id()
    AND public.is_active_tutor_member()
  );
CREATE POLICY "homework_tutor_write_permitted" ON public.homework
  FOR ALL USING (
    tuition_id = public.get_my_tuition_id()
    AND public.has_staff_permission('homework')
  )
  WITH CHECK (
    tuition_id = public.get_my_tuition_id()
    AND public.has_staff_permission('homework')
  );

DROP POLICY IF EXISTS "homework_status_tutor_all" ON public.homework_status;
CREATE POLICY "homework_status_tutor_select_active" ON public.homework_status
  FOR SELECT USING (
    tuition_id = public.get_my_tuition_id()
    AND public.is_active_tutor_member()
  );
CREATE POLICY "homework_status_tutor_write_permitted" ON public.homework_status
  FOR ALL USING (
    tuition_id = public.get_my_tuition_id()
    AND public.has_staff_permission('homework')
  )
  WITH CHECK (
    tuition_id = public.get_my_tuition_id()
    AND public.has_staff_permission('homework')
  );

DROP POLICY IF EXISTS "tests_tutor_all" ON public.tests;
CREATE POLICY "tests_tutor_select_active" ON public.tests
  FOR SELECT USING (
    tuition_id = public.get_my_tuition_id()
    AND public.is_active_tutor_member()
  );
CREATE POLICY "tests_tutor_write_permitted" ON public.tests
  FOR ALL USING (
    tuition_id = public.get_my_tuition_id()
    AND public.has_staff_permission('tests')
  )
  WITH CHECK (
    tuition_id = public.get_my_tuition_id()
    AND public.has_staff_permission('tests')
  );

DROP POLICY IF EXISTS "test_scores_tutor_all" ON public.test_scores;
CREATE POLICY "test_scores_tutor_select_active" ON public.test_scores
  FOR SELECT USING (
    tuition_id = public.get_my_tuition_id()
    AND public.is_active_tutor_member()
  );
CREATE POLICY "test_scores_tutor_write_permitted" ON public.test_scores
  FOR ALL USING (
    tuition_id = public.get_my_tuition_id()
    AND public.has_staff_permission('tests')
  )
  WITH CHECK (
    tuition_id = public.get_my_tuition_id()
    AND public.has_staff_permission('tests')
  );

DROP POLICY IF EXISTS "quizzes_tutor_all" ON public.quizzes;
CREATE POLICY "quizzes_tutor_select_active" ON public.quizzes
  FOR SELECT USING (
    tuition_id = public.get_my_tuition_id()
    AND public.is_active_tutor_member()
  );
CREATE POLICY "quizzes_tutor_write_permitted" ON public.quizzes
  FOR ALL USING (
    tuition_id = public.get_my_tuition_id()
    AND public.has_staff_permission('tests')
  )
  WITH CHECK (
    tuition_id = public.get_my_tuition_id()
    AND public.has_staff_permission('tests')
  );

DROP POLICY IF EXISTS "quiz_attempts_tutor_all" ON public.quiz_attempts;
CREATE POLICY "quiz_attempts_tutor_select_active" ON public.quiz_attempts
  FOR SELECT USING (
    tuition_id = public.get_my_tuition_id()
    AND public.is_active_tutor_member()
  );

DROP POLICY IF EXISTS "portal_messages_tutor_all" ON public.portal_messages;
CREATE POLICY "portal_messages_tutor_all" ON public.portal_messages
  FOR ALL USING (
    tuition_id = public.get_my_tuition_id()
    AND public.has_staff_permission('messages')
  )
  WITH CHECK (
    tuition_id = public.get_my_tuition_id()
    AND public.has_staff_permission('messages')
  );

-- ----------------------------------------------------------------------------
-- 3. TUITION HOLIDAYS & WEEKLY-OFF CALENDAR
-- ----------------------------------------------------------------------------
ALTER TABLE public.tuitions
  ADD COLUMN IF NOT EXISTS weekly_off_days int[] NOT NULL DEFAULT ARRAY[]::int[];

CREATE TABLE IF NOT EXISTS public.tuition_holidays (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tuition_id uuid NOT NULL REFERENCES public.tuitions(id) ON DELETE CASCADE,
  holiday_date date NOT NULL,
  title text NOT NULL,
  levels text[] NOT NULL DEFAULT ARRAY[]::text[],
  notify_parents boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_tuition_holiday_date UNIQUE (tuition_id, holiday_date)
);

CREATE INDEX IF NOT EXISTS idx_tuition_holidays_tuition_date
  ON public.tuition_holidays(tuition_id, holiday_date);

ALTER TABLE public.tuition_holidays ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tuition_holidays_super_admin_all" ON public.tuition_holidays;
CREATE POLICY "tuition_holidays_super_admin_all" ON public.tuition_holidays
  FOR ALL USING (public.get_my_role() = 'super_admin')
  WITH CHECK (public.get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "tuition_holidays_tutor_select" ON public.tuition_holidays;
CREATE POLICY "tuition_holidays_tutor_select" ON public.tuition_holidays
  FOR SELECT USING (
    tuition_id = public.get_my_tuition_id()
    AND public.is_active_tutor_member()
  );

DROP POLICY IF EXISTS "tuition_holidays_tutor_write" ON public.tuition_holidays;
CREATE POLICY "tuition_holidays_tutor_write" ON public.tuition_holidays
  FOR ALL USING (
    tuition_id = public.get_my_tuition_id()
    AND public.has_staff_permission('holidays')
  )
  WITH CHECK (
    tuition_id = public.get_my_tuition_id()
    AND public.has_staff_permission('holidays')
  );

DROP POLICY IF EXISTS "tuition_holidays_parent_select" ON public.tuition_holidays;
CREATE POLICY "tuition_holidays_parent_select" ON public.tuition_holidays
  FOR SELECT USING (
    public.get_my_role() = 'parent'
    AND tuition_id = public.get_my_tuition_id()
  );

-- Upgrade EOD finalizer & manual batch RPCs to auto-skip Weekly Offs & Tuition Holidays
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
  v_item jsonb;
  v_student_id uuid;
  v_student_level text;
  v_date date;
  v_session text;
  v_marked_at timestamptz;
  v_notes text;
  v_inserted public.attendance;
  v_weekly_offs int[];
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('eod:' || p_tuition_id::text));

  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN
    RETURN;
  END IF;

  SELECT coalesce(weekly_off_days, ARRAY[]::int[])
  INTO v_weekly_offs
  FROM public.tuitions
  WHERE id = p_tuition_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_rows)
  LOOP
    v_student_id := (v_item->>'student_id')::uuid;
    v_date := (v_item->>'attendance_date')::date;
    v_session := coalesce(v_item->>'session', 'Morning');
    v_marked_at := coalesce((v_item->>'marked_at')::timestamptz, now());
    v_notes := coalesce(v_item->>'notes', 'Auto-marked Absent (end of day)');

    IF EXTRACT(DOW FROM v_date)::int = ANY(coalesce(v_weekly_offs, ARRAY[]::int[])) THEN
      CONTINUE;
    END IF;

    SELECT s.level INTO v_student_level
    FROM public.students s
    WHERE s.id = v_student_id AND s.tuition_id = p_tuition_id AND s.is_active = true
    LIMIT 1;

    IF v_student_level IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.tuition_holidays h
      WHERE h.tuition_id = p_tuition_id
        AND h.holiday_date = v_date
        AND (coalesce(array_length(h.levels, 1), 0) = 0 OR v_student_level = ANY(h.levels))
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.attendance_eod_exclusions ex
      WHERE ex.tuition_id = p_tuition_id
        AND ex.student_id = v_student_id
        AND ex.attendance_date = v_date
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.attendance a
      WHERE a.tuition_id = p_tuition_id
        AND a.student_id = v_student_id
        AND a.attendance_date = v_date
    ) THEN
      INSERT INTO public.attendance (
        tuition_id, student_id, attendance_date, session, status, marked_at, notes, is_auto_eod
      )
      VALUES (
        p_tuition_id, v_student_id, v_date, v_session, 'absent', v_marked_at, v_notes, true
      )
      ON CONFLICT (student_id, attendance_date, session) DO NOTHING
      RETURNING * INTO v_inserted;

      IF v_inserted.id IS NOT NULL THEN
        RETURN NEXT v_inserted;
      END IF;
    END IF;
  END LOOP;
END;
$$;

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
  v_item jsonb;
  v_student_id uuid;
  v_date date;
  v_session text;
  v_status public.attendance_status_enum;
  v_marked_at timestamptz;
  v_notes text;
  v_saved public.attendance;
BEGIN
  IF NOT public.has_staff_permission('attendance')
     OR public.get_my_tuition_id() IS DISTINCT FROM p_tuition_id THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN
    RETURN;
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_rows)
  LOOP
    v_student_id := (v_item->>'student_id')::uuid;
    IF NOT EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = v_student_id AND s.tuition_id = p_tuition_id
    ) THEN
      RAISE EXCEPTION 'Student does not belong to authorized tuition';
    END IF;
  END LOOP;

  PERFORM pg_advisory_xact_lock(hashtext('eod:' || p_tuition_id::text));

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_rows)
  LOOP
    v_student_id := (v_item->>'student_id')::uuid;
    v_date := (v_item->>'attendance_date')::date;
    v_session := coalesce(v_item->>'session', 'Morning');
    v_status := (v_item->>'status')::public.attendance_status_enum;
    v_marked_at := coalesce((v_item->>'marked_at')::timestamptz, now());
    v_notes := coalesce(v_item->>'notes', '');

    DELETE FROM public.attendance_eod_exclusions
    WHERE tuition_id = p_tuition_id
      AND student_id = v_student_id
      AND attendance_date = v_date;

    DELETE FROM public.attendance
    WHERE tuition_id = p_tuition_id
      AND student_id = v_student_id
      AND attendance_date = v_date
      AND session <> v_session
      AND is_auto_eod = true;

    INSERT INTO public.attendance (
      tuition_id, student_id, attendance_date, session, status, marked_at, notes, is_auto_eod
    )
    VALUES (
      p_tuition_id, v_student_id, v_date, v_session, v_status, v_marked_at, v_notes, false
    )
    ON CONFLICT (student_id, attendance_date, session)
    DO UPDATE SET
      status = EXCLUDED.status,
      marked_at = EXCLUDED.marked_at,
      notes = EXCLUDED.notes,
      is_auto_eod = false
    WHERE public.attendance.tuition_id = p_tuition_id
    RETURNING * INTO v_saved;

    IF v_saved.id IS NOT NULL THEN
      RETURN NEXT v_saved;
    END IF;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.tutor_clear_attendance_with_exclusion(
  p_tuition_id uuid,
  p_student_id uuid,
  p_date date,
  p_session text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_staff_permission('attendance')
     OR public.get_my_tuition_id() IS DISTINCT FROM p_tuition_id THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.students s
    WHERE s.id = p_student_id AND s.tuition_id = p_tuition_id
  ) THEN
    RAISE EXCEPTION 'Student does not belong to authorized tuition';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('eod:' || p_tuition_id::text));

  DELETE FROM public.attendance
  WHERE tuition_id = p_tuition_id
    AND student_id = p_student_id
    AND attendance_date = p_date
    AND session = p_session;

  INSERT INTO public.attendance_eod_exclusions (tuition_id, student_id, attendance_date)
  VALUES (p_tuition_id, p_student_id, p_date)
  ON CONFLICT (student_id, attendance_date) DO NOTHING;
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. PERMANENT STUDY MATERIAL & NOTES VAULT (PYQs / FORMULA SHEETS)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.study_materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tuition_id uuid NOT NULL REFERENCES public.tuitions(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  subject text NOT NULL DEFAULT 'General',
  level text NOT NULL DEFAULT 'All Levels',
  category text NOT NULL DEFAULT 'notes'
    CHECK (category IN ('notes', 'formula_sheet', 'pyq', 'worksheet', 'link')),
  file_urls text[] NOT NULL DEFAULT ARRAY[]::text[],
  external_url text NOT NULL DEFAULT '',
  is_pinned boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_study_materials_tuition_created
  ON public.study_materials(tuition_id, is_pinned DESC, created_at DESC);

ALTER TABLE public.study_materials ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "study_materials_super_admin_all" ON public.study_materials;
CREATE POLICY "study_materials_super_admin_all" ON public.study_materials
  FOR ALL USING (public.get_my_role() = 'super_admin')
  WITH CHECK (public.get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "study_materials_tutor_select" ON public.study_materials;
CREATE POLICY "study_materials_tutor_select" ON public.study_materials
  FOR SELECT USING (
    tuition_id = public.get_my_tuition_id()
    AND public.is_active_tutor_member()
  );

DROP POLICY IF EXISTS "study_materials_tutor_write" ON public.study_materials;
CREATE POLICY "study_materials_tutor_write" ON public.study_materials
  FOR ALL USING (
    tuition_id = public.get_my_tuition_id()
    AND public.has_staff_permission('materials')
  )
  WITH CHECK (
    tuition_id = public.get_my_tuition_id()
    AND public.has_staff_permission('materials')
  );

DROP POLICY IF EXISTS "study_materials_parent_select" ON public.study_materials;
CREATE POLICY "study_materials_parent_select" ON public.study_materials
  FOR SELECT USING (
    public.get_my_role() = 'parent'
    AND tuition_id = public.get_my_tuition_id()
    AND (
      level = 'All Levels'
      OR EXISTS (
        SELECT 1 FROM public.students s
        WHERE s.parent_id = auth.uid()
          AND s.tuition_id = study_materials.tuition_id
          AND s.level = study_materials.level
      )
    )
  );

-- ----------------------------------------------------------------------------
-- 5. INSTALLMENT / PACKAGE FEE PLANS & MONTHLY EXPENSE BOOK
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.fee_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tuition_id uuid NOT NULL REFERENCES public.tuitions(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  plan_name text NOT NULL,
  total_amount numeric(10,2) NOT NULL DEFAULT 0,
  discount_amount numeric(10,2) NOT NULL DEFAULT 0,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fee_plans_tuition_student
  ON public.fee_plans(tuition_id, student_id);

CREATE TABLE IF NOT EXISTS public.fee_installments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tuition_id uuid NOT NULL REFERENCES public.tuitions(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.fee_plans(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  installment_no int NOT NULL DEFAULT 1,
  title text NOT NULL,
  due_date date NOT NULL,
  amount_due numeric(10,2) NOT NULL DEFAULT 0,
  amount_paid numeric(10,2) NOT NULL DEFAULT 0,
  status public.fee_status_enum NOT NULL DEFAULT 'unpaid',
  payment_mode public.payment_mode_enum,
  utr_last4 text,
  payment_note text,
  payment_proof_url text,
  receipt_number text,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fee_installments_tuition_due
  ON public.fee_installments(tuition_id, due_date);
CREATE INDEX IF NOT EXISTS idx_fee_installments_student
  ON public.fee_installments(student_id);

CREATE TABLE IF NOT EXISTS public.tuition_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tuition_id uuid NOT NULL REFERENCES public.tuitions(id) ON DELETE CASCADE,
  title text NOT NULL,
  category text NOT NULL DEFAULT 'other'
    CHECK (category IN ('rent', 'printing', 'utilities', 'salary', 'supplies', 'marketing', 'other')),
  amount numeric(10,2) NOT NULL DEFAULT 0,
  payment_mode public.payment_mode_enum NOT NULL DEFAULT 'cash',
  expense_date date NOT NULL DEFAULT current_date,
  month_key text NOT NULL,
  notes text NOT NULL DEFAULT '',
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tuition_expenses_tuition_month
  ON public.tuition_expenses(tuition_id, month_key);

ALTER TABLE public.fee_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_installments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tuition_expenses ENABLE ROW LEVEL SECURITY;

-- fee_plans policies
DROP POLICY IF EXISTS "fee_plans_super_admin_all" ON public.fee_plans;
CREATE POLICY "fee_plans_super_admin_all" ON public.fee_plans
  FOR ALL USING (public.get_my_role() = 'super_admin')
  WITH CHECK (public.get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "fee_plans_tutor_all" ON public.fee_plans;
CREATE POLICY "fee_plans_tutor_all" ON public.fee_plans
  FOR ALL USING (tuition_id = public.get_my_tuition_id() AND public.has_staff_permission('fees'))
  WITH CHECK (tuition_id = public.get_my_tuition_id() AND public.has_staff_permission('fees'));

DROP POLICY IF EXISTS "fee_plans_parent_select" ON public.fee_plans;
CREATE POLICY "fee_plans_parent_select" ON public.fee_plans
  FOR SELECT USING (
    public.get_my_role() = 'parent'
    AND tuition_id = public.get_my_tuition_id()
    AND EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = fee_plans.student_id AND s.parent_id = auth.uid()
    )
  );

-- fee_installments policies
DROP POLICY IF EXISTS "fee_installments_super_admin_all" ON public.fee_installments;
CREATE POLICY "fee_installments_super_admin_all" ON public.fee_installments
  FOR ALL USING (public.get_my_role() = 'super_admin')
  WITH CHECK (public.get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "fee_installments_tutor_all" ON public.fee_installments;
CREATE POLICY "fee_installments_tutor_all" ON public.fee_installments
  FOR ALL USING (tuition_id = public.get_my_tuition_id() AND public.has_staff_permission('fees'))
  WITH CHECK (tuition_id = public.get_my_tuition_id() AND public.has_staff_permission('fees'));

DROP POLICY IF EXISTS "fee_installments_parent_select" ON public.fee_installments;
CREATE POLICY "fee_installments_parent_select" ON public.fee_installments
  FOR SELECT USING (
    public.get_my_role() = 'parent'
    AND tuition_id = public.get_my_tuition_id()
    AND EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = fee_installments.student_id AND s.parent_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "fee_installments_parent_report_payment" ON public.fee_installments;
CREATE POLICY "fee_installments_parent_report_payment" ON public.fee_installments
  FOR UPDATE USING (
    public.get_my_role() = 'parent'
    AND tuition_id = public.get_my_tuition_id()
    AND status IN ('unpaid', 'partial', 'verification_pending')
    AND EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = fee_installments.student_id AND s.parent_id = auth.uid()
    )
  )
  WITH CHECK (
    public.get_my_role() = 'parent'
    AND tuition_id = public.get_my_tuition_id()
    AND status = 'verification_pending'
    AND EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = fee_installments.student_id AND s.parent_id = auth.uid()
    )
  );

-- tuition_expenses policies (never exposed to parents)
DROP POLICY IF EXISTS "tuition_expenses_super_admin_all" ON public.tuition_expenses;
CREATE POLICY "tuition_expenses_super_admin_all" ON public.tuition_expenses
  FOR ALL USING (public.get_my_role() = 'super_admin')
  WITH CHECK (public.get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "tuition_expenses_tutor_all" ON public.tuition_expenses;
CREATE POLICY "tuition_expenses_tutor_all" ON public.tuition_expenses
  FOR ALL USING (
    tuition_id = public.get_my_tuition_id()
    AND (public.has_staff_permission('expenses') OR public.has_staff_permission('fees'))
  )
  WITH CHECK (
    tuition_id = public.get_my_tuition_id()
    AND (public.has_staff_permission('expenses') OR public.has_staff_permission('fees'))
  );

-- ----------------------------------------------------------------------------
-- 6. WEEKLY TIMETABLE, EXTRA CLASS & RESCHEDULE ALERTS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.timetable_slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tuition_id uuid NOT NULL REFERENCES public.tuitions(id) ON DELETE CASCADE,
  level text NOT NULL DEFAULT 'All Levels',
  subject text NOT NULL,
  day_of_week int NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  start_time text NOT NULL,
  end_time text NOT NULL,
  session_label text NOT NULL DEFAULT 'Morning',
  teacher_name text NOT NULL DEFAULT '',
  room_or_mode text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_timetable_slots_tuition_day
  ON public.timetable_slots(tuition_id, day_of_week, start_time);

CREATE TABLE IF NOT EXISTS public.class_schedule_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tuition_id uuid NOT NULL REFERENCES public.tuitions(id) ON DELETE CASCADE,
  update_type text NOT NULL CHECK (update_type IN ('extra_class', 'rescheduled', 'cancelled')),
  title text NOT NULL,
  level text NOT NULL DEFAULT 'All Levels',
  subject text NOT NULL DEFAULT '',
  event_date date NOT NULL,
  start_time text NOT NULL DEFAULT '',
  end_time text NOT NULL DEFAULT '',
  original_time text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_class_schedule_updates_tuition_date
  ON public.class_schedule_updates(tuition_id, event_date DESC);

ALTER TABLE public.timetable_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_schedule_updates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "timetable_slots_super_admin_all" ON public.timetable_slots;
CREATE POLICY "timetable_slots_super_admin_all" ON public.timetable_slots
  FOR ALL USING (public.get_my_role() = 'super_admin')
  WITH CHECK (public.get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "timetable_slots_tutor_select" ON public.timetable_slots;
CREATE POLICY "timetable_slots_tutor_select" ON public.timetable_slots
  FOR SELECT USING (
    tuition_id = public.get_my_tuition_id()
    AND public.is_active_tutor_member()
  );

DROP POLICY IF EXISTS "timetable_slots_tutor_write" ON public.timetable_slots;
CREATE POLICY "timetable_slots_tutor_write" ON public.timetable_slots
  FOR ALL USING (
    tuition_id = public.get_my_tuition_id()
    AND public.has_staff_permission('schedule')
  )
  WITH CHECK (
    tuition_id = public.get_my_tuition_id()
    AND public.has_staff_permission('schedule')
  );

DROP POLICY IF EXISTS "timetable_slots_parent_select" ON public.timetable_slots;
CREATE POLICY "timetable_slots_parent_select" ON public.timetable_slots
  FOR SELECT USING (
    public.get_my_role() = 'parent'
    AND tuition_id = public.get_my_tuition_id()
    AND (
      level = 'All Levels'
      OR EXISTS (
        SELECT 1 FROM public.students s
        WHERE s.parent_id = auth.uid()
          AND s.tuition_id = timetable_slots.tuition_id
          AND s.level = timetable_slots.level
      )
    )
  );

DROP POLICY IF EXISTS "schedule_updates_super_admin_all" ON public.class_schedule_updates;
CREATE POLICY "schedule_updates_super_admin_all" ON public.class_schedule_updates
  FOR ALL USING (public.get_my_role() = 'super_admin')
  WITH CHECK (public.get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "schedule_updates_tutor_select" ON public.class_schedule_updates;
CREATE POLICY "schedule_updates_tutor_select" ON public.class_schedule_updates
  FOR SELECT USING (
    tuition_id = public.get_my_tuition_id()
    AND public.is_active_tutor_member()
  );

DROP POLICY IF EXISTS "schedule_updates_tutor_write" ON public.class_schedule_updates;
CREATE POLICY "schedule_updates_tutor_write" ON public.class_schedule_updates
  FOR ALL USING (
    tuition_id = public.get_my_tuition_id()
    AND public.has_staff_permission('schedule')
  )
  WITH CHECK (
    tuition_id = public.get_my_tuition_id()
    AND public.has_staff_permission('schedule')
  );

DROP POLICY IF EXISTS "schedule_updates_parent_select" ON public.class_schedule_updates;
CREATE POLICY "schedule_updates_parent_select" ON public.class_schedule_updates
  FOR SELECT USING (
    public.get_my_role() = 'parent'
    AND tuition_id = public.get_my_tuition_id()
    AND (
      level = 'All Levels'
      OR EXISTS (
        SELECT 1 FROM public.students s
        WHERE s.parent_id = auth.uid()
          AND s.tuition_id = class_schedule_updates.tuition_id
          AND s.level = class_schedule_updates.level
      )
    )
  );

-- ----------------------------------------------------------------------------
-- 7. STUDENT PORTAL BUNDLE UPGRADE (INCLUDES NOTES VAULT, TIMETABLE & HOLIDAYS; ZERO FEES)
-- ----------------------------------------------------------------------------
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
  v_materials jsonb;
  v_timetable jsonb;
  v_schedule_updates jsonb;
  v_holidays jsonb;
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
    'subjects', t.subjects,
    'weekly_off_days', coalesce(t.weekly_off_days, ARRAY[]::int[])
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

  SELECT coalesce(
    jsonb_agg(row_to_json(m) ORDER BY m.is_pinned DESC, m.created_at DESC),
    '[]'::jsonb
  )
  INTO v_materials
  FROM public.study_materials m
  WHERE m.tuition_id = p_tuition_id
    AND (m.level = 'All Levels' OR m.level = v_level);

  SELECT coalesce(
    jsonb_agg(row_to_json(tsl) ORDER BY tsl.day_of_week ASC, tsl.start_time ASC),
    '[]'::jsonb
  )
  INTO v_timetable
  FROM public.timetable_slots tsl
  WHERE tsl.tuition_id = p_tuition_id
    AND (tsl.level = 'All Levels' OR tsl.level = v_level);

  SELECT coalesce(
    jsonb_agg(row_to_json(csu) ORDER BY csu.event_date ASC, csu.created_at DESC),
    '[]'::jsonb
  )
  INTO v_schedule_updates
  FROM public.class_schedule_updates csu
  WHERE csu.tuition_id = p_tuition_id
    AND csu.event_date >= (current_date - interval '7 days')::date
    AND (csu.level = 'All Levels' OR csu.level = v_level);

  SELECT coalesce(
    jsonb_agg(row_to_json(th) ORDER BY th.holiday_date ASC),
    '[]'::jsonb
  )
  INTO v_holidays
  FROM public.tuition_holidays th
  WHERE th.tuition_id = p_tuition_id
    AND th.holiday_date >= (current_date - interval '7 days')::date
    AND (coalesce(array_length(th.levels, 1), 0) = 0 OR v_level = ANY(th.levels));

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
    'certificates', v_certificates,
    'study_materials', v_materials,
    'timetable_slots', v_timetable,
    'schedule_updates', v_schedule_updates,
    'tuition_holidays', v_holidays
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_student_portal_bundle(uuid, uuid) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 8. UPGRADE REMAINING TUTOR POLICIES & RPCs FOR STAFF PERMISSIONS
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "inquiries_tutor_all" ON public.inquiries;
CREATE POLICY "inquiries_tutor_all" ON public.inquiries
  FOR ALL USING (
    tuition_id = public.get_my_tuition_id()
    AND (public.has_staff_permission('settings') OR public.is_tuition_owner())
  )
  WITH CHECK (
    tuition_id = public.get_my_tuition_id()
    AND (public.has_staff_permission('settings') OR public.is_tuition_owner())
  );

DROP POLICY IF EXISTS "certs_tutor_all" ON public.student_certificates;
CREATE POLICY "certs_tutor_select" ON public.student_certificates
  FOR SELECT USING (
    tuition_id = public.get_my_tuition_id()
    AND public.is_active_tutor_member()
  );
CREATE POLICY "certs_tutor_write" ON public.student_certificates
  FOR ALL USING (
    tuition_id = public.get_my_tuition_id()
    AND public.has_staff_permission('achievements')
  )
  WITH CHECK (
    tuition_id = public.get_my_tuition_id()
    AND public.has_staff_permission('achievements')
  );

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
  IF v_uid IS NULL OR NOT public.has_staff_permission('homework') OR public.get_my_tuition_id() <> p_tuition_id THEN
    RETURN jsonb_build_object('ok', false, 'error', 'You do not have homework review permission.');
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
    tuition_id, homework_id, student_id, status, tutor_feedback, star_awarded, stars_awarded, updated_at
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

NOTIFY pgrst, 'reload schema';
