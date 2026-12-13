-- Let authorized business managers maintain collaboration milestone progress.
-- Collaborators retain the existing read-only visibility policy.
REVOKE ALL ON TABLE public.milestones FROM authenticated;

REVOKE INSERT (id, collaboration_id, title, description, status, due_date, completed_at, sort_order, created_at, updated_at),
       UPDATE (id, collaboration_id, title, description, status, due_date, completed_at, sort_order, created_at, updated_at)
ON TABLE public.milestones FROM authenticated;

GRANT SELECT ON TABLE public.milestones TO authenticated;
GRANT INSERT (collaboration_id, title, description, due_date, sort_order)
ON TABLE public.milestones TO authenticated;
GRANT UPDATE (status)
ON TABLE public.milestones TO authenticated;

DROP POLICY IF EXISTS "Business managers can create milestones" ON public.milestones;
CREATE POLICY "Business managers can create milestones"
ON public.milestones
FOR INSERT TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.collaborations AS c
    JOIN public.business_members AS bm ON bm.business_id = c.business_id
    WHERE c.id = milestones.collaboration_id
      AND bm.user_id = (SELECT auth.uid())
      AND bm.role IN ('owner', 'admin', 'project_manager')
      AND c.status = 'active'
  )
);

DROP POLICY IF EXISTS "Business managers can update milestone progress" ON public.milestones;
CREATE POLICY "Business managers can update milestone progress"
ON public.milestones
FOR UPDATE TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.collaborations AS c
    JOIN public.business_members AS bm ON bm.business_id = c.business_id
    WHERE c.id = milestones.collaboration_id
      AND bm.user_id = (SELECT auth.uid())
      AND bm.role IN ('owner', 'admin', 'project_manager')
      AND c.status = 'active'
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.collaborations AS c
    JOIN public.business_members AS bm ON bm.business_id = c.business_id
    WHERE c.id = milestones.collaboration_id
      AND bm.user_id = (SELECT auth.uid())
      AND bm.role IN ('owner', 'admin', 'project_manager')
      AND c.status = 'active'
  )
);

CREATE OR REPLACE FUNCTION private.set_milestone_completion_timestamp()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF NEW.status = 'completed' THEN
    NEW.completed_at := COALESCE(NEW.completed_at, pg_catalog.now());
  ELSE
    NEW.completed_at := NULL;
  END IF;
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.set_milestone_completion_timestamp()
FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS milestones_set_completion_timestamp ON public.milestones;
CREATE TRIGGER milestones_set_completion_timestamp
BEFORE INSERT OR UPDATE OF status ON public.milestones
FOR EACH ROW
EXECUTE FUNCTION private.set_milestone_completion_timestamp();

COMMENT ON POLICY "Business managers can create milestones" ON public.milestones IS
'Only active-collaboration business owners, admins, and project managers can add milestones.';
COMMENT ON POLICY "Business managers can update milestone progress" ON public.milestones IS
'Only active-collaboration business owners, admins, and project managers can update milestone status.';
