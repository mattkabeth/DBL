-- Keep the private submission bucket MIME allowlist aligned with supported file extensions.
UPDATE storage.buckets
SET allowed_mime_types = (
  SELECT pg_catalog.array_agg(DISTINCT mime ORDER BY mime)
  FROM pg_catalog.unnest(
    COALESCE(allowed_mime_types, ARRAY[]::text[]) || ARRAY['text/css']::text[]
  ) AS allowed(mime)
)
WHERE id = 'submission-files'
  AND NOT (COALESCE(allowed_mime_types, ARRAY[]::text[]) @> ARRAY['text/css']::text[]);
