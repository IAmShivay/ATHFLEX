-- Lifecycle style status shared by the Tech packs and SKU workspaces.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'techpacks'
      AND column_name = 'status'
  ) THEN
    ALTER TABLE techpacks ADD COLUMN status text NOT NULL DEFAULT 'Monthly Plan';

    UPDATE techpacks
    SET status = CASE
      WHEN pp_status = 'approved' THEN 'Sample Approved'
      WHEN pp_status = 'rejected' THEN 'Sample On Hold'
      ELSE 'Monthly Plan'
    END;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'techpacks'::regclass AND conname = 'techpacks_status_check'
  ) THEN
    ALTER TABLE techpacks
      ADD CONSTRAINT techpacks_status_check CHECK (
        status IN (
          'On Hold',
          'Monthly Plan',
          'Future Planning',
          'In Sampling',
          'Sample On Hold',
          'Sample Approved',
          'Ready for Production',
          'PO on Hold',
          'In Production',
          'Completed / Closed'
        )
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS techpacks_status_idx ON techpacks (status);
