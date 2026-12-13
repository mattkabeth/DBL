-- Private submission attachments: no public URLs and no unrestricted Storage access.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'submission-files',
  'submission-files',
  false,
  10485760,
  ARRAY[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/plain',
    'text/markdown',
    'text/csv',
    'application/json',
    'image/png',
    'image/jpeg',
    'image/webp',
    'text/html',
    'text/css',
    'text/javascript',
    'application/javascript'
  ]::text[]
)
ON CONFLICT (id) DO UPDATE
SET name = EXCLUDED.name,
    public = false,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

ALTER TABLE public.submissions
  ADD COLUMN IF NOT EXISTS storage_paths text[] NOT NULL DEFAULT ARRAY[]::text[];

DO $block$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.submissions'::regclass
      AND conname = 'submissions_storage_paths_limit'
  ) THEN
    ALTER TABLE public.submissions
      ADD CONSTRAINT submissions_storage_paths_limit
      CHECK (pg_catalog.cardinality(storage_paths) <= 5);
  END IF;
END;
$block$;

GRANT SELECT (storage_paths) ON public.submissions TO authenticated;
GRANT INSERT (storage_paths) ON public.submissions TO authenticated;

CREATE OR REPLACE FUNCTION private.can_access_submission_storage_object(
  p_bucket_id text,
  p_name text,
  p_operation text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_folders text[];
  v_collaboration_id uuid;
  v_deliverable_id uuid;
  v_uploader_id uuid;
  v_filename text;
BEGIN
  IF p_bucket_id IS DISTINCT FROM 'submission-files'
     OR p_operation NOT IN ('upload', 'read', 'delete')
     OR p_name IS NULL THEN
    RETURN false;
  END IF;

  v_folders := storage.foldername(p_name);
  v_filename := storage.filename(p_name);

  IF pg_catalog.cardinality(v_folders) <> 3
     OR v_folders[1] !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR v_folders[2] !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR v_folders[3] !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR v_filename !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](pdf|docx|xlsx|txt|md|csv|json|png|jpe?g|webp|html|css|js|ts)$' THEN
    RETURN false;
  END IF;

  v_collaboration_id := v_folders[1]::uuid;
  v_deliverable_id := v_folders[2]::uuid;
  v_uploader_id := v_folders[3]::uuid;

  IF p_operation = 'upload' THEN
    RETURN v_uploader_id = auth.uid()
      AND EXISTS (
        SELECT 1
        FROM public.collaborations AS c
        JOIN public.deliverables AS d
          ON d.collaboration_id = c.id
        JOIN public.collaboration_members AS cm
          ON cm.collaboration_id = c.id
        WHERE c.id = v_collaboration_id
          AND c.status = 'active'
          AND d.id = v_deliverable_id
          AND cm.user_id = auth.uid()
          AND cm.status = 'active'
      );
  ELSIF p_operation = 'read' THEN
    RETURN EXISTS (
      SELECT 1
      FROM public.collaboration_members AS cm
      WHERE cm.collaboration_id = v_collaboration_id
        AND cm.user_id = auth.uid()
        AND cm.status = 'active'
    )
    OR EXISTS (
      SELECT 1
      FROM public.collaborations AS c
      JOIN public.business_members AS bm
        ON bm.business_id = c.business_id
      WHERE c.id = v_collaboration_id
        AND bm.user_id = auth.uid()
        AND bm.role IN ('owner', 'admin', 'project_manager', 'reviewer')
    );
  ELSIF p_operation = 'delete' THEN
    RETURN v_uploader_id = auth.uid()
      AND EXISTS (
        SELECT 1
        FROM public.collaborations AS c
        JOIN public.collaboration_members AS cm
          ON cm.collaboration_id = c.id
        WHERE c.id = v_collaboration_id
          AND c.status = 'active'
          AND cm.user_id = auth.uid()
          AND cm.status = 'active'
      )
      AND EXISTS (
        SELECT 1
        FROM public.deliverables AS d
        WHERE d.id = v_deliverable_id
          AND d.collaboration_id = v_collaboration_id
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.submissions AS s
        WHERE s.collaboration_id = v_collaboration_id
          AND s.deliverable_id = v_deliverable_id
          AND s.storage_paths @> ARRAY[p_name]::text[]
      );
  END IF;

  RETURN false;
END;
$function$;

REVOKE ALL ON FUNCTION private.can_access_submission_storage_object(text, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.can_access_submission_storage_object(text, text, text)
  TO authenticated;

DROP POLICY IF EXISTS "DBBLE collaboration members can read submission files" ON storage.objects;
DROP POLICY IF EXISTS "DBBLE active collaborators can upload submission files" ON storage.objects;
DROP POLICY IF EXISTS "DBBLE uploaders can delete unsubmitted files" ON storage.objects;

CREATE POLICY "DBBLE collaboration members can read submission files"
ON storage.objects
FOR SELECT
TO authenticated
USING (private.can_access_submission_storage_object(bucket_id, name, 'read'));

CREATE POLICY "DBBLE active collaborators can upload submission files"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (private.can_access_submission_storage_object(bucket_id, name, 'upload'));

CREATE POLICY "DBBLE uploaders can delete unsubmitted files"
ON storage.objects
FOR DELETE
TO authenticated
USING (private.can_access_submission_storage_object(bucket_id, name, 'delete'));

CREATE OR REPLACE FUNCTION private.prepare_collaboration_submission()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_collaboration_id uuid;
  v_collaboration_status text;
  v_latest_status text;
  v_next_version integer;
  v_storage_path text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '28000',
      MESSAGE = 'A signed-in collaborator is required to submit work.';
  END IF;

  SELECT d.collaboration_id
    INTO v_collaboration_id
  FROM public.deliverables AS d
  WHERE d.id = NEW.deliverable_id
  FOR UPDATE;

  IF v_collaboration_id IS NULL
     OR NEW.collaboration_id IS DISTINCT FROM v_collaboration_id THEN
    RAISE EXCEPTION USING ERRCODE = '23503',
      MESSAGE = 'The deliverable does not belong to this collaboration.';
  END IF;

  SELECT c.status
    INTO v_collaboration_status
  FROM public.collaborations AS c
  WHERE c.id = v_collaboration_id;

  IF v_collaboration_status <> 'active' THEN
    RAISE EXCEPTION USING ERRCODE = '55000',
      MESSAGE = 'Submissions are only accepted for active collaborations.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.collaboration_members AS cm
    WHERE cm.id = NEW.submitted_by
      AND cm.collaboration_id = v_collaboration_id
      AND cm.user_id = v_user_id
      AND cm.status = 'active'
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '42501',
      MESSAGE = 'You must be an active member of this collaboration to submit work.';
  END IF;

  NEW.collaboration_id := v_collaboration_id;
  NEW.submission_text := NULLIF(pg_catalog.btrim(NEW.submission_text), '');
  NEW.file_urls := COALESCE(NEW.file_urls, ARRAY[]::text[]);
  NEW.external_url := NULLIF(pg_catalog.btrim(NEW.external_url), '');
  NEW.storage_paths := COALESCE(NEW.storage_paths, ARRAY[]::text[]);

  IF NEW.submission_text IS NULL
     AND NEW.external_url IS NULL
     AND pg_catalog.cardinality(NEW.file_urls) = 0
     AND pg_catalog.cardinality(NEW.storage_paths) = 0 THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Add notes, a link, or at least one private attachment to submit your work.';
  END IF;

  IF NEW.submission_text IS NOT NULL
     AND pg_catalog.char_length(NEW.submission_text) > 4000 THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Submission notes must be 4,000 characters or fewer.';
  END IF;

  IF NEW.external_url IS NOT NULL
     AND NEW.external_url !~* '^https://[^[:space:]]+$' THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Submission links must use HTTPS.';
  END IF;

  IF pg_catalog.cardinality(NEW.file_urls) > 5
     OR EXISTS (
       SELECT 1 FROM pg_catalog.unnest(NEW.file_urls) AS f(url)
       WHERE f.url !~* '^https://[^[:space:]]+$'
     ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Up to five HTTPS file links are allowed.';
  END IF;

  IF pg_catalog.cardinality(NEW.storage_paths) > 5
     OR pg_catalog.cardinality(NEW.storage_paths) <>
        pg_catalog.cardinality(ARRAY(
          SELECT DISTINCT p.path
          FROM pg_catalog.unnest(NEW.storage_paths) AS p(path)
        )) THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Up to five distinct private attachments are allowed.';
  END IF;

  FOREACH v_storage_path IN ARRAY NEW.storage_paths LOOP
    IF v_storage_path !~* (
      '^' || v_collaboration_id::text || '/' ||
      NEW.deliverable_id::text || '/' ||
      v_user_id::text ||
      '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](pdf|docx|xlsx|txt|md|csv|json|png|jpe?g|webp|html|css|js|ts)$'
    ) THEN
      RAISE EXCEPTION USING ERRCODE = '23514',
        MESSAGE = 'A private attachment path does not belong to this submission.';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM storage.objects AS o
      WHERE o.bucket_id = 'submission-files'
        AND o.name = v_storage_path
    ) THEN
      RAISE EXCEPTION USING ERRCODE = '23514',
        MESSAGE = 'A private attachment must be uploaded before submission.';
    END IF;
  END LOOP;

  SELECT s.status, COALESCE(pg_catalog.max(s.version), 0) + 1
    INTO v_latest_status, v_next_version
  FROM public.submissions AS s
  WHERE s.deliverable_id = NEW.deliverable_id
  GROUP BY s.status
  ORDER BY pg_catalog.max(s.version) DESC
  LIMIT 1;

  IF v_latest_status IS NOT NULL AND v_latest_status <> 'revision_requested' THEN
    RAISE EXCEPTION USING ERRCODE = '55000',
      MESSAGE = 'This deliverable already has a submission awaiting review or a final decision.';
  END IF;

  IF v_latest_status = 'revision_requested' THEN
    UPDATE public.revision_requests AS rr
    SET status = 'addressed',
        addressed_at = pg_catalog.now()
    WHERE rr.submission_id = (
      SELECT s.id FROM public.submissions AS s
      WHERE s.deliverable_id = NEW.deliverable_id
      ORDER BY s.version DESC
      LIMIT 1
    )
      AND rr.status = 'open';
  END IF;

  NEW.version := COALESCE(v_next_version, 1);
  NEW.status := 'submitted';
  NEW.submitted_at := pg_catalog.now();

  UPDATE public.deliverables
  SET status = 'submitted',
      updated_at = pg_catalog.now()
  WHERE id = NEW.deliverable_id;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.prepare_collaboration_submission()
  FROM PUBLIC, anon, authenticated, service_role;
