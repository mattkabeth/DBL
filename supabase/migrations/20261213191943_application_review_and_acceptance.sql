alter table public.applications
  add column if not exists portfolio_url text;

create unique index if not exists collaborations_one_active_per_project
  on public.collaborations (project_id)
  where status = 'active';

create unique index if not exists collaboration_members_one_membership_per_application
  on public.collaboration_members (source_application_id)
  where source_application_id is not null;

create or replace function private.enforce_application_acceptance_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.status = 'accepted' and old.status is distinct from 'accepted' then
    if not exists (
      select 1
      from public.collaboration_members as cm
      where cm.source_application_id = new.id
        and cm.user_id = new.applicant_id
        and cm.status = 'active'
    ) then
      raise exception using
        errcode = '23514',
        message = 'Accept applications through the authorized review workflow.';
    end if;
  end if;

  return new;
end;
$function$;

revoke all on function private.enforce_application_acceptance_membership()
  from public, anon, authenticated, service_role;

drop trigger if exists applications_require_active_membership_on_accept
  on public.applications;

create trigger applications_require_active_membership_on_accept
before update of status on public.applications
for each row
execute function private.enforce_application_acceptance_membership();

create or replace function public.review_application(
  p_application_id uuid,
  p_decision text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_project_id uuid;
  v_business_id uuid;
  v_project_status text;
  v_opportunity_type text;
  v_max_contributors integer;
  v_applicant_id uuid;
  v_application_status text;
  v_collaboration_id uuid;
  v_active_member_count integer;
begin
  if v_user_id is null then
    raise exception using
      errcode = '28000',
      message = 'You must be signed in to review applications.';
  end if;

  if p_decision not in ('reviewing', 'accepted', 'rejected') then
    raise exception using
      errcode = '22023',
      message = 'Choose reviewing, accepted, or rejected.';
  end if;

  select a.project_id into v_project_id
  from public.applications as a
  where a.id = p_application_id;

  if v_project_id is null then
    raise exception using errcode = 'P0002',
      message = 'The application could not be found.';
  end if;

  select p.business_id, p.status, p.opportunity_type, p.max_contributors
    into v_business_id, v_project_status, v_opportunity_type, v_max_contributors
  from public.projects as p
  where p.id = v_project_id
  for update;

  if v_business_id is null then
    raise exception using errcode = 'P0002',
      message = 'The project could not be found.';
  end if;

  if not exists (
    select 1 from public.business_members as bm
    where bm.business_id = v_business_id
      and bm.user_id = v_user_id
      and bm.role in ('owner', 'admin', 'project_manager', 'reviewer')
  ) then
    raise exception using errcode = '42501',
      message = 'You do not have permission to review applications for this business.';
  end if;

  select a.applicant_id, a.status
    into v_applicant_id, v_application_status
  from public.applications as a
  where a.id = p_application_id and a.project_id = v_project_id
  for update;

  if v_applicant_id is null then
    raise exception using errcode = 'P0002',
      message = 'The application could not be found.';
  end if;

  if v_application_status = 'accepted' then
    select cm.collaboration_id into v_collaboration_id
    from public.collaboration_members as cm
    where cm.source_application_id = p_application_id
      and cm.user_id = v_applicant_id
      and cm.status = 'active';

    if v_collaboration_id is null then
      raise exception using errcode = '23514',
        message = 'This application is marked accepted but has no active collaboration membership.';
    end if;
    return v_collaboration_id;
  end if;

  if v_application_status not in ('pending', 'reviewing') then
    raise exception using errcode = '55000',
      message = 'Only pending or reviewing applications can be changed.';
  end if;

  if p_decision = 'reviewing' then
    update public.applications
    set status = 'reviewing', reviewed_by = v_user_id,
        reviewed_at = now(), updated_at = now()
    where id = p_application_id;
    return null;
  end if;

  if p_decision = 'rejected' then
    update public.applications
    set status = 'rejected', reviewed_by = v_user_id,
        reviewed_at = now(), updated_at = now()
    where id = p_application_id;
    return null;
  end if;

  if v_project_status <> 'published' then
    raise exception using errcode = '55000',
      message = 'This project is no longer accepting applications.';
  end if;

  select c.id into v_collaboration_id
  from public.collaborations as c
  where c.project_id = v_project_id and c.status = 'active'
  for update;

  if v_collaboration_id is null then
    insert into public.collaborations (project_id, business_id, status)
    values (v_project_id, v_business_id, 'active')
    returning id into v_collaboration_id;
  end if;

  select count(*)::integer into v_active_member_count
  from public.collaboration_members as cm
  where cm.collaboration_id = v_collaboration_id
    and cm.status = 'active';

  if v_active_member_count >= v_max_contributors then
    raise exception using errcode = '54000',
      message = 'This project has already reached its contributor limit.';
  end if;

  if exists (
    select 1 from public.collaboration_members as cm
    where cm.collaboration_id = v_collaboration_id
      and cm.user_id = v_applicant_id
  ) then
    raise exception using errcode = '23505',
      message = 'This applicant is already a member of the project collaboration.';
  end if;

  insert into public.collaboration_members (
    collaboration_id, user_id, source_application_id, role, status
  )
  values (
    v_collaboration_id, v_applicant_id, p_application_id,
    case when v_active_member_count = 0 then 'lead' else 'contributor' end,
    'active'
  );

  update public.applications
  set status = 'accepted', reviewed_by = v_user_id,
      reviewed_at = now(), updated_at = now()
  where id = p_application_id;

  if v_active_member_count + 1 >= v_max_contributors then
    update public.projects
    set status = 'closed', updated_at = now()
    where id = v_project_id;

    update public.applications
    set status = 'rejected', reviewed_by = v_user_id,
        reviewed_at = now(), updated_at = now()
    where project_id = v_project_id
      and id <> p_application_id
      and status in ('pending', 'reviewing');
  end if;

  return v_collaboration_id;
end;
$function$;

revoke all on function public.review_application(uuid, text)
  from public, anon;

grant execute on function public.review_application(uuid, text)
  to authenticated;
