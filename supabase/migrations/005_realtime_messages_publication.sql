-- ============================================================================
-- BatchFlow Migration 005: Enable Supabase Realtime Publication
-- Paste and run once in Supabase SQL Editor. Fully idempotent.
-- ============================================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'portal_messages'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.portal_messages;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'students'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.students;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'fees'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.fees;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'homework'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.homework;
    END IF;
  END IF;
END
$$;
