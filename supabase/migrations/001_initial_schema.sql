-- ============================================================================
-- CLASSORA — Multi-Tenant Tuition & Coaching Management SaaS
-- Migration: 001_initial_schema.sql
-- Production Schema, Functions, Triggers, Strict RLS & Storage Policies
-- IMPORTANT: Zero pre-inserted user or tuition accounts. Production DB starts
-- 100% clean so the owner can register their own first tuition workspace.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. ENUMS (Idempotent)
-- ----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE public.plan_tier_enum AS ENUM ('free', 'pro', 'center');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.user_role_enum AS ENUM ('super_admin', 'tutor', 'parent');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.payment_pref_enum AS ENUM ('upi', 'cash', 'any');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.attendance_status_enum AS ENUM ('present', 'absent', 'late');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.homework_target_enum AS ENUM ('level', 'specific_students');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.homework_status_enum AS ENUM ('pending', 'submitted', 'checked');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.fee_status_enum AS ENUM ('unpaid', 'verification_pending', 'partial', 'paid');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.payment_mode_enum AS ENUM ('upi', 'cash');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.inquiry_status_enum AS ENUM ('new', 'contacted', 'enrolled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ----------------------------------------------------------------------------
-- 2. CORE MULTI-TENANT TABLES
-- ----------------------------------------------------------------------------

-- 2.1 Tuitions (Tenants)
CREATE TABLE IF NOT EXISTS public.tuitions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text UNIQUE NOT NULL,
  owner_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  category text NOT NULL DEFAULT 'school_tuition',
  tagline text DEFAULT '',
  address text DEFAULT '',
  phone text DEFAULT '',
  logo_url text DEFAULT '',
  upi_id text DEFAULT '',
  upi_qr_url text DEFAULT '',
  upi_payee_name text DEFAULT '',
  accepts_cash boolean NOT NULL DEFAULT true,
  accepts_upi boolean NOT NULL DEFAULT true,
  levels_offered text[] NOT NULL DEFAULT ARRAY['KG','1st Std','2nd Std','3rd Std','4th Std','5th Std','6th Std','7th Std','8th Std','9th Std','10th Std']::text[],
  sessions_offered text[] NOT NULL DEFAULT ARRAY['Morning','Evening']::text[],
  subjects text[] NOT NULL DEFAULT ARRAY['Mathematics','Science','English']::text[],
  timings_text text DEFAULT 'Morning 7:30 AM – 10:30 AM | Evening 4:00 PM – 8:00 PM',
  invite_code text UNIQUE NOT NULL,
  plan_tier public.plan_tier_enum NOT NULL DEFAULT 'free',
  max_students int NOT NULL DEFAULT 20,
  whatsapp_mode text NOT NULL DEFAULT 'free_wame',
  is_active boolean NOT NULL DEFAULT true,
  suspension_reason text DEFAULT '',
  suspended_strict boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2.2 Profiles (Linked to auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  tuition_id uuid REFERENCES public.tuitions(id) ON DELETE SET NULL,
  role public.user_role_enum NOT NULL DEFAULT 'tutor',
  full_name text NOT NULL,
  phone text DEFAULT '',
  email text DEFAULT '',
  avatar_url text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_profiles_tuition_id ON public.profiles(tuition_id);
CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);

-- 2.3 Students
CREATE TABLE IF NOT EXISTS public.students (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tuition_id uuid NOT NULL REFERENCES public.tuitions(id) ON DELETE CASCADE,
  parent_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  parent_name text,
  parent_phone text,
  student_phone text,
  full_name text NOT NULL,
  level text NOT NULL,
  stream_or_board text,
  usual_slot text NOT NULL DEFAULT 'Morning',
  monthly_fee numeric(10,2) NOT NULL DEFAULT 0,
  sibling_discount numeric(10,2) NOT NULL DEFAULT 0,
  preferred_payment_mode public.payment_pref_enum NOT NULL DEFAULT 'any',
  student_code text UNIQUE NOT NULL,
  student_pin_hash text,
  student_portal_enabled boolean NOT NULL DEFAULT false,
  streak_days int NOT NULL DEFAULT 0,
  stars_count int NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  joined_at date NOT NULL DEFAULT current_date,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_students_tuition_id ON public.students(tuition_id);
CREATE INDEX IF NOT EXISTS idx_students_parent_id ON public.students(parent_id);
CREATE INDEX IF NOT EXISTS idx_students_tuition_parent_phone ON public.students(tuition_id, parent_phone);
CREATE INDEX IF NOT EXISTS idx_students_student_code ON public.students(student_code);

-- 2.4 Attendance (CRITICAL: allows Morning + Evening + custom sessions on same date)
CREATE TABLE IF NOT EXISTS public.attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tuition_id uuid NOT NULL REFERENCES public.tuitions(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  attendance_date date NOT NULL DEFAULT current_date,
  session text NOT NULL,
  status public.attendance_status_enum NOT NULL,
  marked_at timestamptz NOT NULL DEFAULT now(),
  notes text DEFAULT '',
  CONSTRAINT uq_attendance_student_date_session UNIQUE (student_id, attendance_date, session)
);

CREATE INDEX IF NOT EXISTS idx_attendance_tuition_date ON public.attendance(tuition_id, attendance_date);
CREATE INDEX IF NOT EXISTS idx_attendance_student_id ON public.attendance(student_id);

-- 2.5 Homework
CREATE TABLE IF NOT EXISTS public.homework (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tuition_id uuid NOT NULL REFERENCES public.tuitions(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text DEFAULT '',
  subject text NOT NULL,
  target_type public.homework_target_enum NOT NULL DEFAULT 'level',
  target_level text,
  target_student_ids uuid[],
  attachment_url text,
  due_date date NOT NULL DEFAULT current_date,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_homework_tuition_id ON public.homework(tuition_id);

-- 2.6 Homework Status
CREATE TABLE IF NOT EXISTS public.homework_status (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tuition_id uuid NOT NULL REFERENCES public.tuitions(id) ON DELETE CASCADE,
  homework_id uuid NOT NULL REFERENCES public.homework(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  status public.homework_status_enum NOT NULL DEFAULT 'pending',
  submission_photo_url text,
  tutor_feedback text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_homework_status_hw_student UNIQUE (homework_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_homework_status_tuition_id ON public.homework_status(tuition_id);
CREATE INDEX IF NOT EXISTS idx_homework_status_student_id ON public.homework_status(student_id);

-- 2.7 Fees (Supports Cash & Direct UPI with Verification Pending)
CREATE TABLE IF NOT EXISTS public.fees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tuition_id uuid NOT NULL REFERENCES public.tuitions(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  billing_month text NOT NULL,
  amount_due numeric(10,2) NOT NULL DEFAULT 0,
  amount_paid numeric(10,2) NOT NULL DEFAULT 0,
  status public.fee_status_enum NOT NULL DEFAULT 'unpaid',
  payment_mode public.payment_mode_enum,
  utr_last4 text,
  payment_note text,
  payment_proof_url text,
  receipt_number text,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_fees_student_month UNIQUE (student_id, billing_month)
);

CREATE INDEX IF NOT EXISTS idx_fees_tuition_month ON public.fees(tuition_id, billing_month);
CREATE INDEX IF NOT EXISTS idx_fees_student_id ON public.fees(student_id);

-- 2.8 Tests & Test Scores
CREATE TABLE IF NOT EXISTS public.tests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tuition_id uuid NOT NULL REFERENCES public.tuitions(id) ON DELETE CASCADE,
  title text NOT NULL,
  subject text NOT NULL,
  level text NOT NULL,
  max_marks numeric(6,2) NOT NULL DEFAULT 100,
  test_date date NOT NULL DEFAULT current_date,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tests_tuition_id ON public.tests(tuition_id);

CREATE TABLE IF NOT EXISTS public.test_scores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tuition_id uuid NOT NULL REFERENCES public.tuitions(id) ON DELETE CASCADE,
  test_id uuid NOT NULL REFERENCES public.tests(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  marks_obtained numeric(6,2) NOT NULL DEFAULT 0,
  remarks text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_test_scores_test_student UNIQUE (test_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_test_scores_tuition_id ON public.test_scores(tuition_id);
CREATE INDEX IF NOT EXISTS idx_test_scores_student_id ON public.test_scores(student_id);

-- 2.9 Quizzes & Quiz Attempts
CREATE TABLE IF NOT EXISTS public.quizzes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tuition_id uuid NOT NULL REFERENCES public.tuitions(id) ON DELETE CASCADE,
  title text NOT NULL,
  subject text NOT NULL,
  level text NOT NULL,
  questions_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_quizzes_tuition_id ON public.quizzes(tuition_id);

CREATE TABLE IF NOT EXISTS public.quiz_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tuition_id uuid NOT NULL REFERENCES public.tuitions(id) ON DELETE CASCADE,
  quiz_id uuid NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  score int NOT NULL DEFAULT 0,
  total_questions int NOT NULL DEFAULT 0,
  completed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_quiz_attempts_tuition_id ON public.quiz_attempts(tuition_id);
CREATE INDEX IF NOT EXISTS idx_quiz_attempts_student_id ON public.quiz_attempts(student_id);

-- 2.10 Inquiries (Admission Leads from Public Mini-Website)
CREATE TABLE IF NOT EXISTS public.inquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tuition_id uuid NOT NULL REFERENCES public.tuitions(id) ON DELETE CASCADE,
  contact_name text NOT NULL,
  phone text NOT NULL,
  student_name text NOT NULL,
  level text NOT NULL,
  preferred_slot text DEFAULT 'Morning',
  message text DEFAULT '',
  status public.inquiry_status_enum NOT NULL DEFAULT 'new',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inquiries_tuition_id ON public.inquiries(tuition_id);

-- ----------------------------------------------------------------------------
-- 3. HELPER FUNCTIONS & TRIGGERS
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.normalize_phone(p_phone text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10);
$$;

CREATE OR REPLACE FUNCTION public.get_my_tuition_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT tuition_id FROM public.profiles WHERE id = auth.uid() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS public.user_role_enum
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid() LIMIT 1;
$$;

-- Auto-link existing students when a parent registers or updates their phone
CREATE OR REPLACE FUNCTION public.trg_link_students_on_parent_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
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

DROP TRIGGER IF EXISTS on_parent_profile_link_students ON public.profiles;
CREATE TRIGGER on_parent_profile_link_students
  AFTER INSERT OR UPDATE OF phone, tuition_id, role ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_link_students_on_parent_profile();

-- Auto-link parent_id when tutor adds a student whose parent already has an account
CREATE OR REPLACE FUNCTION public.trg_link_parent_on_student_upsert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_parent_id uuid;
BEGIN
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

DROP TRIGGER IF EXISTS on_student_upsert_link_parent ON public.students;
CREATE TRIGGER on_student_upsert_link_parent
  BEFORE INSERT OR UPDATE OF parent_phone, parent_id ON public.students
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_link_parent_on_student_upsert();

-- Safe Public Mini-Website View (only public columns, never owner secrets)
CREATE OR REPLACE VIEW public.public_tuitions AS
SELECT
  id,
  name,
  slug,
  category,
  tagline,
  address,
  phone,
  logo_url,
  accepts_cash,
  accepts_upi,
  levels_offered,
  sessions_offered,
  subjects,
  timings_text,
  invite_code,
  is_active,
  created_at
FROM public.tuitions
WHERE is_active = true;

GRANT SELECT ON public.public_tuitions TO anon, authenticated;

-- Student Portal Verification RPC (Never exposes fees or sibling data)
CREATE OR REPLACE FUNCTION public.verify_student_portal_login(
  p_student_code text,
  p_pin_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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
    AND s.student_pin_hash = p_pin_hash
    AND s.student_portal_enabled = true
    AND s.is_active = true
    AND t.is_active = true
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN to_jsonb(v_rec);
END;
$$;

GRANT EXECUTE ON FUNCTION public.verify_student_portal_login(text, text) TO anon, authenticated;

-- Student Portal Data Bundle RPC (Strictly NO fees/payments)
CREATE OR REPLACE FUNCTION public.get_student_portal_bundle(
  p_student_id uuid,
  p_tuition_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_student jsonb;
  v_tuition jsonb;
  v_attendance jsonb;
  v_homework jsonb;
  v_homework_status jsonb;
  v_tests jsonb;
  v_test_scores jsonb;
  v_quizzes jsonb;
  v_quiz_attempts jsonb;
  v_level text;
BEGIN
  SELECT
    jsonb_build_object(
      'id', s.id,
      'tuition_id', s.tuition_id,
      'full_name', s.full_name,
      'level', s.level,
      'stream_or_board', s.stream_or_board,
      'usual_slot', s.usual_slot,
      'student_code', s.student_code,
      'streak_days', s.streak_days,
      'stars_count', s.stars_count
    ),
    s.level
  INTO v_student, v_level
  FROM public.students s
  JOIN public.tuitions t ON t.id = s.tuition_id
  WHERE s.id = p_student_id
    AND s.tuition_id = p_tuition_id
    AND s.student_portal_enabled = true
    AND s.is_active = true
    AND t.is_active = true;

  IF v_student IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT jsonb_build_object(
    'id', id,
    'name', name,
    'slug', slug,
    'logo_url', logo_url,
    'sessions_offered', sessions_offered,
    'subjects', subjects
  ) INTO v_tuition
  FROM public.tuitions
  WHERE id = p_tuition_id;

  SELECT coalesce(jsonb_agg(row_to_json(a) ORDER BY a.attendance_date DESC), '[]'::jsonb)
  INTO v_attendance
  FROM public.attendance a
  WHERE a.student_id = p_student_id AND a.tuition_id = p_tuition_id;

  SELECT coalesce(jsonb_agg(row_to_json(h) ORDER BY h.due_date DESC), '[]'::jsonb)
  INTO v_homework
  FROM public.homework h
  WHERE h.tuition_id = p_tuition_id
    AND (
      (h.target_type = 'level' AND h.target_level = v_level)
      OR (h.target_type = 'specific_students' AND p_student_id = ANY(coalesce(h.target_student_ids, '{}')))
    );

  SELECT coalesce(jsonb_agg(row_to_json(hs)), '[]'::jsonb)
  INTO v_homework_status
  FROM public.homework_status hs
  WHERE hs.student_id = p_student_id AND hs.tuition_id = p_tuition_id;

  SELECT coalesce(jsonb_agg(row_to_json(t) ORDER BY t.test_date DESC), '[]'::jsonb)
  INTO v_tests
  FROM public.tests t
  WHERE t.tuition_id = p_tuition_id AND t.level = v_level;

  SELECT coalesce(jsonb_agg(row_to_json(ts)), '[]'::jsonb)
  INTO v_test_scores
  FROM public.test_scores ts
  WHERE ts.student_id = p_student_id AND ts.tuition_id = p_tuition_id;

  SELECT coalesce(jsonb_agg(row_to_json(q) ORDER BY q.created_at DESC), '[]'::jsonb)
  INTO v_quizzes
  FROM public.quizzes q
  WHERE q.tuition_id = p_tuition_id AND q.level = v_level AND q.is_active = true;

  SELECT coalesce(jsonb_agg(row_to_json(qa) ORDER BY qa.completed_at DESC), '[]'::jsonb)
  INTO v_quiz_attempts
  FROM public.quiz_attempts qa
  WHERE qa.student_id = p_student_id AND qa.tuition_id = p_tuition_id;

  RETURN jsonb_build_object(
    'student', v_student,
    'tuition', v_tuition,
    'attendance', v_attendance,
    'homework', v_homework,
    'homework_status', v_homework_status,
    'tests', v_tests,
    'test_scores', v_test_scores,
    'quizzes', v_quizzes,
    'quiz_attempts', v_quiz_attempts
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_student_portal_bundle(uuid, uuid) TO anon, authenticated;

-- Student Portal Homework Submit RPC
CREATE OR REPLACE FUNCTION public.submit_student_homework(
  p_student_id uuid,
  p_tuition_id uuid,
  p_homework_id uuid,
  p_photo_url text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.homework_status;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.students s
    JOIN public.tuitions t ON t.id = s.tuition_id
    WHERE s.id = p_student_id AND s.tuition_id = p_tuition_id
      AND s.student_portal_enabled = true AND s.is_active = true AND t.is_active = true
  ) THEN
    RAISE EXCEPTION 'Unauthorized or paused student portal';
  END IF;

  INSERT INTO public.homework_status (tuition_id, homework_id, student_id, status, submission_photo_url, updated_at)
  VALUES (p_tuition_id, p_homework_id, p_student_id, 'submitted', p_photo_url, now())
  ON CONFLICT (homework_id, student_id)
  DO UPDATE SET
    status = 'submitted',
    submission_photo_url = coalesce(EXCLUDED.submission_photo_url, public.homework_status.submission_photo_url),
    updated_at = now()
  RETURNING * INTO v_row;

  UPDATE public.students
  SET streak_days = streak_days + 1,
      stars_count = stars_count + 1
  WHERE id = p_student_id;

  RETURN to_jsonb(v_row);
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_student_homework(uuid, uuid, uuid, text) TO anon, authenticated;

-- Student Portal Quiz Attempt RPC
CREATE OR REPLACE FUNCTION public.submit_student_quiz_attempt(
  p_student_id uuid,
  p_tuition_id uuid,
  p_quiz_id uuid,
  p_score int,
  p_total_questions int
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.quiz_attempts;
  v_bonus int;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.students s
    JOIN public.tuitions t ON t.id = s.tuition_id
    WHERE s.id = p_student_id AND s.tuition_id = p_tuition_id
      AND s.student_portal_enabled = true AND s.is_active = true AND t.is_active = true
  ) THEN
    RAISE EXCEPTION 'Unauthorized or paused student portal';
  END IF;

  INSERT INTO public.quiz_attempts (tuition_id, quiz_id, student_id, score, total_questions)
  VALUES (p_tuition_id, p_quiz_id, p_student_id, p_score, p_total_questions)
  RETURNING * INTO v_row;

  v_bonus := GREATEST(1, p_score);
  UPDATE public.students
  SET stars_count = stars_count + v_bonus
  WHERE id = p_student_id;

  RETURN to_jsonb(v_row);
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_student_quiz_attempt(uuid, uuid, uuid, int, int) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. STRICT ROW LEVEL SECURITY (RLS) POLICIES
-- ----------------------------------------------------------------------------

ALTER TABLE public.tuitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.homework ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.homework_status ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.test_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inquiries ENABLE ROW LEVEL SECURITY;

-- TUITIONS
DROP POLICY IF EXISTS "tuitions_super_admin_all" ON public.tuitions;
CREATE POLICY "tuitions_super_admin_all" ON public.tuitions
  FOR ALL USING (public.get_my_role() = 'super_admin')
  WITH CHECK (public.get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "tuitions_tutor_select_own" ON public.tuitions;
CREATE POLICY "tuitions_tutor_select_own" ON public.tuitions
  FOR SELECT USING (id = public.get_my_tuition_id() OR owner_id = auth.uid());

DROP POLICY IF EXISTS "tuitions_tutor_insert_own" ON public.tuitions;
CREATE POLICY "tuitions_tutor_insert_own" ON public.tuitions
  FOR INSERT WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS "tuitions_tutor_update_own" ON public.tuitions;
CREATE POLICY "tuitions_tutor_update_own" ON public.tuitions
  FOR UPDATE USING (owner_id = auth.uid() OR (id = public.get_my_tuition_id() AND public.get_my_role() = 'tutor'))
  WITH CHECK (owner_id = auth.uid() OR (id = public.get_my_tuition_id() AND public.get_my_role() = 'tutor'));

DROP POLICY IF EXISTS "tuitions_public_read_active" ON public.tuitions;
CREATE POLICY "tuitions_public_read_active" ON public.tuitions
  FOR SELECT USING (is_active = true);

-- PROFILES
DROP POLICY IF EXISTS "profiles_super_admin_all" ON public.profiles;
CREATE POLICY "profiles_super_admin_all" ON public.profiles
  FOR ALL USING (public.get_my_role() = 'super_admin')
  WITH CHECK (public.get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "profiles_own_select" ON public.profiles;
CREATE POLICY "profiles_own_select" ON public.profiles
  FOR SELECT USING (id = auth.uid() OR (tuition_id = public.get_my_tuition_id() AND public.get_my_role() = 'tutor'));

DROP POLICY IF EXISTS "profiles_own_insert" ON public.profiles;
CREATE POLICY "profiles_own_insert" ON public.profiles
  FOR INSERT WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS "profiles_own_update" ON public.profiles;
CREATE POLICY "profiles_own_update" ON public.profiles
  FOR UPDATE USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- STUDENTS
DROP POLICY IF EXISTS "students_super_admin_all" ON public.students;
CREATE POLICY "students_super_admin_all" ON public.students
  FOR ALL USING (public.get_my_role() = 'super_admin')
  WITH CHECK (public.get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "students_tutor_all" ON public.students;
CREATE POLICY "students_tutor_all" ON public.students
  FOR ALL USING (tuition_id = public.get_my_tuition_id() AND public.get_my_role() = 'tutor')
  WITH CHECK (tuition_id = public.get_my_tuition_id() AND public.get_my_role() = 'tutor');

DROP POLICY IF EXISTS "students_parent_select_own" ON public.students;
CREATE POLICY "students_parent_select_own" ON public.students
  FOR SELECT USING (
    public.get_my_role() = 'parent'
    AND tuition_id = public.get_my_tuition_id()
    AND parent_id = auth.uid()
  );

-- ATTENDANCE
DROP POLICY IF EXISTS "attendance_super_admin_all" ON public.attendance;
CREATE POLICY "attendance_super_admin_all" ON public.attendance
  FOR ALL USING (public.get_my_role() = 'super_admin')
  WITH CHECK (public.get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "attendance_tutor_all" ON public.attendance;
CREATE POLICY "attendance_tutor_all" ON public.attendance
  FOR ALL USING (tuition_id = public.get_my_tuition_id() AND public.get_my_role() = 'tutor')
  WITH CHECK (tuition_id = public.get_my_tuition_id() AND public.get_my_role() = 'tutor');

DROP POLICY IF EXISTS "attendance_parent_select_own" ON public.attendance;
CREATE POLICY "attendance_parent_select_own" ON public.attendance
  FOR SELECT USING (
    public.get_my_role() = 'parent'
    AND tuition_id = public.get_my_tuition_id()
    AND EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = attendance.student_id AND s.parent_id = auth.uid()
    )
  );

-- HOMEWORK
DROP POLICY IF EXISTS "homework_super_admin_all" ON public.homework;
CREATE POLICY "homework_super_admin_all" ON public.homework
  FOR ALL USING (public.get_my_role() = 'super_admin')
  WITH CHECK (public.get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "homework_tutor_all" ON public.homework;
CREATE POLICY "homework_tutor_all" ON public.homework
  FOR ALL USING (tuition_id = public.get_my_tuition_id() AND public.get_my_role() = 'tutor')
  WITH CHECK (tuition_id = public.get_my_tuition_id() AND public.get_my_role() = 'tutor');

DROP POLICY IF EXISTS "homework_parent_select_children" ON public.homework;
CREATE POLICY "homework_parent_select_children" ON public.homework
  FOR SELECT USING (
    public.get_my_role() = 'parent'
    AND tuition_id = public.get_my_tuition_id()
    AND EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.parent_id = auth.uid()
        AND s.tuition_id = homework.tuition_id
        AND (
          (homework.target_type = 'level' AND homework.target_level = s.level)
          OR (homework.target_type = 'specific_students' AND s.id = ANY(coalesce(homework.target_student_ids, '{}')))
        )
    )
  );

-- HOMEWORK STATUS
DROP POLICY IF EXISTS "homework_status_super_admin_all" ON public.homework_status;
CREATE POLICY "homework_status_super_admin_all" ON public.homework_status
  FOR ALL USING (public.get_my_role() = 'super_admin')
  WITH CHECK (public.get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "homework_status_tutor_all" ON public.homework_status;
CREATE POLICY "homework_status_tutor_all" ON public.homework_status
  FOR ALL USING (tuition_id = public.get_my_tuition_id() AND public.get_my_role() = 'tutor')
  WITH CHECK (tuition_id = public.get_my_tuition_id() AND public.get_my_role() = 'tutor');

DROP POLICY IF EXISTS "homework_status_parent_select_own" ON public.homework_status;
CREATE POLICY "homework_status_parent_select_own" ON public.homework_status
  FOR SELECT USING (
    public.get_my_role() = 'parent'
    AND tuition_id = public.get_my_tuition_id()
    AND EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = homework_status.student_id AND s.parent_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "homework_status_parent_insert_own" ON public.homework_status;
CREATE POLICY "homework_status_parent_insert_own" ON public.homework_status
  FOR INSERT WITH CHECK (
    public.get_my_role() = 'parent'
    AND tuition_id = public.get_my_tuition_id()
    AND EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = homework_status.student_id AND s.parent_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "homework_status_parent_update_own" ON public.homework_status;
CREATE POLICY "homework_status_parent_update_own" ON public.homework_status
  FOR UPDATE USING (
    public.get_my_role() = 'parent'
    AND tuition_id = public.get_my_tuition_id()
    AND EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = homework_status.student_id AND s.parent_id = auth.uid()
    )
  )
  WITH CHECK (
    public.get_my_role() = 'parent'
    AND tuition_id = public.get_my_tuition_id()
    AND EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = homework_status.student_id AND s.parent_id = auth.uid()
    )
  );

-- FEES
DROP POLICY IF EXISTS "fees_super_admin_all" ON public.fees;
CREATE POLICY "fees_super_admin_all" ON public.fees
  FOR ALL USING (public.get_my_role() = 'super_admin')
  WITH CHECK (public.get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "fees_tutor_all" ON public.fees;
CREATE POLICY "fees_tutor_all" ON public.fees
  FOR ALL USING (tuition_id = public.get_my_tuition_id() AND public.get_my_role() = 'tutor')
  WITH CHECK (tuition_id = public.get_my_tuition_id() AND public.get_my_role() = 'tutor');

DROP POLICY IF EXISTS "fees_parent_select_own" ON public.fees;
CREATE POLICY "fees_parent_select_own" ON public.fees
  FOR SELECT USING (
    public.get_my_role() = 'parent'
    AND tuition_id = public.get_my_tuition_id()
    AND EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = fees.student_id AND s.parent_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "fees_parent_report_payment" ON public.fees;
CREATE POLICY "fees_parent_report_payment" ON public.fees
  FOR UPDATE USING (
    public.get_my_role() = 'parent'
    AND tuition_id = public.get_my_tuition_id()
    AND status IN ('unpaid', 'partial', 'verification_pending')
    AND EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = fees.student_id AND s.parent_id = auth.uid()
    )
  )
  WITH CHECK (
    public.get_my_role() = 'parent'
    AND tuition_id = public.get_my_tuition_id()
    AND status = 'verification_pending'
    AND EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = fees.student_id AND s.parent_id = auth.uid()
    )
  );

-- TESTS & TEST SCORES
DROP POLICY IF EXISTS "tests_super_admin_all" ON public.tests;
CREATE POLICY "tests_super_admin_all" ON public.tests
  FOR ALL USING (public.get_my_role() = 'super_admin')
  WITH CHECK (public.get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "tests_tutor_all" ON public.tests;
CREATE POLICY "tests_tutor_all" ON public.tests
  FOR ALL USING (tuition_id = public.get_my_tuition_id() AND public.get_my_role() = 'tutor')
  WITH CHECK (tuition_id = public.get_my_tuition_id() AND public.get_my_role() = 'tutor');

DROP POLICY IF EXISTS "tests_parent_select_tuition" ON public.tests;
CREATE POLICY "tests_parent_select_tuition" ON public.tests
  FOR SELECT USING (public.get_my_role() = 'parent' AND tuition_id = public.get_my_tuition_id());

DROP POLICY IF EXISTS "test_scores_super_admin_all" ON public.test_scores;
CREATE POLICY "test_scores_super_admin_all" ON public.test_scores
  FOR ALL USING (public.get_my_role() = 'super_admin')
  WITH CHECK (public.get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "test_scores_tutor_all" ON public.test_scores;
CREATE POLICY "test_scores_tutor_all" ON public.test_scores
  FOR ALL USING (tuition_id = public.get_my_tuition_id() AND public.get_my_role() = 'tutor')
  WITH CHECK (tuition_id = public.get_my_tuition_id() AND public.get_my_role() = 'tutor');

DROP POLICY IF EXISTS "test_scores_parent_select_own" ON public.test_scores;
CREATE POLICY "test_scores_parent_select_own" ON public.test_scores
  FOR SELECT USING (
    public.get_my_role() = 'parent'
    AND tuition_id = public.get_my_tuition_id()
    AND EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = test_scores.student_id AND s.parent_id = auth.uid()
    )
  );

-- QUIZZES & QUIZ ATTEMPTS
DROP POLICY IF EXISTS "quizzes_super_admin_all" ON public.quizzes;
CREATE POLICY "quizzes_super_admin_all" ON public.quizzes
  FOR ALL USING (public.get_my_role() = 'super_admin')
  WITH CHECK (public.get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "quizzes_tutor_all" ON public.quizzes;
CREATE POLICY "quizzes_tutor_all" ON public.quizzes
  FOR ALL USING (tuition_id = public.get_my_tuition_id() AND public.get_my_role() = 'tutor')
  WITH CHECK (tuition_id = public.get_my_tuition_id() AND public.get_my_role() = 'tutor');

DROP POLICY IF EXISTS "quizzes_parent_select_tuition" ON public.quizzes;
CREATE POLICY "quizzes_parent_select_tuition" ON public.quizzes
  FOR SELECT USING (public.get_my_role() = 'parent' AND tuition_id = public.get_my_tuition_id());

DROP POLICY IF EXISTS "quiz_attempts_super_admin_all" ON public.quiz_attempts;
CREATE POLICY "quiz_attempts_super_admin_all" ON public.quiz_attempts
  FOR ALL USING (public.get_my_role() = 'super_admin')
  WITH CHECK (public.get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "quiz_attempts_tutor_all" ON public.quiz_attempts;
CREATE POLICY "quiz_attempts_tutor_all" ON public.quiz_attempts
  FOR ALL USING (tuition_id = public.get_my_tuition_id() AND public.get_my_role() = 'tutor')
  WITH CHECK (tuition_id = public.get_my_tuition_id() AND public.get_my_role() = 'tutor');

DROP POLICY IF EXISTS "quiz_attempts_parent_select_own" ON public.quiz_attempts;
CREATE POLICY "quiz_attempts_parent_select_own" ON public.quiz_attempts
  FOR SELECT USING (
    public.get_my_role() = 'parent'
    AND tuition_id = public.get_my_tuition_id()
    AND EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = quiz_attempts.student_id AND s.parent_id = auth.uid()
    )
  );

-- INQUIRIES (Public Insert + Tutor/Admin Management)
DROP POLICY IF EXISTS "inquiries_super_admin_all" ON public.inquiries;
CREATE POLICY "inquiries_super_admin_all" ON public.inquiries
  FOR ALL USING (public.get_my_role() = 'super_admin')
  WITH CHECK (public.get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "inquiries_tutor_all" ON public.inquiries;
CREATE POLICY "inquiries_tutor_all" ON public.inquiries
  FOR ALL USING (tuition_id = public.get_my_tuition_id() AND public.get_my_role() = 'tutor')
  WITH CHECK (tuition_id = public.get_my_tuition_id() AND public.get_my_role() = 'tutor');

DROP POLICY IF EXISTS "inquiries_public_insert" ON public.inquiries;
CREATE POLICY "inquiries_public_insert" ON public.inquiries
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM public.tuitions t WHERE t.id = inquiries.tuition_id AND t.is_active = true)
  );

-- ----------------------------------------------------------------------------
-- 5. SUPABASE STORAGE BUCKETS & POLICIES
-- ----------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public)
VALUES ('tuition-assets', 'tuition-assets', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public)
VALUES ('homework-media', 'homework-media', true)
ON CONFLICT (id) DO NOTHING;

-- Policies for tuition-assets (logos, tutor UPI QR codes)
DROP POLICY IF EXISTS "tuition_assets_public_read" ON storage.objects;
CREATE POLICY "tuition_assets_public_read" ON storage.objects
  FOR SELECT USING (bucket_id = 'tuition-assets');

DROP POLICY IF EXISTS "tuition_assets_tutor_write" ON storage.objects;
CREATE POLICY "tuition_assets_tutor_write" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'tuition-assets'
    AND auth.role() = 'authenticated'
    AND public.get_my_role() = 'tutor'
    AND (storage.foldername(name))[1] = public.get_my_tuition_id()::text
  );

DROP POLICY IF EXISTS "tuition_assets_tutor_update" ON storage.objects;
CREATE POLICY "tuition_assets_tutor_update" ON storage.objects
  FOR UPDATE USING (
    bucket_id = 'tuition-assets'
    AND auth.role() = 'authenticated'
    AND public.get_my_role() = 'tutor'
    AND (storage.foldername(name))[1] = public.get_my_tuition_id()::text
  );

DROP POLICY IF EXISTS "tuition_assets_tutor_delete" ON storage.objects;
CREATE POLICY "tuition_assets_tutor_delete" ON storage.objects
  FOR DELETE USING (
    bucket_id = 'tuition-assets'
    AND auth.role() = 'authenticated'
    AND public.get_my_role() = 'tutor'
    AND (storage.foldername(name))[1] = public.get_my_tuition_id()::text
  );

-- Policies for homework-media (whiteboard photos, notebook uploads, UPI proof screenshots)
DROP POLICY IF EXISTS "homework_media_read_scoped" ON storage.objects;
CREATE POLICY "homework_media_read_scoped" ON storage.objects
  FOR SELECT USING (
    bucket_id = 'homework-media'
    AND (
      auth.role() = 'authenticated'
      AND (storage.foldername(name))[1] = public.get_my_tuition_id()::text
    )
  );

DROP POLICY IF EXISTS "homework_media_upload_scoped" ON storage.objects;
CREATE POLICY "homework_media_upload_scoped" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'homework-media'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = public.get_my_tuition_id()::text
  );

DROP POLICY IF EXISTS "homework_media_delete_tutor" ON storage.objects;
CREATE POLICY "homework_media_delete_tutor" ON storage.objects
  FOR DELETE USING (
    bucket_id = 'homework-media'
    AND auth.role() = 'authenticated'
    AND public.get_my_role() = 'tutor'
    AND (storage.foldername(name))[1] = public.get_my_tuition_id()::text
  );
