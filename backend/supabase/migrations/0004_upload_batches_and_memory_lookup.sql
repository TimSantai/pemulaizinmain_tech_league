-- =============================================================================
-- PERLICA — Migration 0004: Upload Batches Tracking, Deduplication Index &
-- Episodic Memory Lookup Function
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Upload Batches Table (tracks file ingestion & self-healing metrics)
-- -----------------------------------------------------------------------------
CREATE TABLE public.upload_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  uploaded_by uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  source_file varchar(255) NOT NULL,
  total_rows integer NOT NULL DEFAULT 0 CHECK (total_rows >= 0),
  cleaned_rows integer NOT NULL DEFAULT 0 CHECK (cleaned_rows >= 0),
  ambiguous_rows integer NOT NULL DEFAULT 0 CHECK (ambiguous_rows >= 0),
  duplicate_rows integer NOT NULL DEFAULT 0 CHECK (duplicate_rows >= 0),
  failed_rows integer NOT NULL DEFAULT 0 CHECK (failed_rows >= 0),
  heal_retry_count smallint NOT NULL DEFAULT 0 CHECK (heal_retry_count BETWEEN 0 AND 3),
  status varchar(30) NOT NULL DEFAULT 'processing'
    CHECK (status IN ('processing', 'completed', 'needs_clarification', 'failed')),
  error_summary text,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE INDEX idx_upload_batches_uploaded_by_created
  ON public.upload_batches (uploaded_by, created_at DESC);

CREATE INDEX idx_upload_batches_status
  ON public.upload_batches (status);

COMMENT ON TABLE public.upload_batches IS
  'Tracks CSV/Excel ingestion batches and bounded Data Engineer self-healing outcomes.';

-- -----------------------------------------------------------------------------
-- 2. Row Level Security on public.upload_batches
--    - INSERT: all 4 roles may insert own batches (uploaded_by = auth.uid())
--    - SELECT: owner/ops_manager/finance_staff read all; field_staff reads own only
--    - UPDATE/DELETE: restricted to backend service_role
-- -----------------------------------------------------------------------------
ALTER TABLE public.upload_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.upload_batches FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.upload_batches FROM anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.upload_batches TO authenticated;
GRANT ALL ON TABLE public.upload_batches TO service_role;

DROP POLICY IF EXISTS upload_batches_insert_own ON public.upload_batches;
CREATE POLICY upload_batches_insert_own
  ON public.upload_batches
  FOR INSERT
  TO authenticated
  WITH CHECK (
    uploaded_by = auth.uid()
    AND public.has_any_role(ARRAY['owner', 'ops_manager', 'finance_staff', 'field_staff'])
  );

DROP POLICY IF EXISTS upload_batches_select_by_role ON public.upload_batches;
CREATE POLICY upload_batches_select_by_role
  ON public.upload_batches
  FOR SELECT
  TO authenticated
  USING (
    public.has_any_role(ARRAY['owner', 'ops_manager', 'finance_staff'])
    OR (
      public.has_any_role(ARRAY['field_staff'])
      AND uploaded_by = auth.uid()
    )
  );

-- -----------------------------------------------------------------------------
-- 3. Link public.transactions.upload_batch_id & Add Deduplication Index
-- -----------------------------------------------------------------------------
ALTER TABLE public.transactions
  ADD CONSTRAINT transactions_upload_batch_id_fkey
  FOREIGN KEY (upload_batch_id)
  REFERENCES public.upload_batches(id)
  ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_transactions_dedup_lookup
  ON public.transactions (transaction_date, amount);

-- -----------------------------------------------------------------------------
-- 4. Episodic Memory Case-Insensitive Lookup Function
--    Uses literal substring matching (position) so '%' or '_' in keywords cannot
--    act as unintended wildcards, preferring the longest matching keyword first.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.match_episodic_category(p_description text)
RETURNS varchar(100)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT em.assigned_category
  FROM public.episodic_memory em
  WHERE p_description IS NOT NULL
    AND btrim(em.keyword) <> ''
    AND position(lower(btrim(em.keyword)) IN lower(p_description)) > 0
  ORDER BY char_length(btrim(em.keyword)) DESC, em.created_at DESC
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.match_episodic_category(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.match_episodic_category(text) TO authenticated, service_role;

COMMENT ON FUNCTION public.match_episodic_category(text) IS
  'Matches a transaction description against episodic_memory case-insensitively, preferring the most specific (longest) keyword.';
