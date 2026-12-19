-- ============================================================================
-- BatchFlow Migration 017: Write-Once Anti-Corruption Locks, Single-Use QR
--                          Ticket Tracking & Admin-Only Correction Queue
-- Safe, idempotent migration. Run once in Supabase SQL Editor.
-- ============================================================================

-- 1. Single-use QR Door Check-In token log (blocks WhatsApp screenshot reuse)
CREATE TABLE IF NOT EXISTS public.qr_token_uses (
  jti text PRIMARY KEY,
  tuition_id uuid NOT NULL REFERENCES public.tuitions(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  used_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_qr_token_uses_used_at
  ON public.qr_token_uses(used_at DESC);

ALTER TABLE public.qr_token_uses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "qr_token_uses_super_admin_all" ON public.qr_token_uses;
CREATE POLICY "qr_token_uses_super_admin_all" ON public.qr_token_uses
  FOR ALL USING (public.get_my_role() = 'super_admin')
  WITH CHECK (public.get_my_role() = 'super_admin');

-- 2. Admin Correction & Reopen Request Queue (Tutor / Student -> Super Admin)
CREATE TABLE IF NOT EXISTS public.correction_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tuition_id uuid NOT NULL REFERENCES public.tuitions(id) ON DELETE CASCADE,
  requested_by_id uuid NULL,
  requested_by_role text NOT NULL CHECK (requested_by_role IN ('tutor', 'student', 'parent')),
  requested_by_name text NOT NULL DEFAULT '',
  record_type text NOT NULL CHECK (
    record_type IN (
      'attendance',
      'homework_reopen',
      'homework_review',
      'fee',
      'fee_installment',
      'test_score',
      'certificate'
    )
  ),
  record_id text NOT NULL,
  student_id uuid NULL REFERENCES public.students(id) ON DELETE SET NULL,
  student_name text NOT NULL DEFAULT '',
  summary_title text NOT NULL DEFAULT '',
  current_value jsonb NOT NULL DEFAULT '{}'::jsonb,
  requested_value jsonb NOT NULL DEFAULT '{}'::jsonb,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by uuid NULL,
  admin_note text NULL,
  reviewed_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_correction_requests_status_created
  ON public.correction_requests(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_correction_requests_tuition_created
  ON public.correction_requests(tuition_id, created_at DESC);

ALTER TABLE public.correction_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "correction_requests_super_admin_all" ON public.correction_requests;
CREATE POLICY "correction_requests_super_admin_all" ON public.correction_requests
  FOR ALL USING (public.get_my_role() = 'super_admin')
  WITH CHECK (public.get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "correction_requests_tutor_select" ON public.correction_requests;
CREATE POLICY "correction_requests_tutor_select" ON public.correction_requests
  FOR SELECT USING (
    public.get_my_role() = 'tutor'
    AND tuition_id = public.get_my_tuition_id()
  );

DROP POLICY IF EXISTS "correction_requests_tutor_insert" ON public.correction_requests;
CREATE POLICY "correction_requests_tutor_insert" ON public.correction_requests
  FOR INSERT WITH CHECK (
    public.get_my_role() = 'tutor'
    AND tuition_id = public.get_my_tuition_id()
    AND requested_by_role = 'tutor'
    AND status = 'pending'
  );

DROP POLICY IF EXISTS "correction_requests_parent_select" ON public.correction_requests;
CREATE POLICY "correction_requests_parent_select" ON public.correction_requests
  FOR SELECT USING (
    public.get_my_role() = 'parent'
    AND EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = correction_requests.student_id
        AND s.parent_id = auth.uid()
    )
  );

-- 3. Privileged Admin Mutation Checker (only service_role or authenticated Super Admin)
CREATE OR REPLACE FUNCTION public.is_privileged_admin_mutation()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    current_setting('role', true) = 'service_role'
    OR coalesce(auth.role(), '') = 'service_role'
    OR public.get_my_role() = 'super_admin'
    OR current_setting('app.admin_override', true) = 'on';
$$;

-- 4. Attendance Immutability Trigger:
--    - Tutors can mark unmarked slots for TODAY (IST) only.
--    - Once ANY mark exists (Present, Late, Absent, or Auto-Absent EOD),
--      only Super Admin can UPDATE or DELETE it.
CREATE OR REPLACE FUNCTION public.guard_attendance_anti_corruption()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today_ist date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  IF public.is_privileged_admin_mutation() THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Attendance records are locked once marked. Contact Super Admin to request an edit.';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'Marked attendance cannot be edited or cleared by a tutor. Submit a Super Admin correction request.';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.attendance_date <> v_today_ist THEN
      RAISE EXCEPTION 'Tutors can only mark attendance for Today (% IST). Request Super Admin approval for past dates.', v_today_ist;
    END IF;
    IF coalesce(NEW.is_auto_eod, false) = true THEN
      RAISE EXCEPTION 'Auto-Absent EOD records can only be written by the server clock.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_attendance_anti_corruption ON public.attendance;
CREATE TRIGGER trg_guard_attendance_anti_corruption
  BEFORE INSERT OR UPDATE OR DELETE ON public.attendance
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_attendance_anti_corruption();

-- Replace batch RPC so already marked rows (including Auto-Absent EOD) are NEVER overwritten by tutors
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
  v_today_ist date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_has_other_date boolean := false;
BEGIN
  IF p_tuition_id IS NULL OR public.get_my_tuition_id() IS DISTINCT FROM p_tuition_id THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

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

  IF public.get_my_role() <> 'super_admin' THEN
    SELECT EXISTS (
      SELECT 1 FROM jsonb_array_elements(p_rows) AS elem
      WHERE (elem->>'attendance_date')::date <> v_today_ist
    ) INTO v_has_other_date;

    IF v_has_other_date THEN
      RAISE EXCEPTION 'Tutors can only mark attendance for Today (% IST). Request Super Admin approval for past dates.', v_today_ist;
    END IF;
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

  -- Never overwrite existing manual OR auto-EOD marks; only insert unmarked rows.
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
  WHERE NOT EXISTS (
    SELECT 1 FROM public.attendance existing
    WHERE existing.student_id = b.student_id
      AND existing.attendance_date = b.attendance_date
      AND existing.session = b.session
  )
  ON CONFLICT (student_id, attendance_date, session) DO NOTHING
  RETURNING *;
END;
$$;

-- Restrict clearing attendance strictly to Super Admin
DROP FUNCTION IF EXISTS public.tutor_clear_attendance_with_exclusion(uuid, uuid, date, text);
CREATE OR REPLACE FUNCTION public.tutor_clear_attendance_with_exclusion(
  p_tuition_id uuid,
  p_student_id uuid,
  p_date date,
  p_session text DEFAULT 'Morning'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_privileged_admin_mutation() THEN
    RAISE EXCEPTION 'Marked attendance cannot be cleared by a tutor. Submit a Super Admin correction request.';
  END IF;

  DELETE FROM public.attendance
  WHERE tuition_id = p_tuition_id
    AND student_id = p_student_id
    AND attendance_date = p_date
    AND session = coalesce(p_session, 'Morning');

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.tutor_clear_attendance_with_exclusion(uuid, uuid, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tutor_clear_attendance_with_exclusion(uuid, uuid, date, text) TO authenticated;

-- 5. Homework Submission & Review Immutability Trigger:
--    - Once submitted, students/parents cannot edit files/notes or unsubmit.
--    - Once graded ('checked' or 'needs_revision'), tutors cannot update the review or change status.
CREATE OR REPLACE FUNCTION public.guard_homework_status_anti_corruption()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_privileged_admin_mutation() THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Homework submissions cannot be deleted. Contact Super Admin.';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.status::text IN ('checked', 'needs_revision') THEN
      RAISE EXCEPTION 'Homework review is locked once graded. Request Super Admin to reopen or update review.';
    END IF;

    IF OLD.status::text = 'submitted' AND (
      NEW.submission_photo_url IS DISTINCT FROM OLD.submission_photo_url
      OR NEW.submission_photo_urls IS DISTINCT FROM OLD.submission_photo_urls
      OR NEW.student_note IS DISTINCT FROM OLD.student_note
      OR NEW.status::text = 'pending'
    ) THEN
      RAISE EXCEPTION 'Homework submission is locked once submitted. Request Super Admin to reopen.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_homework_status_anti_corruption ON public.homework_status;
CREATE TRIGGER trg_guard_homework_status_anti_corruption
  BEFORE UPDATE OR DELETE ON public.homework_status
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_homework_status_anti_corruption();

-- Update submit_student_homework RPC to reject re-edits after submission unless Admin reopened to 'pending'
DROP FUNCTION IF EXISTS public.submit_student_homework(uuid, uuid, uuid, text, jsonb, text);
CREATE OR REPLACE FUNCTION public.submit_student_homework(
  p_student_id uuid,
  p_tuition_id uuid,
  p_homework_id uuid,
  p_photo_url text DEFAULT NULL,
  p_photo_urls jsonb DEFAULT NULL,
  p_student_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing public.homework_status%ROWTYPE;
  v_row public.homework_status%ROWTYPE;
  v_urls jsonb := '[]'::jsonb;
  v_first text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.students s
    JOIN public.tuitions t ON t.id = s.tuition_id
    WHERE s.id = p_student_id
      AND s.tuition_id = p_tuition_id
      AND s.student_portal_enabled = true
      AND s.is_active = true
      AND t.is_active = true
  ) THEN
    RAISE EXCEPTION 'Unauthorized or paused student portal';
  END IF;

  SELECT * INTO v_existing
  FROM public.homework_status
  WHERE homework_id = p_homework_id AND student_id = p_student_id
  LIMIT 1;

  IF v_existing.id IS NOT NULL AND v_existing.status::text IN ('submitted', 'checked', 'needs_revision') THEN
    RAISE EXCEPTION 'Homework submission is locked once submitted. Request Super Admin to reopen.';
  END IF;

  IF p_photo_urls IS NOT NULL AND jsonb_typeof(p_photo_urls) = 'array' THEN
    SELECT coalesce(jsonb_agg(elem), '[]'::jsonb)
    INTO v_urls
    FROM jsonb_array_elements_text(p_photo_urls) AS elem
    WHERE trim(elem) <> '';
  ELSIF p_photo_url IS NOT NULL AND trim(p_photo_url) <> '' THEN
    v_urls := jsonb_build_array(trim(p_photo_url));
  END IF;

  IF jsonb_array_length(v_urls) > 0 THEN
    v_first := v_urls->>0;
  ELSE
    v_first := NULL;
  END IF;

  INSERT INTO public.homework_status (
    tuition_id, homework_id, student_id, status,
    submission_photo_url, submission_photo_urls, student_note, updated_at
  )
  VALUES (
    p_tuition_id, p_homework_id, p_student_id, 'submitted',
    v_first, v_urls, nullif(trim(coalesce(p_student_note, '')), ''), now()
  )
  ON CONFLICT (homework_id, student_id)
  DO UPDATE SET
    status = 'submitted'::public.homework_status_enum,
    submission_photo_url = v_first,
    submission_photo_urls = v_urls,
    student_note = nullif(trim(coalesce(p_student_note, '')), ''),
    updated_at = now()
  RETURNING * INTO v_row;

  RETURN to_jsonb(v_row);
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_student_homework(uuid, uuid, uuid, text, jsonb, text) TO anon, authenticated;

-- Update tutor_review_homework RPC to enforce single-shot grading lock
DROP FUNCTION IF EXISTS public.tutor_review_homework(uuid, uuid, uuid, text, text);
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

  IF p_status NOT IN ('checked', 'needs_revision') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid homework review status.');
  END IF;

  SELECT * INTO v_student
  FROM public.students
  WHERE id = p_student_id AND tuition_id = p_tuition_id
  LIMIT 1;

  IF v_student.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Student not found.');
  END IF;

  SELECT * INTO v_existing
  FROM public.homework_status
  WHERE homework_id = p_homework_id AND student_id = p_student_id
  LIMIT 1;

  IF v_existing.id IS NOT NULL AND v_existing.status::text IN ('checked', 'needs_revision') AND NOT public.is_privileged_admin_mutation() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Homework review is already locked. Submit a Super Admin correction request to update or reopen.');
  END IF;

  SELECT h.due_date INTO v_due_date
  FROM public.homework h
  WHERE h.id = p_homework_id AND h.tuition_id = p_tuition_id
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
    p_tuition_id, p_homework_id, p_student_id, p_status::public.homework_status_enum,
    p_tutor_feedback, CASE WHEN p_status = 'checked' THEN true ELSE false END,
    CASE WHEN v_should_award THEN v_award_amount ELSE 0 END, now()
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

-- 6. Test Scores, Fees, Fee Installments, Fee Plans & Certificates Locks
CREATE OR REPLACE FUNCTION public.guard_test_scores_anti_corruption()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_privileged_admin_mutation() THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Saved test marks are locked. Request Super Admin approval to edit or remove.';
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_test_scores_anti_corruption ON public.test_scores;
CREATE TRIGGER trg_guard_test_scores_anti_corruption
  BEFORE UPDATE OR DELETE ON public.test_scores
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_test_scores_anti_corruption();

CREATE OR REPLACE FUNCTION public.guard_fees_anti_corruption()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_privileged_admin_mutation() THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF coalesce(OLD.amount_paid, 0) > 0 OR OLD.status::text <> 'unpaid' THEN
      RAISE EXCEPTION 'Recorded or pending fee records cannot be deleted. Contact Super Admin.';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF coalesce(NEW.amount_paid, 0) < coalesce(OLD.amount_paid, 0) THEN
      RAISE EXCEPTION 'Recorded fee payment cannot be reduced or reversed by a tutor. Request Super Admin approval.';
    END IF;
    IF coalesce(OLD.amount_paid, 0) > 0 AND coalesce(NEW.amount_due, 0) < coalesce(OLD.amount_due, 0) THEN
      RAISE EXCEPTION 'Fee due amount cannot be lowered after payment is recorded. Contact Super Admin.';
    END IF;
    IF coalesce(OLD.amount_paid, 0) > 0
      AND OLD.payment_mode IS NOT NULL
      AND NEW.payment_mode IS DISTINCT FROM OLD.payment_mode THEN
      RAISE EXCEPTION 'Payment mode is locked after receipt issuance. Request Super Admin correction.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_fees_anti_corruption ON public.fees;
CREATE TRIGGER trg_guard_fees_anti_corruption
  BEFORE UPDATE OR DELETE ON public.fees
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_fees_anti_corruption();

DROP TRIGGER IF EXISTS trg_guard_fee_installments_anti_corruption ON public.fee_installments;
CREATE TRIGGER trg_guard_fee_installments_anti_corruption
  BEFORE UPDATE OR DELETE ON public.fee_installments
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_fees_anti_corruption();

CREATE OR REPLACE FUNCTION public.guard_fee_plans_delete_anti_corruption()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_privileged_admin_mutation() THEN
    RETURN OLD;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.fee_installments fi
    WHERE fi.plan_id = OLD.id
      AND (coalesce(fi.amount_paid, 0) > 0 OR fi.status IN ('paid', 'partial', 'verification_pending'))
  ) THEN
    RAISE EXCEPTION 'Installment plan has recorded payments and is locked. Request Super Admin approval to modify or delete.';
  END IF;

  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_fee_plans_delete_anti_corruption ON public.fee_plans;
CREATE TRIGGER trg_guard_fee_plans_delete_anti_corruption
  BEFORE DELETE ON public.fee_plans
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_fee_plans_delete_anti_corruption();

CREATE OR REPLACE FUNCTION public.guard_certificates_anti_corruption()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_privileged_admin_mutation() THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Issued certificates and stars are locked. Request Super Admin approval to edit or remove.';
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_certificates_anti_corruption ON public.student_certificates;
CREATE TRIGGER trg_guard_certificates_anti_corruption
  BEFORE UPDATE OR DELETE ON public.student_certificates
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_certificates_anti_corruption();

GRANT EXECUTE ON FUNCTION public.tutor_review_homework(uuid, uuid, uuid, text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.tutor_mark_attendance_batch(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tutor_mark_attendance_batch(uuid, jsonb) TO authenticated;

NOTIFY pgrst, 'reload schema';
