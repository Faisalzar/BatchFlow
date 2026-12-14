-- ============================================================================
-- BatchFlow Migration 004: Unlink Fix + Tutor Tag, 2-Way Messages (! Important),
-- Web Push Subscriptions & Email/Phone OTP Password Reset
-- Paste and run once in Supabase SQL Editor. Fully idempotent.
-- ============================================================================

-- 1. Track parent-initiated unlink alerts directly on students
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS unlinked_by_parent_at timestamptz,
  ADD COLUMN IF NOT EXISTS unlinked_by_parent_name text,
  ADD COLUMN IF NOT EXISTS unlinked_phone_snapshot text;

-- Clear unlink warning fields automatically once Tutor repairs phone or re-links parent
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

  IF NEW.parent_id IS NOT NULL
     OR (TG_OP = 'UPDATE' AND public.normalize_phone(NEW.parent_phone) IS DISTINCT FROM public.normalize_phone(OLD.parent_phone) AND public.normalize_phone(NEW.parent_phone) <> '') THEN
    NEW.unlinked_by_parent_at := NULL;
    NEW.unlinked_by_parent_name := NULL;
    NEW.unlinked_phone_snapshot := NULL;
  END IF;

  RETURN NEW;
END;
$$;

-- 2. Two-Way Tutor <-> Parent Messages with "! Important" Priority
CREATE TABLE IF NOT EXISTS public.portal_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tuition_id uuid NOT NULL REFERENCES public.tuitions(id) ON DELETE CASCADE,
  parent_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  student_id uuid REFERENCES public.students(id) ON DELETE SET NULL,
  sender_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  sender_role text NOT NULL CHECK (sender_role IN ('tutor', 'parent', 'system')),
  sender_name text NOT NULL DEFAULT '',
  title text NOT NULL DEFAULT '',
  body text NOT NULL,
  is_important boolean NOT NULL DEFAULT false,
  is_read_by_tutor boolean NOT NULL DEFAULT false,
  is_read_by_parent boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_portal_messages_tuition_created ON public.portal_messages(tuition_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_portal_messages_parent_id ON public.portal_messages(parent_id, created_at DESC);

ALTER TABLE public.portal_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "portal_messages_super_admin_all" ON public.portal_messages;
CREATE POLICY "portal_messages_super_admin_all" ON public.portal_messages
  FOR ALL USING (public.get_my_role() = 'super_admin')
  WITH CHECK (public.get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "portal_messages_tutor_all" ON public.portal_messages;
CREATE POLICY "portal_messages_tutor_all" ON public.portal_messages
  FOR ALL USING (tuition_id = public.get_my_tuition_id() AND public.get_my_role() = 'tutor')
  WITH CHECK (tuition_id = public.get_my_tuition_id() AND public.get_my_role() = 'tutor');

DROP POLICY IF EXISTS "portal_messages_parent_select_own" ON public.portal_messages;
CREATE POLICY "portal_messages_parent_select_own" ON public.portal_messages
  FOR SELECT USING (
    public.get_my_role() = 'parent'
    AND tuition_id = public.get_my_tuition_id()
    AND parent_id = auth.uid()
  );

DROP POLICY IF EXISTS "portal_messages_parent_insert_own" ON public.portal_messages;
CREATE POLICY "portal_messages_parent_insert_own" ON public.portal_messages
  FOR INSERT WITH CHECK (
    public.get_my_role() = 'parent'
    AND tuition_id = public.get_my_tuition_id()
    AND parent_id = auth.uid()
    AND sender_id = auth.uid()
    AND sender_role = 'parent'
  );

DROP POLICY IF EXISTS "portal_messages_parent_update_own" ON public.portal_messages;
CREATE POLICY "portal_messages_parent_update_own" ON public.portal_messages
  FOR UPDATE USING (
    public.get_my_role() = 'parent'
    AND tuition_id = public.get_my_tuition_id()
    AND parent_id = auth.uid()
  )
  WITH CHECK (
    public.get_my_role() = 'parent'
    AND tuition_id = public.get_my_tuition_id()
    AND parent_id = auth.uid()
  );

-- 3. Fixed Parent Self-Unlink RPC: clears BOTH parent_id AND mistaken parent_phone
-- so on_student_upsert_link_parent NEVER re-links back to that wrong parent,
-- stamps tutor-visible unlink tag, and drops an ! Important alert in portal_messages.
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
  v_profile public.profiles%ROWTYPE;
  v_student public.students%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Authentication required.');
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid LIMIT 1;
  SELECT * INTO v_student FROM public.students WHERE id = p_student_id AND parent_id = v_uid LIMIT 1;

  IF v_student.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Student not linked to your account.');
  END IF;

  UPDATE public.students
  SET
    parent_id = NULL,
    parent_phone = NULL,
    unlinked_by_parent_at = now(),
    unlinked_by_parent_name = coalesce(nullif(trim(v_profile.full_name), ''), 'Parent'),
    unlinked_phone_snapshot = v_student.parent_phone
  WHERE id = v_student.id
    AND parent_id = v_uid;

  INSERT INTO public.portal_messages (
    tuition_id,
    parent_id,
    student_id,
    sender_id,
    sender_role,
    sender_name,
    title,
    body,
    is_important,
    is_read_by_tutor,
    is_read_by_parent
  ) VALUES (
    v_student.tuition_id,
    NULL,
    v_student.id,
    v_uid,
    'system',
    coalesce(nullif(trim(v_profile.full_name), ''), 'Parent'),
    'Wrong-Parent Unlink Alert',
    format(
      '%s marked "%s" (%s) as "Not my child" and unlinked from their Parent Portal. Previous mistaken phone (%s) was cleared — please enter the real parent phone.',
      coalesce(nullif(trim(v_profile.full_name), ''), 'A parent'),
      v_student.full_name,
      v_student.student_code,
      coalesce(nullif(trim(v_student.parent_phone), ''), 'N/A')
    ),
    true,
    false,
    true
  );

  RETURN jsonb_build_object(
    'ok', true,
    'tuition_id', v_student.tuition_id,
    'student_name', v_student.full_name
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.unlink_wrong_student_from_parent(uuid) TO authenticated;

-- 4. Web Push Notification Subscriptions (Zero-Cost Browser/Mobile PWA Push)
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tuition_id uuid REFERENCES public.tuitions(id) ON DELETE CASCADE,
  role public.user_role_enum NOT NULL,
  endpoint text UNIQUE NOT NULL,
  p256dh text NOT NULL,
  auth_key text NOT NULL,
  user_agent text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_push_subs_user ON public.push_subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_push_subs_tuition_role ON public.push_subscriptions(tuition_id, role);

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "push_subscriptions_own_all" ON public.push_subscriptions;
CREATE POLICY "push_subscriptions_own_all" ON public.push_subscriptions
  FOR ALL USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.get_push_targets_for_tuition_message(
  p_tuition_id uuid,
  p_target_user_id uuid DEFAULT NULL,
  p_target_role text DEFAULT NULL
)
RETURNS TABLE (
  endpoint text,
  p256dh text,
  auth_key text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_caller public.profiles%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN;
  END IF;

  SELECT * INTO v_caller FROM public.profiles WHERE id = v_uid LIMIT 1;
  IF v_caller.id IS NULL OR v_caller.tuition_id IS DISTINCT FROM p_tuition_id THEN
    RETURN;
  END IF;

  IF v_caller.role = 'tutor' THEN
    RETURN QUERY
    SELECT ps.endpoint, ps.p256dh, ps.auth_key
    FROM public.push_subscriptions ps
    JOIN public.profiles pr ON pr.id = ps.user_id
    WHERE ps.tuition_id = p_tuition_id
      AND (
        (p_target_user_id IS NOT NULL AND ps.user_id = p_target_user_id)
        OR (p_target_user_id IS NULL AND p_target_role = 'parent' AND pr.role = 'parent')
      );
  ELSIF v_caller.role = 'parent' AND p_target_role = 'tutor' THEN
    RETURN QUERY
    SELECT ps.endpoint, ps.p256dh, ps.auth_key
    FROM public.push_subscriptions ps
    JOIN public.profiles pr ON pr.id = ps.user_id
    WHERE ps.tuition_id = p_tuition_id
      AND pr.role = 'tutor';
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_push_targets_for_tuition_message(uuid, uuid, text) TO authenticated;

-- 5. Password Reset OTP Storage & Phone-to-Email Lookup RPC
CREATE TABLE IF NOT EXISTS public.password_reset_otps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  otp_hash text NOT NULL,
  channel text NOT NULL DEFAULT 'email',
  expires_at timestamptz NOT NULL,
  attempts int NOT NULL DEFAULT 0,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.password_reset_otps ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.lookup_reset_account_by_phone(
  p_phone text,
  p_role text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean10 text := public.normalize_phone(p_phone);
  v_prof public.profiles%ROWTYPE;
BEGIN
  IF length(v_clean10) <> 10 THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  SELECT * INTO v_prof
  FROM public.profiles
  WHERE public.normalize_phone(phone) = v_clean10
    AND (
      p_role IS NULL
      OR p_role = ''
      OR role::text = p_role
    )
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_prof.id IS NULL OR coalesce(trim(v_prof.email), '') = '' THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  RETURN jsonb_build_object(
    'found', true,
    'user_id', v_prof.id,
    'email', v_prof.email,
    'role', v_prof.role::text,
    'full_name', v_prof.full_name
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.lookup_reset_account_by_phone(text, text) TO anon, authenticated;
