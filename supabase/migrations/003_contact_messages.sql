-- ============================================================================
-- Optional Incremental Migration 003: Platform Contact Us Messages Inbox
-- Safe to run multiple times (idempotent). Does NOT alter tenant tables/RLS.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.contact_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_code text NOT NULL,
  name text NOT NULL,
  phone text NOT NULL,
  email text NOT NULL,
  topic text NOT NULL,
  institute_name text DEFAULT '',
  message text NOT NULL,
  email_delivered boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'replied', 'resolved')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_contact_messages_created_at
  ON public.contact_messages(created_at DESC);

ALTER TABLE public.contact_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS contact_messages_public_insert ON public.contact_messages;
CREATE POLICY contact_messages_public_insert ON public.contact_messages
  FOR INSERT
  WITH CHECK (
    char_length(trim(name)) > 0
    AND char_length(trim(email)) > 0
    AND char_length(trim(message)) >= 8
  );

DROP POLICY IF EXISTS contact_messages_admin_select ON public.contact_messages;
CREATE POLICY contact_messages_admin_select ON public.contact_messages
  FOR SELECT
  USING (public.get_my_role() = 'super_admin');

DROP POLICY IF EXISTS contact_messages_admin_update ON public.contact_messages;
CREATE POLICY contact_messages_admin_update ON public.contact_messages
  FOR UPDATE
  USING (public.get_my_role() = 'super_admin')
  WITH CHECK (public.get_my_role() = 'super_admin');

DROP POLICY IF EXISTS contact_messages_admin_delete ON public.contact_messages;
CREATE POLICY contact_messages_admin_delete ON public.contact_messages
  FOR DELETE
  USING (public.get_my_role() = 'super_admin');
