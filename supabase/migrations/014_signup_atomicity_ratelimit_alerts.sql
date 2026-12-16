-- ============================================================================
-- BATCHFLOW — Concurrency Atomicity, Distributed Rate Limiting & Error Alerts
-- Migration: 014_signup_atomicity_ratelimit_alerts.sql
-- Safe & idempotent: safe to re-run on live Supabase SQL Editor.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. DISTRIBUTED SLIDING-WINDOW RATE LIMITER
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rate_limits (
  bucket_key text PRIMARY KEY,
  window_started_at timestamptz NOT NULL DEFAULT now(),
  request_count integer NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_window_started_at
  ON public.rate_limits (window_started_at);

ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;

-- Locked down to server service_role / SECURITY DEFINER RPC only
REVOKE ALL ON public.rate_limits FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.check_rate_limit(
  p_bucket_key text,
  p_max_requests integer,
  p_window_seconds integer
)
RETURNS TABLE(
  allowed boolean,
  remaining integer,
  retry_after_seconds integer,
  current_count integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamptz := now();
  v_window interval := make_interval(secs => GREATEST(1, p_window_seconds));
  v_count integer;
  v_started timestamptz;
BEGIN
  INSERT INTO public.rate_limits (bucket_key, window_started_at, request_count)
  VALUES (p_bucket_key, v_now, 1)
  ON CONFLICT (bucket_key) DO UPDATE
  SET
    window_started_at = CASE
      WHEN public.rate_limits.window_started_at + v_window <= v_now THEN v_now
      ELSE public.rate_limits.window_started_at
    END,
    request_count = CASE
      WHEN public.rate_limits.window_started_at + v_window <= v_now THEN 1
      ELSE public.rate_limits.request_count + 1
    END
  RETURNING public.rate_limits.request_count, public.rate_limits.window_started_at
  INTO v_count, v_started;

  -- Occasional stale bucket sweep (~1% of calls) so table size stays tiny
  IF random() < 0.01 THEN
    DELETE FROM public.rate_limits
    WHERE window_started_at < v_now - interval '2 hours';
  END IF;

  RETURN QUERY
  SELECT
    (v_count <= p_max_requests) AS allowed,
    GREATEST(0, p_max_requests - v_count) AS remaining,
    CASE
      WHEN v_count <= p_max_requests THEN 0
      ELSE GREATEST(1, CEIL(EXTRACT(EPOCH FROM ((v_started + v_window) - v_now)))::integer)
    END AS retry_after_seconds,
    v_count AS current_count;
END;
$$;

REVOKE ALL ON FUNCTION public.check_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_rate_limit(text, integer, integer) TO service_role;

-- ----------------------------------------------------------------------------
-- 2. REAL-TIME SYSTEM BREAKAGE & INCIDENT ALERTS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.system_error_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fingerprint text NOT NULL UNIQUE,
  severity text NOT NULL DEFAULT 'critical' CHECK (severity IN ('warning', 'error', 'critical')),
  source text NOT NULL DEFAULT 'api_route',
  route text DEFAULT '',
  message text NOT NULL,
  stack text DEFAULT '',
  context jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurrences integer NOT NULL DEFAULT 1,
  resolved boolean NOT NULL DEFAULT false,
  resolved_at timestamptz,
  last_notified_at timestamptz,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_system_error_alerts_open_last_seen
  ON public.system_error_alerts (resolved, last_seen_at DESC);

ALTER TABLE public.system_error_alerts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Super admin reads system error alerts" ON public.system_error_alerts;
CREATE POLICY "Super admin reads system error alerts"
  ON public.system_error_alerts
  FOR SELECT
  USING (public.get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "Super admin updates system error alerts" ON public.system_error_alerts;
CREATE POLICY "Super admin updates system error alerts"
  ON public.system_error_alerts
  FOR UPDATE
  USING (public.get_my_role() = 'super_admin')
  WITH CHECK (public.get_my_role() = 'super_admin');

CREATE OR REPLACE FUNCTION public.record_system_error_alert(
  p_fingerprint text,
  p_severity text,
  p_source text,
  p_route text,
  p_message text,
  p_stack text DEFAULT '',
  p_context jsonb DEFAULT '{}'::jsonb,
  p_cooldown_seconds integer DEFAULT 300
)
RETURNS TABLE(
  alert_id uuid,
  should_notify boolean,
  total_occurrences integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamptz := now();
  v_cooldown interval := make_interval(secs => GREATEST(10, p_cooldown_seconds));
  v_id uuid;
  v_prev_notified timestamptz;
  v_occ integer;
  v_notify boolean := false;
  v_clean_sev text := CASE
    WHEN p_severity IN ('warning', 'error', 'critical') THEN p_severity
    ELSE 'critical'
  END;
BEGIN
  SELECT id, last_notified_at
  INTO v_id, v_prev_notified
  FROM public.system_error_alerts
  WHERE fingerprint = p_fingerprint
  FOR UPDATE;

  IF v_id IS NULL THEN
    v_notify := true;
    INSERT INTO public.system_error_alerts (
      fingerprint, severity, source, route, message, stack, context,
      occurrences, resolved, resolved_at, last_notified_at, last_seen_at
    )
    VALUES (
      p_fingerprint, v_clean_sev, COALESCE(p_source, 'api_route'), COALESCE(p_route, ''),
      LEFT(COALESCE(p_message, 'Unknown error'), 2000),
      LEFT(COALESCE(p_stack, ''), 6000),
      COALESCE(p_context, '{}'::jsonb),
      1, false, NULL, v_now, v_now
    )
    RETURNING id, occurrences INTO v_id, v_occ;
  ELSE
    v_notify := (v_prev_notified IS NULL OR (v_prev_notified + v_cooldown <= v_now));
    UPDATE public.system_error_alerts
    SET
      severity = CASE WHEN v_clean_sev = 'critical' THEN 'critical' ELSE public.system_error_alerts.severity END,
      source = COALESCE(p_source, public.system_error_alerts.source),
      route = COALESCE(p_route, public.system_error_alerts.route),
      message = LEFT(COALESCE(p_message, public.system_error_alerts.message), 2000),
      stack = CASE WHEN COALESCE(p_stack, '') <> '' THEN LEFT(p_stack, 6000) ELSE public.system_error_alerts.stack END,
      context = COALESCE(p_context, public.system_error_alerts.context),
      occurrences = public.system_error_alerts.occurrences + 1,
      resolved = false,
      resolved_at = NULL,
      last_seen_at = v_now,
      last_notified_at = CASE WHEN v_notify THEN v_now ELSE public.system_error_alerts.last_notified_at END
    WHERE id = v_id
    RETURNING occurrences INTO v_occ;
  END IF;

  RETURN QUERY SELECT v_id, v_notify, v_occ;
END;
$$;

REVOKE ALL ON FUNCTION public.record_system_error_alert(text, text, text, text, text, text, jsonb, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_system_error_alert(text, text, text, text, text, text, jsonb, integer) TO service_role;

-- ----------------------------------------------------------------------------
-- 3. ATOMIC IDEMPOTENT TUTOR WORKSPACE PROVISIONING RPC
--    Inserts tuitions + profiles in one transaction and retries invite_code collisions.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.provision_tutor_workspace_atomic(
  p_user_id uuid,
  p_owner_name text,
  p_email text,
  p_phone text,
  p_class_name text,
  p_slug text,
  p_invite_code text,
  p_category text DEFAULT 'school_tuition',
  p_levels_offered text[] DEFAULT ARRAY['General Batch'],
  p_sessions_offered text[] DEFAULT ARRAY['Morning', 'Evening'],
  p_subjects text[] DEFAULT ARRAY['Mathematics', 'Science', 'English'],
  p_accepts_cash boolean DEFAULT true,
  p_accepts_upi boolean DEFAULT true,
  p_upi_id text DEFAULT '',
  p_upi_qr_url text DEFAULT '',
  p_upi_payee_name text DEFAULT '',
  p_tagline text DEFAULT '',
  p_address text DEFAULT '',
  p_timings_text text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_existing_tuition_id uuid;
  v_tuition_id uuid;
  v_clean_slug text;
  v_invite text;
  v_prefix text;
  v_constraint text;
  v_now timestamptz := now();
  v_attempt integer := 0;
BEGIN
  -- When invoked by an authenticated browser client, enforce caller owns p_user_id.
  -- Server admin (service_role) runs with auth.uid() IS NULL and passes verified p_user_id.
  IF v_caller IS NOT NULL AND v_caller <> p_user_id THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Unauthorized user context.');
  END IF;

  -- Idempotency: if profile already belongs to a tuition, return existing workspace cleanly
  SELECT tuition_id INTO v_existing_tuition_id
  FROM public.profiles
  WHERE id = p_user_id;

  IF v_existing_tuition_id IS NOT NULL THEN
    RETURN jsonb_build_object(
      'ok', true,
      'already_provisioned', true,
      'tuition_id', v_existing_tuition_id
    );
  END IF;

  v_clean_slug := LOWER(REGEXP_REPLACE(TRIM(COALESCE(p_slug, '')), '[^a-z0-9-]+', '-', 'g'));
  v_clean_slug := TRIM(BOTH '-' FROM v_clean_slug);
  IF v_clean_slug = '' THEN
    v_clean_slug := 'class-' || SUBSTR(REPLACE(gen_random_uuid()::text, '-', ''), 1, 8);
  END IF;

  v_prefix := UPPER(LEFT(REGEXP_REPLACE(COALESCE(p_class_name, ''), '[^a-zA-Z0-9]', '', 'g'), 6));
  IF v_prefix = '' THEN
    v_prefix := 'CLASS';
  END IF;

  v_invite := UPPER(NULLIF(TRIM(COALESCE(p_invite_code, '')), ''));
  IF v_invite IS NULL THEN
    v_invite := v_prefix || UPPER(SUBSTR(REPLACE(gen_random_uuid()::text, '-', ''), 1, 6));
  END IF;

  WHILE v_attempt < 8 LOOP
    v_attempt := v_attempt + 1;
    v_tuition_id := gen_random_uuid();
    BEGIN
      INSERT INTO public.tuitions (
        id, name, slug, owner_id, category, tagline, address, phone,
        logo_url, upi_id, upi_qr_url, upi_payee_name, accepts_cash, accepts_upi,
        levels_offered, sessions_offered, subjects, timings_text, invite_code,
        plan_tier, max_students, whatsapp_mode, is_active, created_at
      )
      VALUES (
        v_tuition_id,
        TRIM(p_class_name),
        v_clean_slug,
        p_user_id,
        COALESCE(NULLIF(TRIM(p_category), ''), 'school_tuition'),
        COALESCE(NULLIF(TRIM(p_tagline), ''), 'Quality mentorship at ' || TRIM(p_class_name)),
        COALESCE(TRIM(p_address), ''),
        TRIM(p_phone),
        '',
        COALESCE(TRIM(p_upi_id), ''),
        COALESCE(TRIM(p_upi_qr_url), ''),
        COALESCE(NULLIF(TRIM(p_upi_payee_name), ''), TRIM(p_class_name)),
        COALESCE(p_accepts_cash, true),
        COALESCE(p_accepts_upi, true),
        CASE WHEN COALESCE(array_length(p_levels_offered, 1), 0) > 0 THEN p_levels_offered ELSE ARRAY['General Batch'] END,
        CASE WHEN COALESCE(array_length(p_sessions_offered, 1), 0) > 0 THEN p_sessions_offered ELSE ARRAY['Morning', 'Evening'] END,
        CASE WHEN COALESCE(array_length(p_subjects, 1), 0) > 0 THEN p_subjects ELSE ARRAY['Mathematics', 'Science', 'English'] END,
        COALESCE(NULLIF(TRIM(p_timings_text), ''), array_to_string(p_sessions_offered, ' & ') || ' Batches'),
        v_invite,
        'free'::public.plan_tier_enum,
        20,
        'free_wame',
        true,
        v_now
      );

      INSERT INTO public.profiles (
        id, tuition_id, role, full_name, phone, email, avatar_url, created_at
      )
      VALUES (
        p_user_id,
        v_tuition_id,
        'tutor'::public.user_role_enum,
        TRIM(p_owner_name),
        TRIM(p_phone),
        LOWER(TRIM(p_email)),
        '',
        v_now
      )
      ON CONFLICT (id) DO UPDATE
      SET
        tuition_id = EXCLUDED.tuition_id,
        role = 'tutor'::public.user_role_enum,
        full_name = EXCLUDED.full_name,
        phone = EXCLUDED.phone,
        email = EXCLUDED.email;

      RETURN jsonb_build_object(
        'ok', true,
        'already_provisioned', false,
        'tuition_id', v_tuition_id,
        'slug', v_clean_slug,
        'invite_code', v_invite
      );
    EXCEPTION
      WHEN unique_violation THEN
        GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
        IF v_constraint ILIKE '%slug%' THEN
          RETURN jsonb_build_object(
            'ok', false,
            'code', 'SLUG_TAKEN',
            'error', 'This class website URL is already taken. Please choose another.'
          );
        ELSIF v_constraint ILIKE '%invite_code%' THEN
          -- Regenerate random invite code and retry inside Postgres
          v_invite := v_prefix || UPPER(SUBSTR(REPLACE(gen_random_uuid()::text, '-', ''), 1, 6));
        ELSE
          RAISE;
        END IF;
    END;
  END LOOP;

  RETURN jsonb_build_object(
    'ok', false,
    'code', 'INVITE_CONFLICT',
    'error', 'High traffic while generating class invite code. Please retry.'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.provision_tutor_workspace_atomic(uuid, text, text, text, text, text, text, text, text[], text[], text[], boolean, boolean, text, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.provision_tutor_workspace_atomic(uuid, text, text, text, text, text, text, text, text[], text[], text[], boolean, boolean, text, text, text, text, text, text) TO authenticated, service_role;
