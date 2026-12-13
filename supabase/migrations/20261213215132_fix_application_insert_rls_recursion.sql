create or replace function private.current_user_is_talent()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select (select auth.uid()) is not null
    and exists (
      select 1
      from public.profiles as p
      where p.id = (select auth.uid())
        and p.account_type = 'Talent'
    );
$function$;

revoke all on function private.current_user_is_talent() from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.current_user_is_talent() to authenticated;

drop policy if exists "Users can submit their own applications"
  on public.applications;

create policy "Users can submit their own applications"
on public.applications
for insert
to authenticated
with check (
  applicant_id = (select auth.uid())
  and status = 'pending'
  and (select private.current_user_is_talent())
  and exists (
    select 1
    from public.projects as p
    where p.id = applications.project_id
      and p.status = 'published'
      and not exists (
        select 1
        from public.business_members as bm
        where bm.business_id = p.business_id
          and bm.user_id = (select auth.uid())
      )
  )
);
