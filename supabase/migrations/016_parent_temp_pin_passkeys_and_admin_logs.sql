-- ============================================================================
-- Migration 016: Parent 24h Temporary Passcode, Fingerprint Passkeys,
-- Parent Reset Requests, and Admin-Only Security & Login Audit Logs
-- ============================================================================

-- 1. Track 24-hour temporary passcode requirement on profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS must_change_passcode boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS temp_passcode_expires_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS passcode_changed_at timestamptz NULL;

-- Prevent clients from clearing must_change_passcode or forging expiry directly
CREATE OR REPLACE FUNCTION public.trg_guard_profiles_passcode_meta()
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

  NEW.must_change_passcode := OLD.must_change_passcode;
  NEW.temp_passcode_expires_at := OLD.temp_passcode_expires_at;
  NEW.passcode_changed_at := OLD.passcode_changed_at;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_profiles_guard_passcode_meta ON public.profiles;
CREATE TRIGGER on_profiles_guard_passcode_meta
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_guard_profiles_passcode_meta();

-- 2. Parent Passcode Reset Requests (notifies Primary Tutor Owner)
CREATE TABLE IF NOT EXISTS public.parent_reset_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tuition_id uuid NOT NULL REFERENCES public.tuitions(id) ON DELETE CASCADE,
  parent_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  parent_name text NOT NULL DEFAULT '',
  parent_phone text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'resolved', 'dismissed')),
  resolved_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolved_at timestamptz NULL,
  requested_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_parent_reset_requests_tuition_status
  ON public.parent_reset_requests (tuition_id, status, requested_at DESC);

ALTER TABLE public.parent_reset_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Primary tutor owner reads reset requests" ON public.parent_reset_requests;
CREATE POLICY "Primary tutor owner reads reset requests"
  ON public.parent_reset_requests
  FOR SELECT
  USING (
    public.get_my_role() = 'super_admin'
    OR (
      public.get_my_role() = 'tutor'
      AND tuition_id = public.get_my_tuition_id()
      AND EXISTS (
        SELECT 1 FROM public.tuitions t
        WHERE t.id = parent_reset_requests.tuition_id
          AND t.owner_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "Primary tutor owner updates reset requests" ON public.parent_reset_requests;
CREATE POLICY "Primary tutor owner updates reset requests"
  ON public.parent_reset_requests
  FOR UPDATE
  USING (
    public.get_my_role() = 'super_admin'
    OR (
      public.get_my_role() = 'tutor'
      AND tuition_id = public.get_my_tuition_id()
      AND EXISTS (
        SELECT 1 FROM public.tuitions t
        WHERE t.id = parent_reset_requests.tuition_id
          AND t.owner_id = auth.uid()
      )
    )
  )
  WITH CHECK (
    public.get_my_role() = 'super_admin'
    OR (
      public.get_my_role() = 'tutor'
      AND tuition_id = public.get_my_tuition_id()
      AND EXISTS (
        SELECT 1 FROM public.tuitions t
        WHERE t.id = parent_reset_requests.tuition_id
          AND t.owner_id = auth.uid()
      )
    )
  );

-- 3. Hardware-bound WebAuthn Fingerprint / Face ID Passkeys for Parents
CREATE TABLE IF NOT EXISTS public.parent_passkeys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  credential_id text NOT NULL UNIQUE,
  public_key_spki text NOT NULL,
  counter bigint NOT NULL DEFAULT 0,
  device_label text NOT NULL DEFAULT 'Phone Biometric',
  transports text[] NOT NULL DEFAULT '{}'::text[],
  last_used_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_parent_passkeys_user_id
  ON public.parent_passkeys (user_id, created_at DESC);

ALTER TABLE public.parent_passkeys ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Parent reads own passkeys" ON public.parent_passkeys;
CREATE POLICY "Parent reads own passkeys"
  ON public.parent_passkeys
  FOR SELECT
  USING (user_id = auth.uid() OR public.get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "Parent deletes own passkeys" ON public.parent_passkeys;
CREATE POLICY "Parent deletes own passkeys"
  ON public.parent_passkeys
  FOR DELETE
  USING (user_id = auth.uid());

-- 4. Admin-ONLY Security & Login Audit Logs (never exposed to tutors/parents/students)
CREATE TABLE IF NOT EXISTS public.security_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type text NOT NULL,
  severity text NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'alert')),
  actor_role text NOT NULL DEFAULT 'unknown',
  actor_id uuid NULL,
  actor_name text NOT NULL DEFAULT '',
  actor_identifier text NOT NULL DEFAULT '',
  tuition_id uuid NULL REFERENCES public.tuitions(id) ON DELETE SET NULL,
  tuition_name text NOT NULL DEFAULT '',
  portal text NOT NULL DEFAULT '',
  details text NOT NULL DEFAULT '',
  ip_address text NOT NULL DEFAULT '',
  user_agent text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_security_audit_logs_created_at
  ON public.security_audit_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_security_audit_logs_event_created
  ON public.security_audit_logs (event_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_security_audit_logs_tuition_created
  ON public.security_audit_logs (tuition_id, created_at DESC);

ALTER TABLE public.security_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Super admin reads security audit logs" ON public.security_audit_logs;
CREATE POLICY "Super admin reads security audit logs"
  ON public.security_audit_logs
  FOR SELECT
  USING (public.get_my_role() = 'super_admin');
