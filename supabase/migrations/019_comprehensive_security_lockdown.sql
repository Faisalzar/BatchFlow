-- ============================================================================
-- BatchFlow Migration 019: Comprehensive Security Lockdown
-- Covers:
--   1. Enforce AAL2 MFA on all Super Admin RLS policies & privileged RPCs
--   2. Block deactivated co-teachers (`staff_active = false`) from tuition/profile reads
--   3. Lock owner-only payout settings (`upi_id`, `upi_qr_url`, etc.) from staff edits
--   4. Block parent self-relink via phone updates & disable direct linking/quiz/bundle RPC abuse
--   5. Fix `trg_guard_installments_parent_update` column mismatch (`amount_due`/`amount_paid`)
--   6. Harden parent message updates, fee/fee_plan immutability, test max_marks immutability
--   7. DB-level URL scheme validation (`javascript:`, SVG/HTML `data:` XSS blocked)
--   8. Add `staff_invites.expires_at` (7-day expiry) & revoke student PIN hash column SELECT
-- Safe, idempotent migration. Run once in Supabase SQL Editor.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. SUPER ADMIN AAL2 MFA ENFORCEMENT
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_super_admin_aal2()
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
      AND p.role = 'super_admin'
  ) AND coalesce(auth.jwt() ->> 'aal', '') = 'aal2';
$$;

REVOKE ALL ON FUNCTION public.is_super_admin_aal2() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_super_admin_aal2() TO authenticated, service_role;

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
    OR public.is_super_admin_aal2()
    OR current_setting('app.admin_override', true) = 'on';
$$;

-- Update get_storage_usage_stats() to require AAL2 for Super Admin
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'get_storage_usage_stats'
  ) THEN
    EXECUTE $fn$
      CREATE OR REPLACE FUNCTION public.get_storage_usage_stats()
      RETURNS jsonb
      LANGUAGE plpgsql
      SECURITY DEFINER
      SET search_path = public, storage
      AS $inner$
      DECLARE
        v_buckets jsonb;
        v_total_bytes bigint := 0;
        v_total_files int := 0;
      BEGIN
        IF auth.uid() IS NULL OR NOT public.is_super_admin_aal2() THEN
          RETURN jsonb_build_object('ok', false, 'error', 'Super Admin AAL2 MFA verification required.');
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
      $inner$;
    $fn$;
  END IF;
END $$;

-- Update all core & optional table *_super_admin_all policies to require AAL2
-- NOTE: `profiles_own_select` (`id = auth.uid()`) intentionally stays without AAL2
-- so the admin user can read their own profile before completing TOTP challenge.
DROP POLICY IF EXISTS "tuitions_super_admin_all" ON public.tuitions;
CREATE POLICY "tuitions_super_admin_all" ON public.tuitions
  FOR ALL USING (public.is_super_admin_aal2())
  WITH CHECK (public.is_super_admin_aal2());

DROP POLICY IF EXISTS "profiles_super_admin_all" ON public.profiles;
CREATE POLICY "profiles_super_admin_all" ON public.profiles
  FOR ALL USING (public.is_super_admin_aal2())
  WITH CHECK (public.is_super_admin_aal2());

DROP POLICY IF EXISTS "students_super_admin_all" ON public.students;
CREATE POLICY "students_super_admin_all" ON public.students
  FOR ALL USING (public.is_super_admin_aal2())
  WITH CHECK (public.is_super_admin_aal2());

DROP POLICY IF EXISTS "attendance_super_admin_all" ON public.attendance;
CREATE POLICY "attendance_super_admin_all" ON public.attendance
  FOR ALL USING (public.is_super_admin_aal2())
  WITH CHECK (public.is_super_admin_aal2());

DROP POLICY IF EXISTS "homework_super_admin_all" ON public.homework;
CREATE POLICY "homework_super_admin_all" ON public.homework
  FOR ALL USING (public.is_super_admin_aal2())
  WITH CHECK (public.is_super_admin_aal2());

DROP POLICY IF EXISTS "homework_status_super_admin_all" ON public.homework_status;
CREATE POLICY "homework_status_super_admin_all" ON public.homework_status
  FOR ALL USING (public.is_super_admin_aal2())
  WITH CHECK (public.is_super_admin_aal2());

DROP POLICY IF EXISTS "fees_super_admin_all" ON public.fees;
CREATE POLICY "fees_super_admin_all" ON public.fees
  FOR ALL USING (public.is_super_admin_aal2())
  WITH CHECK (public.is_super_admin_aal2());

DROP POLICY IF EXISTS "tests_super_admin_all" ON public.tests;
CREATE POLICY "tests_super_admin_all" ON public.tests
  FOR ALL USING (public.is_super_admin_aal2())
  WITH CHECK (public.is_super_admin_aal2());

DROP POLICY IF EXISTS "test_scores_super_admin_all" ON public.test_scores;
CREATE POLICY "test_scores_super_admin_all" ON public.test_scores
  FOR ALL USING (public.is_super_admin_aal2())
  WITH CHECK (public.is_super_admin_aal2());

DROP POLICY IF EXISTS "quizzes_super_admin_all" ON public.quizzes;
CREATE POLICY "quizzes_super_admin_all" ON public.quizzes
  FOR ALL USING (public.is_super_admin_aal2())
  WITH CHECK (public.is_super_admin_aal2());

DROP POLICY IF EXISTS "quiz_attempts_super_admin_all" ON public.quiz_attempts;
CREATE POLICY "quiz_attempts_super_admin_all" ON public.quiz_attempts
  FOR ALL USING (public.is_super_admin_aal2())
  WITH CHECK (public.is_super_admin_aal2());

DROP POLICY IF EXISTS "inquiries_super_admin_all" ON public.inquiries;
CREATE POLICY "inquiries_super_admin_all" ON public.inquiries
  FOR ALL USING (public.is_super_admin_aal2())
  WITH CHECK (public.is_super_admin_aal2());

DO $$ BEGIN
  IF to_regclass('public.portal_messages') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "portal_messages_super_admin_all" ON public.portal_messages';
    EXECUTE 'CREATE POLICY "portal_messages_super_admin_all" ON public.portal_messages FOR ALL USING (public.is_super_admin_aal2()) WITH CHECK (public.is_super_admin_aal2())';
  END IF;

  IF to_regclass('public.attendance_eod_exclusions') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "eod_exclusions_super_admin_all" ON public.attendance_eod_exclusions';
    EXECUTE 'CREATE POLICY "eod_exclusions_super_admin_all" ON public.attendance_eod_exclusions FOR ALL USING (public.is_super_admin_aal2()) WITH CHECK (public.is_super_admin_aal2())';
  END IF;

  IF to_regclass('public.attendance_star_days') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "att_star_days_super_admin_all" ON public.attendance_star_days';
    EXECUTE 'CREATE POLICY "att_star_days_super_admin_all" ON public.attendance_star_days FOR ALL USING (public.is_super_admin_aal2()) WITH CHECK (public.is_super_admin_aal2())';
  END IF;

  IF to_regclass('public.student_certificates') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "certs_super_admin_all" ON public.student_certificates';
    EXECUTE 'CREATE POLICY "certs_super_admin_all" ON public.student_certificates FOR ALL USING (public.is_super_admin_aal2()) WITH CHECK (public.is_super_admin_aal2())';
  END IF;

  IF to_regclass('public.staff_invites') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "staff_invites_super_admin_all" ON public.staff_invites';
    EXECUTE 'CREATE POLICY "staff_invites_super_admin_all" ON public.staff_invites FOR ALL USING (public.is_super_admin_aal2()) WITH CHECK (public.is_super_admin_aal2())';
  END IF;

  IF to_regclass('public.tuition_holidays') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "tuition_holidays_super_admin_all" ON public.tuition_holidays';
    EXECUTE 'CREATE POLICY "tuition_holidays_super_admin_all" ON public.tuition_holidays FOR ALL USING (public.is_super_admin_aal2()) WITH CHECK (public.is_super_admin_aal2())';
  END IF;

  IF to_regclass('public.study_materials') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "study_materials_super_admin_all" ON public.study_materials';
    EXECUTE 'CREATE POLICY "study_materials_super_admin_all" ON public.study_materials FOR ALL USING (public.is_super_admin_aal2()) WITH CHECK (public.is_super_admin_aal2())';
  END IF;

  IF to_regclass('public.fee_plans') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "fee_plans_super_admin_all" ON public.fee_plans';
    EXECUTE 'CREATE POLICY "fee_plans_super_admin_all" ON public.fee_plans FOR ALL USING (public.is_super_admin_aal2()) WITH CHECK (public.is_super_admin_aal2())';
  END IF;

  IF to_regclass('public.fee_installments') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "fee_installments_super_admin_all" ON public.fee_installments';
    EXECUTE 'CREATE POLICY "fee_installments_super_admin_all" ON public.fee_installments FOR ALL USING (public.is_super_admin_aal2()) WITH CHECK (public.is_super_admin_aal2())';
  END IF;

  IF to_regclass('public.tuition_expenses') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "tuition_expenses_super_admin_all" ON public.tuition_expenses';
    EXECUTE 'CREATE POLICY "tuition_expenses_super_admin_all" ON public.tuition_expenses FOR ALL USING (public.is_super_admin_aal2()) WITH CHECK (public.is_super_admin_aal2())';
  END IF;

  IF to_regclass('public.timetable_slots') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "timetable_slots_super_admin_all" ON public.timetable_slots';
    EXECUTE 'CREATE POLICY "timetable_slots_super_admin_all" ON public.timetable_slots FOR ALL USING (public.is_super_admin_aal2()) WITH CHECK (public.is_super_admin_aal2())';
  END IF;

  IF to_regclass('public.class_schedule_updates') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "schedule_updates_super_admin_all" ON public.class_schedule_updates';
    EXECUTE 'CREATE POLICY "schedule_updates_super_admin_all" ON public.class_schedule_updates FOR ALL USING (public.is_super_admin_aal2()) WITH CHECK (public.is_super_admin_aal2())';
  END IF;

  IF to_regclass('public.contact_messages') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS contact_messages_admin_select ON public.contact_messages';
    EXECUTE 'CREATE POLICY contact_messages_admin_select ON public.contact_messages FOR SELECT USING (public.is_super_admin_aal2())';
    EXECUTE 'DROP POLICY IF EXISTS contact_messages_admin_update ON public.contact_messages';
    EXECUTE 'CREATE POLICY contact_messages_admin_update ON public.contact_messages FOR UPDATE USING (public.is_super_admin_aal2()) WITH CHECK (public.is_super_admin_aal2())';
    EXECUTE 'DROP POLICY IF EXISTS contact_messages_admin_delete ON public.contact_messages';
    EXECUTE 'CREATE POLICY contact_messages_admin_delete ON public.contact_messages FOR DELETE USING (public.is_super_admin_aal2())';
  END IF;

  IF to_regclass('public.qr_token_uses') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "qr_token_uses_super_admin_all" ON public.qr_token_uses';
    EXECUTE 'CREATE POLICY "qr_token_uses_super_admin_all" ON public.qr_token_uses FOR ALL USING (public.is_super_admin_aal2()) WITH CHECK (public.is_super_admin_aal2())';
  END IF;

  IF to_regclass('public.correction_requests') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "correction_requests_super_admin_all" ON public.correction_requests';
    EXECUTE 'CREATE POLICY "correction_requests_super_admin_all" ON public.correction_requests FOR ALL USING (public.is_super_admin_aal2()) WITH CHECK (public.is_super_admin_aal2())';
  END IF;

  IF to_regclass('public.parent_reset_requests') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "Primary tutor owner reads reset requests" ON public.parent_reset_requests';
    EXECUTE 'CREATE POLICY "Primary tutor owner reads reset requests" ON public.parent_reset_requests FOR SELECT USING (public.is_super_admin_aal2() OR (public.get_my_role() = ''tutor'' AND tuition_id = public.get_my_tuition_id() AND EXISTS (SELECT 1 FROM public.tuitions t WHERE t.id = parent_reset_requests.tuition_id AND t.owner_id = auth.uid())))';
    EXECUTE 'DROP POLICY IF EXISTS "Primary tutor owner updates reset requests" ON public.parent_reset_requests';
    EXECUTE 'CREATE POLICY "Primary tutor owner updates reset requests" ON public.parent_reset_requests FOR UPDATE USING (public.is_super_admin_aal2() OR (public.get_my_role() = ''tutor'' AND tuition_id = public.get_my_tuition_id() AND EXISTS (SELECT 1 FROM public.tuitions t WHERE t.id = parent_reset_requests.tuition_id AND t.owner_id = auth.uid()))) WITH CHECK (public.is_super_admin_aal2() OR (public.get_my_role() = ''tutor'' AND tuition_id = public.get_my_tuition_id() AND EXISTS (SELECT 1 FROM public.tuitions t WHERE t.id = parent_reset_requests.tuition_id AND t.owner_id = auth.uid())))';
  END IF;

  IF to_regclass('public.parent_passkeys') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "Parent reads own passkeys" ON public.parent_passkeys';
    EXECUTE 'CREATE POLICY "Parent reads own passkeys" ON public.parent_passkeys FOR SELECT USING (user_id = auth.uid() OR public.is_super_admin_aal2())';
  END IF;

  IF to_regclass('public.security_audit_logs') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "Super admin reads security audit logs" ON public.security_audit_logs';
    EXECUTE 'CREATE POLICY "Super admin reads security audit logs" ON public.security_audit_logs FOR SELECT USING (public.is_super_admin_aal2())';
  END IF;

  IF to_regclass('public.system_error_alerts') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "Super admin reads system error alerts" ON public.system_error_alerts';
    EXECUTE 'CREATE POLICY "Super admin reads system error alerts" ON public.system_error_alerts FOR SELECT USING (public.is_super_admin_aal2())';
    EXECUTE 'DROP POLICY IF EXISTS "Super admin updates system error alerts" ON public.system_error_alerts';
    EXECUTE 'CREATE POLICY "Super admin updates system error alerts" ON public.system_error_alerts FOR UPDATE USING (public.is_super_admin_aal2()) WITH CHECK (public.is_super_admin_aal2())';
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2. SAFE URL VALIDATOR & DB TRIGGERS AGAINST STORED XSS / SVG PAYLOADS
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_safe_public_url(p_url text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT
    p_url IS NULL
    OR trim(p_url) = ''
    OR (
      left(trim(p_url), 2) <> '//'
      AND left(trim(p_url), 2) <> '/\'
      AND trim(p_url) !~ '^[\s]*(javascript|vbscript|file|blob):'
      AND (
        trim(p_url) ~* '^https?://'
        OR trim(p_url) ~ '^/[a-zA-Z0-9_\-./?=&#%]+$'
        OR trim(p_url) ~* '^data:image/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=\s]+$'
      )
    );
$$;

CREATE OR REPLACE FUNCTION public.trg_validate_safe_urls()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_url text;
  v_elem text;
BEGIN
  IF TG_TABLE_NAME = 'tuitions' THEN
    IF NOT public.is_safe_public_url(NEW.logo_url) THEN
      RAISE EXCEPTION 'Invalid logo URL scheme.';
    END IF;
    IF NOT public.is_safe_public_url(NEW.upi_qr_url) THEN
      RAISE EXCEPTION 'Invalid UPI QR URL scheme.';
    END IF;
  ELSIF TG_TABLE_NAME = 'study_materials' THEN
    IF NOT public.is_safe_public_url(NEW.external_url) THEN
      RAISE EXCEPTION 'Invalid external material URL scheme.';
    END IF;
    IF NEW.file_urls IS NOT NULL THEN
      FOREACH v_url IN ARRAY NEW.file_urls LOOP
        IF NOT public.is_safe_public_url(v_url) THEN
          RAISE EXCEPTION 'Invalid file attachment URL scheme.';
        END IF;
      END LOOP;
    END IF;
  ELSIF TG_TABLE_NAME IN ('fees', 'fee_installments') THEN
    IF NOT public.is_safe_public_url(NEW.payment_proof_url) THEN
      RAISE EXCEPTION 'Invalid payment proof URL scheme.';
    END IF;
  ELSIF TG_TABLE_NAME = 'homework' THEN
    IF NOT public.is_safe_public_url(NEW.attachment_url) THEN
      RAISE EXCEPTION 'Invalid homework attachment URL scheme.';
    END IF;
  ELSIF TG_TABLE_NAME = 'homework_status' THEN
    IF NOT public.is_safe_public_url(NEW.submission_photo_url) THEN
      RAISE EXCEPTION 'Invalid homework submission URL scheme.';
    END IF;
    IF NEW.submission_photo_urls IS NOT NULL AND jsonb_typeof(NEW.submission_photo_urls) = 'array' THEN
      FOR v_elem IN SELECT value FROM jsonb_array_elements_text(NEW.submission_photo_urls) LOOP
        IF NOT public.is_safe_public_url(v_elem) THEN
          RAISE EXCEPTION 'Invalid homework submission attachment URL scheme.';
        END IF;
      END LOOP;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_tuitions_validate_urls ON public.tuitions;
CREATE TRIGGER trg_tuitions_validate_urls
  BEFORE INSERT OR UPDATE ON public.tuitions
  FOR EACH ROW EXECUTE FUNCTION public.trg_validate_safe_urls();

DROP TRIGGER IF EXISTS trg_fees_validate_urls ON public.fees;
CREATE TRIGGER trg_fees_validate_urls
  BEFORE INSERT OR UPDATE ON public.fees
  FOR EACH ROW EXECUTE FUNCTION public.trg_validate_safe_urls();

DROP TRIGGER IF EXISTS trg_homework_validate_urls ON public.homework;
CREATE TRIGGER trg_homework_validate_urls
  BEFORE INSERT OR UPDATE ON public.homework
  FOR EACH ROW EXECUTE FUNCTION public.trg_validate_safe_urls();

DROP TRIGGER IF EXISTS trg_homework_status_validate_urls ON public.homework_status;
CREATE TRIGGER trg_homework_status_validate_urls
  BEFORE INSERT OR UPDATE ON public.homework_status
  FOR EACH ROW EXECUTE FUNCTION public.trg_validate_safe_urls();

DO $$ BEGIN
  IF to_regclass('public.study_materials') IS NOT NULL THEN
    EXECUTE 'DROP TRIGGER IF EXISTS trg_study_materials_validate_urls ON public.study_materials';
    EXECUTE 'CREATE TRIGGER trg_study_materials_validate_urls BEFORE INSERT OR UPDATE ON public.study_materials FOR EACH ROW EXECUTE FUNCTION public.trg_validate_safe_urls()';
  END IF;
  IF to_regclass('public.fee_installments') IS NOT NULL THEN
    EXECUTE 'DROP TRIGGER IF EXISTS trg_fee_installments_validate_urls ON public.fee_installments';
    EXECUTE 'CREATE TRIGGER trg_fee_installments_validate_urls BEFORE INSERT OR UPDATE ON public.fee_installments FOR EACH ROW EXECUTE FUNCTION public.trg_validate_safe_urls()';
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 3. ACTIVE TUTOR ENFORCEMENT, OWNER-ONLY PAYOUT FIELDS & PARENT PHONE LOCK
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "tuitions_tutor_select_own" ON public.tuitions;
CREATE POLICY "tuitions_tutor_select_own" ON public.tuitions
  FOR SELECT USING (
    owner_id = auth.uid()
    OR (
      id = public.get_my_tuition_id()
      AND (
        public.get_my_role() = 'parent'
        OR public.is_active_tutor_member()
      )
    )
  );

DROP POLICY IF EXISTS "profiles_own_select" ON public.profiles;
CREATE POLICY "profiles_own_select" ON public.profiles
  FOR SELECT USING (
    id = auth.uid()
    OR (
      tuition_id = public.get_my_tuition_id()
      AND public.is_active_tutor_member()
    )
  );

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

  IF public.is_super_admin_aal2() THEN
    RETURN NEW;
  END IF;

  -- Preserve billing & suspension system columns from tenant writes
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

  -- Only primary tuition owner can change payout/UPI settlement details
  IF OLD.owner_id IS DISTINCT FROM auth.uid() THEN
    NEW.upi_id := OLD.upi_id;
    NEW.upi_payee_name := OLD.upi_payee_name;
    NEW.upi_qr_url := OLD.upi_qr_url;
    NEW.accepts_upi := OLD.accepts_upi;
    NEW.accepts_cash := OLD.accepts_cash;
  END IF;

  RETURN NEW;
END;
$$;

-- Block parents from updating their own phone to claim another parent's children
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

  IF public.is_super_admin_aal2() THEN
    RETURN NEW;
  END IF;

  IF NEW.id <> auth.uid() THEN
    RAISE EXCEPTION 'Unauthorized profile creation attempt.';
  END IF;

  IF NEW.role = 'super_admin' THEN
    RAISE EXCEPTION 'Forbidden role escalation.';
  END IF;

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

  IF public.is_super_admin_aal2() THEN
    RETURN NEW;
  END IF;

  IF public.is_tuition_owner()
     AND OLD.id <> auth.uid()
     AND OLD.tuition_id = public.get_my_tuition_id()
     AND OLD.role = 'tutor'
     AND OLD.is_staff = true
  THEN
    RETURN NEW;
  END IF;

  IF auth.uid() = OLD.id THEN
    NEW.role := OLD.role;
    NEW.tuition_id := OLD.tuition_id;
    NEW.is_staff := OLD.is_staff;
    NEW.staff_active := OLD.staff_active;
    NEW.staff_title := OLD.staff_title;
    NEW.staff_permissions := OLD.staff_permissions;
    -- Prevent parents from altering phone number directly to hijack unlinked students
    IF OLD.role = 'parent' THEN
      NEW.phone := OLD.phone;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- Restrict phone-based child auto-linking solely to server-trusted writes
CREATE OR REPLACE FUNCTION public.trg_link_students_on_parent_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
BEGIN
  IF v_jwt_role <> 'service_role'
     AND current_user NOT IN ('postgres', 'supabase_admin')
     AND NOT public.is_super_admin_aal2()
  THEN
    RETURN NEW;
  END IF;

  IF NEW.role = 'parent' AND NEW.tuition_id IS NOT NULL AND public.normalize_phone(NEW.phone) <> '' THEN
    UPDATE public.students
    SET parent_id = NEW.id
    WHERE tuition_id = NEW.tuition_id
      AND parent_id IS NULL
      AND public.normalize_phone(parent_phone) = public.normalize_phone(NEW.phone);
  END IF;
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. RPC AUTHORIZATION FIXES & REVOKE ABUSABLE PUBLIC POSTGREST RPCs
-- ----------------------------------------------------------------------------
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
  IF v_uid IS NULL OR NOT public.has_staff_permission('students_edit') OR public.get_my_tuition_id() IS DISTINCT FROM p_tuition_id THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Only an authorized class tutor with student management permission can remove a student.');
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

REVOKE ALL ON FUNCTION public.tutor_remove_student_from_class(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tutor_remove_student_from_class(uuid, uuid) TO authenticated;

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
  IF v_uid IS NULL
     OR (NOT public.is_tuition_owner() AND NOT public.has_staff_permission('students_edit'))
     OR public.get_my_tuition_id() IS DISTINCT FROM p_tuition_id
  THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Only an authorized class tutor with student management permission can remove a parent.');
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

REVOKE ALL ON FUNCTION public.tutor_remove_parent_from_class(uuid, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tutor_remove_parent_from_class(uuid, uuid, boolean) TO authenticated;

-- Fix permission key check (`students_edit` instead of `students`)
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

  v_allowed := public.has_staff_permission('students_edit') OR public.is_tuition_owner();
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

REVOKE ALL ON FUNCTION public.tutor_remove_students_batch(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tutor_remove_students_batch(uuid, uuid[]) TO authenticated;

-- Revoke direct PostgREST access from server-side / legacy RPCs (Next.js server calls via service_role)
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'submit_student_quiz_attempt') THEN
    REVOKE ALL ON FUNCTION public.submit_student_quiz_attempt(uuid, uuid, uuid, int, int) FROM PUBLIC, anon, authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'verify_student_portal_login') THEN
    REVOKE ALL ON FUNCTION public.verify_student_portal_login(text, text) FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.verify_student_portal_login(text, text) TO service_role;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'get_student_portal_bundle') THEN
    REVOKE ALL ON FUNCTION public.get_student_portal_bundle(uuid, uuid) FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.get_student_portal_bundle(uuid, uuid) TO service_role;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'start_student_quiz_attempt') THEN
    REVOKE ALL ON FUNCTION public.start_student_quiz_attempt(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.start_student_quiz_attempt(uuid, uuid, uuid) TO service_role;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'save_student_quiz_answer') THEN
    REVOKE ALL ON FUNCTION public.save_student_quiz_answer(uuid, uuid, uuid, int, int) FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.save_student_quiz_answer(uuid, uuid, uuid, int, int) TO service_role;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'finish_student_quiz_attempt') THEN
    REVOKE ALL ON FUNCTION public.finish_student_quiz_attempt(uuid, uuid, uuid, text) FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.finish_student_quiz_attempt(uuid, uuid, uuid, text) TO service_role;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'lookup_reset_account_by_phone') THEN
    REVOKE ALL ON FUNCTION public.lookup_reset_account_by_phone(text, text) FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.lookup_reset_account_by_phone(text, text) TO service_role;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'link_parent_to_student_by_code') THEN
    REVOKE ALL ON FUNCTION public.link_parent_to_student_by_code(text, text) FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.link_parent_to_student_by_code(text, text) TO service_role;
  END IF;
END $$;

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'submit_student_homework'
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 5. PARENT TRIGGER BUGFIXES, ACTIVE TUITION CHECKS & ANTI-CORRUPTION LOCKS
-- ----------------------------------------------------------------------------

-- Fix Migration 015 trigger (`fee_installments` uses amount_due/amount_paid, NOT `amount`)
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

  IF public.is_super_admin_aal2() THEN
    RETURN NEW;
  END IF;

  IF public.get_my_role() = 'parent' THEN
    NEW.id := OLD.id;
    NEW.tuition_id := OLD.tuition_id;
    NEW.plan_id := OLD.plan_id;
    NEW.student_id := OLD.student_id;
    NEW.installment_no := OLD.installment_no;
    NEW.title := OLD.title;
    NEW.due_date := OLD.due_date;
    NEW.amount_due := OLD.amount_due;
    NEW.amount_paid := OLD.amount_paid;
    NEW.paid_at := OLD.paid_at;
    NEW.receipt_number := OLD.receipt_number;
    NEW.created_at := OLD.created_at;
    NEW.status := 'verification_pending'::public.fee_status_enum;
  END IF;

  RETURN NEW;
END;
$$;

-- Harden homework_status parent trigger on INSERT & UPDATE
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

  IF public.is_super_admin_aal2() THEN
    RETURN NEW;
  END IF;

  IF public.get_my_role() = 'parent' THEN
    IF TG_OP = 'UPDATE' THEN
      NEW.tuition_id := OLD.tuition_id;
      NEW.homework_id := OLD.homework_id;
      NEW.student_id := OLD.student_id;
      NEW.tutor_feedback := OLD.tutor_feedback;
      NEW.star_awarded := OLD.star_awarded;
      NEW.stars_awarded := OLD.stars_awarded;
      IF NEW.status IN ('checked'::public.homework_status_enum, 'needs_revision'::public.homework_status_enum) THEN
        NEW.status := 'submitted'::public.homework_status_enum;
      END IF;
    ELSE
      NEW.status := 'submitted'::public.homework_status_enum;
      NEW.tutor_feedback := '';
      NEW.star_awarded := false;
      NEW.stars_awarded := 0;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- Lock portal_messages columns on parent UPDATE (parents may only toggle is_read_by_parent)
DO $$ BEGIN
  IF to_regclass('public.portal_messages') IS NOT NULL THEN
    EXECUTE $fn$
      CREATE OR REPLACE FUNCTION public.trg_guard_portal_messages_parent_update()
      RETURNS trigger
      LANGUAGE plpgsql
      SECURITY DEFINER
      SET search_path = public
      AS $inner$
      DECLARE
        v_jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
      BEGIN
        IF v_jwt_role = 'service_role' OR current_user IN ('postgres', 'supabase_admin') OR public.is_super_admin_aal2() THEN
          RETURN NEW;
        END IF;

        IF public.get_my_role() = 'parent' THEN
          NEW.id := OLD.id;
          NEW.tuition_id := OLD.tuition_id;
          NEW.parent_id := OLD.parent_id;
          NEW.student_id := OLD.student_id;
          NEW.sender_id := OLD.sender_id;
          NEW.sender_role := OLD.sender_role;
          NEW.sender_name := OLD.sender_name;
          NEW.title := OLD.title;
          NEW.body := OLD.body;
          NEW.is_important := OLD.is_important;
          NEW.is_read_by_tutor := OLD.is_read_by_tutor;
          NEW.created_at := OLD.created_at;
        END IF;
        RETURN NEW;
      END;
      $inner$;
    $fn$;
    EXECUTE 'DROP TRIGGER IF EXISTS on_portal_messages_guard_parent_update ON public.portal_messages';
    EXECUTE 'CREATE TRIGGER on_portal_messages_guard_parent_update BEFORE UPDATE ON public.portal_messages FOR EACH ROW EXECUTE FUNCTION public.trg_guard_portal_messages_parent_update()';
  END IF;
END $$;

-- Require active tuition on parent write policies
DROP POLICY IF EXISTS "fees_parent_report_payment" ON public.fees;
CREATE POLICY "fees_parent_report_payment" ON public.fees
  FOR UPDATE USING (
    public.get_my_role() = 'parent'
    AND tuition_id = public.get_my_tuition_id()
    AND status IN ('unpaid', 'partial', 'verification_pending')
    AND EXISTS (SELECT 1 FROM public.tuitions t WHERE t.id = fees.tuition_id AND t.is_active = true)
    AND EXISTS (SELECT 1 FROM public.students s WHERE s.id = fees.student_id AND s.parent_id = auth.uid())
  )
  WITH CHECK (
    public.get_my_role() = 'parent'
    AND tuition_id = public.get_my_tuition_id()
    AND status = 'verification_pending'
    AND EXISTS (SELECT 1 FROM public.tuitions t WHERE t.id = fees.tuition_id AND t.is_active = true)
    AND EXISTS (SELECT 1 FROM public.students s WHERE s.id = fees.student_id AND s.parent_id = auth.uid())
  );

DO $$ BEGIN
  IF to_regclass('public.fee_installments') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "fee_installments_parent_report_payment" ON public.fee_installments';
    EXECUTE 'CREATE POLICY "fee_installments_parent_report_payment" ON public.fee_installments FOR UPDATE USING (public.get_my_role() = ''parent'' AND tuition_id = public.get_my_tuition_id() AND status IN (''unpaid'', ''partial'', ''verification_pending'') AND EXISTS (SELECT 1 FROM public.tuitions t WHERE t.id = fee_installments.tuition_id AND t.is_active = true) AND EXISTS (SELECT 1 FROM public.students s WHERE s.id = fee_installments.student_id AND s.parent_id = auth.uid())) WITH CHECK (public.get_my_role() = ''parent'' AND tuition_id = public.get_my_tuition_id() AND status = ''verification_pending'' AND EXISTS (SELECT 1 FROM public.tuitions t WHERE t.id = fee_installments.tuition_id AND t.is_active = true) AND EXISTS (SELECT 1 FROM public.students s WHERE s.id = fee_installments.student_id AND s.parent_id = auth.uid()))';
  END IF;
END $$;

DROP POLICY IF EXISTS "homework_status_parent_insert_own" ON public.homework_status;
CREATE POLICY "homework_status_parent_insert_own" ON public.homework_status
  FOR INSERT WITH CHECK (
    public.get_my_role() = 'parent'
    AND tuition_id = public.get_my_tuition_id()
    AND EXISTS (SELECT 1 FROM public.tuitions t WHERE t.id = homework_status.tuition_id AND t.is_active = true)
    AND EXISTS (SELECT 1 FROM public.students s WHERE s.id = homework_status.student_id AND s.parent_id = auth.uid())
  );

DROP POLICY IF EXISTS "homework_status_parent_update_own" ON public.homework_status;
CREATE POLICY "homework_status_parent_update_own" ON public.homework_status
  FOR UPDATE USING (
    public.get_my_role() = 'parent'
    AND tuition_id = public.get_my_tuition_id()
    AND EXISTS (SELECT 1 FROM public.tuitions t WHERE t.id = homework_status.tuition_id AND t.is_active = true)
    AND EXISTS (SELECT 1 FROM public.students s WHERE s.id = homework_status.student_id AND s.parent_id = auth.uid())
  )
  WITH CHECK (
    public.get_my_role() = 'parent'
    AND tuition_id = public.get_my_tuition_id()
    AND EXISTS (SELECT 1 FROM public.tuitions t WHERE t.id = homework_status.tuition_id AND t.is_active = true)
    AND EXISTS (SELECT 1 FROM public.students s WHERE s.id = homework_status.student_id AND s.parent_id = auth.uid())
  );

DO $$ BEGIN
  IF to_regclass('public.portal_messages') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "portal_messages_parent_insert_own" ON public.portal_messages';
    EXECUTE 'CREATE POLICY "portal_messages_parent_insert_own" ON public.portal_messages FOR INSERT WITH CHECK (public.get_my_role() = ''parent'' AND tuition_id = public.get_my_tuition_id() AND parent_id = auth.uid() AND sender_id = auth.uid() AND sender_role = ''parent'' AND EXISTS (SELECT 1 FROM public.tuitions t WHERE t.id = portal_messages.tuition_id AND t.is_active = true))';
    EXECUTE 'DROP POLICY IF EXISTS "portal_messages_parent_update_own" ON public.portal_messages';
    EXECUTE 'CREATE POLICY "portal_messages_parent_update_own" ON public.portal_messages FOR UPDATE USING (public.get_my_role() = ''parent'' AND tuition_id = public.get_my_tuition_id() AND parent_id = auth.uid() AND EXISTS (SELECT 1 FROM public.tuitions t WHERE t.id = portal_messages.tuition_id AND t.is_active = true)) WITH CHECK (public.get_my_role() = ''parent'' AND tuition_id = public.get_my_tuition_id() AND parent_id = auth.uid() AND EXISTS (SELECT 1 FROM public.tuitions t WHERE t.id = portal_messages.tuition_id AND t.is_active = true))';
  END IF;
END $$;

-- Lock `inquiries` and `contact_messages` initial status on public insert
DROP POLICY IF EXISTS "inquiries_public_insert" ON public.inquiries;
CREATE POLICY "inquiries_public_insert" ON public.inquiries
  FOR INSERT WITH CHECK (
    status = 'new'::public.inquiry_status_enum
    AND EXISTS (SELECT 1 FROM public.tuitions t WHERE t.id = inquiries.tuition_id AND t.is_active = true)
  );

DO $$ BEGIN
  IF to_regclass('public.contact_messages') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS contact_messages_public_insert ON public.contact_messages';
    EXECUTE 'CREATE POLICY contact_messages_public_insert ON public.contact_messages FOR INSERT WITH CHECK (status = ''new'' AND email_delivered = false AND char_length(trim(name)) > 0 AND char_length(trim(email)) > 0 AND char_length(trim(message)) >= 8)';
  END IF;
END $$;

-- Harden fees / fee_installments anti-corruption guard (enforce non-negative & lock paid rows)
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
    IF coalesce(NEW.amount_paid, 0) < 0 OR coalesce(NEW.amount_due, 0) < 0 THEN
      RAISE EXCEPTION 'Fee amounts cannot be negative.';
    END IF;
    IF OLD.status::text = 'paid' THEN
      RAISE EXCEPTION 'Settled fee records are locked once paid. Request Super Admin correction approval.';
    END IF;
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

-- Prevent changing test max_marks after test_scores already exist
CREATE OR REPLACE FUNCTION public.guard_tests_max_marks_anti_corruption()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_privileged_admin_mutation() THEN
    RETURN NEW;
  END IF;

  IF NEW.max_marks IS DISTINCT FROM OLD.max_marks AND EXISTS (
    SELECT 1 FROM public.test_scores ts WHERE ts.test_id = OLD.id
  ) THEN
    RAISE EXCEPTION 'Cannot change test max_marks after student marks have been recorded.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_tests_max_marks_anti_corruption ON public.tests;
CREATE TRIGGER trg_guard_tests_max_marks_anti_corruption
  BEFORE UPDATE ON public.tests
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_tests_max_marks_anti_corruption();

-- ----------------------------------------------------------------------------
-- 6. STORAGE POLICY HARDENING, STAFF INVITE EXPIRY & SECRET COLUMN REVOKE
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "tuition_assets_tutor_write" ON storage.objects;
CREATE POLICY "tuition_assets_tutor_write" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'tuition-assets'
    AND auth.role() = 'authenticated'
    AND (public.is_tuition_owner() OR public.has_staff_permission('settings'))
    AND (storage.foldername(name))[1] = public.get_my_tuition_id()::text
  );

DROP POLICY IF EXISTS "tuition_assets_tutor_update" ON storage.objects;
CREATE POLICY "tuition_assets_tutor_update" ON storage.objects
  FOR UPDATE USING (
    bucket_id = 'tuition-assets'
    AND auth.role() = 'authenticated'
    AND (public.is_tuition_owner() OR public.has_staff_permission('settings'))
    AND (storage.foldername(name))[1] = public.get_my_tuition_id()::text
  );

DROP POLICY IF EXISTS "tuition_assets_tutor_delete" ON storage.objects;
CREATE POLICY "tuition_assets_tutor_delete" ON storage.objects
  FOR DELETE USING (
    bucket_id = 'tuition-assets'
    AND auth.role() = 'authenticated'
    AND (public.is_tuition_owner() OR public.has_staff_permission('settings'))
    AND (storage.foldername(name))[1] = public.get_my_tuition_id()::text
  );

DROP POLICY IF EXISTS "homework_media_upload_scoped" ON storage.objects;
CREATE POLICY "homework_media_upload_scoped" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'homework-media'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = public.get_my_tuition_id()::text
    AND (
      public.get_my_role() <> 'tutor'
      OR public.is_active_tutor_member()
    )
  );

DO $$ BEGIN
  IF to_regclass('public.staff_invites') IS NOT NULL THEN
    ALTER TABLE public.staff_invites
      ADD COLUMN IF NOT EXISTS expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days');
    UPDATE public.staff_invites
      SET expires_at = created_at + interval '7 days'
      WHERE expires_at IS NULL;
  END IF;
END $$;

-- Never expose salted student PIN hashes or encrypted PIN blobs over browser PostgREST
REVOKE SELECT (student_pin_hash, student_pin_encrypted) ON public.students FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
