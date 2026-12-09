-- ============================================================================
-- CLASSORA — OPTIONAL FICTIONAL DEMO SEED (TESTING / SANDBOX ONLY)
-- ============================================================================
-- WARNING: DO NOT RUN THIS FILE IN PRODUCTION!
-- Production deployments should ONLY run 001_initial_schema.sql so the database
-- remains 100% clean for real tutors registering from scratch.
--
-- Note: Because tuitions.owner_id references auth.users(id), this script
-- inserts fictional tenant records with owner_id = NULL purely for local/QA
-- read/preview testing (or you may attach your test auth.users UUID).
-- ============================================================================

DO $$
DECLARE
  v_brightspark_id uuid := '11111111-1111-4111-8111-111111111101';
  v_vertex_id uuid := '22222222-2222-4222-8222-222222222202';
  v_s1 uuid := '11111111-aaaa-4111-8111-000000000001';
  v_s2 uuid := '11111111-aaaa-4111-8111-000000000002';
  v_s3 uuid := '11111111-aaaa-4111-8111-000000000003';
  v_s4 uuid := '11111111-aaaa-4111-8111-000000000004';
  v_v1 uuid := '22222222-bbbb-4222-8222-000000000001';
  v_v2 uuid := '22222222-bbbb-4222-8222-000000000002';
  v_month text := to_char(current_date, 'YYYY-MM');
BEGIN
  -- Demo Tenant A: BrightSpark Tuition (Fictional KG–10th School Tuition)
  INSERT INTO public.tuitions (
    id, name, slug, category, tagline, address, phone,
    upi_id, upi_payee_name, accepts_cash, accepts_upi,
    levels_offered, sessions_offered, subjects, timings_text, invite_code, plan_tier
  ) VALUES (
    v_brightspark_id,
    'BrightSpark Tuition',
    'brightspark-demo',
    'school_tuition',
    'Strong Foundations from KG to 10th Std with Personal Attention',
    'Shop 4, Gokuldham Enclave, Pune 411038',
    '9820011223',
    'brightspark.demo@okaxis',
    'BrightSpark Tuition',
    true,
    true,
    ARRAY['KG','1st Std','2nd Std','3rd Std','4th Std','5th Std','6th Std','7th Std','8th Std','9th Std','10th Std'],
    ARRAY['Morning','Evening'],
    ARRAY['Mathematics','Science','English','Hindi','Social Studies'],
    'Morning 7:30 AM – 10:30 AM | Evening 4:00 PM – 8:00 PM',
    'BRIGHT2026',
    'pro'
  ) ON CONFLICT (id) DO NOTHING;

  -- Demo Tenant B: Vertex Scholars Academy (Fictional 11th-12th & Competitive)
  INSERT INTO public.tuitions (
    id, name, slug, category, tagline, address, phone,
    upi_id, upi_payee_name, accepts_cash, accepts_upi,
    levels_offered, sessions_offered, subjects, timings_text, invite_code, plan_tier
  ) VALUES (
    v_vertex_id,
    'Vertex Scholars Academy',
    'vertex-demo',
    'junior_college',
    'Concept Mastery for 11th–12th Science, Commerce, NEET/CET & Degree',
    '302 Sapphire Heights, Dadar West, Mumbai 400028',
    '9819900445',
    'vertex.demo@okicici',
    'Vertex Scholars Academy',
    true,
    true,
    ARRAY['11th Science','12th Science','12th Commerce','JEE / NEET Batch','FY BCom'],
    ARRAY['Morning','Afternoon','Evening'],
    ARRAY['Physics','Chemistry','Mathematics','Biology','Accountancy','Economics'],
    'Morning 7:00 AM – 11:00 AM | Afternoon 2:00 PM – 4:30 PM | Evening 5:30 PM – 8:30 PM',
    'VERTEX2026',
    'center'
  ) ON CONFLICT (id) DO NOTHING;

  -- Sample Fictional Students for Tenant A (including 2 siblings sharing parent phone 9876543210)
  INSERT INTO public.students (
    id, tuition_id, parent_name, parent_phone, full_name, level, stream_or_board,
    usual_slot, monthly_fee, sibling_discount, preferred_payment_mode, student_code, student_pin_hash, student_portal_enabled, streak_days, stars_count
  ) VALUES
    (v_s1, v_brightspark_id, 'Priya Deshmukh', '9876543210', 'Aarav Deshmukh', '8th Std', 'CBSE', 'Morning', 1800, 0, 'upi', 'BST-101', encode(digest('1234', 'sha256'), 'hex'), true, 12, 28),
    (v_s2, v_brightspark_id, 'Priya Deshmukh', '9876543210', 'Ananya Deshmukh', '5th Std', 'CBSE', 'Evening', 1400, 200, 'cash', 'BST-102', encode(digest('1234', 'sha256'), 'hex'), false, 7, 15),
    (v_s3, v_brightspark_id, 'Ramesh Kulkarni', '9822334455', 'Rohan Kulkarni', '10th Std', 'SSC', 'Both', 2200, 0, 'upi', 'BST-103', encode(digest('2026', 'sha256'), 'hex'), true, 18, 42),
    (v_s4, v_brightspark_id, 'Neha Patil', '9811223344', 'Diya Patil', 'KG', 'ICSE', 'Morning', 1000, 0, 'cash', 'BST-104', encode(digest('0000', 'sha256'), 'hex'), false, 5, 11)
  ON CONFLICT (id) DO NOTHING;

  -- Sample Fictional Students for Tenant B
  INSERT INTO public.students (
    id, tuition_id, parent_name, parent_phone, student_phone, full_name, level, stream_or_board,
    usual_slot, monthly_fee, sibling_discount, preferred_payment_mode, student_code, student_pin_hash, student_portal_enabled, streak_days, stars_count
  ) VALUES
    (v_v1, v_vertex_id, 'Sanjay Mehta', '9820112200', '9820112201', 'Kabir Mehta', '12th Science', 'Science', 'Morning', 4500, 0, 'upi', 'VTX-201', encode(digest('4321', 'sha256'), 'hex'), true, 21, 56),
    (v_v2, v_vertex_id, NULL, NULL, '9892001122', 'Ishita Nair', 'FY BCom', 'Commerce', 'Evening', 3500, 0, 'cash', 'VTX-202', encode(digest('4321', 'sha256'), 'hex'), true, 9, 24)
  ON CONFLICT (id) DO NOTHING;

  -- Sample Fees
  INSERT INTO public.fees (tuition_id, student_id, billing_month, amount_due, amount_paid, status, payment_mode, utr_last4, payment_note, receipt_number, paid_at)
  VALUES
    (v_brightspark_id, v_s1, v_month, 1800, 1800, 'paid', 'upi', '8842', 'GPay from mother phone', 'CLS-BST-001', now()),
    (v_brightspark_id, v_s2, v_month, 1200, 1200, 'paid', 'cash', NULL, 'Cash handed at evening pickup', 'CLS-BST-002', now()),
    (v_brightspark_id, v_s3, v_month, 2200, 0, 'verification_pending', 'upi', '4419', 'PhonePe transfer sent today', NULL, NULL),
    (v_brightspark_id, v_s4, v_month, 1000, 0, 'unpaid', NULL, NULL, NULL, NULL, NULL),
    (v_vertex_id, v_v1, v_month, 4500, 4500, 'paid', 'upi', '7710', 'NEFT/UPI quarterly installment', 'CLS-VTX-001', now()),
    (v_vertex_id, v_v2, v_month, 3500, 2000, 'partial', 'cash', NULL, 'First cash installment received', 'CLS-VTX-002', now())
  ON CONFLICT (student_id, billing_month) DO NOTHING;
END $$;
