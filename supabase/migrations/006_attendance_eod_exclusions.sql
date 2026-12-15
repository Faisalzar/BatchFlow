-- Persist cleared attendance exclusions with tenant-bound composite foreign keys,
-- add explicit provenance (`is_auto_eod`), and serialize end-of-day finalization
-- against manual tutor marks/clears inside Postgres.

ALTER TABLE public.attendance
  ADD COLUMN IF NOT EXISTS is_auto_eod boolean NOT NULL DEFAULT false;

-- Backfill provenance for historical auto-EOD absences created prior to this column.
UPDATE public.attendance
SET is_auto_eod = true
WHERE is_auto_eod = false
  AND status = 'absent'
  AND notes = 'Auto-marked Absent (end of day)';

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

CREATE TABLE IF NOT EXISTS public.attendance_eod_exclusions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tuition_id uuid NOT NULL REFERENCES public.tuitions(id) ON DELETE CASCADE,
  student_id uuid NOT NULL,
  attendance_date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_attendance_eod_exclusion UNIQUE (student_id, attendance_date),
  CONSTRAINT fk_attendance_eod_excl_student_tuition
    FOREIGN KEY (student_id, tuition_id)
    REFERENCES public.students(id, tuition_id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_att_eod_excl_tuition_date
  ON public.attendance_eod_exclusions(tuition_id, attendance_date);

ALTER TABLE public.attendance_eod_exclusions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "eod_exclusions_tutor_all" ON public.attendance_eod_exclusions;
CREATE POLICY "eod_exclusions_tutor_all"
  ON public.attendance_eod_exclusions
  FOR ALL
  USING (public.get_my_role() = 'tutor' AND tuition_id = public.get_my_tuition_id())
  WITH CHECK (public.get_my_role() = 'tutor' AND tuition_id = public.get_my_tuition_id());

DROP POLICY IF EXISTS "eod_exclusions_super_admin_all" ON public.attendance_eod_exclusions;
CREATE POLICY "eod_exclusions_super_admin_all"
  ON public.attendance_eod_exclusions
  FOR ALL
  USING (public.get_my_role() = 'super_admin')
  WITH CHECK (public.get_my_role() = 'super_admin');

-- Serialized server EOD finalizer: restricted strictly to service_role.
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
  v_date date;
  v_session text;
  v_marked_at timestamptz;
  v_notes text;
  v_inserted public.attendance;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('eod:' || p_tuition_id::text));

  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN
    RETURN;
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_rows)
  LOOP
    v_student_id := (v_item->>'student_id')::uuid;
    v_date := (v_item->>'attendance_date')::date;
    v_session := coalesce(v_item->>'session', 'Morning');
    v_marked_at := coalesce((v_item->>'marked_at')::timestamptz, now());
    v_notes := coalesce(v_item->>'notes', 'Auto-marked Absent (end of day)');

    IF EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = v_student_id AND s.tuition_id = p_tuition_id AND s.is_active = true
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
        AND a.is_auto_eod = false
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

REVOKE ALL ON FUNCTION public.finalize_tuition_eod_attendance(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_tuition_eod_attendance(uuid, jsonb) TO service_role;

-- Serialized tutor manual mark + cross-session auto-EOD cleanup + exclusion removal in one transaction.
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
  IF public.get_my_role() IS DISTINCT FROM 'tutor'
     OR public.get_my_tuition_id() IS DISTINCT FROM p_tuition_id THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN
    RETURN;
  END IF;

  -- Validate every student belongs to the authorized tuition BEFORE modifying any rows.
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

    -- Remove provisional auto-EOD absences on other sessions of this student-day so
    -- manual-first and EOD-first execution orders produce identical state.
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

REVOKE ALL ON FUNCTION public.tutor_mark_attendance_batch(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tutor_mark_attendance_batch(uuid, jsonb) TO authenticated;

-- Serialized tutor attendance clear + exclusion persistence in one transaction.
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
  IF public.get_my_role() IS DISTINCT FROM 'tutor'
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

REVOKE ALL ON FUNCTION public.tutor_clear_attendance_with_exclusion(uuid, uuid, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tutor_clear_attendance_with_exclusion(uuid, uuid, date, text) TO authenticated;
