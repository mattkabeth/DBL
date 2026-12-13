-- A review row must exist before its revision request can reference it.
-- Keep the entire transition in one transaction via an AFTER INSERT trigger.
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

  SELECT s.* INTO v_submission
  FROM public.submissions AS s
  WHERE s.id = NEW.submission_id FOR UPDATE;

  IF v_submission.id IS NULL OR v_submission.status <> 'submitted' THEN
    RAISE EXCEPTION USING ERRCODE = '55000',
      MESSAGE = 'Only the current submitted version can be reviewed.';
  END IF;

  SELECT d.* INTO v_deliverable
  FROM public.deliverables AS d
  WHERE d.id = v_submission.deliverable_id;

  SELECT c.business_id, c.status
    INTO v_business_id, v_collaboration_status
  FROM public.collaborations AS c
  WHERE c.id = v_submission.collaboration_id;

  IF v_collaboration_status <> 'active'
     OR NOT EXISTS (
       SELECT 1 FROM public.business_members AS bm
       WHERE bm.business_id = v_business_id
         AND bm.user_id = v_user_id
         AND bm.role IN ('owner', 'admin', 'project_manager', 'reviewer')
     ) THEN
    RAISE EXCEPTION USING ERRCODE = '42501',
      MESSAGE = 'You do not have permission to review this collaboration.';
  END IF;

  IF NEW.decision IN ('revision_requested', 'rejected')
     AND (
       NULLIF(pg_catalog.btrim(NEW.feedback), '') IS NULL
       OR pg_catalog.char_length(pg_catalog.btrim(NEW.feedback)) < 8
     ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Add clear feedback of at least eight characters for this decision.';
  END IF;

  UPDATE public.submissions SET status = NEW.decision WHERE id = NEW.submission_id;
  UPDATE public.deliverables
  SET status = NEW.decision, updated_at = pg_catalog.now()
  WHERE id = v_submission.deliverable_id;

  IF NEW.decision = 'revision_requested' THEN
    INSERT INTO public.revision_requests (
      submission_id, review_id, requested_by, instructions
    ) VALUES (
      NEW.submission_id, NEW.id, v_user_id, pg_catalog.btrim(NEW.feedback)
    );
  ELSIF NEW.decision = 'approved' THEN
    v_contribution_description := pg_catalog.concat_ws(
      E'\n\n', v_submission.submission_text, v_submission.external_url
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
      collaboration_id, collaboration_member_id, deliverable_id, submission_id,
      title, description, contribution_type, evidence, status
    ) VALUES (
      v_submission.collaboration_id, v_submission.submitted_by,
      v_submission.deliverable_id, v_submission.id,
      COALESCE(v_deliverable.title, 'Approved deliverable'),
      COALESCE(NULLIF(v_contribution_description, ''), 'Approved deliverable submission'),
      'other', COALESCE(v_evidence, '[]'::jsonb), 'submitted'
    );
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.apply_submission_review()
FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS submission_reviews_apply_workflow ON public.submission_reviews;
CREATE TRIGGER submission_reviews_apply_workflow
AFTER INSERT ON public.submission_reviews
FOR EACH ROW EXECUTE FUNCTION private.apply_submission_review();
