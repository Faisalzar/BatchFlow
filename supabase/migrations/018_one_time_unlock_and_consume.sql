-- ============================================================================
-- BatchFlow Migration 018: One-Time Edit Unlock Lifecycle (`approved` -> `consumed`)
-- Safe, idempotent migration. Run once in Supabase SQL Editor after Migration 017.
-- ============================================================================

ALTER TABLE public.correction_requests
  ADD COLUMN IF NOT EXISTS consumed_at timestamptz NULL;

DO $$
DECLARE
  v_conname text;
BEGIN
  SELECT conname INTO v_conname
  FROM pg_constraint
  WHERE conrelid = 'public.correction_requests'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) ILIKE '%status%';

  IF v_conname IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.correction_requests DROP CONSTRAINT %I', v_conname);
  END IF;
END $$;

ALTER TABLE public.correction_requests
  ADD CONSTRAINT correction_requests_status_check
  CHECK (status IN ('pending', 'approved', 'consumed', 'rejected'));

CREATE INDEX IF NOT EXISTS idx_correction_requests_tuition_record_status
  ON public.correction_requests(tuition_id, record_type, record_id, status);

NOTIFY pgrst, 'reload schema';
