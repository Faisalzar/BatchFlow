-- ============================================================================
-- BatchFlow Migration 010: Student Note on Homework Submission & Storage Stats
-- Safe, idempotent migration. Run once in Supabase SQL Editor.
-- ============================================================================

-- 1. Optional note written by Student/Parent when submitting homework
ALTER TABLE public.homework_status
  ADD COLUMN IF NOT EXISTS student_note text;

-- 2. Upgrade submit_student_homework to accept optional student note
DROP FUNCTION IF EXISTS public.submit_student_homework(uuid, uuid, uuid, text);
DROP FUNCTION IF EXISTS public.submit_student_homework(uuid, uuid, uuid, text, jsonb);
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
    student_note,
    updated_at
  )
  VALUES (
    p_tuition_id,
    p_homework_id,
    p_student_id,
    'submitted',
    v_first,
    v_urls,
    nullif(trim(coalesce(p_student_note, '')), ''),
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
    student_note = CASE
      WHEN p_student_note IS NOT NULL THEN nullif(trim(p_student_note), '')
      ELSE public.homework_status.student_note
    END,
    updated_at = now()
  RETURNING * INTO v_row;

  RETURN to_jsonb(v_row);
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_student_homework(uuid, uuid, uuid, text, jsonb, text) TO anon, authenticated;

-- 3. Super Admin RPC to report live Supabase Storage usage across buckets
CREATE OR REPLACE FUNCTION public.get_storage_usage_stats()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, storage
AS $$
DECLARE
  v_buckets jsonb;
  v_total_bytes bigint := 0;
  v_total_files int := 0;
BEGIN
  IF auth.uid() IS NULL OR public.get_my_role() <> 'super_admin' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Super Admin access required.');
  END IF;

  SELECT
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'bucket_id', b.bucket_id,
          'file_count', b.file_count,
          'bytes', b.bytes
        )
        ORDER BY b.bytes DESC
      ),
      '[]'::jsonb
    ),
    coalesce(sum(b.bytes), 0)::bigint,
    coalesce(sum(b.file_count), 0)::int
  INTO v_buckets, v_total_bytes, v_total_files
  FROM (
    SELECT
      o.bucket_id,
      count(*)::int AS file_count,
      coalesce(sum((o.metadata->>'size')::bigint), 0)::bigint AS bytes
    FROM storage.objects o
    WHERE o.bucket_id IN ('homework-media', 'tuition-assets')
    GROUP BY o.bucket_id
  ) b;

  RETURN jsonb_build_object(
    'ok', true,
    'total_bytes', v_total_bytes,
    'total_files', v_total_files,
    'buckets', v_buckets
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_storage_usage_stats() TO authenticated;

NOTIFY pgrst, 'reload schema';
