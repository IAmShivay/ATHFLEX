-- Style details redesign (new fields, relaxed legacy columns) and larger tech pack uploads.

ALTER TABLE techpacks ALTER COLUMN theme DROP NOT NULL;
ALTER TABLE techpacks ALTER COLUMN color_family DROP NOT NULL;
ALTER TABLE techpacks ALTER COLUMN tpg_code DROP NOT NULL;

ALTER TABLE techpacks ADD COLUMN IF NOT EXISTS gender text;
ALTER TABLE techpacks ADD COLUMN IF NOT EXISTS category text;
ALTER TABLE techpacks ADD COLUMN IF NOT EXISTS fit text;
ALTER TABLE techpacks ADD COLUMN IF NOT EXISTS sleeve text;
ALTER TABLE techpacks ADD COLUMN IF NOT EXISTS reference_techpack_id integer REFERENCES techpacks(id) ON DELETE SET NULL;
ALTER TABLE techpacks ADD COLUMN IF NOT EXISTS target_launch_date date;
ALTER TABLE techpacks ADD COLUMN IF NOT EXISTS merchandiser_id integer REFERENCES users(id);
ALTER TABLE techpacks ADD COLUMN IF NOT EXISTS feature_tags text[] NOT NULL DEFAULT '{}';
ALTER TABLE techpacks ADD COLUMN IF NOT EXISTS channels text[] NOT NULL DEFAULT '{}';
ALTER TABLE techpacks ADD COLUMN IF NOT EXISTS selling_points text;

CREATE INDEX IF NOT EXISTS techpacks_reference_idx ON techpacks (reference_techpack_id);
CREATE INDEX IF NOT EXISTS techpacks_merchandiser_idx ON techpacks (merchandiser_id);

UPDATE techpacks
SET selling_points = key_features
WHERE selling_points IS NULL AND key_features IS NOT NULL;

UPDATE techpacks
SET channels = ARRAY['Website']
WHERE d2c_exclusive = true AND cardinality(channels) = 0;

DO $$
DECLARE
  constraint_name text;
BEGIN
  FOR constraint_name IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'techpack_files'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%5242880%'
  LOOP
    EXECUTE format('ALTER TABLE techpack_files DROP CONSTRAINT %I', constraint_name);
  END LOOP;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'techpack_files'::regclass AND conname = 'techpack_files_size_bytes_check'
  ) THEN
    ALTER TABLE techpack_files
      ADD CONSTRAINT techpack_files_size_bytes_check CHECK (size_bytes > 0 AND size_bytes <= 104857600);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS techpack_staged_uploads (
  id uuid PRIMARY KEY,
  category text NOT NULL CHECK (category IN ('front','back','other')),
  original_name text NOT NULL,
  mime_type text NOT NULL,
  size_bytes integer NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 104857600),
  content bytea,
  storage_backend text NOT NULL DEFAULT 'database',
  object_key text,
  object_bucket text,
  uploaded_by integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT techpack_staged_uploads_storage_check CHECK (
    (storage_backend = 'database' AND content IS NOT NULL AND object_key IS NULL AND object_bucket IS NULL) OR
    (storage_backend = 'r2' AND content IS NULL AND object_key IS NOT NULL AND object_bucket IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS techpack_staged_uploads_created_idx ON techpack_staged_uploads (created_at);
