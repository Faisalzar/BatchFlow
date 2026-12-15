-- ============================================================================
-- BatchFlow Migration 009: Homework Revision Remark, Tutor-Approved Stars/XP
-- & Accurate Daily Streak Tracking (3 HW in 1 day = 1 Day Streak, not 3 Days)
-- Safe, idempotent migration. Run once in Supabase SQL Editor.
-- ============================================================================

-- 1. Add 'needs_revision' status for Tutor Wrong / Resubmit remarks
ALTER TYPE public.homework_status_enum ADD VALUE IF NOT EXISTS 'needs_revision';

-- 2. Track whether a star was already awarded for a homework submission
ALTER TABLE public.homework_status
  ADD COLUMN IF NOT EXISTS star_awarded boolean NOT NULL DEFAULT false;

UPDATE public.homework_status
SET star_awarded = true
WHERE status = 'checked' AND star_awarded = false;

-- 3. Track last calendar day streak counted on student (Asia/Kolkata date)
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS last_streak_date date;

-- 4. Update submit_student_homework: NO stars or streak granted on student submit;
-- rewards only trigger when the Tutor approves the homework as Done ('checked').
DROP FUNCTION IF EXISTS public.submit_student_homework(uuid, uuid, uuid, text, jsonb);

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

  RETURN to_jsonb(v_row);
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_student_homework(uuid, uuid, uuid, text, jsonb) TO anon, authenticated;

-- 5. Atomic Tutor Review RPC: approves ('checked') with +1 Star + accurate 1-per-day streak,
-- or marks Wrong / Resubmit ('needs_revision') with remark and zero star reward.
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
  v_today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_yesterday date := ((now() AT TIME ZONE 'Asia/Kolkata')::date - 1);
  v_should_award boolean := false;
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

  SELECT * INTO v_existing
  FROM public.homework_status
  WHERE homework_id = p_homework_id AND student_id = p_student_id
  LIMIT 1;

  v_should_award := (p_status = 'checked') AND NOT coalesce(v_existing.star_awarded, false);

  INSERT INTO public.homework_status (
    tuition_id,
    homework_id,
    student_id,
    status,
    tutor_feedback,
    star_awarded,
    updated_at
  )
  VALUES (
    p_tuition_id,
    p_homework_id,
    p_student_id,
    p_status::public.homework_status_enum,
    p_tutor_feedback,
    CASE WHEN p_status = 'checked' THEN true ELSE false END,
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
    updated_at = now()
  RETURNING * INTO v_row;

  IF v_should_award THEN
    UPDATE public.students
    SET
      stars_count = stars_count + 1,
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
    'stars_count', v_student.stars_count,
    'streak_days', v_student.streak_days,
    'last_streak_date', v_student.last_streak_date
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.tutor_review_homework(uuid, uuid, uuid, text, text) TO authenticated;
