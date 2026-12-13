-- Only expose attachment objects after their paths are associated with a persisted submission.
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
     OR v_filename IS NULL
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
        JOIN public.deliverables AS d ON d.collaboration_id = c.id
        JOIN public.collaboration_members AS cm ON cm.collaboration_id = c.id
        WHERE c.id = v_collaboration_id
          AND c.status = 'active'
          AND d.id = v_deliverable_id
          AND cm.user_id = auth.uid()
          AND cm.status = 'active'
      );
  ELSIF p_operation = 'read' THEN
    RETURN EXISTS (
      SELECT 1
      FROM public.submissions AS s
      WHERE s.collaboration_id = v_collaboration_id
        AND s.deliverable_id = v_deliverable_id
        AND s.storage_paths @> ARRAY[p_name]::text[]
        AND (
          EXISTS (
            SELECT 1
            FROM public.collaboration_members AS cm
            WHERE cm.collaboration_id = v_collaboration_id
              AND cm.user_id = auth.uid()
              AND cm.status = 'active'
          )
          OR EXISTS (
            SELECT 1
            FROM public.collaborations AS c
            JOIN public.business_members AS bm ON bm.business_id = c.business_id
            WHERE c.id = v_collaboration_id
              AND bm.user_id = auth.uid()
              AND bm.role IN ('owner', 'admin', 'project_manager', 'reviewer')
          )
        )
    );
  ELSIF p_operation = 'delete' THEN
    RETURN v_uploader_id = auth.uid()
      AND EXISTS (
        SELECT 1
        FROM public.collaborations AS c
        JOIN public.collaboration_members AS cm ON cm.collaboration_id = c.id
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
