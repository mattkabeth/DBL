-- Application inserts always begin pending and belong to Talent accounts.
drop policy if exists "Users can submit their own applications"
  on public.applications;

create policy "Users can submit their own applications"
on public.applications
for insert
to authenticated
with check (
  applicant_id = (select auth.uid())
  and status = 'pending'
  and exists (
    select 1
    from public.projects as p
    join public.profiles as applicant
      on applicant.id = (select auth.uid())
    where p.id = applications.project_id
      and p.status = 'published'
      and applicant.account_type = 'Talent'
      and not exists (
        select 1
        from public.business_members as bm
        where bm.business_id = p.business_id
          and bm.user_id = (select auth.uid())
      )
  )
);

-- Acceptance remains private to the database trigger; it is not exposed as an RPC.
create or replace function private.enforce_application_acceptance_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_business_id uuid;
  v_project_status text;
  v_max_contributors integer;
  v_collaboration_id uuid;
  v_active_member_count integer;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'pending' then
      raise exception using
        errcode = '23514',
        message = 'New applications must start in pending status.';
    end if;

    new.reviewed_by := null;
    new.reviewed_at := null;
    return new;
  end if;

  if new.status = 'accepted' and old.status is distinct from 'accepted' then
    if v_user_id is null then
      raise exception using
        errcode = '28000',
        message = 'A signed-in business reviewer is required to accept an application.';
    end if;

    select p.business_id, p.status, p.max_contributors
      into v_business_id, v_project_status, v_max_contributors
    from public.projects as p
    where p.id = new.project_id
    for update;

    if v_business_id is null or v_project_status <> 'published' then
      raise exception using
        errcode = '55000',
        message = 'This project is no longer accepting applications.';
    end if;

    if not exists (
      select 1
      from public.business_members as bm
      where bm.business_id = v_business_id
        and bm.user_id = v_user_id
        and bm.role in ('owner', 'admin', 'project_manager', 'reviewer')
    ) then
      raise exception using
        errcode = '42501',
        message = 'You do not have permission to accept applications for this business.';
    end if;

    select c.id
      into v_collaboration_id
    from public.collaborations as c
    where c.project_id = new.project_id
      and c.status = 'active'
    for update;

    if v_collaboration_id is null then
      insert into public.collaborations (project_id, business_id, status)
      values (new.project_id, v_business_id, 'active')
      returning id into v_collaboration_id;
    end if;

    select count(*)::integer
      into v_active_member_count
    from public.collaboration_members as cm
    where cm.collaboration_id = v_collaboration_id
      and cm.status = 'active';

    if v_active_member_count >= v_max_contributors then
      raise exception using
        errcode = '54000',
        message = 'This project has already reached its contributor limit.';
    end if;

    if exists (
      select 1
      from public.collaboration_members as cm
      where cm.collaboration_id = v_collaboration_id
        and cm.user_id = new.applicant_id
    ) then
      raise exception using
        errcode = '23505',
        message = 'This applicant is already a member of the project collaboration.';
    end if;

    insert into public.collaboration_members (
      collaboration_id,
      user_id,
      source_application_id,
      role,
      status
    )
    values (
      v_collaboration_id,
      new.applicant_id,
      new.id,
      case when v_active_member_count = 0 then 'lead' else 'contributor' end,
      'active'
    );

    new.reviewed_by := v_user_id;
    new.reviewed_at := coalesce(new.reviewed_at, now());
    new.updated_at := now();

    if v_active_member_count + 1 >= v_max_contributors then
      update public.projects
      set status = 'closed',
          updated_at = now()
      where id = new.project_id;
    end if;
  end if;

  return new;
end;
$function$;

revoke all on function private.enforce_application_acceptance_membership()
  from public, anon, authenticated, service_role;

drop trigger if exists applications_reject_non_pending_insert
  on public.applications;

create trigger applications_reject_non_pending_insert
before insert on public.applications
for each row
execute function private.enforce_application_acceptance_membership();

drop trigger if exists applications_require_active_membership_on_accept
  on public.applications;

create trigger applications_require_active_membership_on_accept
before update of status on public.applications
for each row
execute function private.enforce_application_acceptance_membership();

drop function if exists public.review_application(uuid, text);
