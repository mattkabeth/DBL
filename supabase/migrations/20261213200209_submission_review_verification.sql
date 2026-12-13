-- DBBLE submission, review, and contribution verification lifecycle.
-- Client writes are column-scoped and every transition is validated in private triggers.

-- Create collaboration deliverable rows from the project brief as the first member is added.
CREATE OR REPLACE FUNCTION private.seed_collaboration_deliverables_after_member_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_project_id uuid;
  v_deliverables jsonb;
  v_project_criteria jsonb;
BEGIN
  SELECT c.project_id, p.deliverables, p.acceptance_criteria
    INTO v_project_id, v_deliverables, v_project_criteria
  FROM public.collaborations AS c
  JOIN public.projects AS p ON p.id = c.project_id
  WHERE c.id = NEW.collaboration_id
  FOR UPDATE OF p;

  IF v_project_id IS NULL OR EXISTS (
    SELECT 1 FROM public.deliverables AS d
    WHERE d.collaboration_id = NEW.collaboration_id
  ) THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.deliverables (
    collaboration_id, title, description, acceptance_criteria
  )
  SELECT
    NEW.collaboration_id,
    COALESCE(
      CASE
        WHEN pg_catalog.jsonb_typeof(item.value) = 'string'
          THEN NULLIF(pg_catalog.btrim(item.value #>> '{}'), '')
        WHEN pg_catalog.jsonb_typeof(item.value) = 'object'
          THEN COALESCE(
            NULLIF(pg_catalog.btrim(item.value ->> 'title'), ''),
            NULLIF(pg_catalog.btrim(item.value ->> 'name'), ''),
            NULLIF(pg_catalog.btrim(item.value ->> 'description'), '')
          )
        ELSE NULL
      END,
      'Deliverable ' || item.ordinality::text
    ),
    CASE
      WHEN pg_catalog.jsonb_typeof(item.value) = 'object'
        THEN NULLIF(pg_catalog.btrim(item.value ->> 'description'), '')
      ELSE NULL
    END,
    CASE
      WHEN pg_catalog.jsonb_typeof(item.value) = 'object'
        AND pg_catalog.jsonb_typeof(item.value -> 'acceptance_criteria') = 'array'
        THEN item.value -> 'acceptance_criteria'
      WHEN pg_catalog.jsonb_typeof(v_project_criteria) = 'array'
        THEN v_project_criteria
      ELSE '[]'::jsonb
    END
  FROM pg_catalog.jsonb_array_elements(
    CASE
      WHEN pg_catalog.jsonb_typeof(v_deliverables) = 'array'
        THEN v_deliverables
      ELSE '[]'::jsonb
    END
  ) WITH ORDINALITY AS item(value, ordinality);

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.seed_collaboration_deliverables_after_member_insert()
FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS collaboration_members_seed_deliverables ON public.collaboration_members;
CREATE TRIGGER collaboration_members_seed_deliverables
AFTER INSERT ON public.collaboration_members
FOR EACH ROW
EXECUTE FUNCTION private.seed_collaboration_deliverables_after_member_insert();

-- Backfill any collaboration spaces created before this trigger existed.
INSERT INTO public.deliverables (collaboration_id, title, description, acceptance_criteria)
SELECT
  c.id,
  COALESCE(
    CASE
      WHEN pg_catalog.jsonb_typeof(item.value) = 'string'
        THEN NULLIF(pg_catalog.btrim(item.value #>> '{}'), '')
      WHEN pg_catalog.jsonb_typeof(item.value) = 'object'
        THEN COALESCE(
          NULLIF(pg_catalog.btrim(item.value ->> 'title'), ''),
          NULLIF(pg_catalog.btrim(item.value ->> 'name'), ''),
          NULLIF(pg_catalog.btrim(item.value ->> 'description'), '')
        )
      ELSE NULL
    END,
    'Deliverable ' || item.ordinality::text
  ),
  CASE WHEN pg_catalog.jsonb_typeof(item.value) = 'object'
    THEN NULLIF(pg_catalog.btrim(item.value ->> 'description'), '')
    ELSE NULL
  END,
  CASE
    WHEN pg_catalog.jsonb_typeof(item.value) = 'object'
      AND pg_catalog.jsonb_typeof(item.value -> 'acceptance_criteria') = 'array'
      THEN item.value -> 'acceptance_criteria'
    WHEN pg_catalog.jsonb_typeof(p.acceptance_criteria) = 'array'
      THEN p.acceptance_criteria
    ELSE '[]'::jsonb
  END
FROM public.collaborations AS c
JOIN public.projects AS p ON p.id = c.project_id
CROSS JOIN LATERAL pg_catalog.jsonb_array_elements(
  CASE
    WHEN pg_catalog.jsonb_typeof(p.deliverables) = 'array'
      THEN p.deliverables
    ELSE '[]'::jsonb
  END
) WITH ORDINALITY AS item(value, ordinality)
WHERE NOT EXISTS (
  SELECT 1 FROM public.deliverables AS existing
  WHERE existing.collaboration_id = c.id
);

-- Accept only active collaboration members; derive version and status server-side.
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

  IF NEW.submission_text IS NULL
     AND NEW.external_url IS NULL
     AND pg_catalog.cardinality(NEW.file_urls) = 0 THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Add notes or at least one secure link to submit your work.';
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

DROP TRIGGER IF EXISTS submissions_prepare_collaboration_submission ON public.submissions;
CREATE TRIGGER submissions_prepare_collaboration_submission
BEFORE INSERT ON public.submissions
FOR EACH ROW
EXECUTE FUNCTION private.prepare_collaboration_submission();

-- A business reviewer can issue one append-only decision for the current submission.
CREATE OR REPLACE FUNCTION private.apply_submission_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_submission public.submissions%ROWTYPE;
  v_deliverable public.deliverables%ROWTYPE;
  v_business_id uuid;
  v_collaboration_status text;
  v_contribution_description text;
  v_evidence jsonb;
BEGIN
  IF v_user_id IS NULL OR NEW.reviewer_id IS DISTINCT FROM v_user_id THEN
    RAISE EXCEPTION USING ERRCODE = '42501',
      MESSAGE = 'You can only review work as your own signed-in account.';
  END IF;

  SELECT s.*
    INTO v_submission
  FROM public.submissions AS s
  WHERE s.id = NEW.submission_id
  FOR UPDATE;

  IF v_submission.id IS NULL OR v_submission.status <> 'submitted' THEN
    RAISE EXCEPTION USING ERRCODE = '55000',
      MESSAGE = 'Only the current submitted version can be reviewed.';
  END IF;

  SELECT d.*
    INTO v_deliverable
  FROM public.deliverables AS d
  WHERE d.id = v_submission.deliverable_id;

  SELECT c.business_id, c.status
    INTO v_business_id, v_collaboration_status
  FROM public.collaborations AS c
  WHERE c.id = v_submission.collaboration_id;

  IF v_collaboration_status <> 'active'
     OR NOT EXISTS (
       SELECT 1
       FROM public.business_members AS bm
       WHERE bm.business_id = v_business_id
         AND bm.user_id = v_user_id
         AND bm.role IN ('owner', 'admin', 'project_manager', 'reviewer')
     ) THEN
    RAISE EXCEPTION USING ERRCODE = '42501',
      MESSAGE = 'You do not have permission to review this collaboration.';
  END IF;

  NEW.reviewer_id := v_user_id;
  NEW.created_at := pg_catalog.now();
  NEW.feedback := NULLIF(pg_catalog.btrim(NEW.feedback), '');

  IF NEW.decision IN ('revision_requested', 'rejected')
     AND (NEW.feedback IS NULL OR pg_catalog.char_length(NEW.feedback) < 8) THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Add clear feedback of at least eight characters for this decision.';
  END IF;

  UPDATE public.submissions
  SET status = NEW.decision
  WHERE id = NEW.submission_id;

  UPDATE public.deliverables
  SET status = NEW.decision,
      updated_at = pg_catalog.now()
  WHERE id = v_submission.deliverable_id;

  IF NEW.decision = 'revision_requested' THEN
    INSERT INTO public.revision_requests (
      submission_id, review_id, requested_by, instructions
    ) VALUES (
      NEW.submission_id, NEW.id, v_user_id, NEW.feedback
    );
  ELSIF NEW.decision = 'approved' THEN
    v_contribution_description := pg_catalog.concat_ws(
      E'\n\n',
      v_submission.submission_text,
      v_submission.external_url
    );

    SELECT COALESCE(pg_catalog.jsonb_agg(link.url), '[]'::jsonb)
      INTO v_evidence
    FROM (
      SELECT v_submission.external_url AS url
      WHERE v_submission.external_url IS NOT NULL
      UNION ALL
      SELECT pg_catalog.unnest(v_submission.file_urls) AS url
    ) AS link;

    INSERT INTO public.contribution_records (
      collaboration_id,
      collaboration_member_id,
      deliverable_id,
      submission_id,
      title,
      description,
      contribution_type,
      evidence,
      status
    ) VALUES (
      v_submission.collaboration_id,
      v_submission.submitted_by,
      v_submission.deliverable_id,
      v_submission.id,
      COALESCE(v_deliverable.title, 'Approved deliverable'),
      COALESCE(NULLIF(v_contribution_description, ''), 'Approved deliverable submission'),
      'other',
      COALESCE(v_evidence, '[]'::jsonb),
      'submitted'
    );
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.apply_submission_review()
FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS submission_reviews_apply_workflow ON public.submission_reviews;
CREATE TRIGGER submission_reviews_apply_workflow
BEFORE INSERT ON public.submission_reviews
FOR EACH ROW
EXECUTE FUNCTION private.apply_submission_review();

-- Contribution verification is a separate append-only business decision.
CREATE OR REPLACE FUNCTION private.apply_contribution_verification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_business_id uuid;
  v_collaboration_status text;
  v_record_status text;
BEGIN
  IF v_user_id IS NULL OR NEW.verified_by IS DISTINCT FROM v_user_id THEN
    RAISE EXCEPTION USING ERRCODE = '42501',
      MESSAGE = 'You can only verify contributions as your own account.';
  END IF;

  SELECT c.business_id, c.status, cr.status
    INTO v_business_id, v_collaboration_status, v_record_status
  FROM public.contribution_records AS cr
  JOIN public.collaborations AS c ON c.id = cr.collaboration_id
  WHERE cr.id = NEW.contribution_id
  FOR UPDATE OF cr;

  IF v_record_status IS NULL
     OR v_collaboration_status NOT IN ('active', 'completed')
     OR v_record_status NOT IN ('submitted', 'under_review', 'challenged')
     OR NOT EXISTS (
       SELECT 1 FROM public.business_members AS bm
       WHERE bm.business_id = v_business_id
         AND bm.user_id = v_user_id
         AND bm.role IN ('owner', 'admin', 'project_manager', 'reviewer')
     ) THEN
    RAISE EXCEPTION USING ERRCODE = '42501',
      MESSAGE = 'You do not have permission to verify this contribution.';
  END IF;

  NEW.verified_by := v_user_id;
  NEW.created_at := pg_catalog.now();
  NEW.notes := NULLIF(pg_catalog.btrim(NEW.notes), '');

  IF NEW.decision IN ('needs_clarification', 'disputed')
     AND (NEW.notes IS NULL OR pg_catalog.char_length(NEW.notes) < 8) THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Add at least eight characters of context for this decision.';
  END IF;

  UPDATE public.contribution_records
  SET status = CASE NEW.decision
        WHEN 'verified' THEN 'verified'
        WHEN 'needs_clarification' THEN 'under_review'
        ELSE 'challenged'
      END,
      verified_at = CASE
        WHEN NEW.decision = 'verified' THEN pg_catalog.now()
        ELSE NULL
      END,
      updated_at = pg_catalog.now()
  WHERE id = NEW.contribution_id;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.apply_contribution_verification()
FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS contribution_verifications_apply_workflow ON public.contribution_verifications;
CREATE TRIGGER contribution_verifications_apply_workflow
BEFORE INSERT ON public.contribution_verifications
FOR EACH ROW
EXECUTE FUNCTION private.apply_contribution_verification();

-- Only expose the exact columns that a user can supply.
REVOKE ALL ON TABLE public.submissions FROM authenticated;
GRANT SELECT ON TABLE public.submissions TO authenticated;
GRANT INSERT (deliverable_id, submitted_by, collaboration_id, submission_text, file_urls, external_url)
ON TABLE public.submissions TO authenticated;

REVOKE ALL ON TABLE public.submission_reviews FROM authenticated;
GRANT SELECT ON TABLE public.submission_reviews TO authenticated;
GRANT INSERT (submission_id, reviewer_id, decision, feedback)
ON TABLE public.submission_reviews TO authenticated;

REVOKE ALL ON TABLE public.revision_requests FROM authenticated;
GRANT SELECT ON TABLE public.revision_requests TO authenticated;

REVOKE ALL ON TABLE public.contribution_records FROM authenticated;
GRANT SELECT ON TABLE public.contribution_records TO authenticated;

REVOKE ALL ON TABLE public.contribution_verifications FROM authenticated;
GRANT SELECT ON TABLE public.contribution_verifications TO authenticated;
GRANT INSERT (contribution_id, verified_by, decision, notes)
ON TABLE public.contribution_verifications TO authenticated;

ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submission_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contribution_verifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Active collaborators can submit deliverable work" ON public.submissions;
CREATE POLICY "Active collaborators can submit deliverable work"
ON public.submissions
FOR INSERT TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.deliverables AS d
    JOIN public.collaborations AS c ON c.id = d.collaboration_id
    JOIN public.collaboration_members AS cm
      ON cm.id = submissions.submitted_by
     AND cm.collaboration_id = d.collaboration_id
    WHERE d.id = submissions.deliverable_id
      AND d.collaboration_id = submissions.collaboration_id
      AND c.status = 'active'
      AND cm.user_id = (SELECT auth.uid())
      AND cm.status = 'active'
  )
);

DROP POLICY IF EXISTS "Business reviewers can review collaboration submissions" ON public.submission_reviews;
CREATE POLICY "Business reviewers can review collaboration submissions"
ON public.submission_reviews
FOR INSERT TO authenticated
WITH CHECK (
  reviewer_id = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1
    FROM public.submissions AS s
    JOIN public.collaborations AS c ON c.id = s.collaboration_id
    JOIN public.business_members AS bm ON bm.business_id = c.business_id
    WHERE s.id = submission_reviews.submission_id
      AND c.status = 'active'
      AND bm.user_id = (SELECT auth.uid())
      AND bm.role IN ('owner', 'admin', 'project_manager', 'reviewer')
  )
);

DROP POLICY IF EXISTS "Business reviewers can verify collaboration contributions" ON public.contribution_verifications;
CREATE POLICY "Business reviewers can verify collaboration contributions"
ON public.contribution_verifications
FOR INSERT TO authenticated
WITH CHECK (
  verified_by = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1
    FROM public.contribution_records AS cr
    JOIN public.collaborations AS c ON c.id = cr.collaboration_id
    JOIN public.business_members AS bm ON bm.business_id = c.business_id
    WHERE cr.id = contribution_verifications.contribution_id
      AND c.status IN ('active', 'completed')
      AND bm.user_id = (SELECT auth.uid())
      AND bm.role IN ('owner', 'admin', 'project_manager', 'reviewer')
  )
);
