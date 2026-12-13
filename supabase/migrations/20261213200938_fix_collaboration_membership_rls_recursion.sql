-- Break circular RLS dependencies between collaborations and collaboration_members.
CREATE OR REPLACE FUNCTION private.current_user_is_collaboration_member(p_collaboration_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.collaboration_members AS cm
    WHERE cm.collaboration_id = p_collaboration_id
      AND cm.user_id = auth.uid()
  );
$function$;

CREATE OR REPLACE FUNCTION private.current_user_is_business_member_for_collaboration(p_collaboration_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.collaborations AS c
    JOIN public.business_members AS bm ON bm.business_id = c.business_id
    WHERE c.id = p_collaboration_id
      AND bm.user_id = auth.uid()
  );
$function$;

REVOKE ALL ON FUNCTION private.current_user_is_collaboration_member(uuid)
FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.current_user_is_business_member_for_collaboration(uuid)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.current_user_is_collaboration_member(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.current_user_is_business_member_for_collaboration(uuid) TO authenticated;

DROP POLICY IF EXISTS "Collaborators can view their collaborations" ON public.collaborations;
CREATE POLICY "Collaborators can view their collaborations"
ON public.collaborations
FOR SELECT TO authenticated
USING (private.current_user_is_collaboration_member(id));

DROP POLICY IF EXISTS "Business members can view collaboration members" ON public.collaboration_members;
CREATE POLICY "Business members can view collaboration members"
ON public.collaboration_members
FOR SELECT TO authenticated
USING (private.current_user_is_business_member_for_collaboration(collaboration_id));

COMMENT ON FUNCTION private.current_user_is_collaboration_member(uuid) IS
'RLS helper: checks whether auth.uid() has a membership row for this collaboration without recursively evaluating collaboration-member policies.';
COMMENT ON FUNCTION private.current_user_is_business_member_for_collaboration(uuid) IS
'RLS helper: checks whether auth.uid() belongs to the business associated with this collaboration without recursively evaluating collaboration policies.';
