-- ============================================================================
-- BatchFlow Migration 003: Student Portal Sharing, Parent Self-Linking & Unlink Safety
-- Paste and run once in Supabase SQL Editor. Fully idempotent.
-- ============================================================================

-- 1. Store tutor-shareable 4-digit Student PIN & explicit Parent Portal share toggle
-- Protected by existing RLS on public.students (ONLY tuition tutor, super_admin,
-- and the child's own parent where parent_id = auth.uid() can read these columns).
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS student_portal_pin text,
  ADD COLUMN IF NOT EXISTS portal_shared_with_parent boolean NOT NULL DEFAULT false;

-- 2. Upgrade student upsert trigger so editing parent_phone automatically revokes
-- a previous wrong parent_id and re-links cleanly to the corrected parent's phone.
CREATE OR REPLACE FUNCTION public.trg_link_parent_on_student_upsert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_parent_id uuid;
BEGIN
  IF TG_OP = 'UPDATE'
     AND public.normalize_phone(OLD.parent_phone) IS DISTINCT FROM public.normalize_phone(NEW.parent_phone)
     AND (NEW.parent_id IS NOT DISTINCT FROM OLD.parent_id) THEN
    NEW.parent_id := NULL;
  END IF;

  IF NEW.parent_id IS NULL AND public.normalize_phone(NEW.parent_phone) <> '' THEN
    SELECT id INTO v_parent_id
    FROM public.profiles
    WHERE tuition_id = NEW.tuition_id
      AND role = 'parent'
      AND public.normalize_phone(phone) = public.normalize_phone(NEW.parent_phone)
    LIMIT 1;

    IF v_parent_id IS NOT NULL THEN
      NEW.parent_id := v_parent_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- 3. RPC allowing an authenticated Parent in the same tuition to link their child
-- directly via Student ID + 4-digit PIN if phone numbers differed at signup.
CREATE OR REPLACE FUNCTION public.link_parent_to_student_by_code(
  p_student_code text,
  p_pin_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_student public.students%ROWTYPE;
  v_clean_code text := upper(trim(coalesce(p_student_code, '')));
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Authentication required.');
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = v_uid
  LIMIT 1;

  IF v_profile.id IS NULL OR v_profile.role <> 'parent' OR v_profile.tuition_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Only a registered parent account can link a child.');
  END IF;

  IF v_clean_code = '' OR coalesce(p_pin_hash, '') = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Please enter both Student ID and 4-digit PIN.');
  END IF;

  SELECT * INTO v_student
  FROM public.students
  WHERE tuition_id = v_profile.tuition_id
    AND upper(trim(student_code)) = v_clean_code
    AND is_active = true
  LIMIT 1;

  IF v_student.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'No active student matched that Student ID in your class.');
  END IF;

  IF NOT v_student.student_portal_enabled OR coalesce(v_student.student_pin_hash, '') = '' THEN
    RETURN jsonb_build_object(
      'ok',
      false,
      'error',
      'Student Portal login is not enabled for this student yet. Ask your tutor to enable it or link your phone number.'
    );
  END IF;

  IF v_student.student_pin_hash <> p_pin_hash THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Incorrect 4-digit Student PIN.');
  END IF;

  IF v_student.parent_id IS NOT NULL AND v_student.parent_id <> v_uid THEN
    RETURN jsonb_build_object(
      'ok',
      false,
      'error',
      'This student is already linked to another parent account. Contact your tutor to reassign.'
    );
  END IF;

  UPDATE public.students
  SET
    parent_id = v_uid,
    parent_phone = coalesce(nullif(trim(parent_phone), ''), v_profile.phone),
    parent_name = coalesce(nullif(trim(parent_name), ''), v_profile.full_name)
  WHERE id = v_student.id;

  RETURN jsonb_build_object(
    'ok', true,
    'student_id', v_student.id,
    'student_name', v_student.full_name,
    'student_code', v_student.student_code
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.link_parent_to_student_by_code(text, text) TO authenticated;

-- 4. Privacy safeguard: Allow a parent to immediately unlink a child profile that
-- was linked to their account by a phone typo, putting it back to unlinked status.
CREATE OR REPLACE FUNCTION public.unlink_wrong_student_from_parent(
  p_student_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_updated int := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Authentication required.');
  END IF;

  UPDATE public.students
  SET parent_id = NULL
  WHERE id = p_student_id
    AND parent_id = v_uid;

  GET DIAGNOSTICS v_updated = ROW_COUNT;

  IF v_updated = 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Student not linked to your account.');
  END IF;

  RETURN jsonb_build_object('ok', true);
END;
$$;

GRANT EXECUTE ON FUNCTION public.unlink_wrong_student_from_parent(uuid) TO authenticated;
