-- ============================================================================
-- BATCHFLOW — Comprehensive Security Hardening Migration
-- Migration: 015_comprehensive_security_hardening.sql
-- Covers: Public DB Key Scope, RLS Locking, Field-Tampering Triggers,
--         Bcrypt Student PIN Upgrade, Storage MIME Allowlists & File Size Caps.
-- Fully idempotent & safe to re-run in Supabase SQL Editor.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. LOCK PUBLIC TUITIONS TABLE ACCESS (Force anonymous reads through trimmed view)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "tuitions_public_read_active" ON public.tuitions;

GRANT SELECT ON public.public_tuitions TO anon, authenticated;

-- Lock password_reset_otps explicitly so anon/authenticated can never read or mutate OTP hashes
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'password_reset_otps'
  ) THEN
    EXECUTE 'ALTER TABLE public.password_reset_otps ENABLE ROW LEVEL SECURITY';
    EXECUTE 'REVOKE ALL ON TABLE public.password_reset_otps FROM PUBLIC, anon, authenticated';
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2. BLOCK PRIVILEGE ESCALATION ON PROFILE INSERTS
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "profiles_own_insert" ON public.profiles;
CREATE POLICY "profiles_own_insert" ON public.profiles
  FOR INSERT
  WITH CHECK (
    id = auth.uid()
    AND role IN ('tutor', 'parent')
    AND coalesce(is_staff, false) = false
  );

CREATE OR REPLACE FUNCTION public.trg_guard_profiles_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
  v_tuition_owner uuid;
  v_tuition_active boolean;
BEGIN
  IF v_jwt_role = 'service_role' OR current_user IN ('postgres', 'supabase_admin') THEN
    RETURN NEW;
  END IF;

  IF public.get_my_role() = 'super_admin' THEN
    RETURN NEW;
  END IF;

  IF NEW.id <> auth.uid() THEN
    RAISE EXCEPTION 'Unauthorized profile creation attempt.';
  END IF;

  IF NEW.role = 'super_admin' THEN
    RAISE EXCEPTION 'Forbidden role escalation.';
  END IF;

  -- Strip privileged co-teacher/staff flags from self-signup inserts
  NEW.is_staff := false;
  NEW.staff_active := true;
  NEW.staff_title := '';
  NEW.staff_permissions := NULL;

  IF NEW.role = 'tutor' THEN
    IF NEW.tuition_id IS NULL THEN
      RAISE EXCEPTION 'Tutor profile requires a valid tuition workspace.';
    END IF;
    SELECT owner_id INTO v_tuition_owner
    FROM public.tuitions
    WHERE id = NEW.tuition_id;
    IF v_tuition_owner IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'Cannot join another owner''s workspace without an authorized invite.';
    END IF;
  ELSIF NEW.role = 'parent' THEN
    IF NEW.tuition_id IS NULL THEN
      RAISE EXCEPTION 'Parent profile requires a valid active tuition.';
    END IF;
    SELECT is_active INTO v_tuition_active
    FROM public.tuitions
    WHERE id = NEW.tuition_id;
    IF coalesce(v_tuition_active, false) = false THEN
      RAISE EXCEPTION 'Selected tuition workspace is unavailable.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_profiles_guard_insert ON public.profiles;
CREATE TRIGGER on_profiles_guard_insert
  BEFORE INSERT ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_guard_profiles_insert();

-- ----------------------------------------------------------------------------
-- 3. FIELD-TAMPERING GUARDS (Mass Assignment Prevention)
-- ----------------------------------------------------------------------------

-- 3.1 Prevent tutors from self-upgrading plan_tier, max_students, owner_id, or unsuspending
CREATE OR REPLACE FUNCTION public.trg_guard_tuitions_system_fields()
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

  -- Preserve system-managed billing & suspension columns from tenant writes
  NEW.owner_id := OLD.owner_id;
  NEW.plan_tier := OLD.plan_tier;
  NEW.max_students := OLD.max_students;
  NEW.is_active := OLD.is_active;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'tuitions' AND column_name = 'suspension_reason'
  ) THEN
    NEW.suspension_reason := OLD.suspension_reason;
    NEW.suspended_strict := OLD.suspended_strict;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_tuitions_guard_system_fields ON public.tuitions;
CREATE TRIGGER on_tuitions_guard_system_fields
  BEFORE UPDATE ON public.tuitions
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_guard_tuitions_system_fields();

-- 3.2 Prevent parents from tampering with fee amounts, student_id, or receipt_number on payment report
CREATE OR REPLACE FUNCTION public.trg_guard_fees_parent_update()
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

  IF public.get_my_role() = 'parent' THEN
    NEW.id := OLD.id;
    NEW.tuition_id := OLD.tuition_id;
    NEW.student_id := OLD.student_id;
    NEW.billing_month := OLD.billing_month;
    NEW.amount_due := OLD.amount_due;
    NEW.amount_paid := OLD.amount_paid;
    NEW.receipt_number := OLD.receipt_number;
    NEW.paid_at := OLD.paid_at;
    NEW.created_at := OLD.created_at;
    NEW.status := 'verification_pending'::public.fee_status_enum;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_fees_guard_parent_update ON public.fees;
CREATE TRIGGER on_fees_guard_parent_update
  BEFORE UPDATE ON public.fees
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_guard_fees_parent_update();

-- 3.3 Prevent parents from tampering with fee_installments amounts/status
CREATE OR REPLACE FUNCTION public.trg_guard_installments_parent_update()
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

  IF public.get_my_role() = 'parent' THEN
    NEW.id := OLD.id;
    NEW.tuition_id := OLD.tuition_id;
    NEW.plan_id := OLD.plan_id;
    NEW.student_id := OLD.student_id;
    NEW.installment_no := OLD.installment_no;
    NEW.title := OLD.title;
    NEW.amount := OLD.amount;
    NEW.due_date := OLD.due_date;
    NEW.paid_at := OLD.paid_at;
    NEW.receipt_number := OLD.receipt_number;
    NEW.status := 'verification_pending';
  END IF;

  RETURN NEW;
END;
$$;

DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'fee_installments'
  ) THEN
    EXECUTE 'DROP TRIGGER IF EXISTS on_fee_installments_guard_parent_update ON public.fee_installments';
    EXECUTE 'CREATE TRIGGER on_fee_installments_guard_parent_update BEFORE UPDATE ON public.fee_installments FOR EACH ROW EXECUTE FUNCTION public.trg_guard_installments_parent_update()';
  END IF;
END $$;

-- 3.4 Prevent parents from self-approving homework or awarding stars
CREATE OR REPLACE FUNCTION public.trg_guard_homework_status_parent()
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

  IF public.get_my_role() = 'parent' THEN
    IF NEW.status = 'checked'::public.homework_status_enum THEN
      NEW.status := 'submitted'::public.homework_status_enum;
    END IF;
    IF TG_OP = 'UPDATE' THEN
      NEW.tuition_id := OLD.tuition_id;
      NEW.homework_id := OLD.homework_id;
      NEW.student_id := OLD.student_id;
      NEW.tutor_feedback := OLD.tutor_feedback;
    ELSE
      NEW.tutor_feedback := '';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_homework_status_guard_parent ON public.homework_status;
CREATE TRIGGER on_homework_status_guard_parent
  BEFORE INSERT OR UPDATE ON public.homework_status
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_guard_homework_status_parent();

-- 3.5 Lock push_subscriptions.role to caller's real profile role (prevents subscribing as super_admin)
CREATE OR REPLACE FUNCTION public.trg_guard_push_subscription_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
  v_prof public.profiles%ROWTYPE;
BEGIN
  IF v_jwt_role = 'service_role' OR current_user IN ('postgres', 'supabase_admin') THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_prof FROM public.profiles WHERE id = auth.uid() LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Authenticated profile required for push notifications.';
  END IF;

  NEW.user_id := auth.uid();
  NEW.role := v_prof.role;
  IF v_prof.role <> 'super_admin' THEN
    NEW.tuition_id := v_prof.tuition_id;
  END IF;

  RETURN NEW;
END;
$$;

DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'push_subscriptions'
  ) THEN
    EXECUTE 'DROP TRIGGER IF EXISTS on_push_subs_guard_role ON public.push_subscriptions';
    EXECUTE 'CREATE TRIGGER on_push_subs_guard_role BEFORE INSERT OR UPDATE ON public.push_subscriptions FOR EACH ROW EXECUTE FUNCTION public.trg_guard_push_subscription_role()';
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 4. UPGRADE STUDENT PIN TO SALTED BCRYPT + ENCRYPTED ARCHIVE COLUMN
-- ----------------------------------------------------------------------------
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS student_pin_encrypted text;

CREATE OR REPLACE FUNCTION public.trg_protect_student_pin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_pin text := NULLIF(TRIM(coalesce(NEW.student_portal_pin, '')), '');
  v_enc_key text;
BEGIN
  IF v_pin IS NOT NULL AND v_pin ~ '^\d{4}$' THEN
    IF TG_OP = 'INSERT'
       OR NEW.student_portal_pin IS DISTINCT FROM OLD.student_portal_pin
       OR NEW.student_pin_hash IS NULL
       OR NEW.student_pin_hash NOT LIKE '$2%' THEN
      NEW.student_pin_hash := extensions.crypt(v_pin, extensions.gen_salt('bf', 8));
    END IF;

    v_enc_key := NULLIF(TRIM(coalesce(current_setting('app.settings.jwt_secret', true), '')), '');
    IF v_enc_key IS NOT NULL THEN
      NEW.student_pin_encrypted := encode(
        extensions.pgp_sym_encrypt(v_pin, v_enc_key, 'cipher-algo=aes256'),
        'base64'
      );
    END IF;
  ELSIF NEW.student_portal_enabled = false THEN
    NEW.student_pin_encrypted := NULL;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_students_protect_pin ON public.students;
CREATE TRIGGER on_students_protect_pin
  BEFORE INSERT OR UPDATE OF student_portal_pin, student_pin_hash, student_portal_enabled
  ON public.students
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_protect_student_pin();

-- Server RPC verifying raw 4-digit PIN against salted bcrypt hash (with SHA-256 fallback)
CREATE OR REPLACE FUNCTION public.verify_student_portal_pin(
  p_student_code text,
  p_raw_pin text,
  p_legacy_sha256 text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_rec record;
BEGIN
  SELECT
    s.id,
    s.tuition_id,
    s.full_name,
    s.level,
    s.stream_or_board,
    s.usual_slot,
    s.student_code,
    s.streak_days,
    s.stars_count,
    t.name AS tuition_name,
    t.slug AS tuition_slug
  INTO v_rec
  FROM public.students s
  JOIN public.tuitions t ON t.id = s.tuition_id
  WHERE upper(trim(s.student_code)) = upper(trim(p_student_code))
    AND s.student_portal_enabled = true
    AND s.is_active = true
    AND t.is_active = true
    AND (
      (s.student_pin_hash LIKE '$2%' AND s.student_pin_hash = extensions.crypt(trim(p_raw_pin), s.student_pin_hash))
      OR (p_legacy_sha256 <> '' AND s.student_pin_hash = p_legacy_sha256)
    )
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN to_jsonb(v_rec);
END;
$$;

REVOKE ALL ON FUNCTION public.verify_student_portal_pin(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_student_portal_pin(text, text, text) TO service_role;

-- ----------------------------------------------------------------------------
-- 5. RESTRICT STORAGE BUCKETS (Block SVG/HTML XSS & Oversized Uploads)
-- ----------------------------------------------------------------------------
UPDATE storage.buckets
SET
  file_size_limit = 5242880, -- 5 MB max for tuition logos/QR codes
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
WHERE id = 'tuition-assets';

UPDATE storage.buckets
SET
  file_size_limit = 10485760, -- 10 MB max for homework/study material uploads
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']
WHERE id = 'homework-media';
