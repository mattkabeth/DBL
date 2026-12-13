-- Allow a contributor to read the collaboration record they are assigned to.
create policy "Collaborators can view their collaborations"
on public.collaborations
for select
to authenticated
using (
  exists (
    select 1
    from public.collaboration_members as cm
    where cm.collaboration_id = collaborations.id
      and cm.user_id = (select auth.uid())
  )
);

-- Let a business review professional profile details only after a person
-- has applied to one of that business's projects.
create policy "Business members can view applicant profiles"
on public.profiles
for select
to authenticated
using (
  exists (
    select 1
    from public.applications as a
    join public.projects as p on p.id = a.project_id
    join public.business_members as bm on bm.business_id = p.business_id
    where a.applicant_id = profiles.id
      and bm.user_id = (select auth.uid())
  )
);
