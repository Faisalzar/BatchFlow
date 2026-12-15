-- ============================================================================
-- BatchFlow Migration 008: Remove Dropped Parents/Students & Multi-Page Homework
-- Safe, idempotent migration. Run once in Supabase SQL Editor.
-- ============================================================================

-- 1. Multi-image support on homework & homework_status (keeps legacy single URL columns synced)
ALTER TABLE public.homework
  ADD COLUMN IF NOT EXISTS attachment_urls jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.homework_status
  ADD COLUMN IF NOT EXISTS submission_photo_urls jsonb NOT NULL DEFAULT '[]'::jsonb;

UPDATE public.homework
SET attachment_urls = jsonb_build_array(attachment_url)
WHERE attachment_url IS NOT NULL
  AND trim(attachment_url) <> ''
  AND jsonb_array_length(attachment_urls) = 0;

UPDATE public.homework_status
SET submission_photo_urls = jsonb_build_array(submission_photo_url)
WHERE submission_photo_url IS NOT NULL
  AND trim(submission_photo_url) <> ''
  AND jsonb_array_length(submission_photo_urls) = 0;

-- 2. Upgrade submit_student_homework to accept multi-page submissions & prevent repeat star farming on edits
DROP FUNCTION IF EXISTS public.submit_student_homework(uuid, uuid, uuid, text);

CREATE OR REPLACE FUNCTION public.submit_student_homework(
  p_student_id uuid,
  p_tuition_id uuid,
  p_homework_id uuid,
  p_photo_url text DEFAULT NULL,
  p_photo_urls jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prev_status public.homework_status_enum;
  v_row public.homework_status;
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

  SELECT hs.status
  INTO v_prev_status
  FROM public.homework_status hs
  WHERE hs.homework_id = p_homework_id
    AND hs.student_id = p_student_id;

  INSERT INTO public.homework_status (
    tuition_id,
    homework_id,
    student_id,
    status,
    submission_photo_url,
    submission_photo_urls,
    updated_at
  )
  VALUES (
    p_tuition_id,
    p_homework_id,
    p_student_id,
    'submitted',
    v_first,
    v_urls,
    now()
  )
  ON CONFLICT (homework_id, student_id)
  DO UPDATE SET
    status = 'submitted'::public.homework_status_enum,
    submission_photo_url = CASE
      WHEN p_photo_urls IS NOT NULL THEN v_first
      ELSE coalesce(v_first, public.homework_status.submission_photo_url)
    END,
    submission_photo_urls = CASE
      WHEN p_photo_urls IS NOT NULL THEN v_urls
      WHEN jsonb_array_length(v_urls) > 0 THEN v_urls
      ELSE public.homework_status.submission_photo_urls
    END,
    updated_at = now()
  RETURNING * INTO v_row;

  IF v_prev_status IS NULL OR v_prev_status = 'pending' THEN
    UPDATE public.students
    SET streak_days = streak_days + 1,
        stars_count = stars_count + 1
    WHERE id = p_student_id;
  END IF;

  RETURN to_jsonb(v_row);
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_student_homework(uuid, uuid, uuid, text, jsonb) TO anon, authenticated;

-- 3. Tutor Remove Dropped Student from Class
CREATE OR REPLACE FUNCTION public.tutor_remove_student_from_class(
  p_tuition_id uuid,
  p_student_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_student public.students%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR public.get_my_role() <> 'tutor' OR public.get_my_tuition_id() <> p_tuition_id THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Only the class tutor can remove a student.');
  END IF;

  SELECT * INTO v_student
  FROM public.students
  WHERE id = p_student_id AND tuition_id = p_tuition_id
  LIMIT 1;

  IF v_student.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Student not found in this class.');
  END IF;

  DELETE FROM public.students
  WHERE id = p_student_id AND tuition_id = p_tuition_id;

  RETURN jsonb_build_object(
    'ok', true,
    'student_id', p_student_id,
    'student_name', v_student.full_name
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.tutor_remove_student_from_class(uuid, uuid) TO authenticated;

-- 4. Tutor Remove Dropped Parent from Class (optionally also removes their linked student profiles)
CREATE OR REPLACE FUNCTION public.tutor_remove_parent_from_class(
  p_tuition_id uuid,
  p_parent_id uuid,
  p_remove_students boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_parent public.profiles%ROWTYPE;
  v_removed_students int := 0;
BEGIN
  IF v_uid IS NULL OR public.get_my_role() <> 'tutor' OR public.get_my_tuition_id() <> p_tuition_id THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Only the class tutor can remove a parent.');
  END IF;

  SELECT * INTO v_parent
  FROM public.profiles
  WHERE id = p_parent_id
    AND tuition_id = p_tuition_id
    AND role = 'parent'
  LIMIT 1;

  IF v_parent.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Parent account not found in this class.');
  END IF;

  IF p_remove_students THEN
    WITH deleted_rows AS (
      DELETE FROM public.students
      WHERE tuition_id = p_tuition_id
        AND parent_id = p_parent_id
      RETURNING id
    )
    SELECT count(*)::int INTO v_removed_students FROM deleted_rows;
  ELSE
    UPDATE public.students
    SET parent_id = NULL
    WHERE tuition_id = p_tuition_id
      AND parent_id = p_parent_id;
  END IF;

  DELETE FROM public.portal_messages
  WHERE tuition_id = p_tuition_id
    AND parent_id = p_parent_id;

  IF to_regclass('public.push_subscriptions') IS NOT NULL THEN
    DELETE FROM public.push_subscriptions
    WHERE user_id = p_parent_id
      AND (tuition_id = p_tuition_id OR tuition_id IS NULL);
  END IF;

  UPDATE public.profiles
  SET tuition_id = NULL
  WHERE id = p_parent_id
    AND tuition_id = p_tuition_id
    AND role = 'parent';

  RETURN jsonb_build_object(
    'ok', true,
    'parent_id', p_parent_id,
    'parent_name', v_parent.full_name,
    'removed_students_count', v_removed_students
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.tutor_remove_parent_from_class(uuid, uuid, boolean) TO authenticated;
